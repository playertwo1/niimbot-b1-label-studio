use label_core::{
    compare_bitmaps, parse_canvas_json, render_b1_calibration_384, save_diff_png, Bitmap1Bit,
    CanvasRenderer, FontStore, LabelPrintDirection, ParityMetrics, TolerancePolicy,
};
use rqrr::PreparedImage;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Deserialize)]
struct Manifest {
    count: usize,
    items: Vec<ManifestItem>,
}

#[derive(Deserialize)]
struct ManifestItem {
    id: String,
    category: String,
    description: String,
    width: u32,
    height: u32,
    print_direction: String,
    png_file: String,
    canvas_width: Option<u32>,
    canvas_height: Option<u32>,
    vars: Option<BTreeMap<String, String>>,
    input_canvas_json: Option<String>,
    #[serde(default)]
    system_font_dependent: bool,
}

fn golden_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join("golden")
}

fn diff_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("target")
        .join("parity-diffs")
}

fn parse_dir(s: &str) -> LabelPrintDirection {
    match s {
        "left" => LabelPrintDirection::Left,
        _ => LabelPrintDirection::Top,
    }
}

fn crop_bitmap(bmp: &Bitmap1Bit, x0: u32, y0: u32, w: u32, h: u32) -> Bitmap1Bit {
    let mut out = Vec::with_capacity((w as usize) * (h as usize));
    for y in y0..(y0 + h) {
        let row_start = (y as usize) * (bmp.width as usize) + (x0 as usize);
        out.extend_from_slice(&bmp.data[row_start..row_start + (w as usize)]);
    }
    Bitmap1Bit::from_raw(out, w, h).expect("valid crop bitmap")
}

fn mask_out_rects(bmp: &Bitmap1Bit, rects: &[(u32, u32, u32, u32)]) -> Bitmap1Bit {
    let mut data = bmp.data.clone();
    for &(rx, ry, rw, rh) in rects {
        let x1 = (rx + rw).min(bmp.width);
        let y1 = (ry + rh).min(bmp.height);
        for y in ry..y1 {
            let start = (y as usize) * (bmp.width as usize);
            for x in rx..x1 {
                data[start + (x as usize)] = 255;
            }
        }
    }
    Bitmap1Bit::from_raw(data, bmp.width, bmp.height).expect("masked bitmap")
}

fn count_black(bmp: &Bitmap1Bit) -> usize {
    bmp.data.iter().filter(|&&b| b < 128).count()
}

fn decode_qr_in_box(
    bmp: &Bitmap1Bit,
    rx: u32,
    ry: u32,
    rw: u32,
    rh: u32,
) -> Result<String, String> {
    let crop = crop_bitmap(bmp, rx, ry, rw, rh);
    let pad = 20usize;
    let pw = (rw as usize) + pad * 2;
    let ph = (rh as usize) + pad * 2;
    let mut prepared = PreparedImage::prepare_from_greyscale(pw, ph, |x, y| {
        if x < pad || y < pad || x >= pad + (rw as usize) || y >= pad + (rh as usize) {
            255u8
        } else {
            let cx = x - pad;
            let cy = y - pad;
            if crop.data[cy * (rw as usize) + cx] < 128 {
                0u8
            } else {
                255u8
            }
        }
    });
    let grids = prepared.detect_grids();
    if grids.is_empty() {
        return Err(format!("No QR grid detected in box ({rx}, {ry}, {rw}x{rh})"));
    }
    for grid in grids {
        if let Ok((_meta, content)) = grid.decode() {
            return Ok(content);
        }
    }
    Err(format!(
        "QR grid detected in box ({rx}, {ry}, {rw}x{rh}) but decode failed"
    ))
}

fn assert_qr_decodes_both(
    label: &str,
    golden: &Bitmap1Bit,
    candidate: &Bitmap1Bit,
    bbox: (u32, u32, u32, u32),
    expected: &str,
) {
    let (rx, ry, rw, rh) = bbox;
    let g_decoded = decode_qr_in_box(golden, rx, ry, rw, rh)
        .unwrap_or_else(|e| panic!("{label} golden QR rqrr decode failed: {e}"));
    let c_decoded = decode_qr_in_box(candidate, rx, ry, rw, rh)
        .unwrap_or_else(|e| panic!("{label} candidate QR rqrr decode failed: {e}"));
    assert_eq!(
        g_decoded, expected,
        "{label} golden QR decoded unexpected payload"
    );
    assert_eq!(
        c_decoded, expected,
        "{label} candidate QR decoded unexpected payload"
    );
}

