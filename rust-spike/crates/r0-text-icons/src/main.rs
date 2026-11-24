use ab_glyph::{Font as AbFontTrait, FontRef as AbFontRef, PxScale, ScaleFont};
use cosmic_text::{
    Attrs, Buffer as TextBuffer, Color as TextColor, Family, FontSystem, Metrics, Shaping,
    Style as FontStyle, SwashCache, Weight, Wrap,
};
use fontdue::layout::{
    CoordinateSystem, HorizontalAlign, Layout as FdLayout, LayoutSettings, TextStyle as FdTextStyle,
    VerticalAlign,
};
use fontdue::{Font as FdFont, FontSettings as FdFontSettings};
use r0_parity::{
    compare_bitmaps, load_1bit_png, prepare_bitmap_for_b1_top, save_1bit_png, save_diff_png,
    ParityMetrics,
};
use regex::Regex;
use resvg::usvg;
use serde::Deserialize;
use std::path::PathBuf;
use std::time::Instant;
use tiny_skia::{Color as SkiaColor, Pixmap, Transform};

#[derive(Deserialize)]
struct CanvasDoc {
    nodes: Vec<CanvasNode>,
}

#[derive(Deserialize)]
struct CanvasNode {
    #[serde(rename = "type")]
    kind: String,
    x: f32,
    y: f32,
    width: f32,
    height: Option<f32>,
    text: Option<String>,
    #[serde(rename = "fontSize")]
    font_size: Option<f32>,
    #[serde(rename = "fontStyle")]
    font_style: Option<String>,
    align: Option<String>,
    #[serde(rename = "verticalAlign")]
    vertical_align: Option<String>,
}

fn load_arial_bytes() -> (Vec<u8>, Vec<u8>, Vec<u8>) {
    let fonts_dir = PathBuf::from(r"C:\Windows\Fonts");
    let reg = std::fs::read(fonts_dir.join("arial.ttf")).expect("read arial.ttf");
    let bold = std::fs::read(fonts_dir.join("arialbd.ttf")).expect("read arialbd.ttf");
    let italic = std::fs::read(fonts_dir.join("ariali.ttf")).expect("read ariali.ttf");
    (reg, bold, italic)
}

fn gray_to_rgba_white(gray: &[u8], w: u32, h: u32) -> Vec<u8> {
    let mut out = vec![255u8; (w * h * 4) as usize];
    for (i, &g) in gray.iter().enumerate() {
        out[i * 4] = g;
        out[i * 4 + 1] = g;
        out[i * 4 + 2] = g;
        out[i * 4 + 3] = 255;
    }
    out
}

fn threshold_rgba_to_b1(rgba: &[u8], w: u32, h: u32, thresh: u8) -> (Vec<u8>, usize) {
    let mut bm = vec![255u8; (w * h) as usize];
    let mut aa_pixels = 0usize;
    for i in 0..(w * h) as usize {
        let r = rgba[i * 4] as f32;
        let g = rgba[i * 4 + 1] as f32;
        let b = rgba[i * 4 + 2] as f32;
        let luma = (0.299 * r + 0.587 * g + 0.114 * b).round() as u8;
        if luma > 0 && luma < 255 {
            aa_pixels += 1;
        }
        bm[i] = if luma < thresh { 0 } else { 255 };
    }
    let (cropped, _, _) = prepare_bitmap_for_b1_top(&bm, w, h);
    (cropped, aa_pixels)
}

