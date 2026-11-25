//! Strict SVG import: parity with frontend/tests/svg-icon.test.mjs and icon-b1.test.mjs properties, plus negative tests.

use label_assets::icons::curated_icons;
use label_assets::svg_import::{import_svg_icon, SvgImportOptions};
use label_core::Bitmap1Bit;

const W: usize = 400;

fn import(svg: &str) -> label_assets::svg_import::ImportedSvgIcon {
    import_svg_icon(svg, SvgImportOptions::default()).unwrap_or_else(|e| panic!("{e}"))
}

fn err(svg: &str) -> String {
    import_svg_icon(svg, SvgImportOptions::default())
        .expect_err("deveria rejeitar")
        .to_string()
}

/// (min_x, min_y, max_x, max_y) of black pixels.
fn ink_box(b: &Bitmap1Bit) -> Option<(usize, usize, usize, usize)> {
    let mut r: Option<(usize, usize, usize, usize)> = None;
    for (i, &p) in b.data.iter().enumerate() {
        if p == 0 {
            let (x, y) = (i % W, i / W);
            r = Some(match r {
                None => (x, y, x, y),
                Some((a, b2, c, d)) => (a.min(x), b2.min(y), c.max(x), d.max(y)),
            });
        }
    }
    r
}

#[test]
fn valid_icons_give_a_400x240_thresholded_bitmap_centered_in_the_safe_box() {
    let disc = import(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500"><circle cx="250" cy="250" r="200" fill="#000"/></svg>"##,
    );
    assert_eq!((disc.bitmap.width, disc.bitmap.height), (400, 240));
    assert!(
        disc.bitmap.data.iter().all(|&p| p == 0 || p == 255),
        "só 0/255, sem dither"
    );
    assert_eq!((disc.source_width, disc.source_height), (500, 500));
    let (x0, y0, x1, y1) = ink_box(&disc.bitmap).unwrap();
    // Margins: ink stays in columns 24..=375 and rows 16..=223; 8 px side columns stay white.
    assert!(
        x0 >= 24 && x1 <= 375 && y0 >= 16 && y1 <= 223,
        "{x0} {y0} {x1} {y1}"
    );
    // Round (1:1 preserved) and centred.
    let (w, h) = (x1 - x0 + 1, y1 - y0 + 1);
    assert!(w.abs_diff(h) <= 1, "{w}x{h}");
    assert!((x0 + x1).abs_diff(399) <= 2 && (y0 + y1).abs_diff(239) <= 2);
    assert_eq!(disc.icon_width, disc.icon_height);

    // 2:1 rectangle keeps its proportion.
    let rect = import(
        r##"<svg viewBox="0 0 200 100"><rect x="0" y="0" width="200" height="100" fill="black"/></svg>"##,
    );
    let (x0, y0, x1, y1) = ink_box(&rect.bitmap).unwrap();
    assert_eq!((x1 - x0 + 1, y1 - y0 + 1), (352, 176));
    assert!(rect.warnings.is_empty(), "{:?}", rect.warnings);

    // Complex grouping/transform is accepted.
    let cx = import(
        r##"<svg viewBox="0 0 64 64"><g transform="rotate(45 32 32)"><path d="M10 10 L50 10 L50 50 L10 50 Z" fill="#000"/><line x1="0" y1="0" x2="64" y2="64" stroke="#000" stroke-width="4"/></g></svg>"##,
    );
    assert!(ink_box(&cx.bitmap).is_some());
}

