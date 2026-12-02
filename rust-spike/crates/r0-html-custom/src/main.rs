use cosmic_text::{
    Attrs, Buffer as TextBuffer, Color as TextColor, Family, FontSystem, Metrics, Shaping,
    Style as FontStyle, SwashCache, Weight, Wrap,
};
use data_url::DataUrl;
use r0_parity::{
    compare_bitmaps, load_1bit_png, prepare_bitmap_for_b1_top, rgba_to_1bit_bitmap, save_1bit_png,
    save_diff_png, ParityMetrics,
};
use scraper::{ElementRef, Html, Node, Selector};
use serde::Deserialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Instant;
use taffy::prelude::*;
use taffy::tree::LayoutOutput;
use tiny_skia::{Color as SkiaColor, FillRule, Paint, PathBuilder, Pixmap, Rect as SkiaRect, Transform};

#[derive(Clone, Debug)]
struct CssRule {
    selector: String,
    specificity: u32,
    props: HashMap<String, String>,
}

#[derive(Clone, Debug)]
struct ComputedStyle {
    display: String,
    flex_direction: String,
    justify_content: String,
    align_items: String,
    flex_grow: f32,
    flex_shrink: f32,
    gap: f32,
    width: Option<Dimension>,
    height: Option<Dimension>,
    padding: [f32; 4], // top, right, bottom, left
    border_width: [f32; 4],
    border_color: [u8; 4],
    border_radius: f32,
    background: Option<[u8; 4]>,
    color: [u8; 4],
    font_size: f32,
    bold: bool,
    italic: bool,
    font_family: String,
    text_align: String,
    line_height: f32,
    overflow_hidden: bool,
}

impl Default for ComputedStyle {
    fn default() -> Self {
        Self {
            display: "block".into(),
            flex_direction: "row".into(),
            justify_content: "flex-start".into(),
            align_items: "stretch".into(),
            flex_grow: 0.0,
            flex_shrink: 1.0,
            gap: 0.0,
            width: None,
            height: None,
            padding: [0.0; 4],
            border_width: [0.0; 4],
            border_color: [0, 0, 0, 255],
            border_radius: 0.0,
            background: None,
            color: [0, 0, 0, 255],
            font_size: 16.0,
            bold: false,
            italic: false,
            font_family: "Arial".into(),
            text_align: "left".into(),
            line_height: 1.2,
            overflow_hidden: false,
        }
    }
}

fn parse_color(v: &str) -> Option<[u8; 4]> {
    let s = v.trim().to_ascii_lowercase();
    if s == "transparent" {
        return Some([0, 0, 0, 0]);
    }
    if s == "white" {
        return Some([255, 255, 255, 255]);
    }
    if s == "black" {
        return Some([0, 0, 0, 255]);
    }
    if let Some(hex) = s.strip_prefix('#') {
        if hex.len() == 3 {
            let b: Vec<u8> = hex
                .chars()
                .filter_map(|c| u8::from_str_radix(&format!("{c}{c}"), 16).ok())
                .collect();
            if b.len() == 3 {
                return Some([b[0], b[1], b[2], 255]);
            }
        } else if hex.len() == 6 {
            if let (Ok(r), Ok(g), Ok(b)) = (
                u8::from_str_radix(&hex[0..2], 16),
                u8::from_str_radix(&hex[2..4], 16),
                u8::from_str_radix(&hex[4..6], 16),
            ) {
                return Some([r, g, b, 255]);
            }
        }
    }
    None
}

fn parse_px(v: &str) -> Option<f32> {
    let s = v.trim();
    if s == "0" {
        return Some(0.0);
    }
    s.strip_suffix("px").and_then(|n| n.trim().parse::<f32>().ok())
}

fn parse_dim(v: &str) -> Option<Dimension> {
    let s = v.trim();
    if let Some(p) = s.strip_suffix('%').and_then(|n| n.trim().parse::<f32>().ok()) {
        return Some(Dimension::percent(p / 100.0));
    }
    parse_px(s).map(Dimension::length)
}