fn render_text_cosmic(
    nodes: &[CanvasNode],
    reg: &[u8],
    bold: &[u8],
    italic: &[u8],
) -> (Vec<u8>, u128) {
    let t0 = Instant::now();
    let mut db = cosmic_text::fontdb::Database::new();
    db.load_font_data(reg.to_vec());
    db.load_font_data(bold.to_vec());
    db.load_font_data(italic.to_vec());
    let mut font_system = FontSystem::new_with_locale_and_db("pt-BR".into(), db);
    let mut swash = SwashCache::new();
    let mut gray = vec![255u8; 400 * 240];

    for node in nodes.iter().filter(|n| n.kind == "text") {
        let text = node.text.as_deref().unwrap_or("");
        let fs = node.font_size.unwrap_or(16.0);
        let style_str = node.font_style.as_deref().unwrap_or("normal");
        let box_h = node.height.unwrap_or(fs * 1.2);
        let line_h = fs * 1.2;
        let metrics = Metrics::new(fs, line_h);
        let mut buf = TextBuffer::new(&mut font_system, metrics);
        buf.set_wrap(Wrap::Word);
        buf.set_size(Some(node.width), Some(box_h));
        let attrs = Attrs::new()
            .family(Family::Name("Arial"))
            .weight(if style_str.contains("bold") {
                Weight::BOLD
            } else {
                Weight::NORMAL
            })
            .style(if style_str.contains("italic") {
                FontStyle::Italic
            } else {
                FontStyle::Normal
            });
        buf.set_text(text, &attrs, Shaping::Advanced, None);
        buf.shape_until_scroll(&mut font_system, false);

        let runs: Vec<_> = buf.layout_runs().collect();
        let total_h = runs.len() as f32 * line_h;
        let y_off = match node.vertical_align.as_deref() {
            Some("middle") => ((box_h - total_h) / 2.0).max(0.0),
            Some("bottom") => (box_h - total_h).max(0.0),
            _ => 0.0,
        };

        for run in &runs {
            let x_off = match node.align.as_deref() {
                Some("center") => ((node.width - run.line_w) / 2.0).max(0.0),
                Some("right") => (node.width - run.line_w).max(0.0),
                _ => 0.0,
            };
            for glyph in run.glyphs.iter() {
                let phys = glyph.physical((node.x + x_off, node.y + y_off + run.line_y), 1.0);
                swash.with_pixels(
                    &mut font_system,
                    phys.cache_key,
                    TextColor::rgba(0, 0, 0, 255),
                    |gx, gy, color| {
                        let px = phys.x + gx;
                        let py = phys.y + gy;
                        if px >= 0 && py >= 0 && px < 400 && py < 240 {
                            let a = color.a() as f32 / 255.0;
                            let idx = (py as usize) * 400 + (px as usize);
                            gray[idx] = ((gray[idx] as f32) * (1.0 - a)).round() as u8;
                        }
                    },
                );
            }
        }
    }

    (gray_to_rgba_white(&gray, 400, 240), t0.elapsed().as_micros())
}

fn render_text_fontdue(
    nodes: &[CanvasNode],
    reg: &[u8],
    bold: &[u8],
    italic: &[u8],
) -> (Vec<u8>, u128) {
    let t0 = Instant::now();
    let f_reg = FdFont::from_bytes(reg, FdFontSettings::default()).unwrap();
    let f_bold = FdFont::from_bytes(bold, FdFontSettings::default()).unwrap();
    let f_italic = FdFont::from_bytes(italic, FdFontSettings::default()).unwrap();
    let fonts = [f_reg, f_bold, f_italic];
    let mut gray = vec![255u8; 400 * 240];

    for node in nodes.iter().filter(|n| n.kind == "text") {
        let text = node.text.as_deref().unwrap_or("");
        let fs = node.font_size.unwrap_or(16.0);
        let style_str = node.font_style.as_deref().unwrap_or("normal");
        let font_idx = if style_str.contains("bold") {
            1
        } else if style_str.contains("italic") {
            2
        } else {
            0
        };
        let box_h = node.height.unwrap_or(fs * 1.2);
        let mut layout = FdLayout::new(CoordinateSystem::PositiveYDown);
        layout.reset(&LayoutSettings {
            x: node.x,
            y: node.y,
            max_width: Some(node.width),
            max_height: Some(box_h),
            horizontal_align: match node.align.as_deref() {
                Some("center") => HorizontalAlign::Center,
                Some("right") => HorizontalAlign::Right,
                _ => HorizontalAlign::Left,
            },
            vertical_align: match node.vertical_align.as_deref() {
                Some("middle") => VerticalAlign::Middle,
                Some("bottom") => VerticalAlign::Bottom,
                _ => VerticalAlign::Top,
            },
            line_height: 1.2,
            ..LayoutSettings::default()
        });
        layout.append(&fonts, &FdTextStyle::new(text, fs, font_idx));
        for g in layout.glyphs() {
            let (metrics, bitmap) = fonts[g.font_index].rasterize_config(g.key);
            for row in 0..metrics.height {
                for col in 0..metrics.width {
                    let cov = bitmap[row * metrics.width + col];
                    if cov > 0 {
                        let px = g.x.round() as i32 + col as i32;
                        let py = g.y.round() as i32 + row as i32;
                        if px >= 0 && py >= 0 && px < 400 && py < 240 {
                            let a = cov as f32 / 255.0;
                            let idx = (py as usize) * 400 + (px as usize);
                            gray[idx] = ((gray[idx] as f32) * (1.0 - a)).round() as u8;
                        }
                    }
                }
            }
        }
    }

    (gray_to_rgba_white(&gray, 400, 240), t0.elapsed().as_micros())
}