fn verify_qr_structural_parity(id: &str, golden: &Bitmap1Bit, candidate: &Bitmap1Bit) {
    let exact = TolerancePolicy::exact();
    let canvas_policy = TolerancePolicy::b1_canvas_derived();

    match id {
        "a_calibration_50x30" => {
            // 1. Everything outside the 87x87 QR corner at (x=292..379, y=148..235) must be exact 0px diff.
            let g_no_qr = mask_out_rects(golden, &[(292, 148, 87, 87)]);
            let c_no_qr = mask_out_rects(candidate, &[(292, 148, 87, 87)]);
            let m_outside = compare_bitmaps(&g_no_qr, &c_no_qr).expect("compare cal outside qr");
            assert!(
                exact.passes(&m_outside),
                "a_calibration_50x30 outside QR diff: {}px",
                m_outside.diff_pixels
            );

            // 2. F4: Real rqrr decode on BOTH TS golden and Rust candidate.
            assert_qr_decodes_both(
                "a_calibration_50x30",
                golden,
                candidate,
                (292, 148, 87, 87),
                "B1 50x30 CAL",
            );

            // 3. When given the exact 21x21 module matrix read from the TS golden PNG, the full 384x240 image is 0px diff.
            let mut extracted = vec![vec![false; 21]; 21];
            for (my, row) in extracted.iter_mut().enumerate() {
                for (mx, cell) in row.iter_mut().enumerate() {
                    let px = 292 + (mx + 4) * 3 + 1;
                    let py = 148 + (my + 4) * 3 + 1;
                    *cell = golden.data[py * (golden.width as usize) + px] < 128;
                }
            }
            let exact_cal =
                render_b1_calibration_384(Some(&extracted)).expect("render cal with golden modules");
            let m_full = compare_bitmaps(golden, &exact_cal).expect("compare cal exact modules");
            assert!(
                exact.passes(&m_full),
                "a_calibration_50x30 with golden modules diff: {}px",
                m_full.diff_pixels
            );
        }
        "c_qr_code" => {
            // 1. Text half (x >= 196) must pass b1_canvas_derived.
            let g_text = crop_bitmap(golden, 196, 0, 188, 240);
            let c_text = crop_bitmap(candidate, 196, 0, 188, 240);
            let m_text = compare_bitmaps(&g_text, &c_text).expect("compare c_qr_code text");
            assert!(
                canvas_policy.passes(&m_text) && m_text.diff_outside_2px_mask == 0,
                "c_qr_code text half failed: out1={} out2={} iou={:.3}",
                m_text.diff_outside_1px_mask,
                m_text.diff_outside_2px_mask,
                m_text.ink_iou
            );

            // 2. F4: Real rqrr decode on BOTH TS golden and Rust candidate.
            assert_qr_decodes_both(
                "c_qr_code",
                golden,
                candidate,
                (24, 40, 160, 160),
                "https://niimbot.example/b1?id=42",
            );

            // 3. QR finder patterns (V3 29x29 + margin=1 -> 31 modules over 160px at x_384=24, y=40):
            // Top-left (29..65, 45..81), Top-right (143..179, 45..81), Bottom-left (29..65, 159..195).
            for (label, rx, ry, rw, rh) in [
                ("finder-tl", 29, 45, 36, 36),
                ("finder-tr", 143, 45, 36, 36),
                ("finder-bl", 29, 159, 36, 36),
            ] {
                let gf = crop_bitmap(golden, rx, ry, rw, rh);
                let cf = crop_bitmap(candidate, rx, ry, rw, rh);
                let mf = compare_bitmaps(&gf, &cf).expect("compare finder");
                assert!(
                    mf.diff_outside_1px_mask == 0
                        && mf.diff_outside_2px_mask == 0
                        && mf.ink_iou >= 0.94,
                    "c_qr_code {label} failed finder parity: diff={}px out1={}px out2={}px iou={:.3}",
                    mf.diff_pixels,
                    mf.diff_outside_1px_mask,
                    mf.diff_outside_2px_mask,
                    mf.ink_iou
                );
            }

            // 4. The whole QR box is pixel-identical to the TS oracle (matrix, mask and scaling all match).
            let g_qr = crop_bitmap(golden, 24, 40, 160, 160);
            let c_qr = crop_bitmap(candidate, 24, 40, 160, 160);
            let m_qr = compare_bitmaps(&g_qr, &c_qr).expect("compare c_qr_code qr box");
            assert_eq!(m_qr.diff_pixels, 0, "c_qr_code QR box must be exact");
            let gb = count_black(&g_qr) as f64;
            let cb = count_black(&c_qr) as f64;
            let ratio = cb / gb.max(1.0);
            assert!(
                (0.85..=1.15).contains(&ratio),
                "c_qr_code QR ink density drift: golden={gb}, candidate={cb}"
            );
        }
        "e_qr_ecc_var_rot" => {
            // 1. Outside the 3 QR bounding boxes, pixel diff must be 0.
            let boxes = [(16, 30, 84, 84), (132, 30, 96, 96), (235, 35, 130, 115)];
            let g_out = mask_out_rects(golden, &boxes);
            let c_out = mask_out_rects(candidate, &boxes);
            let m_out = compare_bitmaps(&g_out, &c_out).expect("compare e_qr outside");
            assert!(
                exact.passes(&m_out),
                "e_qr_ecc_var_rot stray pixels outside QR boxes: {}px",
                m_out.diff_pixels
            );

            // 2. F4: Real rqrr decode on ALL 3 QRs (ECC L, ECC H, and rotated 20° ECC Q) for BOTH golden & candidate.
            assert_qr_decodes_both(
                "e_qr_ecc_var_rot[qr-l]",
                golden,
                candidate,
                (16, 30, 84, 84),
                "LOW ECC ITEM-77",
            );
            assert_qr_decodes_both(
                "e_qr_ecc_var_rot[qr-h]",
                golden,
                candidate,
                (132, 30, 96, 96),
                "HIGH ECC ITEM-77",
            );
            assert_qr_decodes_both(
                "e_qr_ecc_var_rot[qr-r rotated 20deg]",
                golden,
                candidate,
                (235, 35, 130, 115),
                "ROT-QR",
            );

            // 3. Middle QR (qr-h, HIGH ECC ITEM-77) has identical ISO mask in node-qrcode and rust qrcode.
            let gh = crop_bitmap(golden, 132, 30, 96, 96);
            let ch = crop_bitmap(candidate, 132, 30, 96, 96);
            let mh = compare_bitmaps(&gh, &ch).expect("compare qr-h");
            assert!(
                mh.diff_outside_1px_mask == 0
                    && mh.diff_outside_2px_mask == 0
                    && mh.ink_iou >= 0.85,
                "e_qr_ecc_var_rot qr-h failed parity: diff={}px ({:.2}%) out1={}px out2={}px iou={:.3}",
                mh.diff_pixels,
                mh.diff_pct,
                mh.diff_outside_1px_mask,
                mh.diff_outside_2px_mask,
                mh.ink_iou
            );

            // 3b. QR matrices are identical to node-qrcode (see qr_vectors.rs); what is left is only the edge
            // resampling of Chromium for non-integer scales (4.76x and 4.17x here). Measured residual is bounded.
            for (name, (rx, ry, rw, rh), max_diff, min_iou) in [
                ("qr-l", (16, 30, 84, 84), 260usize, 0.93),
                ("qr-h", (132, 30, 96, 96), 70, 0.98),
                ("qr-r", (235, 35, 130, 115), 220usize, 0.93),
            ] {
                let m = compare_bitmaps(&crop_bitmap(golden, rx, ry, rw, rh), &crop_bitmap(candidate, rx, ry, rw, rh))
                    .expect("compare qr box");
                println!("e_qr_ecc_var_rot {name}: diff={}px iou={:.3}", m.diff_pixels, m.ink_iou);
                {
                    assert!(
                        m.diff_pixels <= max_diff && m.ink_iou >= min_iou,
                        "e_qr_ecc_var_rot {name} residual too large: diff={}px iou={:.3}",
                        m.diff_pixels,
                        m.ink_iou
                    );
                }
            }

            // 4. All 3 QR footprints have balanced ink density.
            for (name, (rx, ry, rw, rh)) in ["qr-l", "qr-h", "qr-r"].into_iter().zip(boxes) {
                let gb = count_black(&crop_bitmap(golden, rx, ry, rw, rh)) as f64;
                let cb = count_black(&crop_bitmap(candidate, rx, ry, rw, rh)) as f64;
                let ratio = cb / gb.max(1.0);
                assert!(
                    (0.85..=1.15).contains(&ratio),
                    "e_qr_ecc_var_rot {name} ink density drift: golden={gb}, candidate={cb}"
                );
            }
        }
        other => panic!("Unexpected QR structural check id: {other}"),
    }
}