fn parse_four_px(v: &str) -> [f32; 4] {
    let parts: Vec<f32> = v.split_whitespace().filter_map(parse_px).collect();
    match parts.len() {
        1 => [parts[0]; 4],
        2 => [parts[0], parts[1], parts[0], parts[1]],
        3 => [parts[0], parts[1], parts[2], parts[1]],
        4 => [parts[0], parts[1], parts[2], parts[3]],
        _ => [0.0; 4],
    }
}

fn parse_border(v: &str) -> (f32, [u8; 4]) {
    let mut w = 0.0;
    let mut c = [0, 0, 0, 255];
    for tok in v.split_whitespace() {
        if let Some(px) = parse_px(tok) {
            w = px;
        } else if let Some(col) = parse_color(tok) {
            c = col;
        }
    }
    (w, c)
}

fn strip_css_comments(css: &str) -> String {
    let mut out = String::with_capacity(css.len());
    let mut rest = css;
    while let Some(start) = rest.find("/*") {
        out.push_str(&rest[..start]);
        if let Some(end) = rest[start + 2..].find("*/") {
            rest = &rest[start + 2 + end + 2..];
        } else {
            rest = "";
            break;
        }
    }
    out.push_str(rest);
    out
}

fn parse_css(css: &str) -> Vec<CssRule> {
    let clean = strip_css_comments(css);
    let mut rules = Vec::new();
    let mut rest = clean.as_str();
    while let Some(open) = rest.find('{') {
        let sel_raw = rest[..open].trim();
        let after = &rest[open + 1..];
        let Some(close) = after.find('}') else { break };
        let body = &after[..close];
        rest = &after[close + 1..];

        // Skip @font-face / @media at-rules
        if sel_raw.starts_with('@') {
            continue;
        }
        let mut props = HashMap::new();
        for decl in body.split(';') {
            if let Some((k, v)) = decl.split_once(':') {
                props.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
            }
        }
        for sel in sel_raw.split(',') {
            let s = sel.trim();
            if s.is_empty() {
                continue;
            }
            let spec = if s == "*" {
                0
            } else if s.starts_with('#') {
                100
            } else if s.starts_with('.') {
                10
            } else {
                1
            };
            rules.push(CssRule {
                selector: s.to_string(),
                specificity: spec,
                props: props.clone(),
            });
        }
    }
    rules
}

fn rule_matches(rule: &CssRule, el: ElementRef) -> bool {
    let s = rule.selector.as_str();
    if s == "*" {
        return true;
    }
    if let Some(cls) = s.strip_prefix('.') {
        return el
            .value()
            .attr("class")
            .map(|c| c.split_whitespace().any(|item| item == cls))
            .unwrap_or(false);
    }
    if let Some(id) = s.strip_prefix('#') {
        return el.value().attr("id") == Some(id);
    }
    el.value().name() == s
}