fn render_text_ab_glyph(
    nodes: &[CanvasNode],
    reg: &[u8],
    bold: &[u8],
    italic: &[u8],
) -> (Vec<u8>, u128) {
    let t0 = Instant::now();
    let f_reg = AbFontRef::try_from_slice(reg).unwrap();
    let f_bold = AbFontRef::try_from_slice(bold).unwrap();
    let f_italic = AbFontRef::try_from_slice(italic).unwrap();
    let mut gray = vec![255u8; 400 * 240];

    for node in nodes.iter().filter(|n| n.kind == "text") {
        let text = node.text.as_deref().unwrap_or("");
        let fs = node.font_size.unwrap_or(16.0);
        let style_str = node.font_style.as_deref().unwrap_or("normal");
        let font = if style_str.contains("bold") {
            &f_bold
        } else if style_str.contains("italic") {
            &f_italic
        } else {
            &f_reg
        };
        let scale = PxScale::from(fs);
        let scaled = font.as_scaled(scale);
        let line_h = fs * 1.2;
        let lines: Vec<&str> = text.split('\n').collect();
        let total_h = lines.len() as f32 * line_h;
        let box_h = node.height.unwrap_or(total_h);
        let y_start = match node.vertical_align.as_deref() {
            Some("middle") => node.y + ((box_h - total_h) / 2.0).max(0.0),
            Some("bottom") => node.y + (box_h - total_h).max(0.0),
            _ => node.y,
        };

        for (li, line) in lines.iter().enumerate() {
            // Measure width for alignment
            let mut line_w = 0.0f32;
            let mut prev = None;
            for ch in line.chars() {
                let gid = scaled.glyph_id(ch);
                if let Some(p) = prev {
                    line_w += scaled.kern(p, gid);
                }
                line_w += scaled.h_advance(gid);
                prev = Some(gid);
            }
            let mut pen_x = match node.align.as_deref() {
                Some("center") => node.x + ((node.width - line_w) / 2.0).max(0.0),
                Some("right") => node.x + (node.width - line_w).max(0.0),
                _ => node.x,
            };
            let baseline_y = y_start + (li as f32) * line_h + scaled.ascent();

            let mut prev_g = None;
            for ch in line.chars() {
                let gid = scaled.glyph_id(ch);
                if let Some(p) = prev_g {
                    pen_x += scaled.kern(p, gid);
                }
                let glyph = gid.with_scale_and_position(scale, ab_glyph::point(pen_x, baseline_y));
                if let Some(outlined) = font.outline_glyph(glyph) {
                    let bb = outlined.px_bounds();
                    outlined.draw(|gx, gy, cov| {
                        let px = bb.min.x.floor() as i32 + gx as i32;
                        let py = bb.min.y.floor() as i32 + gy as i32;
                        if px >= 0 && py >= 0 && px < 400 && py < 240 && cov > 0.0 {
                            let idx = (py as usize) * 400 + (px as usize);
                            gray[idx] = ((gray[idx] as f32) * (1.0 - cov.min(1.0))).round() as u8;
                        }
                    });
                }
                pen_x += scaled.h_advance(gid);
                prev_g = Some(gid);
            }
        }
    }

    (gray_to_rgba_white(&gray, 400, 240), t0.elapsed().as_micros())
}

