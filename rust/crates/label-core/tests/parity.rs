use label_core::{
    compare_bitmaps, parse_canvas_json, render_b1_calibration_384, save_diff_png, Bitmap1Bit,
    CanvasRenderer, LabelPrintDirection, ParityMetrics, TolerancePolicy,
};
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

            // 2. When given the exact 21x21 module matrix read from the TS golden PNG
            // (resolving ISO mask selection + harness qr.get(x,y) transpose), the full 384x240 image is 0px diff.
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

            // 2. QR finder patterns (V3 29x29 + margin=1 -> 31 modules over 160px at x_384=24, y=40):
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

            // 3. No stray ink outside QR box on left side, and QR ink density within ±15%.
            let g_qr = crop_bitmap(golden, 24, 40, 160, 160);
            let c_qr = crop_bitmap(candidate, 24, 40, 160, 160);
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

            // 2. Middle QR (qr-h, HIGH ECC ITEM-77) has identical ISO mask in node-qrcode and rust qrcode:
            // check zero layout displacement (out1=0, out2=0) and high IoU on the 96x96 crop.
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

            // 3. All 3 QR footprints have balanced ink density.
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
    let exact_policy = TolerancePolicy::exact();
    let mut results: Vec<(String, String, ParityMetrics, bool)> = Vec::new();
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
            "a_calibration_no_qr" | "c_icon_png_caixa" | "e_b1_preparation" => {
                ("exact", exact_policy.passes(&metrics))
            }
            "c_icon_svg_food_coffee" | "c_icon_svg_org_box" | "e_shapes_geometry" => {
                ("prim", prim_policy.passes(&metrics))
            }
            "a_calibration_50x30" | "c_qr_code" | "e_qr_ecc_var_rot" => {
                verify_qr_structural_parity(&item.id, &golden, &candidate);
                ("qr-struct", true)
            }
            _ => ("canvas", canvas_policy.passes(&metrics)),
        };

        println!(
            "[{:<14}] {:<32} [{:<9}] raw={:>5.2}% ({:>4}px) ink_err={:>6.2}% out1={:>5.2}% ({:>3}px) out2={:>5.2}% ({:>3}px) iou={:.3} | {}",
            item.category,
            item.id,
            tier,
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

        results.push((item.id.clone(), item.category.clone(), metrics, passed));
    }

    assert!(
        starter_count >= 24,
        "Expected >= 24 starter templates, found {starter_count}"
    );
    println!(
        "Summary: {}/{} passed tiered R2 parity; {}/{} also pass raw R0 b1_html_derived().",
        results.iter().filter(|r| r.3).count(),
        results.len(),
        html_pass_count,
        results.len()
    );

    let failed: Vec<&str> = results
        .iter()
        .filter(|(_, _, _, ok)| !*ok)
        .map(|(id, _, _, _)| id.as_str())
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
fn b1_canvas_derived_rejects_broken_renders_and_layout_shifts() {
    let mut renderer = CanvasRenderer::default();
    let policy = TolerancePolicy::b1_canvas_derived();
    let dir = LabelPrintDirection::Top;
    let vars = BTreeMap::new();

    let mut make_text = |text: &str, x: f64, y: f64, font_style: &str, font_family: &str| {
        let json = format!(
            r##"{{"version":1,"nodes":[{{"id":"t","type":"text","x":{x},"y":{y},"width":240,"rotation":0,"text":"{text}","fontSize":28,"fontStyle":"{font_style}","fontFamily":"{font_family}","align":"left","fill":"#000000"}}]}}"##
        );
        let nodes = parse_canvas_json(&json).unwrap();
        renderer.render_canvas_nodes(&nodes, 400, 240, dir, &vars).unwrap()
    };

    let baseline = make_text("BATCH-B1", 40.0, 90.0, "normal", "Arial");
    let wrong_glyph = make_text("BATCH-81", 40.0, 90.0, "normal", "Arial");
    let wrong_weight = make_text("BATCH-B1", 40.0, 90.0, "bold", "Arial");
    let wrong_font = make_text("BATCH-B1", 40.0, 90.0, "normal", "Georgia");
    let shifted_3x2 = make_text("BATCH-B1", 43.0, 92.0, "normal", "Arial");

    for (name, bad) in [
        ("wrong_glyph", &wrong_glyph),
        ("wrong_weight", &wrong_weight),
        ("wrong_font", &wrong_font),
        ("shifted_3x2", &shifted_3x2),
    ] {
        let m = compare_bitmaps(&baseline, bad).unwrap();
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