fn apply_prop(st: &mut ComputedStyle, k: &str, v: &str) {
    match k {
        "display" => st.display = v.to_ascii_lowercase(),
        "flex-direction" => st.flex_direction = v.to_ascii_lowercase(),
        "justify-content" => st.justify_content = v.to_ascii_lowercase(),
        "align-items" => st.align_items = v.to_ascii_lowercase(),
        "flex" => {
            if let Ok(g) = v.trim().parse::<f32>() {
                st.flex_grow = g;
            }
        }
        "flex-grow" => {
            if let Ok(g) = v.trim().parse::<f32>() {
                st.flex_grow = g;
            }
        }
        "flex-shrink" => {
            if let Ok(s) = v.trim().parse::<f32>() {
                st.flex_shrink = s;
            }
        }
        "gap" => {
            if let Some(px) = parse_px(v) {
                st.gap = px;
            }
        }
        "width" => st.width = parse_dim(v),
        "height" => st.height = parse_dim(v),
        "padding" => st.padding = parse_four_px(v),
        "padding-top" => {
            if let Some(px) = parse_px(v) {
                st.padding[0] = px;
            }
        }
        "padding-right" => {
            if let Some(px) = parse_px(v) {
                st.padding[1] = px;
            }
        }
        "padding-bottom" => {
            if let Some(px) = parse_px(v) {
                st.padding[2] = px;
            }
        }
        "padding-left" => {
            if let Some(px) = parse_px(v) {
                st.padding[3] = px;
            }
        }
        "border" => {
            let (w, c) = parse_border(v);
            st.border_width = [w; 4];
            st.border_color = c;
        }
        "border-top" => {
            let (w, c) = parse_border(v);
            st.border_width[0] = w;
            st.border_color = c;
        }
        "border-right" => {
            let (w, c) = parse_border(v);
            st.border_width[1] = w;
            st.border_color = c;
        }
        "border-bottom" => {
            let (w, c) = parse_border(v);
            st.border_width[2] = w;
            st.border_color = c;
        }
        "border-left" => {
            let (w, c) = parse_border(v);
            st.border_width[3] = w;
            st.border_color = c;
        }
        "border-radius" => {
            if let Some(px) = parse_px(v) {
                st.border_radius = px;
            }
        }
        "background" | "background-color" => st.background = parse_color(v),
        "color" => {
            if let Some(c) = parse_color(v) {
                st.color = c;
            }
        }
        "font-size" => {
            if let Some(px) = parse_px(v) {
                st.font_size = px;
            }
        }
        "font-weight" => {
            let l = v.to_ascii_lowercase();
            st.bold = l == "bold" || l.parse::<u16>().map(|n| n >= 600).unwrap_or(false);
        }
        "font-style" => st.italic = v.eq_ignore_ascii_case("italic"),
        "font-family" => st.font_family = v.to_string(),
        "text-align" => st.text_align = v.to_ascii_lowercase(),
        "line-height" => {
            if let Ok(lh) = v.trim().parse::<f32>() {
                st.line_height = lh;
            }
        }
        "overflow" => st.overflow_hidden = v.eq_ignore_ascii_case("hidden"),
        _ => {}
    }
}

#[derive(Clone, Debug)]
enum DomContent {
    Container,
    Text(String),
    Image(Vec<u8>, u32, u32),
}

struct NodeCtx {
    style: ComputedStyle,
    content: DomContent,
    children: Vec<NodeId>,
}