fn render_svg_resvg(svg_str: &str, size: u32) -> Result<(Vec<u8>, u128), String> {
    let t0 = Instant::now();
    let opt = usvg::Options::default();
    let tree = usvg::Tree::from_str(svg_str, &opt).map_err(|e| format!("{e}"))?;
    let mut pixmap = Pixmap::new(400, 240).unwrap();
    pixmap.fill(SkiaColor::WHITE);

    let svg_size = tree.size();
    let sx = size as f32 / svg_size.width();
    let sy = size as f32 / svg_size.height();
    let ox = (400.0 - size as f32) / 2.0;
    let oy = (240.0 - size as f32) / 2.0;
    let tr = Transform::from_scale(sx, sy).post_translate(ox, oy);
    resvg::render(&tree, tr, &mut pixmap.as_mut());

    // Convert premultiplied to straight RGBA (on white background premul == straight)
    let rgba = pixmap.data().to_vec();
    Ok((rgba, t0.elapsed().as_micros()))
}

fn print_eval(
    label: &str,
    rgba: &[u8],
    golden: &[u8],
    time_us: u128,
    out_dir: &PathBuf,
    file_prefix: &str,
) -> ParityMetrics {
    let mut best_128 = None;
    for thresh in [96u8, 128u8, 160u8] {
        let (bm, aa) = threshold_rgba_to_b1(rgba, 400, 240, thresh);
        let m = compare_bitmaps(golden, &bm, 384, 240);
        println!(
            "  {:<18} thresh={:>3} aa_px={:>4} ({:>5.2}%ms) | raw={:>5.2}% ({:>4}px) out1={:>5.2}% ({:>4}px) out2={:>5.2}% iou={:.3}",
            label,
            thresh,
            aa,
            time_us as f64 / 1000.0,
            m.diff_pct,
            m.diff_pixels,
            m.diff_outside_1px_pct,
            m.diff_outside_1px_mask,
            m.diff_outside_2px_pct,
            m.ink_iou
        );
        if thresh == 128 {
            save_1bit_png(&out_dir.join(format!("{file_prefix}.png")), &bm, 384, 240).unwrap();
            save_diff_png(&out_dir.join(format!("{file_prefix}.diff.png")), golden, &bm, 384, 240).unwrap();
            best_128 = Some(m);
        }
    }
    best_128.unwrap()
}

