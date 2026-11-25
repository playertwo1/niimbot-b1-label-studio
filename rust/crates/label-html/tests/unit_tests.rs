use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use image::{ImageEncoder, Rgba, RgbaImage};
use label_core::geometry::B1_MAX_PRINT_WIDTH;
use label_core::{FontStore, HtmlRenderer, LabelError, LabelPrintDirection};
use label_html::{
    escape_css_value, escape_html, in_flight_render_count, substitute_html_variables,
    substitute_html_variables_context_aware, substitute_html_variables_with_mode,
    validate_css_value, validate_html_profile, AssetAccessPolicy, BlitzHtmlRenderer, HtmlLimits,
    HtmlRenderOptions, HtmlWarningCode, HtmlWarningSeverity, VariableSubstitutionMode,
    MAX_CSS_BRACE_DEPTH, MAX_CSS_PAREN_DEPTH, MAX_HTML_BYTES, MAX_HTML_DEPTH, MAX_HTML_NODES,
    MAX_INLINE_SVG_BYTES,
};
use std::collections::BTreeMap;
use std::time::{Duration, Instant};

fn count_black_pixels(data: &[u8]) -> usize {
    data.iter().filter(|&&b| b < 128).count()
}

fn make_solid_black_png(width: u32, height: u32) -> Vec<u8> {
    let img = RgbaImage::from_pixel(width, height, Rgba([0, 0, 0, 255]));
    let mut png_bytes = Vec::new();
    let encoder = image::codecs::png::PngEncoder::new(&mut png_bytes);
    encoder
        .write_image(img.as_raw(), width, height, image::ColorType::Rgba8.into())
        .expect("encode test png");
    png_bytes
}

fn crc32_ieee(data: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for &b in data {
        crc ^= b as u32;
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320 & mask);
        }
    }
    !crc
}

/// Builds a tiny valid-structure PNG claiming huge dimensions (50_000 x 50_000) in IHDR.
fn make_forged_ihdr_png(width: u32, height: u32) -> Vec<u8> {
    let mut png = make_solid_black_png(1, 1);
    png[16..20].copy_from_slice(&width.to_be_bytes());
    png[20..24].copy_from_slice(&height.to_be_bytes());
    let crc = crc32_ieee(&png[12..29]);
    png[29..33].copy_from_slice(&crc.to_be_bytes());
    png
}

#[test]
fn variable_substitution_escapes_html_like_frontend() {
    assert_eq!(escape_html("A & B <tag> \"q\" 's'"), "A &amp; B &lt;tag&gt; &quot;q&quot; &#39;s&#39;");

    let mut vars = BTreeMap::new();
    vars.insert("title".to_string(), "<b>Café & Chá</b>".to_string());
    vars.insert("code".to_string(), "\"B1-01\"".to_string());

    let tpl = "<div>{{title}} - {{code}} - {{missing}}</div>";
    let substituted = substitute_html_variables(tpl, &vars);
    assert_eq!(
        substituted,
        "<div>&lt;b&gt;Café &amp; Chá&lt;/b&gt; - &quot;B1-01&quot; - {{missing}}</div>"
    );
}

#[test]
fn html_renderer_trait_produces_b1_384x240_1bit_bitmap() {
    let mut renderer = BlitzHtmlRenderer::new();
    let mut vars = BTreeMap::new();
    vars.insert("nome".to_string(), "Roteador <Core> & Lab".to_string());

    let html = r#"<!DOCTYPE html>
    <html><body style="margin:0;width:400px;height:240px;background:#fff;display:flex;align-items:center;padding:16px;font-family:Arial,sans-serif;">
      <div style="border:3px solid #000;padding:12px;font-size:22px;font-weight:bold;color:#000;">{{nome}}</div>
    </body></html>"#;

    let bmp = renderer
        .render_html_to_bitmap(html, 400, 240, LabelPrintDirection::Top, &vars)
        .expect("render trait");
    assert_eq!(bmp.width, B1_MAX_PRINT_WIDTH);
    assert_eq!(bmp.height, 240);
    assert_eq!(bmp.data.len(), (B1_MAX_PRINT_WIDTH * 240) as usize);
    assert!(bmp.data.iter().all(|&b| b == 0 || b == 255));
    assert!(count_black_pixels(&bmp.data) > 200);

    let bmp_left = renderer
        .render_html_to_bitmap(html, 240, 400, LabelPrintDirection::Left, &vars)
        .expect("render left");
    assert_eq!(bmp_left.width, 240);
    assert_eq!(bmp_left.height, B1_MAX_PRINT_WIDTH);
    assert!(count_black_pixels(&bmp_left.data) > 200);
}