fn build_node(
    el: ElementRef,
    rules: &[CssRule],
    inherited: &ComputedStyle,
    tree: &mut TaffyTree<NodeCtx>,
    font_system: &mut FontSystem,
) -> Option<NodeId> {
    let tag = el.value().name();
    if matches!(tag, "head" | "style" | "script" | "meta" | "title") {
        return None;
    }

    // Inherit typographic properties only
    let mut st = ComputedStyle {
        color: inherited.color,
        font_size: inherited.font_size,
        bold: inherited.bold,
        italic: inherited.italic,
        font_family: inherited.font_family.clone(),
        text_align: inherited.text_align.clone(),
        line_height: inherited.line_height,
        ..Default::default()
    };

    let mut matched: Vec<&CssRule> = rules.iter().filter(|r| rule_matches(r, el)).collect();
    matched.sort_by_key(|r| r.specificity);
    for r in matched {
        for (k, v) in &r.props {
            apply_prop(&mut st, k, v);
        }
    }
    if let Some(inline) = el.value().attr("style") {
        for decl in inline.split(';') {
            if let Some((k, v)) = decl.split_once(':') {
                apply_prop(&mut st, &k.trim().to_ascii_lowercase(), v.trim());
            }
        }
    }

    if st.display == "none" {
        return None;
    }

    let mut children_nodes = Vec::new();
    let mut direct_text = String::new();
    for child in el.children() {
        match child.value() {
            Node::Text(t) => {
                let s = t.text.trim();
                if !s.is_empty() {
                    if !direct_text.is_empty() {
                        direct_text.push(' ');
                    }
                    direct_text.push_str(s);
                }
            }
            Node::Element(_) => {
                if let Some(child_el) = ElementRef::wrap(child) {
                    if let Some(cid) = build_node(child_el, rules, &st, tree, font_system) {
                        children_nodes.push(cid);
                    }
                }
            }
            _ => {}
        }
    }

    let content = if tag == "img" {
        if let Some(src) = el.value().attr("src") {
            if let Ok(parsed) = DataUrl::process(src) {
                if let Ok((bytes, _)) = parsed.decode_to_vec() {
                    if let Ok(img) = image::load_from_memory(&bytes) {
                        let rgba = img.to_rgba8();
                        let (w, h) = rgba.dimensions();
                        DomContent::Image(rgba.into_raw(), w, h)
                    } else {
                        DomContent::Container
                    }
                } else {
                    DomContent::Container
                }
            } else {
                DomContent::Container
            }
        } else {
            DomContent::Container
        }
    } else if !direct_text.is_empty() && children_nodes.is_empty() {
        DomContent::Text(direct_text)
    } else {
        if !direct_text.is_empty() {
            let text_style = Style::default();
            let text_ctx = NodeCtx {
                style: st.clone(),
                content: DomContent::Text(direct_text),
                children: vec![],
            };
            if let Ok(tid) = tree.new_leaf_with_context(text_style, text_ctx) {
                children_nodes.insert(0, tid);
            }
        }
        DomContent::Container
    };

    let mut taffy_style = Style {
        display: match st.display.as_str() {
            "flex" | "inline-flex" => Display::Flex,
            _ => Display::Block,
        },
        flex_direction: match st.flex_direction.as_str() {
            "column" => FlexDirection::Column,
            _ => FlexDirection::Row,
        },
        justify_content: match st.justify_content.as_str() {
            "center" => JustifyContent::CENTER,
            "space-between" => JustifyContent::SPACE_BETWEEN,
            "flex-end" => JustifyContent::FLEX_END,
            _ => JustifyContent::NORMAL,
        },
        align_items: match st.align_items.as_str() {
            "center" => AlignItems::CENTER,
            "flex-end" => AlignItems::FLEX_END,
            "baseline" => AlignItems::BASELINE,
            _ => AlignItems::NORMAL,
        },
        flex_grow: st.flex_grow,
        flex_shrink: st.flex_shrink,
        gap: Size {
            width: LengthPercentage::length(st.gap),
            height: LengthPercentage::length(st.gap),
        },
        size: Size {
            width: st.width.unwrap_or(Dimension::auto()),
            height: st.height.unwrap_or(Dimension::auto()),
        },
        padding: Rect {
            top: LengthPercentage::length(st.padding[0]),
            right: LengthPercentage::length(st.padding[1]),
            bottom: LengthPercentage::length(st.padding[2]),
            left: LengthPercentage::length(st.padding[3]),
        },
        border: Rect {
            top: LengthPercentage::length(st.border_width[0]),
            right: LengthPercentage::length(st.border_width[1]),
            bottom: LengthPercentage::length(st.border_width[2]),
            left: LengthPercentage::length(st.border_width[3]),
        },
        ..Default::default()
    };

    if matches!(content, DomContent::Text(_)) && st.display == "block" {
        // Ensure inline-ish spans inside flex rows size to content if width is auto
        taffy_style.min_size = Size::auto();
    }

    let ctx = NodeCtx {
        style: st,
        content,
        children: children_nodes.clone(),
    };
    let node_id = if children_nodes.is_empty() {
        tree.new_leaf_with_context(taffy_style, ctx).ok()?
    } else {
        let id = tree.new_with_children(taffy_style, &children_nodes).ok()?;
        let _ = tree.set_node_context(id, Some(ctx));
        id
    };
    let _ = font_system;
    Some(node_id)
}