#[test]
fn threshold_is_clean_and_thickening_grows_the_ink() {
    let svg = r##"<svg viewBox="0 0 100 100"><rect x="40" y="0" width="20" height="100" fill="#000"/></svg>"##;
    let base = import(svg);
    let thick = import_svg_icon(
        svg,
        SvgImportOptions {
            threshold: 128,
            thickening: 2,
        },
    )
    .unwrap();
    let ink = |b: &Bitmap1Bit| b.data.iter().filter(|&&p| p == 0).count();
    assert!(ink(&thick.bitmap) > ink(&base.bitmap));
    // Grey 127 is black at the default threshold 128; grey 129 is white (as icon-b1.test.mjs).
    let g = |v: u8| {
        import(&format!(
            r##"<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="rgb({v},{v},{v})"/></svg>"##
        ))
    };
    assert!(ink_box(&g(127).bitmap).is_some());
    assert!(ink_box(&g(129).bitmap).is_none());
    // A custom threshold moves the cut without dithering.
    let hi = import_svg_icon(r##"<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="rgb(200,200,200)"/></svg>"##, SvgImportOptions { threshold: 220, thickening: 0 }).unwrap();
    assert!(ink_box(&hi.bitmap).is_some());
    assert!(import_svg_icon(
        svg,
        SvgImportOptions {
            threshold: 128,
            thickening: 3
        }
    )
    .is_err());
}

#[test]
fn warns_about_empty_and_thin_artwork() {
    let empty =
        import(r##"<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="white"/></svg>"##);
    assert!(empty
        .warnings
        .iter()
        .any(|w| w.contains("sem nenhuma área preta")));
    let hairline = import(
        r##"<svg viewBox="0 0 400 240"><path d="M0 0 L400 240 M0 240 L400 0" stroke="#000" stroke-width="0.8"/></svg>"##,
    );
    assert!(
        hairline.warnings.iter().any(|w| w.contains("Traços finos")),
        "{:?}",
        hairline.warnings
    );
}

#[test]
fn all_307_curated_icons_import_with_ink_inside_the_margins() {
    for i in curated_icons() {
        let r = import_svg_icon(&i.svg, SvgImportOptions::default())
            .unwrap_or_else(|e| panic!("{}: {e}", i.id));
        let (x0, y0, x1, y1) = ink_box(&r.bitmap).unwrap_or_else(|| panic!("{} sem tinta", i.id));
        assert!(x0 >= 24 && x1 <= 375 && y0 >= 16 && y1 <= 223, "{}", i.id);
    }
}

#[test]
fn rejects_malicious_or_unsupported_svg() {
    let cases: &[(&str, &str, &str)] = &[
        ("script tag", r#"<svg viewBox="0 0 10 10"><circle r="4"/><script>alert(1)</script></svg>"#, "script"),
        ("onload", r#"<svg viewBox="0 0 10 10" onload="x()"><circle r="4"/></svg>"#, "manipuladores de eventos"),
        ("remote image", r#"<svg viewBox="0 0 10 10"><image href="https://evil.example/a.png" width="5" height="5"/></svg>"#, "recursos externos"),
        ("local image", r#"<svg viewBox="0 0 10 10"><image href="logo.png" width="5" height="5"/></svg>"#, "image"),
        ("data image", r#"<svg viewBox="0 0 10 10"><image href="data:image/png;base64,AAAA" width="5" height="5"/></svg>"#, "recursos externos"),
        ("remote use", r#"<svg viewBox="0 0 10 10"><use href="http://evil.example/s.svg#a"/></svg>"#, "recursos externos"),
        ("file use", r#"<svg viewBox="0 0 10 10"><use href="file:///etc/passwd"/></svg>"#, "recursos externos"),
        ("relative use", r#"<svg viewBox="0 0 10 10"><use href="other.svg#a"/></svg>"#, "href"),
        ("xlink remote", r#"<svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><use xlink:href="//evil.example/a.svg#x"/></svg>"#, "recursos externos"),
        ("css import", r#"<svg viewBox="0 0 10 10"><style>@import url(https://evil.example/f.css);</style></svg>"#, "recursos externos"),
        ("web font", r#"<svg viewBox="0 0 10 10"><style>@font-face{src:url(f.woff)}</style><circle r="3"/></svg>"#, "style"),
        ("text", r#"<svg viewBox="0 0 10 10"><text x="0" y="5">x</text></svg>"#, "texto"),
        ("foreignObject", r#"<svg viewBox="0 0 10 10"><foreignObject width="5" height="5"/></svg>"#, "foreignObject"),
        ("animate", r#"<svg viewBox="0 0 10 10"><circle r="3"><animate attributeName="r" to="5"/></circle></svg>"#, "animate"),
        ("entity bomb", "<?xml version=\"1.0\"?><!DOCTYPE svg [<!ENTITY a \"aaaa\"><!ENTITY b \"&a;&a;&a;&a;\">]><svg viewBox=\"0 0 10 10\"><circle r=\"3\"/></svg>", "DOCTYPE"),
        ("empty", "", "vazio"),
        ("not svg", "<div>oi</div>", "não suportado"),
        ("no size", "<svg></svg>", "dimensões"),
    ];
    for (name, svg, needle) in cases {
        let e = err(svg);
        assert!(
            e.to_lowercase().contains(&needle.to_lowercase()),
            "{name}: mensagem inesperada: {e}"
        );
    }
}

#[test]
fn rejects_use_bomb_giant_files_and_survives_extreme_dimensions() {
    // Nested <use> expansion (billion-laughs style) is capped by element count.
    let mut bomb =
        String::from(r##"<svg viewBox="0 0 10 10"><defs><g id="g0"><circle r="1"/></g>"##);
    for n in 1..=12 {
        bomb.push_str(&format!(r##"<g id="g{n}">"##));
        for _ in 0..4 {
            bomb.push_str(&format!(r##"<use href="#g{}"/>"##, n - 1));
        }
        bomb.push_str("</g>");
    }
    bomb.push_str(r##"</defs><use href="#g12"/></svg>"##);
    assert!(err(&bomb).contains("<use>"));

    // Over the 2 MiB cap.
    let giant = format!(
        r#"<svg viewBox="0 0 10 10"><path d="M0 0{}"/></svg>"#,
        " L1 1".repeat(500_000)
    );
    assert!(giant.len() > 2 * 1024 * 1024);
    assert!(err(&giant).contains("2 MB"));

    // Absurd declared size: rasterized at the final box size only, so memory stays bounded.
    let big = import(
        r##"<svg width="1000000" height="1000000" viewBox="0 0 1000000 1000000"><rect width="500000" height="1000000" fill="#000"/></svg>"##,
    );
    assert!(ink_box(&big.bitmap).is_some());
    // Pathological nesting returns an error (or a bitmap) without crashing.
    let deep = format!(
        "<svg viewBox=\"0 0 10 10\">{}<circle r=\"3\"/>{}</svg>",
        "<g>".repeat(50_000),
        "</g>".repeat(50_000)
    );
    assert!(err(&deep).contains("aninhamento"));
}