fn main() {
    let golden_dir = PathBuf::from(std::env::args().nth(1).unwrap_or_else(|| "golden".into()));
    let out_dir = PathBuf::from(std::env::args().nth(2).unwrap_or_else(|| "out-text-icons".into()));
    std::fs::create_dir_all(&out_dir).unwrap();

    let (reg, bold, italic) = load_arial_bytes();
    let canvas_raw = std::fs::read(golden_dir.join("inputs/c_accented_text.json")).unwrap();
    let canvas_doc: CanvasDoc = serde_json::from_slice(&canvas_raw).unwrap();
    let (golden_text, gw, gh) = load_1bit_png(&golden_dir.join("c_accented_text.png")).unwrap();
    assert_eq!((gw, gh), (384, 240));

    println!("=== R0(d) TEXT ENGINES vs c_accented_text ===");
    let (rgba_cosmic, us_cosmic) = render_text_cosmic(&canvas_doc.nodes, &reg, &bold, &italic);
    let m_cosmic = print_eval("cosmic-text", &rgba_cosmic, &golden_text, us_cosmic, &out_dir, "text_cosmic");

    let (rgba_fontdue, us_fontdue) = render_text_fontdue(&canvas_doc.nodes, &reg, &bold, &italic);
    let m_fontdue = print_eval("fontdue", &rgba_fontdue, &golden_text, us_fontdue, &out_dir, "text_fontdue");

    let (rgba_ab, us_ab) = render_text_ab_glyph(&canvas_doc.nodes, &reg, &bold, &italic);
    let m_ab = print_eval("ab_glyph", &rgba_ab, &golden_text, us_ab, &out_dir, "text_ab_glyph");

    println!("\n=== R0(d) RESVG vs curated SVG icon goldens ===");
    let svg_coffee = std::fs::read_to_string(golden_dir.join("inputs/c_icon_svg_food_coffee.svg")).unwrap();
    let (golden_coffee, _, _) = load_1bit_png(&golden_dir.join("c_icon_svg_food_coffee.png")).unwrap();
    let (rgba_coffee, us_coffee) = render_svg_resvg(&svg_coffee, 128).unwrap();
    let m_coffee = print_eval("resvg coffee", &rgba_coffee, &golden_coffee, us_coffee, &out_dir, "svg_coffee");

    let svg_box = std::fs::read_to_string(golden_dir.join("inputs/c_icon_svg_org_box.svg")).unwrap();
    let (golden_box, _, _) = load_1bit_png(&golden_dir.join("c_icon_svg_org_box.png")).unwrap();
    let (rgba_box, us_box) = render_svg_resvg(&svg_box, 128).unwrap();
    let m_box = print_eval("resvg org-box", &rgba_box, &golden_box, us_box, &out_dir, "svg_box");

    println!("\n=== R0(d) ALL CURATED SVG CATALOG PARSE + RENDER CHECK ===");
    let curated_path = PathBuf::from("../frontend/src/data/curated-icons.ts");
    let curated_ts = std::fs::read_to_string(&curated_path).expect("read curated-icons.ts");
    let re_svg = Regex::new(r#"svg\(\s*'([^']+)'(?:\s*,\s*'([^']+)')?(?:\s*,\s*([0-9.]+))?\s*\)"#).unwrap();
    let re_mdi = Regex::new(r#"mdiSvg\(\s*'([^']+)'\s*\)"#).unwrap();
    let mut total_svgs = 0usize;
    let mut ok_svgs = 0usize;
    let mut failed_svgs = Vec::new();
    let mut sum_us = 0u128;
    for cap in re_svg.captures_iter(&curated_ts) {
        total_svgs += 1;
        let paths = &cap[1];
        let fill = cap.get(2).map(|m| m.as_str()).unwrap_or("none");
        let sw = cap.get(3).map(|m| m.as_str()).unwrap_or("2");
        let svg_src = format!(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="{fill}" stroke="#000000" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{paths}</svg>"##
        );
        match render_svg_resvg(&svg_src, 64) {
            Ok((_, us)) => {
                ok_svgs += 1;
                sum_us += us;
            }
            Err(e) => failed_svgs.push((total_svgs, e)),
        }
    }
    for cap in re_mdi.captures_iter(&curated_ts) {
        total_svgs += 1;
        let path_d = &cap[1];
        let svg_src = format!(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="#000000"><path d="{path_d}"/></svg>"##
        );
        match render_svg_resvg(&svg_src, 64) {
            Ok((_, us)) => {
                ok_svgs += 1;
                sum_us += us;
            }
            Err(e) => failed_svgs.push((total_svgs, e)),
        }
    }
    println!(
        "Curated SVGs: {ok_svgs}/{total_svgs} parsed & rendered OK, avg={:.2}ms",
        if ok_svgs > 0 { (sum_us as f64 / ok_svgs as f64) / 1000.0 } else { 0.0 }
    );
    if !failed_svgs.is_empty() {
        println!("Failed SVGs: {:?}", failed_svgs);
    }

    let summary = serde_json::json!({
        "text": {
            "cosmic_text": { "ms": us_cosmic as f64 / 1000.0, "metrics_128": m_cosmic },
            "fontdue": { "ms": us_fontdue as f64 / 1000.0, "metrics_128": m_fontdue },
            "ab_glyph": { "ms": us_ab as f64 / 1000.0, "metrics_128": m_ab },
        },
        "svg_resvg": {
            "food_coffee": { "ms": us_coffee as f64 / 1000.0, "metrics_128": m_coffee },
            "org_box": { "ms": us_box as f64 / 1000.0, "metrics_128": m_box },
            "catalog_total": total_svgs,
            "catalog_ok": ok_svgs,
            "catalog_avg_ms": if ok_svgs > 0 { (sum_us as f64 / ok_svgs as f64) / 1000.0 } else { 0.0 }
        }
    });
    std::fs::write(out_dir.join("summary.json"), serde_json::to_string_pretty(&summary).unwrap()).unwrap();
}