fn make_attrs(st: &ComputedStyle) -> Attrs<'_> {
    let fam = if st.font_family.to_ascii_lowercase().contains("monospace") {
        Family::Monospace
    } else {
        Family::Name("Arial")
    };
    Attrs::new()
        .family(fam)
        .weight(if st.bold { Weight::BOLD } else { Weight::NORMAL })
        .style(if st.italic {
            FontStyle::Italic
        } else {
            FontStyle::Normal
        })
}

fn measure_text(
    font_system: &mut FontSystem,
    text: &str,
    st: &ComputedStyle,
    max_w: Option<f32>,
) -> (f32, f32) {
    let metrics = Metrics::new(st.font_size, st.font_size * st.line_height);
    let mut buf = TextBuffer::new(font_system, metrics);
    buf.set_wrap(Wrap::Word);
    buf.set_size(max_w, None);
    buf.set_text(text, &make_attrs(st), Shaping::Advanced, None);
    buf.shape_until_scroll(font_system, false);

    let mut w = 0.0f32;
    let mut h = 0.0f32;
    for run in buf.layout_runs() {
        w = w.max(run.line_w);
        h = h.max(run.line_top + run.line_height);
    }
    (w.ceil(), h.max(metrics.line_height).ceil())
}

fn draw_rect(pixmap: &mut Pixmap, x: f32, y: f32, w: f32, h: f32, color: [u8; 4]) {
    if color[3] == 0 || w <= 0.0 || h <= 0.0 {
        return;
    }
    if let Some(rect) = SkiaRect::from_xywh(x, y, w, h) {
        let mut paint = Paint::default();
        paint.set_color(SkiaColor::from_rgba8(color[0], color[1], color[2], color[3]));
        pixmap.fill_rect(rect, &paint, Transform::identity(), None);
    }
}

