use label_core::geometry::Bitmap1Bit;
use label_core::parity::{compare_bitmaps, ParityMetrics, TolerancePolicy};
use label_core::LabelPrintDirection;
use label_html::{
    path_to_file_url, AssetAccessPolicy, BlitzHtmlRenderer, HtmlRenderOptions, HtmlWarningCode,
};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

fn spike_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("..")
        .join("rust-spike")
}

fn load_golden_bitmap(png_path: &Path) -> Bitmap1Bit {
    Bitmap1Bit::load_png(png_path)
        .unwrap_or_else(|e| panic!("Failed to load golden PNG {}: {e}", png_path.display()))
}

fn eval_html(
    renderer: &mut BlitzHtmlRenderer,
    html_path: &Path,
    golden_png: &Path,
    sandbox_root: Option<&Path>,
    experimental_table_grid: bool,
) -> (ParityMetrics, Vec<HtmlWarningCode>, Vec<String>) {
    let html = std::fs::read_to_string(html_path)
        .unwrap_or_else(|e| panic!("Failed to read {}: {e}", html_path.display()));
    let mut opts = HtmlRenderOptions {
        experimental_table_grid_preprocess: experimental_table_grid,
        ..Default::default()
    };
    if let Some(root) = sandbox_root {
        opts.asset_policy = AssetAccessPolicy::SandboxedDir {
            root: root.to_path_buf(),
        };
        opts.base_url = Some(path_to_file_url(html_path));
    }

    let report = renderer
        .render_html_with_options(
            &html,
            400,
            240,
            LabelPrintDirection::Top,
            &BTreeMap::new(),
            &opts,
        )
        .unwrap_or_else(|e| panic!("Render failed for {}: {e}", html_path.display()));

    let golden = load_golden_bitmap(golden_png);
    let metrics = compare_bitmaps(&golden, &report.bitmap).expect("compare bitmaps");
    let warning_codes = report
        .validation
        .warnings
        .iter()
        .map(|w| w.code)
        .collect();
    (metrics, warning_codes, report.blocked_urls)
}

#[test]
fn parity_app_default_templates_2_of_2_pass() {
    let root = spike_root();
    let policy = TolerancePolicy::b1_html_derived();
    let mut renderer = BlitzHtmlRenderer::new();

    for name in ["d_html_default_50x30", "d_html_default_fallback"] {
        let html_path = root.join(format!("golden/inputs/{name}.html"));
        let golden_png = root.join(format!("html-corpus/golden-existing/{name}.png"));
        let (m, warnings, blocked) = eval_html(&mut renderer, &html_path, &golden_png, None, false);
        assert!(warnings.is_empty(), "{name} should have no warnings: {warnings:?}");
        assert!(blocked.is_empty(), "{name} should have no blocked URLs");
        eprintln!(
            "[APP] {name}: pass={} raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
            policy.passes(&m),
            m.diff_pct,
            m.ink_diff_pct,
            m.diff_outside_1px_pct,
            m.diff_outside_2px_pct,
            m.ink_iou
        );
        assert!(
            policy.passes(&m),
            "{name} failed b1_html_derived: raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
            m.diff_pct, m.ink_diff_pct, m.diff_outside_1px_pct, m.diff_outside_2px_pct, m.ink_iou
        );
    }
}

