use anyrender::ImageRenderer;
use anyrender_vello_cpu::VelloCpuImageRenderer;
use blitz_dom::DocumentConfig;
use blitz_html::HtmlDocument;
use blitz_paint::paint_scene;
use blitz_traits::net::{Bytes, NetHandler, NetProvider, Request};
use blitz_traits::shell::{ColorScheme, Viewport};
use data_url::DataUrl;
use r0_parity::{
    compare_bitmaps, load_1bit_png, prepare_bitmap_for_b1_top, rgba_to_1bit_bitmap, save_1bit_png,
    save_diff_png, ParityMetrics,
};
use serde::Deserialize;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

struct LocalNetProvider;

impl NetProvider for LocalNetProvider {
    fn fetch(&self, _doc_id: usize, request: Request, handler: Box<dyn NetHandler>) {
        let url_str = request.url.as_str().to_string();
        if request.url.scheme() == "data" {
            match DataUrl::process(&url_str) {
                Ok(parsed) => match parsed.decode_to_vec() {
                    Ok((bytes, _fragment)) => {
                        handler.bytes(url_str, Bytes::from(bytes));
                    }
                    Err(e) => {
                        handler.error(url_str, format!("data URL decode error: {e:?}"));
                    }
                },
                Err(e) => {
                    handler.error(url_str, format!("data URL parse error: {e:?}"));
                }
            }
        } else if request.url.scheme() == "file" {
            match request.url.to_file_path() {
                Ok(path) => match std::fs::read(&path) {
                    Ok(bytes) => handler.bytes(url_str, Bytes::from(bytes)),
                    Err(e) => handler.error(url_str, format!("file read error: {e}")),
                },
                Err(()) => handler.error(url_str, "invalid file URL".into()),
            }
        } else {
            handler.error(
                url_str,
                "network fetch disabled in offline R0 spike".to_string(),
            );
        }
    }
}

#[derive(Deserialize)]
struct Manifest {
    items: Vec<ManifestItem>,
}

#[derive(Deserialize)]
struct ManifestItem {
    id: String,
    category: String,
    png_file: String,
    input_html_file: Option<String>,
}

fn render_html_blitz(html: &str, width: u32, height: u32) -> (Vec<u8>, u128) {
    let t0 = Instant::now();
    let config = DocumentConfig {
        viewport: Some(Viewport::new(width, height, 1.0, ColorScheme::Light)),
        base_url: Some("file:///label.html".to_string()),
        net_provider: Some(Arc::new(LocalNetProvider)),
        ..Default::default()
    };

    let mut doc = HtmlDocument::from_html(html, config);
    // Process any synchronous data:/file: resource loads (fonts, images)
    for _ in 0..4 {
        doc.handle_messages();
    }
    doc.resolve(0.0);
    for _ in 0..2 {
        doc.handle_messages();
    }
    doc.resolve(0.0);

    let mut renderer = VelloCpuImageRenderer::new(width, height);
    let mut rgba = Vec::new();
    renderer.render_to_vec(
        |scene| {
            paint_scene(scene, &mut doc, 1.0, width, height, 0, 0);
        },
        &mut rgba,
    );

    // Note: VelloCpuImageRenderer produces premultiplied RGBA; convert to straight/white-composited 1-bit
    // For solid white background, premultiplied vs straight on opaque pixels is identical;
    // composite onto white explicitly so transparent regions become white.
    for px in rgba.chunks_exact_mut(4) {
        let a = px[3] as f32 / 255.0;
        // Unpremultiply safely or composite premultiplied over white: out = src_premul + white * (1 - a)
        let r = (px[0] as f32 + 255.0 * (1.0 - a)).round().clamp(0.0, 255.0) as u8;
        let g = (px[1] as f32 + 255.0 * (1.0 - a)).round().clamp(0.0, 255.0) as u8;
        let b = (px[2] as f32 + 255.0 * (1.0 - a)).round().clamp(0.0, 255.0) as u8;
        px[0] = r;
        px[1] = g;
        px[2] = b;
        px[3] = 255;
    }

    let bitmap_400 = rgba_to_1bit_bitmap(&rgba, width, height);
    let (bitmap_384, _, _) = prepare_bitmap_for_b1_top(&bitmap_400, width, height);
    let elapsed_us = t0.elapsed().as_micros();
    (bitmap_384, elapsed_us)
}

fn main() {
    let golden_dir = PathBuf::from(std::env::args().nth(1).unwrap_or_else(|| "golden".into()));
    let out_dir = PathBuf::from(std::env::args().nth(2).unwrap_or_else(|| "out-blitz".into()));
    std::fs::create_dir_all(&out_dir).unwrap();

    let manifest_bytes = std::fs::read(golden_dir.join("manifest.json")).expect("read manifest.json");
    let manifest: Manifest = serde_json::from_slice(&manifest_bytes).expect("parse manifest");

    let mut results: Vec<(String, u128, u128, ParityMetrics)> = Vec::new();

    for item in manifest
        .items
        .into_iter()
        .filter(|i| i.category == "html-mode")
    {
        let html_rel = item.input_html_file.as_ref().expect("input_html_file");
        let html = std::fs::read_to_string(golden_dir.join(html_rel)).expect("read html");
        let (golden_bm, gw, gh) = load_1bit_png(&golden_dir.join(&item.png_file)).expect("load golden");

        // Cold + Warm measurement
        let (_, cold_us) = render_html_blitz(&html, 400, 240);
        let (cand_bm, warm_us) = render_html_blitz(&html, 400, 240);

        save_1bit_png(&out_dir.join(format!("{}.png", item.id)), &cand_bm, gw, gh).unwrap();
        save_diff_png(
            &out_dir.join(format!("{}.diff.png", item.id)),
            &golden_bm,
            &cand_bm,
            gw,
            gh,
        )
        .unwrap();

        let metrics = compare_bitmaps(&golden_bm, &cand_bm, gw, gh);
        println!(
            "{:<30} cold={:>6.2}ms warm={:>6.2}ms | raw_diff={:>5.2}% ({:>4}px) | out_1px={:>5.2}% ({:>4}px) | out_2px={:>5.2}% | iou={:.3}",
            item.id,
            cold_us as f64 / 1000.0,
            warm_us as f64 / 1000.0,
            metrics.diff_pct,
            metrics.diff_pixels,
            metrics.diff_outside_1px_pct,
            metrics.diff_outside_1px_mask,
            metrics.diff_outside_2px_pct,
            metrics.ink_iou,
        );
        results.push((item.id, cold_us, warm_us, metrics));
    }

    let summary_path = Path::new(&out_dir).join("summary.json");
    let json_items: Vec<serde_json::Value> = results
        .iter()
        .map(|(id, cold, warm, m)| {
            serde_json::json!({
                "id": id,
                "cold_ms": (*cold as f64) / 1000.0,
                "warm_ms": (*warm as f64) / 1000.0,
                "metrics": m,
            })
        })
        .collect();
    std::fs::write(summary_path, serde_json::to_string_pretty(&json_items).unwrap()).unwrap();
}