fn paint_node(
    tree: &TaffyTree<NodeCtx>,
    node_id: NodeId,
    origin_x: f32,
    origin_y: f32,
    pixmap: &mut Pixmap,
    font_system: &mut FontSystem,
    swash: &mut SwashCache,
) {
    let layout = tree.layout(node_id).unwrap();
    let Some(ctx) = tree.get_node_context(node_id) else {
        return;
    };
    let x = origin_x + layout.location.x;
    let y = origin_y + layout.location.y;
    let w = layout.size.width;
    let h = layout.size.height;
    let st = &ctx.style;

    if let Some(bg) = st.background {
        if st.border_radius > 0.0 {
            let r = st.border_radius.min(w / 2.0).min(h / 2.0);
            let mut pb = PathBuilder::new();
            pb.move_to(x + r, y);
            pb.line_to(x + w - r, y);
            pb.quad_to(x + w, y, x + w, y + r);
            pb.line_to(x + w, y + h - r);
            pb.quad_to(x + w, y + h, x + w - r, y + h);
            pb.line_to(x + r, y + h);
            pb.quad_to(x, y + h, x, y + h - r);
            pb.line_to(x, y + r);
            pb.quad_to(x, y, x + r, y);
            pb.close();
            if let Some(path) = pb.finish() {
                let mut paint = Paint::default();
                paint.set_color(SkiaColor::from_rgba8(bg[0], bg[1], bg[2], bg[3]));
                pixmap.fill_path(&path, &paint, FillRule::Winding, Transform::identity(), None);
            }
        } else {
            draw_rect(pixmap, x, y, w, h, bg);
        }
    }

    // Borders
    let bw = st.border_width;
    draw_rect(pixmap, x, y, w, bw[0], st.border_color);
    draw_rect(pixmap, x + w - bw[1], y, bw[1], h, st.border_color);
    draw_rect(pixmap, x, y + h - bw[2], w, bw[2], st.border_color);
    draw_rect(pixmap, x, y, bw[3], h, st.border_color);

    match &ctx.content {
        DomContent::Text(txt) => {
            let inner_x = x + st.padding[3] + bw[3];
            let inner_y = y + st.padding[0] + bw[0];
            let inner_w = (w - st.padding[1] - st.padding[3] - bw[1] - bw[3]).max(1.0);
            let metrics = Metrics::new(st.font_size, st.font_size * st.line_height);
            let mut buf = TextBuffer::new(font_system, metrics);
            buf.set_wrap(Wrap::Word);
            buf.set_size(Some(inner_w), None);
            buf.set_text(txt, &make_attrs(st), Shaping::Advanced, None);
            buf.shape_until_scroll(font_system, false);

            let align_offset = |line_w: f32| -> f32 {
                match st.text_align.as_str() {
                    "center" => ((inner_w - line_w) / 2.0).max(0.0),
                    "right" => (inner_w - line_w).max(0.0),
                    _ => 0.0,
                }
            };
            let pw = pixmap.width();
            let ph = pixmap.height();
            for run in buf.layout_runs() {
                let ox = align_offset(run.line_w);
                for glyph in run.glyphs.iter() {
                    let phys = glyph.physical((inner_x + ox, inner_y + run.line_y), 1.0);
                    let base = TextColor::rgba(st.color[0], st.color[1], st.color[2], st.color[3]);
                    swash.with_pixels(font_system, phys.cache_key, base, |gx, gy, color| {
                        let px = phys.x + gx;
                        let py = phys.y + gy;
                        if px >= 0 && py >= 0 && px < pw as i32 && py < ph as i32 {
                            let a = color.a() as f32 / 255.0;
                            if a > 0.0 {
                                let dst = &mut pixmap.pixels_mut()[(py as u32 * pw + px as u32) as usize];
                                let r = ((color.r() as f32 * a) + (dst.red() as f32 * (1.0 - a))).round() as u8;
                                let g = ((color.g() as f32 * a) + (dst.green() as f32 * (1.0 - a))).round() as u8;
                                let b = ((color.b() as f32 * a) + (dst.blue() as f32 * (1.0 - a))).round() as u8;
                                *dst = tiny_skia::ColorU8::from_rgba(r, g, b, 255).premultiply();
                            }
                        }
                    });
                }
            }
        }
        DomContent::Image(rgba, iw, ih) => {
            let inner_x = x + st.padding[3] + bw[3];
            let inner_y = y + st.padding[0] + bw[0];
            let inner_w = (w - st.padding[1] - st.padding[3] - bw[1] - bw[3]).max(1.0);
            let inner_h = (h - st.padding[0] - st.padding[2] - bw[0] - bw[2]).max(1.0);
            let pw = pixmap.width();
            let ph = pixmap.height();
            // Draw nearest/bilinear scaled image
            for py in 0..(inner_h as u32) {
                let sy = ((py as f32 / inner_h) * (*ih as f32)) as u32;
                let sy = sy.min(ih.saturating_sub(1));
                for px in 0..(inner_w as u32) {
                    let sx = ((px as f32 / inner_w) * (*iw as f32)) as u32;
                    let sx = sx.min(iw.saturating_sub(1));
                    let si = ((sy * *iw + sx) * 4) as usize;
                    let dx = inner_x as i32 + px as i32;
                    let dy = inner_y as i32 + py as i32;
                    if dx >= 0 && dy >= 0 && dx < pw as i32 && dy < ph as i32 {
                        let a = rgba[si + 3] as f32 / 255.0;
                        let dst = &mut pixmap.pixels_mut()[(dy as u32 * pw + dx as u32) as usize];
                        let r = ((rgba[si] as f32 * a) + (dst.red() as f32 * (1.0 - a))).round() as u8;
                        let g = ((rgba[si + 1] as f32 * a) + (dst.green() as f32 * (1.0 - a))).round() as u8;
                        let b = ((rgba[si + 2] as f32 * a) + (dst.blue() as f32 * (1.0 - a))).round() as u8;
                        *dst = tiny_skia::ColorU8::from_rgba(r, g, b, 255).premultiply();
                    }
                }
            }
        }
        DomContent::Container => {}
    }

    for &cid in &ctx.children.clone() {
        paint_node(tree, cid, x, y, pixmap, font_system, swash);
    }
}