fn percentile_sorted(sorted: &[f64], p: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    if sorted.len() == 1 {
        return sorted[0];
    }
    let idx = p * ((sorted.len() - 1) as f64);
    let lo = idx.floor() as usize;
    let hi = idx.ceil() as usize;
    let frac = idx - (lo as f64);
    sorted[lo] * (1.0 - frac) + sorted[hi] * frac
}

fn summarize_metric(label: &str, values: &[f64]) -> String {
    let mut s = values.to_vec();
    s.sort_by(|a, b| a.total_cmp(b));
    let min = s.first().copied().unwrap_or(0.0);
    let p25 = percentile_sorted(&s, 0.25);
    let med = percentile_sorted(&s, 0.50);
    let p75 = percentile_sorted(&s, 0.75);
    let p90 = percentile_sorted(&s, 0.90);
    let max = s.last().copied().unwrap_or(0.0);
    format!("{label}: min={min:.3} p25={p25:.3} med={med:.3} p75={p75:.3} p90={p90:.3} max={max:.3}")
}

#[test]
fn parity_against_all_40_ts_goldens() {
    let gdir = golden_dir();
    let ddir = diff_dir();
    let manifest_raw =
        std::fs::read_to_string(gdir.join("manifest.json")).expect("read manifest.json");
    let manifest: Manifest = serde_json::from_str(&manifest_raw).expect("parse manifest.json");
    assert!(
        manifest.count >= 40 && manifest.items.len() >= 40,
        "Expected >= 40 golden items, got {}",
        manifest.items.len()
    );

    let mut renderer = CanvasRenderer::default();
    let html_policy = TolerancePolicy::b1_html_derived();
    let canvas_policy = TolerancePolicy::b1_canvas_derived();
    let prim_policy = TolerancePolicy::b1_canvas_primitives();
    let codes_policy = TolerancePolicy::b1_codes();
    let exact_policy = TolerancePolicy::exact();

    struct Entry {
        id: String,
        tier: &'static str,
        sys_font: bool,
        metrics: ParityMetrics,
        passed: bool,
    }
    let mut results: Vec<Entry> = Vec::new();
    let mut starter_count = 0usize;
    let mut html_pass_count = 0usize;

    for item in &manifest.items {
        assert!(!item.description.is_empty(), "missing description for {}", item.id);
        let golden = Bitmap1Bit::load_png(&gdir.join(&item.png_file)).expect("load golden png");
        assert_eq!(golden.width, item.width);
        assert_eq!(golden.height, item.height);

        let candidate = if item.id == "a_calibration_no_qr" {
            render_b1_calibration_384(None).expect("render cal no qr")
        } else if item.id == "a_calibration_50x30" {
            let modules = label_core::qr::generate_qr_modules(
                "B1 50x30 CAL",
                label_core::qr::QrEcLevel::M,
            )
            .expect("cal qr");
            render_b1_calibration_384(Some(&modules)).expect("render cal with qr")
        } else {
            let input_rel = item
                .input_canvas_json
                .as_ref()
                .expect("input_canvas_json missing");
            let json_str = std::fs::read_to_string(gdir.join(input_rel)).expect("read input json");
            let nodes = parse_canvas_json(&json_str).expect("parse canvas json");
            let cw = item.canvas_width.unwrap_or(400);
            let ch = item.canvas_height.unwrap_or(240);
            let dir = parse_dir(&item.print_direction);
            let vars = item.vars.clone().unwrap_or_default();
            renderer
                .render_canvas_nodes(&nodes, cw, ch, dir, &vars)
                .expect("render canvas nodes")
        };

        let metrics = compare_bitmaps(&golden, &candidate).expect("compare bitmaps");
        save_diff_png(&ddir.join(format!("{}.diff.png", item.id)), &golden, &candidate)
            .expect("save diff");

        if item.category == "canvas-starter" {
            starter_count += 1;
        }
        if html_policy.passes(&metrics) {
            html_pass_count += 1;
        }

        let (tier, passed) = match item.id.as_str() {
            "a_calibration_no_qr" | "a_calibration_50x30" | "c_icon_png_caixa" | "e_b1_preparation" => {
                ("exact", exact_policy.passes(&metrics))
            }
            "c_icon_svg_food_coffee" | "c_icon_svg_org_box" | "e_shapes_geometry" => {
                ("prim", prim_policy.passes(&metrics))
            }
            "e_barcode_code128" => {
                for (n, (rx, ry, rw, rh), max_diff) in [
                    ("bc-1", (16, 20, 170, 56), 0usize),
                    ("bc-2", (16, 92, 170, 56), 0),
                    ("bc-3", (16, 164, 170, 56), 0),
                    ("bc-4 rotated", (200, 0, 184, 140), 60),
                ] {
                    let m = compare_bitmaps(&crop_bitmap(&golden, rx, ry, rw, rh), &crop_bitmap(&candidate, rx, ry, rw, rh))
                        .expect("compare barcode box");
                    assert!(m.diff_pixels <= max_diff, "e_barcode_code128 {n}: {}px differ (max {max_diff})", m.diff_pixels);
                }
                ("code", codes_policy.passes(&metrics))
            }
            "c_qr_code" | "e_qr_ecc_var_rot" => {
                verify_qr_structural_parity(&item.id, &golden, &candidate);
                ("qr-struct", true)
            }
            _ => ("canvas", canvas_policy.passes(&metrics)),
        };

        let font_tag = if item.system_font_dependent {
            "sys-font"
        } else {
            "self-cont"
        };

        println!(
            "BIAS {} golden_ink={} candidate_ink={} fp={} fn={}",
            item.id, metrics.golden_black, metrics.candidate_black, metrics.fp_black, metrics.fn_black
        );
        println!(
            "[{:<14}] {:<32} [{:<9}|{:<9}] raw={:>5.2}% ({:>4}px) ink_err={:>6.2}% out1={:>5.2}% ({:>3}px) out2={:>5.2}% ({:>3}px) iou={:.3} | {}",
            item.category,
            item.id,
            tier,
            font_tag,
            metrics.diff_pct,
            metrics.diff_pixels,
            metrics.ink_diff_pct,
            metrics.diff_outside_1px_pct,
            metrics.diff_outside_1px_mask,
            metrics.diff_outside_2px_pct,
            metrics.diff_outside_2px_mask,
            metrics.ink_iou,
            if passed { "PASS" } else { "FAIL" }
        );

        results.push(Entry {
            id: item.id.clone(),
            tier,
            sys_font: item.system_font_dependent,
            metrics,
            passed,
        });
    }

    assert!(
        starter_count >= 24,
        "Expected >= 24 starter templates, found {starter_count}"
    );

    let sys_total = results.iter().filter(|r| r.sys_font).count();
    let sys_pass = results.iter().filter(|r| r.sys_font && r.passed).count();
    let self_total = results.iter().filter(|r| !r.sys_font).count();
    let self_pass = results.iter().filter(|r| !r.sys_font && r.passed).count();
    println!(
        "Summary: {}/{} passed tiered R2 parity (sys-font={}/{}, self-contained={}/{}); {}/{} also pass raw R0 b1_html_derived().",
        results.iter().filter(|r| r.passed).count(),
        results.len(),
        sys_pass,
        sys_total,
        self_pass,
        self_total,
        html_pass_count,
        results.len()
    );

    // F3: Cluster distribution summary (Min / P25 / Median / P75 / P90 / Max)
    for tier_name in ["exact", "code", "prim", "qr-struct", "canvas"] {
        let cluster: Vec<&ParityMetrics> = results
            .iter()
            .filter(|r| r.tier == tier_name)
            .map(|r| &r.metrics)
            .collect();
        if cluster.is_empty() {
            continue;
        }
        let raw_v: Vec<f64> = cluster.iter().map(|m| m.diff_pct).collect();
        let ink_v: Vec<f64> = cluster.iter().map(|m| m.ink_diff_pct).collect();
        let out1_v: Vec<f64> = cluster.iter().map(|m| m.diff_outside_1px_pct).collect();
        let out2_v: Vec<f64> = cluster.iter().map(|m| m.diff_outside_2px_pct).collect();
        let iou_v: Vec<f64> = cluster.iter().map(|m| m.ink_iou).collect();
        println!(
            "Cluster [{tier_name}] (n={}): {} | {} | {} | {} | {}",
            cluster.len(),
            summarize_metric("raw%", &raw_v),
            summarize_metric("ink_err%", &ink_v),
            summarize_metric("out1%", &out1_v),
            summarize_metric("out2%", &out2_v),
            summarize_metric("iou", &iou_v),
        );
    }

    let failed: Vec<&str> = results
        .iter()
        .filter(|r| !r.passed)
        .map(|r| r.id.as_str())
        .collect();
    assert!(
        failed.is_empty(),
        "Parity check failed for {} / {} items: {:?}",
        failed.len(),
        results.len(),
        failed
    );
}