#[test]
fn parity_public_corpus_12_of_12_native_and_15_of_16_experimental() {
    let root = spike_root();
    let corpus_dir = root.join("html-corpus");
    let assets_dir = corpus_dir.join("assets");
    let policy = TolerancePolicy::b1_html_derived();
    let mut renderer = BlitzHtmlRenderer::new();

    let tabular_ids = [
        "01_thermal_receipt",
        "02_rent_grid_receipt",
        "03_medical_copay_receipt",
        "04_taxi_receipt",
    ];
    let non_tabular_ids = [
        "05_recibo_es",
        "06_cash_receipt_simple",
        "07_bill_vertical_png",
        "08_lot_label_abs_svg",
        "09_mcm_qr_png_label",
        "10_id_card_badge",
        "11_product_card_rotate",
        "12_product_detail_radius",
        "13_pricing_grid_cards",
        "14_coupon_stitches",
        "15_fancy_coupon_gradient",
        "16_business_card_fontface",
    ];

    // 1. Default native mode: 12/12 non-tabular PASS; 0/4 tabular PASS (expected table limitation)
    for id in non_tabular_ids {
        let html_path = corpus_dir.join(format!("{id}.html"));
        let golden_png = corpus_dir.join(format!("golden/{id}.png"));
        let sandbox = if id == "16_business_card_fontface" {
            Some(assets_dir.as_path())
        } else {
            None
        };
        let (m, warnings, _) = eval_html(&mut renderer, &html_path, &golden_png, sandbox, false);
        eprintln!(
            "[CORPUS-NATIVE] {id}: pass={} raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
            policy.passes(&m),
            m.diff_pct,
            m.ink_diff_pct,
            m.diff_outside_1px_pct,
            m.diff_outside_2px_pct,
            m.ink_iou
        );
        assert!(
            !warnings.contains(&HtmlWarningCode::TableElement),
            "{id} should not warn on <table>"
        );
        assert!(
            policy.passes(&m),
            "Non-tabular corpus model {id} failed native b1_html_derived: raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
            m.diff_pct, m.ink_diff_pct, m.diff_outside_1px_pct, m.diff_outside_2px_pct, m.ink_iou
        );
    }

    for id in tabular_ids {
        let html_path = corpus_dir.join(format!("{id}.html"));
        let golden_png = corpus_dir.join(format!("golden/{id}.png"));
        let (m, warnings, _) = eval_html(&mut renderer, &html_path, &golden_png, None, false);
        assert!(
            warnings.contains(&HtmlWarningCode::TableElement),
            "{id} must emit TableElement warning"
        );
        assert!(
            !policy.passes(&m),
            "Tabular model {id} unexpectedly passed natively without table support"
        );
    }

    // 2. Opt-in experimental preprocessor mode: 15/16 PASS (only 03_medical_copay_receipt fails)
    let mut exp_pass = 0usize;
    for id in tabular_ids.iter().chain(non_tabular_ids.iter()) {
        let html_path = corpus_dir.join(format!("{id}.html"));
        let golden_png = corpus_dir.join(format!("golden/{id}.png"));
        let sandbox = if *id == "16_business_card_fontface" {
            Some(assets_dir.as_path())
        } else {
            None
        };
        let (m, _, _) = eval_html(&mut renderer, &html_path, &golden_png, sandbox, true);
        let passed = policy.passes(&m);
        if passed {
            exp_pass += 1;
        }
        eprintln!(
            "[CORPUS-EXP] {id}: pass={passed} raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
            m.diff_pct, m.ink_diff_pct, m.diff_outside_1px_pct, m.diff_outside_2px_pct, m.ink_iou
        );
    }
    assert_eq!(
        exp_pass, 15,
        "Expected 15/16 with opt-in experimental table->grid preprocessor, got {exp_pass}/16"
    );
}

#[test]
fn parity_unseen_validation_tables_0_of_10_pass_confirming_opt_in_unreliability() {
    let root = spike_root();
    let val_dir = root.join("html-validation");
    let policy = TolerancePolicy::b1_html_derived();
    let mut renderer = BlitzHtmlRenderer::new();

    let unseen_ids = [
        "v01_colspan_invoice",
        "v02_rowspan_categories",
        "v03_colgroup_fixed_pct",
        "v04_long_wrapping_text",
        "v05_collapse_zebra_grid",
        "v06_separate_spacing_cards",
        "v07_nutrition_50x30_label",
        "v08_nested_table",
        "v09_tfoot_dashed_empty",
        "v10_headerless_kv_ptbr",
    ];

    let mut native_pass = 0usize;
    let mut exp_pass = 0usize;

    for id in unseen_ids {
        let html_path = val_dir.join(format!("{id}.html"));
        let golden_png = val_dir.join(format!("golden/{id}.png"));

        let (mn, warnings, _) = eval_html(&mut renderer, &html_path, &golden_png, None, false);
        assert!(
            warnings.contains(&HtmlWarningCode::TableElement),
            "{id} must emit TableElement warning"
        );
        if policy.passes(&mn) {
            native_pass += 1;
        }

        let (me, _, _) = eval_html(&mut renderer, &html_path, &golden_png, None, true);
        if policy.passes(&me) {
            exp_pass += 1;
        }
        eprintln!(
            "[VAL-EXP] {id}: pass={} raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
            policy.passes(&me),
            me.diff_pct,
            me.ink_diff_pct,
            me.diff_outside_1px_pct,
            me.diff_outside_2px_pct,
            me.ink_iou
        );
    }

    assert_eq!(native_pass, 0, "Expected 0/10 native pass on unseen tables");
    assert_eq!(
        exp_pass, 0,
        "Expected 0/10 experimental preprocessor pass on unseen blind tables"
    );
}

