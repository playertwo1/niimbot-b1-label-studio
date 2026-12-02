pub mod preprocess;

use anyrender::ImageRenderer;
use anyrender_vello_cpu::VelloCpuImageRenderer;
use blitz_dom::DocumentConfig;
use blitz_html::HtmlDocument;
use blitz_paint::paint_scene;
use blitz_traits::net::{Bytes, NetHandler, NetProvider, Request};
use blitz_traits::shell::{ColorScheme, Viewport};
use data_url::DataUrl;
use r0_parity::{prepare_bitmap_for_b1_top, rgba_to_1bit_bitmap};
use std::path::Path;
use std::sync::Arc;
use std::time::Instant;

pub struct LocalNetProvider;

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

pub fn path_to_file_url(path: &Path) -> String {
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

pub fn render_html_blitz(html: &str, base_url: &str, width: u32, height: u32) -> (Vec<u8>, u128) {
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

#[cfg(test)]
mod parity_tests {
    use super::*;
    use preprocess::{preprocess_html_for_blitz, PreprocessOptions};
    use r0_parity::{compare_bitmaps, load_1bit_png, ParityMetrics, TolerancePolicy};
    use std::path::PathBuf;

    fn spike_root() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..")
    }

    fn eval_case(html_path: &Path, golden_png: &Path, preprocess: bool) -> ParityMetrics {
        let raw_html = std::fs::read_to_string(html_path).expect("read html");
        let effective = if preprocess {
            preprocess_html_for_blitz(&raw_html, PreprocessOptions::default())
        } else {
            raw_html
        };
        let base_url = path_to_file_url(html_path);
        let (cand, _) = render_html_blitz(&effective, &base_url, 400, 240);
        let (golden, gw, gh) = load_1bit_png(golden_png).expect("load golden");
        compare_bitmaps(&golden, &cand, gw, gh)
    }

    #[test]
    fn parity_app_default_templates_pass_b1_policy() {
        let root = spike_root();
        let policy = TolerancePolicy::b1_html_derived();

        for name in ["d_html_default_50x30", "d_html_default_fallback"] {
            let m = eval_case(
                &root.join(format!("golden/inputs/{name}.html")),
                &root.join(format!("html-corpus/golden-existing/{name}.png")),
                true,
            );
            assert!(
                policy.passes(&m),
                "{name} failed policy: raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
                m.diff_pct, m.ink_diff_pct, m.diff_outside_1px_pct, m.diff_outside_2px_pct, m.ink_iou
            );
        }
    }

    #[test]
    fn parity_plan_b_corpus_tables_and_non_tables_pass_without_regression() {
        let root = spike_root();
        let policy = TolerancePolicy::b1_html_derived();

        for id in [
            "02_rent_grid_receipt",
            "04_taxi_receipt",
            "05_recibo_es",
            "12_product_detail_radius",
        ] {
            let m = eval_case(
                &root.join(format!("html-corpus/{id}.html")),
                &root.join(format!("html-corpus/golden/{id}.png")),
                true,
            );
            assert!(
                policy.passes(&m),
                "{id} failed policy: raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
                m.diff_pct, m.ink_diff_pct, m.diff_outside_1px_pct, m.diff_outside_2px_pct, m.ink_iou
            );
        }
    }

    #[test]
    fn parity_unseen_validation_locks_out_of_profile_table_failures() {
        let root = spike_root();
        let policy = TolerancePolicy::b1_html_derived();

        for id in [
            "v03_colgroup_fixed_pct",
            "v05_collapse_zebra_grid",
            "v08_nested_table",
            "v09_tfoot_dashed_empty",
        ] {
            let m = eval_case(
                &root.join(format!("html-validation/{id}.html")),
                &root.join(format!("html-validation/golden/{id}.png")),
                true,
            );
            assert!(
                !policy.passes(&m) && m.diff_outside_2px_pct > 1.0,
                "Expected out-of-profile table {id} to fail with structural shift, got out2={:.2}% iou={:.3}",
                m.diff_outside_2px_pct, m.ink_iou
            );
        }
    }

    #[test]
    fn parity_css_probes_enforce_supported_and_unsupported_profile() {
        let root = spike_root();
        let policy = TolerancePolicy::b1_html_derived();

        for supported in [
            "p01_remote_font_blocked",
            "p02_text_shadow",
            "p05_selectors_lvl3",
            "p06_pseudo_before_after",
            "p08_calc_and_var",
            "p09_box_shadow",
            "p10_inline_flex_wrap",
        ] {
            let m = eval_case(
                &root.join(format!("html-css-probes/{supported}.html")),
                &root.join(format!("html-css-probes/golden/{supported}.png")),
                false,
            );
            assert!(
                policy.passes(&m),
                "Supported CSS probe {supported} failed: ink_err={:.2}% out2={:.2}% iou={:.3}",
                m.ink_diff_pct, m.diff_outside_2px_pct, m.ink_iou
            );
        }

        for unsupported in [
            "p03_css_filter",
            "p04_position_sticky",
            "p07_selector_has",
            "p12_writing_mode_zindex",
        ] {
            let m = eval_case(
                &root.join(format!("html-css-probes/{unsupported}.html")),
                &root.join(format!("html-css-probes/golden/{unsupported}.png")),
                false,
            );
            assert!(
                !policy.passes(&m),
                "Unsupported CSS probe {unsupported} unexpectedly passed: iou={:.3}",
                m.ink_iou
            );
        }
    }
}