#[test]
fn self_contained_non_system_goldens_pass_without_os_fonts() {
    let gdir = golden_dir();
    let manifest_raw =
        std::fs::read_to_string(gdir.join("manifest.json")).expect("read manifest.json");
    let manifest: Manifest = serde_json::from_str(&manifest_raw).expect("parse manifest.json");

    // FontStore::embedded_only() loads ZERO OS/Windows fonts!
    let mut renderer = CanvasRenderer::new(FontStore::embedded_only());
    let canvas_policy = TolerancePolicy::b1_canvas_derived();
    let prim_policy = TolerancePolicy::b1_canvas_primitives();
    let codes_policy = TolerancePolicy::b1_codes();
    let exact_policy = TolerancePolicy::exact();

    let mut checked = 0usize;
    for item in manifest.items.iter().filter(|i| !i.system_font_dependent) {
        let golden = Bitmap1Bit::load_png(&gdir.join(&item.png_file)).expect("load golden png");
        let candidate = if item.id == "a_calibration_no_qr" {
            render_b1_calibration_384(None).expect("cal no qr")
        } else if item.id == "a_calibration_50x30" {
            let modules = label_core::qr::generate_qr_modules(
                "B1 50x30 CAL",
                label_core::qr::QrEcLevel::M,
            )
            .expect("cal qr");
            render_b1_calibration_384(Some(&modules)).expect("cal qr")
        } else {
            let input_rel = item
                .input_canvas_json
                .as_ref()
                .expect("input_canvas_json missing");
            let json_str = std::fs::read_to_string(gdir.join(input_rel)).expect("read input json");
            let nodes = parse_canvas_json(&json_str).expect("parse canvas json");
            let cw = item.canvas_width.unwrap_or(400);
            let ch = item.canvas_height.unwrap_or(240);
            let dir = parse_dir(&item.print_direction);
            let vars = item.vars.clone().unwrap_or_default();
            renderer
                .render_canvas_nodes(&nodes, cw, ch, dir, &vars)
                .expect("render self-contained canvas")
        };

        let m = compare_bitmaps(&golden, &candidate).expect("compare");
        match item.id.as_str() {
            "a_calibration_no_qr" | "a_calibration_50x30" | "c_icon_png_caixa" | "e_b1_preparation" => {
                assert!(exact_policy.passes(&m), "self-contained {} failed exact", item.id);
            }
            "e_barcode_code128" => {
                assert!(codes_policy.passes(&m), "self-contained {} failed codes policy", item.id);
            }
            "c_icon_svg_food_coffee" | "c_icon_svg_org_box" | "e_shapes_geometry" => {
                assert!(prim_policy.passes(&m), "self-contained {} failed prim", item.id);
            }
            "e_qr_ecc_var_rot" => {
                verify_qr_structural_parity(&item.id, &golden, &candidate);
            }
            _ => {
                assert!(
                    canvas_policy.passes(&m),
                    "self-contained {} failed canvas policy",
                    item.id
                );
            }
        }
        checked += 1;
    }
    assert!(
        checked >= 8,
        "Expected >= 8 self-contained goldens, checked {checked}"
    );
    println!("Verified {checked} self-contained goldens with FontStore::embedded_only() (0 OS fonts).");
}