#[test]
fn parity_css_probes_match_r0d_supported_and_warned_profile() {
    let root = spike_root();
    let probes_dir = root.join("html-css-probes");
    let policy = TolerancePolicy::b1_html_derived();
    let mut renderer = BlitzHtmlRenderer::new();

    for supported in [
        "p01_remote_font_blocked",
        "p02_text_shadow",
        "p05_selectors_lvl3",
        "p06_pseudo_before_after",
        "p08_calc_and_var",
        "p09_box_shadow",
        "p10_inline_flex_wrap",
    ] {
        let html_path = probes_dir.join(format!("{supported}.html"));
        let golden_png = probes_dir.join(format!("golden/{supported}.png"));
        let (m, warnings, blocked) = eval_html(&mut renderer, &html_path, &golden_png, None, false);
        if supported == "p01_remote_font_blocked" {
            assert!(warnings.contains(&HtmlWarningCode::RemoteFontUrl));
            assert!(!blocked.is_empty());
        }
        eprintln!(
            "[PROBE-OK] {supported}: pass={} raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
            policy.passes(&m),
            m.diff_pct,
            m.ink_diff_pct,
            m.diff_outside_1px_pct,
            m.diff_outside_2px_pct,
            m.ink_iou
        );
        assert!(
            policy.passes(&m),
            "Supported probe {supported} failed: raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
            m.diff_pct, m.ink_diff_pct, m.diff_outside_1px_pct, m.diff_outside_2px_pct, m.ink_iou
        );
    }

    let expected_unsupported = [
        ("p03_css_filter", HtmlWarningCode::CssFilter),
        ("p04_position_sticky", HtmlWarningCode::PositionSticky),
        ("p07_selector_has", HtmlWarningCode::SelectorHas),
        ("p12_writing_mode_zindex", HtmlWarningCode::WritingMode),
    ];
    for (probe, expected_warn) in expected_unsupported {
        let html_path = probes_dir.join(format!("{probe}.html"));
        let golden_png = probes_dir.join(format!("golden/{probe}.png"));
        let (m, warnings, _) = eval_html(&mut renderer, &html_path, &golden_png, None, false);
        eprintln!(
            "[PROBE-FAIL] {probe}: pass={} raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3} warn={warnings:?}",
            policy.passes(&m),
            m.diff_pct,
            m.ink_diff_pct,
            m.diff_outside_1px_pct,
            m.diff_outside_2px_pct,
            m.ink_iou
        );
        assert!(
            warnings.contains(&expected_warn),
            "Probe {probe} must emit {expected_warn:?}, got {warnings:?}"
        );
        assert!(
            !policy.passes(&m),
            "Out-of-profile probe {probe} unexpectedly passed b1_html_derived"
        );
    }

    // p11_ellipsis_nowrap: partial support (clips cleanly, drops '...' glyph) -> emits Info warning
    let p11_html = probes_dir.join("p11_ellipsis_nowrap.html");
    let p11_golden = probes_dir.join("golden/p11_ellipsis_nowrap.png");
    let (m11, w11, _) = eval_html(&mut renderer, &p11_html, &p11_golden, None, false);
    assert!(w11.contains(&HtmlWarningCode::TextOverflowEllipsis));
    eprintln!(
        "[PROBE-PARTIAL] p11_ellipsis_nowrap: pass={} raw={:.2}% ink_err={:.2}% out1={:.2}% out2={:.2}% iou={:.3}",
        policy.passes(&m11),
        m11.diff_pct,
        m11.ink_diff_pct,
        m11.diff_outside_1px_pct,
        m11.diff_outside_2px_pct,
        m11.ink_iou
    );
}
