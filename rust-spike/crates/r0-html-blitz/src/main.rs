use r0_html_blitz::preprocess::{preprocess_html_for_blitz, PreprocessOptions};
use r0_html_blitz::{path_to_file_url, render_html_blitz};
use r0_parity::{compare_bitmaps, load_1bit_png, save_1bit_png, save_diff_png, ParityMetrics};
use serde::Deserialize;
use std::path::{Path, PathBuf};
use std::time::Instant;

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