#[test]
fn b1_canvas_derived_rejects_broken_renders_and_layout_shifts() {
    let mut renderer = CanvasRenderer::default();
    let policy = TolerancePolicy::b1_canvas_derived();
    let dir = LabelPrintDirection::Top;
    let vars = BTreeMap::new();

    let mut make_text = |text: &str, x: f64, y: f64, font_size: f64, font_style: &str, font_family: &str| {
        let json = format!(
            r##"{{"version":1,"nodes":[{{"id":"t","type":"text","x":{x},"y":{y},"width":240,"rotation":0,"text":"{text}","fontSize":{font_size},"fontStyle":"{font_style}","fontFamily":"{font_family}","align":"left","fill":"#000000"}}]}}"##
        );
        let nodes = parse_canvas_json(&json).unwrap();
        renderer.render_canvas_nodes(&nodes, 400, 240, dir, &vars).unwrap()
    };

    let baseline = make_text("BATCH-B1", 40.0, 90.0, 28.0, "normal", "Arial");
    let wrong_glyph = make_text("BATCH-81", 40.0, 90.0, 28.0, "normal", "Arial");
    let wrong_weight = make_text("BATCH-B1", 40.0, 90.0, 28.0, "bold", "Arial");
    let wrong_font = make_text("BATCH-B1", 40.0, 90.0, 28.0, "normal", "Georgia");
    let wrong_size = make_text("BATCH-B1", 40.0, 90.0, 22.0, "normal", "Arial");
    let shifted_3x2 = make_text("BATCH-B1", 43.0, 92.0, 28.0, "normal", "Arial");
    let shifted_0x3 = make_text("BATCH-B1", 40.0, 93.0, 28.0, "normal", "Arial");

    for (name, bad) in [
        ("wrong_glyph", &wrong_glyph),
        ("wrong_weight", &wrong_weight),
        ("wrong_font", &wrong_font),
        ("wrong_size_28_to_22", &wrong_size),
        ("shifted_3x2", &shifted_3x2),
        ("shifted_0x3", &shifted_0x3),
    ] {
        let m = compare_bitmaps(&baseline, bad).unwrap();
        println!(
            "Negative [{:<20}] raw={:>5.2}% ink_err={:>6.2}% out1={:>5.2}% ({:>3}px) out2={:>5.2}% ({:>3}px) iou={:.3} | rejected={}",
            name,
            m.diff_pct,
            m.ink_diff_pct,
            m.diff_outside_1px_pct,
            m.diff_outside_1px_mask,
            m.diff_outside_2px_pct,
            m.diff_outside_2px_mask,
            m.ink_iou,
            !policy.passes(&m)
        );
        assert!(
            !policy.passes(&m),
            "Policy unexpectedly accepted negative case '{name}': out1={:.2}%, out2={:.2}%, ink_err={:.2}%, iou={:.3}",
            m.diff_outside_1px_pct,
            m.diff_outside_2px_pct,
            m.ink_diff_pct,
            m.ink_iou
        );
    }
}

#[test]
fn rqrr_rejects_corrupted_qr_payload() {
    let gdir = golden_dir();
    let golden = Bitmap1Bit::load_png(&gdir.join("c_qr_code.png")).expect("load c_qr_code");
    assert_eq!(
        decode_qr_in_box(&golden, 24, 40, 160, 160).unwrap(),
        "https://niimbot.example/b1?id=42"
    );

    // Paint a white stripe destroying the top-left finder pattern -> rqrr must fail to decode.
    let corrupted = mask_out_rects(&golden, &[(29, 45, 36, 36)]);
    assert!(
        decode_qr_in_box(&corrupted, 24, 40, 160, 160).is_err(),
        "Corrupted QR finder pattern must not decode cleanly"
    );
}