#[test]
fn embedded_curated_fonts_and_base64_font_face_work_offline() {
    let mut renderer = BlitzHtmlRenderer::embedded_only();
    let vars = BTreeMap::new();

    let html_mono = r#"<!DOCTYPE html>
    <html><body style="margin:0;width:400px;height:240px;background:#fff;color:#000;padding:16px;font-family:'JetBrains Mono';font-size:28px;">
      SAMPLE 12345
    </body></html>"#;
    let html_pacifico = r#"<!DOCTYPE html>
    <html><body style="margin:0;width:400px;height:240px;background:#fff;color:#000;padding:16px;font-family:'Pacifico';font-size:28px;">
      SAMPLE 12345
    </body></html>"#;

    let r_mono = renderer
        .render_html_with_report(html_mono, 400, 240, LabelPrintDirection::Top, &vars)
        .expect("embedded mono");
    let r_pac = renderer
        .render_html_with_report(html_pacifico, 400, 240, LabelPrintDirection::Top, &vars)
        .expect("embedded pacifico");

    assert!(count_black_pixels(&r_mono.bitmap.data) > 100);
    assert!(count_black_pixels(&r_pac.bitmap.data) > 100);
    assert_ne!(
        r_mono.bitmap.data, r_pac.bitmap.data,
        "Embedded JetBrains Mono and Pacifico should render different glyphs"
    );

    // Extract an embedded TTF from FontStore and test @font-face data:font/ttf;base64,...
    let mut store = FontStore::embedded_only();
    let db = store.font_system_mut().db();
    let first_ttf = db
        .faces()
        .find(|f| f.index == 0)
        .and_then(|f| {
            let mut out = None;
            db.with_face_data(f.id, |bytes, _| out = Some(bytes.to_vec()));
            out
        })
        .expect("embedded ttf bytes");
    let font_b64 = BASE64.encode(first_ttf);

    let html_fontface = format!(
        r#"<!DOCTYPE html><html><head><style>
        @font-face {{ font-family: 'CustomDataFont'; src: url('data:font/ttf;base64,{font_b64}') format('truetype'); }}
        body {{ margin:0; width:400px; height:240px; background:#fff; color:#000; padding:16px; font-family:'CustomDataFont'; font-size:28px; }}
        </style></head><body>CUSTOM FONT OK</body></html>"#
    );
    let r_ff = renderer
        .render_html_with_report(&html_fontface, 400, 240, LabelPrintDirection::Top, &vars)
        .expect("data url font-face");
    assert!(r_ff.validation.is_within_supported_profile());
    assert!(count_black_pixels(&r_ff.bitmap.data) > 100);
}

#[test]
fn data_png_and_inline_svg_render_properly() {
    let png = make_solid_black_png(64, 64);
    let png_b64 = BASE64.encode(png);
    let html = format!(
        r##"<!DOCTYPE html>
        <html><body style="margin:0;width:400px;height:240px;background:#fff;display:flex;gap:16px;padding:16px;">
          <img src="data:image/png;base64,{png_b64}" width="64" height="64" />
          <svg width="64" height="64" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" fill="#000"/></svg>
        </body></html>"##
    );

    let mut renderer = BlitzHtmlRenderer::new();
    let report = renderer
        .render_html_with_report(&html, 400, 240, LabelPrintDirection::Top, &BTreeMap::new())
        .expect("png + svg");
    assert!(report.validation.is_within_supported_profile());
    assert!(report.blocked_urls.is_empty());
    let black = count_black_pixels(&report.bitmap.data);
    // 64*64 + 56*56 = 4096 + 3136 = 7232
    assert!(
        (6500..=7600).contains(&black),
        "Expected ~7232 black pixels from 64x64 PNG + 56x56 SVG rect, got {black}"
    );
}

#[test]
fn network_and_file_access_and_scripts_are_strictly_blocked_by_default() {
    let temp_dir = std::env::temp_dir().join("label_html_security_test");
    let _ = std::fs::create_dir_all(&temp_dir);
    let secret_png_path = temp_dir.join("secret.png");
    std::fs::write(&secret_png_path, make_solid_black_png(80, 80)).expect("write temp png");
    let file_url = label_html::path_to_file_url(&secret_png_path);

    let html = format!(
        r#"<!DOCTYPE html>
        <html>
        <head>
          <link rel="stylesheet" href="https://evil.invalid/style.css">
          <style>@font-face {{ font-family: 'Evil'; src: url('https://evil.invalid/font.ttf'); }}</style>
        </head>
        <body style="margin:0;width:400px;height:240px;background:#fff;">
          <img src="https://evil.invalid/tracker.png" width="40" height="40">
          <img src="{file_url}" width="80" height="80">
          <script>document.body.style.background = '#000'; document.write('INJECTED');</script>
        </body></html>"#
    );

    let mut renderer = BlitzHtmlRenderer::new();
    let report = renderer
        .render_html_with_report(&html, 400, 240, LabelPrintDirection::Top, &BTreeMap::new())
        .expect("should render safely without network or fs");

    assert!(report.validation.has_scripts);
    assert!(report.validation.has_external_resources);
    assert!(report
        .blocked_urls
        .iter()
        .any(|u| u.contains("https://evil.invalid/")));
    assert!(
        report.blocked_urls.iter().any(|u| u.starts_with("file://")),
        "StrictOffline must block arbitrary file:// URLs, got: {:?}",
        report.blocked_urls
    );
    // Since script did not execute and both images were blocked, canvas stays completely white.
    assert_eq!(count_black_pixels(&report.bitmap.data), 0);

    // SandboxedDir allows only files strictly inside sandbox root, and blocks traversal outside.
    let outside_path = std::env::temp_dir().join("label_html_outside_secret.png");
    std::fs::write(&outside_path, make_solid_black_png(80, 80)).expect("write outside png");
    let outside_url = label_html::path_to_file_url(&outside_path);

    let opts = HtmlRenderOptions {
        asset_policy: AssetAccessPolicy::SandboxedDir {
            root: temp_dir.clone(),
        },
        ..Default::default()
    };
    let html_sandbox = format!(
        r#"<!DOCTYPE html><html><body style="margin:0;padding:16px;width:400px;height:240px;background:#fff;">
          <img src="{file_url}" width="80" height="80">
          <img src="{outside_url}" width="80" height="80">
        </body></html>"#
    );
    let r_sandbox = renderer
        .render_html_with_options(
            &html_sandbox,
            400,
            240,
            LabelPrintDirection::Top,
            &BTreeMap::new(),
            &opts,
        )
        .expect("sandboxed render");
    assert!(
        r_sandbox
            .blocked_urls
            .iter()
            .any(|u| u.contains("outside_secret.png")),
        "SandboxedDir must block file outside root: {:?}",
        r_sandbox.blocked_urls
    );
    let sandbox_black = count_black_pixels(&r_sandbox.bitmap.data);
    assert!(
        (6000..=6600).contains(&sandbox_black),
        "Only inside 80x80 PNG (~6400px) should render, got {sandbox_black}"
    );

    let _ = std::fs::remove_file(secret_png_path);
    let _ = std::fs::remove_file(outside_path);
    let _ = std::fs::remove_dir(temp_dir);
}

#[test]
fn profile_validation_warns_non_blockingly_on_all_unsupported_constructs() {
    let clean_html = r#"<!DOCTYPE html>
    <html><head><style>
      .box { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; box-shadow: 2px 2px 0 #000; }
      .title::before { content: "• "; }
    </style></head><body>
      <div class="box"><div class="title">Table filter sticky :has text inside prose</div></div>
    </body></html>"#;
    let clean_report = validate_html_profile(clean_html);
    assert!(
        clean_report.is_within_supported_profile(),
        "Prose words must not cause false positives: {:?}",
        clean_report.warnings
    );
    assert!(clean_report.warnings.is_empty());

    let bad_html = r#"<!DOCTYPE html>
    <html>
    <head>
      <link rel="stylesheet" href="https://fonts.example.com/css2">
      <style>
        @import url('https://cdn.example.com/extra.css');
        @font-face { font-family: 'NetFont'; src: url('https://cdn.example.com/font.woff2'); }
        .card:has(.tag) { filter: invert(1); }
        .hdr { position: sticky; top: 0; writing-mode: vertical-rl; text-overflow: ellipsis; }
      </style>
    </head>
    <body>
      <table onclick="alert(1)"><tr><td>X</td></tr></table>
      <img src="https://cdn.example.com/logo.png">
      <a href="javascript:void(0)">x</a>
      <iframe src="https://cdn.example.com/frame"></iframe>
      <script>console.log(1)</script>
    </body></html>"#;

    let report = validate_html_profile(bad_html);
    assert!(!report.is_within_supported_profile());
    assert!(report.has_unsupported_features);
    assert!(report.has_scripts);
    assert!(report.has_external_resources);

    let codes: Vec<HtmlWarningCode> = report.warnings.iter().map(|w| w.code).collect();
    for expected in [
        HtmlWarningCode::TableElement,
        HtmlWarningCode::CssFilter,
        HtmlWarningCode::PositionSticky,
        HtmlWarningCode::SelectorHas,
        HtmlWarningCode::WritingMode,
        HtmlWarningCode::RemoteFontUrl,
        HtmlWarningCode::ScriptTag,
        HtmlWarningCode::ExternalResource,
        HtmlWarningCode::TextOverflowEllipsis,
        HtmlWarningCode::EmbeddedFrame,
    ] {
        assert!(
            codes.contains(&expected),
            "Missing expected warning {expected:?}; got {codes:?}"
        );
    }

    let script_w = report
        .warnings
        .iter()
        .find(|w| w.code == HtmlWarningCode::ScriptTag)
        .unwrap();
    assert_eq!(script_w.severity, HtmlWarningSeverity::SecurityBlocked);
    assert!(script_w.count >= 3); // <script>, onclick=, javascript:

    // Non-blocking: rendering still proceeds without error.
    let mut renderer = BlitzHtmlRenderer::new();
    let render_res = renderer.render_html_with_report(
        bad_html,
        400,
        240,
        LabelPrintDirection::Top,
        &BTreeMap::new(),
    );
    assert!(render_res.is_ok(), "Out-of-profile HTML must warn, not fail render");
}

#[test]
fn negative_dos_tests_reject_giant_html_recursive_css_and_huge_images_without_panic() {
    let mut renderer = BlitzHtmlRenderer::new();
    let vars = BTreeMap::new();

    // 1. Giant HTML > MAX_HTML_BYTES
    let giant_html = format!("<div>{}</div>", "A".repeat(MAX_HTML_BYTES + 128));
    let err = renderer
        .render_html_with_report(&giant_html, 400, 240, LabelPrintDirection::Top, &vars)
        .expect_err("giant html must be rejected");
    assert!(matches!(err, LabelError::LimitExceeded(_)));

    // 2. DOM node bomb > MAX_HTML_NODES
    let many_divs = "<span>x</span>".repeat(MAX_HTML_NODES + 50);
    let node_bomb = format!("<!DOCTYPE html><html><body>{many_divs}</body></html>");
    let err = renderer
        .render_html_with_report(&node_bomb, 400, 240, LabelPrintDirection::Top, &vars)
        .expect_err("dom node bomb must be rejected");
    assert!(matches!(err, LabelError::LimitExceeded(_)));

    // 3. Deep DOM nesting > MAX_HTML_DEPTH
    let depth = MAX_HTML_DEPTH + 16;
    let deep_html = format!("{}{}", "<div>".repeat(depth), "</div>".repeat(depth));
    let err = renderer
        .render_html_with_report(&deep_html, 400, 240, LabelPrintDirection::Top, &vars)
        .expect_err("deep dom must be rejected");
    assert!(matches!(err, LabelError::LimitExceeded(_)));

    // 4. Recursive CSS calc(...) bomb > MAX_CSS_PAREN_DEPTH
    let paren_depth = MAX_CSS_PAREN_DEPTH + 10;
    let rec_calc = format!(
        "{}1px{}",
        "calc(".repeat(paren_depth),
        ")".repeat(paren_depth)
    );
    let rec_css_html = format!("<style>.x {{ width: {rec_calc}; }}</style><div>hi</div>");
    let err = renderer
        .render_html_with_report(&rec_css_html, 400, 240, LabelPrintDirection::Top, &vars)
        .expect_err("recursive CSS calc must be rejected");
    assert!(matches!(err, LabelError::LimitExceeded(_)));

    // 5. Recursive CSS brace nesting > MAX_CSS_BRACE_DEPTH
    let b_depth = MAX_CSS_BRACE_DEPTH + 6;
    let brace_bomb = format!(
        "<style>{}a{{color:#000}}{}</style><a>hi</a>",
        "@media all {".repeat(b_depth),
        "}".repeat(b_depth)
    );
    let err = renderer
        .render_html_with_report(&brace_bomb, 400, 240, LabelPrintDirection::Top, &vars)
        .expect_err("deeply nested CSS braces must be rejected");
    assert!(matches!(err, LabelError::LimitExceeded(_)));

    // 6. Oversized inline SVG > MAX_INLINE_SVG_BYTES
    let big_svg = format!(
        "<svg width=\"10\" height=\"10\"><!-- {} --></svg>",
        "x".repeat(MAX_INLINE_SVG_BYTES + 128)
    );
    let err = renderer
        .render_html_with_report(&big_svg, 400, 240, LabelPrintDirection::Top, &vars)
        .expect_err("oversized svg must be rejected");
    assert!(matches!(err, LabelError::LimitExceeded(_)));

    // 7. Forged huge raster dimensions (50_000 x 50_000 PNG header, <100 bytes encoded)
    let forged_b64 = BASE64.encode(make_forged_ihdr_png(50_000, 50_000));
    let img_bomb = format!(
        r#"<html><body style="margin:0;width:400px;height:240px;"><img src="data:image/png;base64,{forged_b64}" width="100" height="100"></body></html>"#
    );
    let t0 = Instant::now();
    let err = renderer
        .render_html_with_report(&img_bomb, 400, 240, LabelPrintDirection::Top, &vars)
        .expect_err("huge PNG dimension header must be rejected before decode");
    assert!(matches!(err, LabelError::LimitExceeded(_)));
    assert!(
        t0.elapsed() < Duration::from_secs(2),
        "Image bomb check should fail fast without allocating pixels"
    );

    // 7b. Same forged PNG inside CSS background-image url(...) must be rejected by StrictOfflineNetProvider
    let css_img_bomb = format!(
        r#"<html><body style="margin:0;width:400px;height:240px;background-image:url('data:image/png;base64,{forged_b64}');"></body></html>"#
    );
    let err = renderer
        .render_html_with_report(&css_img_bomb, 400, 240, LabelPrintDirection::Top, &vars)
        .expect_err("CSS background-image huge PNG header must be rejected by NetProvider");
    assert!(matches!(err, LabelError::LimitExceeded(_)));

    // 8. Render timeout budget is strictly enforced
    let tiny_timeout_opts = HtmlRenderOptions {
        limits: HtmlLimits {
            render_timeout: Duration::from_nanos(1),
            ..Default::default()
        },
        ..Default::default()
    };
    let err = renderer
        .render_html_with_options(
            "<html><body><div>hello</div></body></html>",
            400,
            240,
            LabelPrintDirection::Top,
            &vars,
            &tiny_timeout_opts,
        )
        .expect_err("1ns timeout must reject with LimitExceeded");
    assert!(matches!(err, LabelError::LimitExceeded(_)));

    // 9. Malformed HTML never panics
    let malformed = "<<<div style=\"color::red;;;\"><b>unclosed<img src=\"data:invalid\">";
    let _ = renderer.render_html_with_report(malformed, 400, 240, LabelPrintDirection::Top, &vars);

    // 10. Experimental table->grid preprocessor MUST be OFF by default
    let defaults = HtmlRenderOptions::default();
    assert!(!defaults.experimental_table_grid_preprocess);
    assert_eq!(defaults.asset_policy, AssetAccessPolicy::StrictOffline);
    assert_eq!(defaults.limits, HtmlLimits::default());
    assert_eq!(
        defaults.variable_mode,
        VariableSubstitutionMode::ContextAwareCss
    );
}

#[test]
fn h1_css_context_variable_escaping_blocks_style_injection_and_preserves_valid_values() {
    // Safe values pass through escape_css_value and validate_css_value unchanged.
    assert_eq!(escape_css_value("#000"), "#000");
    assert_eq!(escape_css_value("1px solid #000"), "1px solid #000");
    assert_eq!(escape_css_value("18px"), "18px");
    assert_eq!(escape_css_value("100%"), "100%");
    validate_css_value("#000").expect("valid color");
    validate_css_value("1px solid #000").expect("valid border");

    // CSS-injection payload is rejected by validate_css_value and escaped by escape_css_value.
    let payload = "#fff;position:absolute;inset:0;width:400px;height:240px;background:#000";
    assert!(validate_css_value(payload).is_err());
    let escaped_css = escape_css_value(payload);
    assert!(!escaped_css.contains(';'));
    assert!(!escaped_css.contains(':'));

    let mut vars = BTreeMap::new();
    vars.insert("cor".to_string(), payload.to_string());
    vars.insert("txt".to_string(), "<b>Safe & Label</b>".to_string());

    let html = r#"<!DOCTYPE html>
    <html><head><style>.box { color: {{cor}}; }</style></head>
    <body style="margin:0;width:400px;height:240px;background:#fff;">
      <div style="color: {{cor}}; font-size: 16px;">{{txt}}</div>
    </body></html>"#;

    // ContextAwareCss escapes HTML in text and CSS in both <style> and style="...".
    let safe_out = substitute_html_variables_context_aware(html, &vars);
    assert!(safe_out.contains("&lt;b&gt;Safe &amp; Label&lt;/b&gt;"));
    assert!(!safe_out.contains("position:absolute"));
    assert!(!safe_out.contains("background:#000"));

    // Visual regression proof:
    // - In HtmlOnly mode, the injected `position:absolute;inset:0;background:#000` paints the
    //   entire 384x240 label black (92_160 black pixels).
    // - In default ContextAwareCss mode, the injection is neutralized and the background stays white!
    let mut renderer = BlitzHtmlRenderer::new();
    let html_only_opts = HtmlRenderOptions {
        variable_mode: VariableSubstitutionMode::HtmlOnly,
        ..Default::default()
    };
    let injected_report = renderer
        .render_html_with_options(
            html,
            400,
            240,
            LabelPrintDirection::Top,
            &vars,
            &html_only_opts,
        )
        .expect("html-only render");
    let injected_black = count_black_pixels(&injected_report.bitmap.data);
    assert!(
        injected_black > 85_000,
        "Unescaped CSS injection in HtmlOnly mode paints almost the whole label black (got {injected_black} px)"
    );

    let safe_report = renderer
        .render_html_with_report(html, 400, 240, LabelPrintDirection::Top, &vars)
        .expect("default ContextAwareCss render");
    let safe_black = count_black_pixels(&safe_report.bitmap.data);
    assert!(
        safe_black < 5_000,
        "ContextAwareCss must neutralize CSS injection so the label is NOT painted black (got {safe_black} black px)"
    );

    // StrictCssValidation rejects CSS injection payloads with an explicit error.
    let strict_opts = HtmlRenderOptions {
        variable_mode: VariableSubstitutionMode::StrictCssValidation,
        ..Default::default()
    };
    let err = renderer
        .render_html_with_options(
            html,
            400,
            240,
            LabelPrintDirection::Top,
            &vars,
            &strict_opts,
        )
        .expect_err("StrictCssValidation must reject CSS injection payload");
    assert!(matches!(err, LabelError::Render(_)));
    assert!(substitute_html_variables_with_mode(
        "<div style='color: {{cor}}'>{{txt}}</div>",
        &BTreeMap::from([
            ("cor".to_string(), "#000".to_string()),
            ("txt".to_string(), "OK".to_string()),
        ]),
        VariableSubstitutionMode::StrictCssValidation,
    )
    .is_ok());

    // Legitimate CSS values inside style="..." still render properly in ContextAwareCss mode.
    let legit_vars = BTreeMap::from([
        ("bg".to_string(), "#000".to_string()),
        ("w".to_string(), "80".to_string()),
    ]);
    let legit_html = r#"<!DOCTYPE html>
    <html><body style="margin:0;width:400px;height:240px;background:#fff;padding:16px;">
      <div style="width:{{w}}px;height:80px;background:{{bg}};"></div>
    </body></html>"#;
    let legit_report = renderer
        .render_html_with_report(legit_html, 400, 240, LabelPrintDirection::Top, &legit_vars)
        .expect("legit css vars render");
    let legit_black = count_black_pixels(&legit_report.bitmap.data);
    assert!(
        (6000..=6600).contains(&legit_black),
        "Legitimate CSS variables (80x80 black box = 6400px) must render cleanly, got {legit_black}"
    );
}

#[test]
fn h2_concurrent_renders_never_exceed_one_in_flight_and_drain_cleanly() {
    let mut handles = Vec::new();
    for i in 0..4 {
        handles.push(std::thread::spawn(move || {
            let mut renderer = BlitzHtmlRenderer::embedded_only();
            let vars = BTreeMap::from([("n".to_string(), format!("Item {i}"))]);
            let html = r#"<!DOCTYPE html>
            <html><body style="margin:0;width:400px;height:240px;background:#fff;color:#000;padding:16px;">
              <div>{{n}}</div>
            </body></html>"#;
            let report = renderer
                .render_html_with_report(html, 400, 240, LabelPrintDirection::Top, &vars)
                .expect("concurrent render serialized by gate");
            assert!(in_flight_render_count() <= 1);
            assert!(count_black_pixels(&report.bitmap.data) > 50);
        }));
    }
    for h in handles {
        h.join().expect("thread join");
    }
    assert!(in_flight_render_count() <= 1);
}
