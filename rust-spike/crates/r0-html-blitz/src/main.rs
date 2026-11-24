mod preprocess;

use anyrender::ImageRenderer;
use anyrender_vello_cpu::VelloCpuImageRenderer;
use blitz_dom::DocumentConfig;
use blitz_html::HtmlDocument;
use blitz_paint::paint_scene;
use blitz_traits::net::{Bytes, NetHandler, NetProvider, Request};
use blitz_traits::shell::{ColorScheme, Viewport};
use data_url::DataUrl;
use preprocess::{preprocess_html_for_blitz, PreprocessOptions};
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

fn path_to_file_url(path: &Path) -> String {
    let abs = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let mut s = abs.to_string_lossy().replace('\\', "/");
    if let Some(stripped) = s.strip_prefix("//?/") {
        s = stripped.to_string();
    }
    if s.starts_with('/') {
        format!("file://{s}")
    } else {
        format!("file:///{s}")
    }
}

fn render_html_blitz(html: &str, base_url: &str, width: u32, height: u32) -> (Vec<u8>, u128) {
    let t0 = Instant::now();
    let config = DocumentConfig {
        viewport: Some(Viewport::new(width, height, 1.0, ColorScheme::Light)),
        base_url: Some(base_url.to_string()),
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
    // composite onto white explicitly so transparent regions become white.
    for px in rgba.chunks_exact_mut(4) {
        let a = px[3] as f32 / 255.0;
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
    let mut positional: Vec<String> = Vec::new();
    let mut use_preprocess = false;
    let mut use_preprocess_floats = false;
    let mut golden_dir_override: Option<PathBuf> = None;

    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--preprocess" => use_preprocess = true,
            "--preprocess-floats" => {
                use_preprocess = true;
                use_preprocess_floats = true;
            }
            "--golden-dir" => {
                if let Some(v) = args.next() {
                    golden_dir_override = Some(PathBuf::from(v));
                }
            }
            _ => positional.push(arg),
        }
    }

    let input_arg = PathBuf::from(positional.first().cloned().unwrap_or_else(|| "golden".into()));
    let out_dir = PathBuf::from(positional.get(1).cloned().unwrap_or_else(|| "out-blitz".into()));
    std::fs::create_dir_all(&out_dir).unwrap();

    let (base_dir, manifest_path) = if input_arg.is_file() {
        (
            input_arg.parent().unwrap_or_else(|| Path::new(".")).to_path_buf(),
            input_arg.clone(),
        )
    } else if input_arg.join("corpus-manifest.json").exists() {
        (input_arg.clone(), input_arg.join("corpus-manifest.json"))
    } else {
        (input_arg.clone(), input_arg.join("manifest.json"))
    };

    let manifest_bytes = std::fs::read(&manifest_path).expect("read manifest");
    let manifest: Manifest = serde_json::from_slice(&manifest_bytes).expect("parse manifest");

    let mut results: Vec<(String, u128, u128, ParityMetrics)> = Vec::new();

    for item in manifest
        .items
        .into_iter()
        .filter(|i| i.category == "html-mode" || i.category == "html-corpus")
    {
        let html_rel = item.input_html_file.as_ref().expect("input_html_file");
        let html_path = base_dir.join(html_rel);
        let raw_html = std::fs::read_to_string(&html_path).expect("read html");
        let base_url = path_to_file_url(&html_path);
        let golden_path = if let Some(ref ov) = golden_dir_override {
            ov.join(format!("{}.png", item.id))
        } else {
            base_dir.join(&item.png_file)
        };
        let (golden_bm, gw, gh) = load_1bit_png(&golden_path).expect("load golden");

        let render_once = |src: &str| {
            let t0 = Instant::now();
            let effective = if use_preprocess {
                preprocess_html_for_blitz(
                    src,
                    PreprocessOptions {
                        convert_tables: true,
                        convert_simple_floats: use_preprocess_floats,
                    },
                )
            } else {
                src.to_string()
            };
            let (bm, inner_us) = render_html_blitz(&effective, &base_url, 400, 240);
            let total_us = t0.elapsed().as_micros().max(inner_us);
            (bm, total_us)
        };

        // Cold + Warm measurement (including preprocessing time when enabled)
        let (_, cold_us) = render_once(&raw_html);
        let (cand_bm, warm_us) = render_once(&raw_html);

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
            "{:<28} cold={:>6.2}ms warm={:>6.2}ms | out_1px={:>5.2}% | out_2px={:>5.2}% | ink_err={:>6.2}% | iou={:.3}",
            item.id,
            cold_us as f64 / 1000.0,
            warm_us as f64 / 1000.0,
            metrics.diff_outside_1px_pct,
            metrics.diff_outside_2px_pct,
            metrics.ink_diff_pct,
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