fn render_html_custom(html: &str, width: u32, height: u32, font_system: &mut FontSystem) -> (Vec<u8>, u128) {
    let t0 = Instant::now();
    let doc = Html::parse_document(html);
    let style_sel = Selector::parse("style").unwrap();
    let mut rules = Vec::new();
    for st_el in doc.select(&style_sel) {
        let css: String = st_el.text().collect();
        rules.extend(parse_css(&css));
    }

    let body_sel = Selector::parse("body").unwrap();
    let body_el = doc.select(&body_sel).next().unwrap();

    let mut tree: TaffyTree<NodeCtx> = TaffyTree::new();
    let base_style = ComputedStyle::default();
    let root = build_node(body_el, &rules, &base_style, &mut tree, font_system).unwrap();

    let avail = Size {
        width: AvailableSpace::Definite(width as f32),
        height: AvailableSpace::Definite(height as f32),
    };
    tree.compute_layout_with_measure(
        root,
        avail,
        |layout_input, _node_id, node_ctx, _style| {
            let Some(ctx) = node_ctx else {
                return LayoutOutput::HIDDEN;
            };
            let known_dims = layout_input.known_dimensions;
            let avail_space = layout_input.available_space;
            let size = match &ctx.content {
                DomContent::Text(txt) => {
                    let max_w = known_dims.width.or(match avail_space.width {
                        AvailableSpace::Definite(w) => Some(w),
                        _ => None,
                    });
                    let (tw, th) = measure_text(font_system, txt, &ctx.style, max_w);
                    Size {
                        width: known_dims.width.unwrap_or(tw),
                        height: known_dims.height.unwrap_or(th),
                    }
                }
                DomContent::Image(_, iw, ih) => Size {
                    width: known_dims.width.unwrap_or(*iw as f32),
                    height: known_dims.height.unwrap_or(*ih as f32),
                },
                DomContent::Container => Size::ZERO,
            };
            LayoutOutput::from_outer_size(size)
        },
    )
    .unwrap();

    let mut pixmap = Pixmap::new(width, height).unwrap();
    pixmap.fill(SkiaColor::WHITE);
    let mut swash = SwashCache::new();
    paint_node(&tree, root, 0.0, 0.0, &mut pixmap, font_system, &mut swash);

    let rgba = pixmap.data();
    let bitmap_400 = rgba_to_1bit_bitmap(rgba, width, height);
    let (bitmap_384, _, _) = prepare_bitmap_for_b1_top(&bitmap_400, width, height);
    (bitmap_384, t0.elapsed().as_micros())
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

fn main() {
    let input_arg = PathBuf::from(std::env::args().nth(1).unwrap_or_else(|| "golden".into()));
    let out_dir = PathBuf::from(std::env::args().nth(2).unwrap_or_else(|| "out-custom".into()));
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

    let mut font_system = FontSystem::new();
    let mut results: Vec<(String, u128, u128, ParityMetrics)> = Vec::new();

    for item in manifest
        .items
        .into_iter()
        .filter(|i| i.category == "html-mode" || i.category == "html-corpus")
    {
        let html_rel = item.input_html_file.as_ref().expect("input_html_file");
        let html = std::fs::read_to_string(base_dir.join(html_rel)).expect("read html");
        let (golden_bm, gw, gh) = load_1bit_png(&base_dir.join(&item.png_file)).expect("load golden");

        let (_, cold_us) = render_html_custom(&html, 400, 240, &mut font_system);
        let (cand_bm, warm_us) = render_html_custom(&html, 400, 240, &mut font_system);

        save_1bit_png(&out_dir.join(format!("{}.png", item.id)), &cand_bm, gw, gh).unwrap();
        save_diff_png(&out_dir.join(format!("{}.diff.png", item.id)), &golden_bm, &cand_bm, gw, gh).unwrap();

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
