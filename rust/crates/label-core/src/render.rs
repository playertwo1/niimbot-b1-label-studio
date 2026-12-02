use crate::barcode::render_code128_svg;
use crate::error::{LabelError, Result};
pub use crate::fonts::{
    resolve_family_name, FontResolutionReport, FontSourceKind, FontStore, MissingFontBehavior,
};
use crate::geometry::{
    canvas_rgba_to_1bit_bitmap, get_canvas_dims, get_effective_print_direction, get_profile_by_id,
    prepare_bitmap_for_b1, B1PrepareOptions, Bitmap1Bit, DitherAlgorithm, ImageDitherRegion,
};
use crate::icon_b1::{process_icon_for_b1, IconB1ProcessingOptions};
use crate::limits::{
    decode_base64_bounded, inspect_raster_dimensions_before_decode, validate_canvas_dims,
    validate_canvas_nodes, validate_raster_dims, validate_svg_bytes, MAX_CANVAS_DIM,
    MAX_IMAGE_DATA_URI_BYTES, MAX_IMAGE_ENCODED_BYTES, MAX_SVG_SIZE_BYTES,
};
use crate::model::{
    parse_canvas_json, CanvasNode, LabelMode, LabelPrintDirection, Template, TextHeightMode,
};
use crate::qr::{render_qr_rgba, QrEcLevel};
use cosmic_text::{
    Attrs, Buffer as TextBuffer, Color as TextColor, Family, Metrics, Shaping, Style as FontStyle,
    Weight, Wrap,
};
use regex::Regex;
use resvg::usvg;
use std::collections::BTreeMap;
use std::sync::OnceLock;
use tiny_skia::{
    Color as SkiaColor, FilterQuality, IntSize, LineCap, LineJoin, Paint, PathBuilder, Pixmap,
    PixmapPaint, Rect as SkiaRect, Stroke, Transform,
};

/// Replaces `{{name}}` placeholders matching `frontend/src/lib/canvas-utils.ts`.
pub fn apply_variables(text: &str, vars: &BTreeMap<String, String>) -> String {
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    let Some(re) = RE.get_or_init(|| Regex::new(r"\{\{(\w+)\}\}").ok()).as_ref() else {
        return text.to_string();
    };
    re.replace_all(text, |caps: &regex::Captures<'_>| {
        let name = &caps[1];
        vars.get(name)
            .cloned()
            .unwrap_or_else(|| format!("{{{{{name}}}}}"))
    })
    .into_owned()
}

/// Options controlling label rendering, font fallback strictness, and B1 window preparation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct RenderOptions {
    pub b1_prepare: B1PrepareOptions,
    /// When `true` (default via `render_label`), applies the 384-dot `prepare_bitmap_for_b1` crop.
    pub crop_to_b1: bool,
    /// Behavior when a requested text font family is missing from the active [`FontStore`].
    pub missing_font_behavior: MissingFontBehavior,
}

impl RenderOptions {
    pub fn b1_ready() -> Self {
        Self {
            b1_prepare: B1PrepareOptions::default(),
            crop_to_b1: true,
            missing_font_behavior: MissingFontBehavior::DeterministicFallback,
        }
    }
}

/// Rendering output including diagnostic warnings and font resolution reports.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RenderReport {
    pub bitmap: Bitmap1Bit,
    pub warnings: Vec<String>,
    pub font_resolutions: Vec<FontResolutionReport>,
}

/// Extension point for HTML label templates (implemented in Phase R8; unused in Phase R2).
pub trait HtmlRenderer {
    fn render_html_to_bitmap(
        &mut self,
        html: &str,
        width: u32,
        height: u32,
        print_direction: LabelPrintDirection,
        vars: &BTreeMap<String, String>,
    ) -> Result<Bitmap1Bit>;
}

/// Placeholder R8 HTML renderer returning [`LabelError::HtmlRendererNotImplemented`].
#[derive(Debug, Default, Clone, Copy)]
pub struct UnimplementedHtmlRenderer;

impl HtmlRenderer for UnimplementedHtmlRenderer {
    fn render_html_to_bitmap(
        &mut self,
        _html: &str,
        _width: u32,
        _height: u32,
        _print_direction: LabelPrintDirection,
        _vars: &BTreeMap<String, String>,
    ) -> Result<Bitmap1Bit> {
        Err(LabelError::HtmlRendererNotImplemented)
    }
}

/// Stateful production canvas-to-bitmap renderer reusing a loaded [`FontStore`].
pub struct CanvasRenderer {
    font_store: FontStore,
}

impl Default for CanvasRenderer {
    fn default() -> Self {
        Self::new(FontStore::from_system_fonts())
    }
}

impl CanvasRenderer {
    pub fn new(font_store: FontStore) -> Self {
        Self { font_store }
    }

    pub fn font_store_mut(&mut self) -> &mut FontStore {
        &mut self.font_store
    }

    /// Renders a [`Template`] with variable substitutions into a 1-bit B1-cropped [`Bitmap1Bit`].
    pub fn render_label(
        &mut self,
        model: &Template,
        vars: &BTreeMap<String, String>,
    ) -> Result<Bitmap1Bit> {
        self.render_label_with_options(model, vars, RenderOptions::b1_ready())
    }

    /// Renders a [`Template`] with configurable B1 preparation/cropping options.
    pub fn render_label_with_options(
        &mut self,
        model: &Template,
        vars: &BTreeMap<String, String>,
        options: RenderOptions,
    ) -> Result<Bitmap1Bit> {
        Ok(self.render_label_with_report(model, vars, options)?.bitmap)
    }

    /// Renders a [`Template`] returning both the 1-bit bitmap and font resolution warnings.
    pub fn render_label_with_report(
        &mut self,
        model: &Template,
        vars: &BTreeMap<String, String>,
        options: RenderOptions,
    ) -> Result<RenderReport> {
        if model.mode == LabelMode::Html {
            return Err(LabelError::HtmlRendererNotImplemented);
        }
        let profile = get_profile_by_id(&model.label_profile);
        let dims = get_canvas_dims(profile, model.display_orientation);
        let print_dir = get_effective_print_direction(profile, model.display_orientation);
        let nodes = match &model.canvas_json {
            Some(json) => parse_canvas_json(json)?,
            None => Vec::new(),
        };
        let mut merged_vars = BTreeMap::new();
        for v in &model.variables {
            if let Some(def) = &v.default {
                merged_vars.insert(v.name.clone(), def.clone());
            }
        }
        for (k, v) in vars {
            merged_vars.insert(k.clone(), v.clone());
        }

        self.render_canvas_nodes_with_report(
            &nodes,
            dims.w,
            dims.h,
            print_dir,
            &merged_vars,
            options,
        )
    }

    /// Renders raw [`CanvasNode`] slices for explicit canvas dimensions and print direction.
    pub fn render_canvas_nodes(
        &mut self,
        nodes: &[CanvasNode],
        canvas_w: u32,
        canvas_h: u32,
        print_direction: LabelPrintDirection,
        vars: &BTreeMap<String, String>,
    ) -> Result<Bitmap1Bit> {
        self.render_canvas_nodes_with_options(
            nodes,
            canvas_w,
            canvas_h,
            print_direction,
            vars,
            RenderOptions::b1_ready(),
        )
    }

    pub fn render_canvas_nodes_with_options(
        &mut self,
        nodes: &[CanvasNode],
        canvas_w: u32,
        canvas_h: u32,
        print_direction: LabelPrintDirection,
        vars: &BTreeMap<String, String>,
        options: RenderOptions,
    ) -> Result<Bitmap1Bit> {
        Ok(self
            .render_canvas_nodes_with_report(
                nodes,
                canvas_w,
                canvas_h,
                print_direction,
                vars,
                options,
            )?
            .bitmap)
    }

    /// Renders raw [`CanvasNode`] slices returning the 1-bit bitmap plus font warnings/resolutions.
    pub fn render_canvas_nodes_with_report(
        &mut self,
        nodes: &[CanvasNode],
        canvas_w: u32,
        canvas_h: u32,
        print_direction: LabelPrintDirection,
        vars: &BTreeMap<String, String>,
        options: RenderOptions,
    ) -> Result<RenderReport> {
        let (rgba, dither_regions, font_resolutions) = self.render_canvas_rgba_inner(
            nodes,
            canvas_w,
            canvas_h,
            vars,
            options.missing_font_behavior,
        )?;
        let raw_bitmap = canvas_rgba_to_1bit_bitmap(&rgba, canvas_w, canvas_h, &dither_regions)?;
        let bitmap = if options.crop_to_b1 {
            prepare_bitmap_for_b1(&raw_bitmap, print_direction, options.b1_prepare)?
        } else {
            raw_bitmap
        };
        let warnings = font_resolutions
            .iter()
            .filter_map(|r| r.warning.clone())
            .collect();
        Ok(RenderReport {
            bitmap,
            warnings,
            font_resolutions,
        })
    }

    /// Renders [`CanvasNode`] elements onto an opaque white `canvas_w x canvas_h` RGBA buffer and
    /// collects image-only dither regions (never dithering text, QR, barcodes, or SVG icons).
    pub fn render_canvas_rgba(
        &mut self,
        nodes: &[CanvasNode],
        canvas_w: u32,
        canvas_h: u32,
        vars: &BTreeMap<String, String>,
    ) -> Result<(Vec<u8>, Vec<ImageDitherRegion>)> {
        let (rgba, dither_regions, _) = self.render_canvas_rgba_inner(
            nodes,
            canvas_w,
            canvas_h,
            vars,
            MissingFontBehavior::DeterministicFallback,
        )?;
        Ok((rgba, dither_regions))
    }

    fn render_canvas_rgba_inner(
        &mut self,
        nodes: &[CanvasNode],
        canvas_w: u32,
        canvas_h: u32,
        vars: &BTreeMap<String, String>,
        missing_font_behavior: MissingFontBehavior,
    ) -> Result<(Vec<u8>, Vec<ImageDitherRegion>, Vec<FontResolutionReport>)> {
        validate_canvas_dims(canvas_w, canvas_h)?;
        validate_canvas_nodes(nodes)?;

        let mut pixmap = Pixmap::new(canvas_w, canvas_h)
            .ok_or_else(|| LabelError::Render(format!("Invalid canvas size {canvas_w}x{canvas_h}")))?;
        pixmap.fill(SkiaColor::WHITE);

        let mut dither_regions = Vec::new();
        let mut font_resolutions = Vec::new();

        for node in nodes {
            match node {
                CanvasNode::Rect {
                    x,
                    y,
                    width,
                    height,
                    rotation,
                    fill,
                    stroke,
                    stroke_width,
                    ..
                } => {
                    draw_rect_node(
                        &mut pixmap,
                        *x,
                        *y,
                        *width,
                        *height,
                        *rotation,
                        fill,
                        stroke,
                        *stroke_width,
                    );
                }
                CanvasNode::Circle {
                    x,
                    y,
                    radius_x,
                    radius_y,
                    fill,
                    stroke,
                    stroke_width,
                    rotation,
                    ..
                } => {
                    draw_ellipse_node(
                        &mut pixmap,
                        *x,
                        *y,
                        *radius_x,
                        *radius_y,
                        *rotation,
                        fill,
                        stroke,
                        *stroke_width,
                    );
                }
                CanvasNode::Line {
                    x,
                    y,
                    points,
                    stroke,
                    stroke_width,
                    rotation,
                    ..
                } => {
                    draw_line_node(
                        &mut pixmap,
                        *x,
                        *y,
                        points,
                        *rotation,
                        stroke,
                        *stroke_width,
                    );
                }
                CanvasNode::Text {
                    x,
                    y,
                    width,
                    rotation,
                    text,
                    font_size,
                    font_style,
                    font_family,
                    align,
                    fill,
                    height,
                    height_mode,
                    vertical_align,
                    ..
                } => {
                    let resolved = apply_variables(text, vars);
                    let font_res = self
                        .font_store
                        .resolve_font_checked(font_family, missing_font_behavior)?;
                    let resolved_family = font_res.resolved_family.clone();
                    font_resolutions.push(font_res);
                    draw_text_node(
                        &mut pixmap,
                        &mut self.font_store,
                        *x,
                        *y,
                        *width,
                        *height,
                        *height_mode,
                        vertical_align.as_deref(),
                        *rotation,
                        &resolved,
                        *font_size,
                        font_style,
                        &resolved_family,
                        align,
                        fill,
                    )?;
                }
                CanvasNode::Qr {
                    x,
                    y,
                    width,
                    height,
                    rotation,
                    content,
                    src,
                    error_correction_level,
                    ..
                } => {
                    let resolved = apply_variables(content, vars);
                    if !resolved.is_empty() {
                        let size_hint = width.round().max(1.0) as u32;
                        let ec = error_correction_level.unwrap_or(QrEcLevel::M);
                        let (rgba, iw, ih) = render_qr_rgba(&resolved, size_hint, ec)?;
                        draw_rgba_image(
                            &mut pixmap,
                            &rgba,
                            iw,
                            ih,
                            *x,
                            *y,
                            *width,
                            *height,
                            *rotation,
                            FilterQuality::Bilinear,
                        )?;
                    } else if !src.is_empty() {
                        draw_src_image(
                            &mut pixmap,
                            src,
                            *x,
                            *y,
                            *width,
                            *height,
                            *rotation,
                            None,
                        )?;
                    }
                }
                CanvasNode::Barcode {
                    x,
                    y,
                    width,
                    height,
                    rotation,
                    content,
                    src,
                    ..
                } => {
                    let resolved = apply_variables(content, vars);
                    if !resolved.is_empty() {
                        // The TS app feeds JsBarcode's SVG (`shape-rendering="crispEdges"`) to the canvas, so
                        // Chromium rasterizes the vector straight at the destination size.
                        let bar_h = height.round().max(1.0) as u32;
                        let svg = render_code128_svg(&resolved, bar_h)?;
                        draw_svg_string(&mut pixmap, &svg, *x, *y, *width, *height, *rotation)?;
                    } else if !src.is_empty() {
                        draw_src_image(
                            &mut pixmap,
                            src,
                            *x,
                            *y,
                            *width,
                            *height,
                            *rotation,
                            None,
                        )?;
                    }
                }
                CanvasNode::Image {
                    x,
                    y,
                    width,
                    height,
                    rotation,
                    src,
                    dither_algorithm,
                    dither_threshold,
                    b1_preparation,
                    ..
                } => {
                    if !src.is_empty() {
                        draw_src_image(
                            &mut pixmap,
                            src,
                            *x,
                            *y,
                            *width,
                            *height,
                            *rotation,
                            b1_preparation.as_ref(),
                        )?;
                    }
                    if b1_preparation.is_none() {
                        let alg = dither_algorithm.unwrap_or(DitherAlgorithm::Threshold);
                        let thresh = dither_threshold.unwrap_or(128);
                        if alg != DitherAlgorithm::Threshold || thresh != 128 {
                            dither_regions.push(ImageDitherRegion {
                                x: *x,
                                y: *y,
                                w: *width,
                                h: *height,
                                algorithm: alg,
                                threshold: thresh,
                            });
                        }
                    }
                }
            }
        }

        // Pixmap has opaque white background, so premultiplied RGBA equals straight RGBA.
        Ok((pixmap.data().to_vec(), dither_regions, font_resolutions))
    }
}

/// Convenience one-shot function rendering a [`Template`] using system fonts into a 1-bit B1 bitmap.
pub fn render_label(model: &Template, vars: &BTreeMap<String, String>) -> Result<Bitmap1Bit> {
    let mut renderer = CanvasRenderer::default();
    renderer.render_label(model, vars)
}

fn parse_css_color(spec: &str) -> Option<SkiaColor> {
    let s = spec.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("transparent") || s.eq_ignore_ascii_case("none") {
        return None;
    }
    if s.eq_ignore_ascii_case("black") {
        return Some(SkiaColor::BLACK);
    }
    if s.eq_ignore_ascii_case("white") {
        return Some(SkiaColor::WHITE);
    }
    if let Some(hex) = s.strip_prefix('#') {
        match hex.len() {
            3 => {
                let r = u8::from_str_radix(&hex[0..1], 16).ok()? * 17;
                let g = u8::from_str_radix(&hex[1..2], 16).ok()? * 17;
                let b = u8::from_str_radix(&hex[2..3], 16).ok()? * 17;
                return Some(SkiaColor::from_rgba8(r, g, b, 255));
            }
            6 => {
                let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
                let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
                let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
                return Some(SkiaColor::from_rgba8(r, g, b, 255));
            }
            8 => {
                let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
                let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
                let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
                let a = u8::from_str_radix(&hex[6..8], 16).ok()?;
                if a == 0 {
                    return None;
                }
                return Some(SkiaColor::from_rgba8(r, g, b, a));
            }
            _ => {}
        }
    }
    if let Some(inner) = s
        .strip_prefix("rgba(")
        .or_else(|| s.strip_prefix("rgb("))
        .and_then(|t| t.strip_suffix(')'))
    {
        let parts: Vec<&str> = inner.split(',').map(str::trim).collect();
        if parts.len() >= 3 {
            let r = parts[0].parse::<f32>().ok()?.clamp(0.0, 255.0) as u8;
            let g = parts[1].parse::<f32>().ok()?.clamp(0.0, 255.0) as u8;
            let b = parts[2].parse::<f32>().ok()?.clamp(0.0, 255.0) as u8;
            let a = if parts.len() >= 4 {
                let af = parts[3].parse::<f32>().ok()?.clamp(0.0, 1.0);
                if af == 0.0 {
                    return None;
                }
                (af * 255.0).round() as u8
            } else {
                255
            };
            return Some(SkiaColor::from_rgba8(r, g, b, a));
        }
    }
    Some(SkiaColor::BLACK)
}

#[allow(clippy::too_many_arguments)]
fn draw_rect_node(
    pixmap: &mut Pixmap,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    rotation: f64,
    fill: &str,
    stroke: &str,
    stroke_width: f64,
) {
    if width <= 0.0 || height <= 0.0 {
        return;
    }
    let Some(rect) = SkiaRect::from_xywh(0.0, 0.0, width as f32, height as f32) else {
        return;
    };
    let path = PathBuilder::from_rect(rect);
    let transform = Transform::from_rotate(rotation as f32).post_translate(x as f32, y as f32);

    if let Some(fill_color) = parse_css_color(fill) {
        let mut paint = Paint::default();
        paint.set_color(fill_color);
        paint.anti_alias = true;
        pixmap.fill_path(&path, &paint, tiny_skia::FillRule::Winding, transform, None);
    }

    if stroke_width > 0.0 {
        if let Some(stroke_color) = parse_css_color(stroke) {
            let mut paint = Paint::default();
            paint.set_color(stroke_color);
            paint.anti_alias = true;
            let skia_stroke = Stroke {
                width: stroke_width as f32,
                line_cap: LineCap::Butt,
                line_join: LineJoin::Miter,
                ..Stroke::default()
            };
            pixmap.stroke_path(&path, &paint, &skia_stroke, transform, None);
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn draw_ellipse_node(
    pixmap: &mut Pixmap,
    x: f64,
    y: f64,
    rx: f64,
    ry: f64,
    rotation: f64,
    fill: &str,
    stroke: &str,
    stroke_width: f64,
) {
    if rx <= 0.0 || ry <= 0.0 {
        return;
    }
    let Some(oval_rect) =
        SkiaRect::from_xywh(-(rx as f32), -(ry as f32), (rx * 2.0) as f32, (ry * 2.0) as f32)
    else {
        return;
    };
    let Some(path) = PathBuilder::from_oval(oval_rect) else {
        return;
    };
    let transform = Transform::from_rotate(rotation as f32).post_translate(x as f32, y as f32);

    if let Some(fill_color) = parse_css_color(fill) {
        let mut paint = Paint::default();
        paint.set_color(fill_color);
        paint.anti_alias = true;
        pixmap.fill_path(&path, &paint, tiny_skia::FillRule::Winding, transform, None);
    }

    if stroke_width > 0.0 {
        if let Some(stroke_color) = parse_css_color(stroke) {
            let mut paint = Paint::default();
            paint.set_color(stroke_color);
            paint.anti_alias = true;
            let skia_stroke = Stroke {
                width: stroke_width as f32,
                line_cap: LineCap::Butt,
                line_join: LineJoin::Miter,
                ..Stroke::default()
            };
            pixmap.stroke_path(&path, &paint, &skia_stroke, transform, None);
        }
    }
}

fn draw_line_node(
    pixmap: &mut Pixmap,
    x: f64,
    y: f64,
    points: &[f64],
    rotation: f64,
    stroke: &str,
    stroke_width: f64,
) {
    if points.len() < 4 || stroke_width <= 0.0 {
        return;
    }
    let Some(stroke_color) = parse_css_color(stroke) else {
        return;
    };
    let mut pb = PathBuilder::new();
    pb.move_to(points[0] as f32, points[1] as f32);
    for pair in points[2..].as_chunks::<2>().0 {
        pb.line_to(pair[0] as f32, pair[1] as f32);
    }
    let Some(path) = pb.finish() else {
        return;
    };
    let transform = Transform::from_rotate(rotation as f32).post_translate(x as f32, y as f32);
    let mut paint = Paint::default();
    paint.set_color(stroke_color);
    paint.anti_alias = true;
    let skia_stroke = Stroke {
        width: stroke_width as f32,
        line_cap: LineCap::Butt,
        line_join: LineJoin::Miter,
        ..Stroke::default()
    };
    pixmap.stroke_path(&path, &paint, &skia_stroke, transform, None);
}

#[allow(clippy::too_many_arguments)]
fn draw_text_node(
    pixmap: &mut Pixmap,
    font_store: &mut FontStore,
    x: f64,
    y: f64,
    width: f64,
    height: Option<f64>,
    height_mode: Option<TextHeightMode>,
    vertical_align: Option<&str>,
    rotation: f64,
    text: &str,
    font_size: f64,
    font_style: &str,
    resolved_family: &str,
    align: &str,
    fill: &str,
) -> Result<()> {
    let Some(color) = parse_css_color(fill) else {
        return Ok(());
    };
    if text.is_empty() || font_size <= 0.0 || width <= 0.0 {
        return Ok(());
    }
    if text.len() > crate::limits::MAX_TEXT_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "Texto expandido de {} bytes excede o limite de {} bytes.",
            text.len(),
            crate::limits::MAX_TEXT_BYTES
        )));
    }
    crate::limits::validate_finite_range(
        "text.fontSize",
        font_size,
        crate::limits::MIN_FONT_SIZE,
        crate::limits::MAX_FONT_SIZE,
    )?;

    let color_u8 = color.to_color_u8();
    let r_c = color_u8.red() as f32;
    let g_c = color_u8.green() as f32;
    let b_c = color_u8.blue() as f32;
    let base_alpha = color_u8.alpha() as f32 / 255.0;

    let fs = font_size as f32;
    // Konva Text default lineHeight = 1.0
    let line_h = fs;
    let metrics = Metrics::new(fs, line_h);

    let style_lower = font_style.to_ascii_lowercase();
    let weight = if style_lower.contains("bold") {
        Weight::BOLD
    } else {
        Weight::NORMAL
    };
    let style = if style_lower.contains("italic") {
        FontStyle::Italic
    } else {
        FontStyle::Normal
    };

    let (font_system, swash_cache) = font_store.split_mut_for_family(resolved_family);

    let mut buf = TextBuffer::new(font_system, metrics);
    // Konva's default wrap ("word") splits on whitespace and only breaks mid-token if a whole
    // word exceeds box width; prevent UAX #14 breaks after `/` (e.g. `__/__/____`) via U+2060.
    let konva_text = if text.contains('/') {
        text.replace('/', "/\u{2060}")
    } else {
        text.to_string()
    };
    buf.set_wrap(Wrap::WordOrGlyph);
    buf.set_size(Some(width as f32), None);
    let attrs = Attrs::new()
        .family(Family::Name(resolved_family))
        .weight(weight)
        .style(style);
    buf.set_text(&konva_text, &attrs, Shaping::Advanced, None);
    buf.shape_until_scroll(font_system, false);

    // Konva drops lines that would exceed an explicit `height` (e.g. `heightMode: 'manual'`)
    // before computing `textHeight` and `verticalAlign` offset.
    let manual_box_h = match (height_mode, height) {
        (Some(TextHeightMode::Manual), Some(h)) if h > 0.0 => Some(h as f32),
        (_, Some(h)) if height_mode.is_none() && h > 0.0 => Some(h as f32),
        _ => None,
    };

    let mut kept_runs = Vec::new();
    for run in buf.layout_runs() {
        if let Some(box_h) = manual_box_h {
            let next_h = ((kept_runs.len() + 1) as f32) * line_h;
            if next_h > box_h + 0.01 && !kept_runs.is_empty() {
                break;
            }
            if next_h > box_h + 0.01 && box_h < line_h - 0.01 {
                break;
            }
        }
        kept_runs.push(run);
    }

    let line_count = kept_runs.len();
    let total_h = (line_count as f32) * line_h;
    let y_off = if let Some(box_h) = manual_box_h {
        match vertical_align {
            Some("middle") => (box_h - total_h) / 2.0,
            Some("bottom") => box_h - total_h,
            _ => 0.0,
        }
    } else {
        0.0
    };

    let text_color = TextColor::rgba(
        color_u8.red(),
        color_u8.green(),
        color_u8.blue(),
        color_u8.alpha(),
    );

    let has_rotation = rotation.abs() > 1e-6;
    let rad = (rotation * std::f64::consts::PI / 180.0) as f32;
    let cos_r = rad.cos();
    let sin_r = rad.sin();

    // Collect glyph runs first to satisfy borrow checker with swash_cache.
    struct GlyphDraw {
        phys_x: i32,
        phys_y: i32,
        cache_key: cosmic_text::CacheKey,
    }
    let mut draws = Vec::new();

    for (line_idx, run) in kept_runs.iter().enumerate() {
        let x_off = match align {
            "center" => (width as f32 - run.line_w) / 2.0,
            "right" => width as f32 - run.line_w,
            _ => 0.0,
        };
        // Konva places each line at `y_off + line_idx * line_h` with `textBaseline = 'middle'` at `fs / 2.0`.
        let konva_baseline_y = y_off + (line_idx as f32) * line_h + fs * 0.805;
        let _ = run.line_y;
        for glyph in run.glyphs.iter() {
            let phys = if has_rotation {
                glyph.physical((x_off, konva_baseline_y), 1.0)
            } else {
                glyph.physical((x as f32 + x_off, y as f32 + konva_baseline_y), 1.0)
            };
            draws.push(GlyphDraw {
                phys_x: phys.x,
                phys_y: phys.y,
                cache_key: phys.cache_key,
            });
        }
    }

    if !has_rotation {
        let pw = pixmap.width() as i32;
        let ph = pixmap.height() as i32;
        let data = pixmap.data_mut();
        for g in draws {
            swash_cache.with_pixels(font_system, g.cache_key, text_color, |gx, gy, c| {
                let px = g.phys_x + gx;
                let py = g.phys_y + gy;
                if px >= 0 && py >= 0 && px < pw && py < ph {
                    let a = (c.a() as f32 / 255.0) * base_alpha;
                    if a > 0.0 {
                        let idx = ((py as usize) * (pw as usize) + (px as usize)) * 4;
                        data[idx] =
                            (data[idx] as f32 * (1.0 - a) + r_c * a).round().clamp(0.0, 255.0) as u8;
                        data[idx + 1] = (data[idx + 1] as f32 * (1.0 - a) + g_c * a)
                            .round()
                            .clamp(0.0, 255.0) as u8;
                        data[idx + 2] = (data[idx + 2] as f32 * (1.0 - a) + b_c * a)
                            .round()
                            .clamp(0.0, 255.0) as u8;
                        data[idx + 3] = 255;
                    }
                }
            });
        }
    } else {
        // Render rotated text into a scratch pixmap with padding around local origin (0,0), then composite rotated.
        let pad_f = (fs * 1.5).ceil();
        let scratch_w_i = (width.ceil() as i64).saturating_add(pad_f as i64 * 2).max(16);
        let scratch_h_i = (total_h.ceil() as i64)
            .saturating_add(pad_f as i64 * 2)
            .saturating_add((y_off.abs().ceil() as i64).saturating_mul(2))
            .max(16);
        if scratch_w_i > MAX_CANVAS_DIM as i64 || scratch_h_i > MAX_CANVAS_DIM as i64 {
            return Err(LabelError::LimitExceeded(format!(
                "Buffer de texto rotacionado ({scratch_w_i}x{scratch_h_i}) excede o limite de {MAX_CANVAS_DIM}x{MAX_CANVAS_DIM}."
            )));
        }
        let pad = pad_f as i32;
        let scratch_w = scratch_w_i as u32;
        let scratch_h = scratch_h_i as u32;
        validate_canvas_dims(scratch_w, scratch_h)?;
        let mut scratch = Pixmap::new(scratch_w, scratch_h).ok_or_else(|| {
            LabelError::LimitExceeded(format!(
                "Falha ao alocar buffer temporário de texto rotacionado ({scratch_w}x{scratch_h})."
            ))
        })?;
        let sw = scratch_w as i32;
        let sh = scratch_h as i32;
        let sdata = scratch.data_mut();
        for g in draws {
            swash_cache.with_pixels(font_system, g.cache_key, text_color, |gx, gy, c| {
                let px = g.phys_x + gx + pad;
                let py = g.phys_y + gy + pad;
                if px >= 0 && py >= 0 && px < sw && py < sh {
                    let a = (c.a() as f32 / 255.0) * base_alpha;
                    if a > 0.0 {
                        let idx = ((py as usize) * (sw as usize) + (px as usize)) * 4;
                        let prev_a = sdata[idx + 3] as f32 / 255.0;
                        let out_a = (a + prev_a * (1.0 - a)).min(1.0);
                        sdata[idx] = (r_c * out_a).round().clamp(0.0, 255.0) as u8;
                        sdata[idx + 1] = (g_c * out_a).round().clamp(0.0, 255.0) as u8;
                        sdata[idx + 2] = (b_c * out_a).round().clamp(0.0, 255.0) as u8;
                        sdata[idx + 3] = (out_a * 255.0).round().clamp(0.0, 255.0) as u8;
                    }
                }
            });
        }
        let _ = (cos_r, sin_r);
        let tr = Transform::from_translate(-(pad as f32), -(pad as f32))
            .post_rotate(rotation as f32)
            .post_translate(x as f32, y as f32);
        pixmap.draw_pixmap(
            0,
            0,
            scratch.as_ref(),
            &PixmapPaint {
                quality: FilterQuality::Bilinear,
                ..PixmapPaint::default()
            },
            tr,
            None,
        );
    }
    Ok(())
}

fn percent_decode(input: &str) -> Result<String> {
    let bytes = input.as_bytes();
    if bytes.len() > MAX_SVG_SIZE_BYTES.saturating_mul(3) {
        return Err(LabelError::LimitExceeded(format!(
            "Data URI de {} bytes excede o limite de SVG permitido.",
            bytes.len()
        )));
    }
    let mut out = Vec::with_capacity(bytes.len().min(MAX_SVG_SIZE_BYTES));
    let mut i = 0usize;
    while i < bytes.len() {
        if out.len() >= MAX_SVG_SIZE_BYTES {
            return Err(LabelError::LimitExceeded(format!(
                "SVG decodificado excede o limite máximo de {MAX_SVG_SIZE_BYTES} bytes."
            )));
        }
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3])
                .map_err(|e| LabelError::Image(format!("Invalid percent encoding: {e}")))?;
            if let Ok(val) = u8::from_str_radix(hex, 16) {
                out.push(val);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).map_err(|e| LabelError::Image(format!("Invalid UTF-8 in data URI: {e}")))
}

enum DecodedSource {
    Svg(String),
    Raster { rgba: Vec<u8>, width: u32, height: u32 },
}

fn decode_image_source(src: &str) -> Result<DecodedSource> {
    let trimmed = src.trim();
    if trimmed.len() > MAX_IMAGE_DATA_URI_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "Fonte de imagem ({} bytes) excede o limite de {MAX_IMAGE_DATA_URI_BYTES} bytes.",
            trimmed.len()
        )));
    }
    if trimmed.starts_with('<') {
        validate_svg_bytes(trimmed)?;
        return Ok(DecodedSource::Svg(trimmed.to_string()));
    }
    if let Some(rest) = trimmed.strip_prefix("data:") {
        let Some((header, payload)) = rest.split_once(',') else {
            return Err(LabelError::Image("Invalid data URI without comma".into()));
        };
        let header_lower = header.to_ascii_lowercase();
        let is_base64 = header_lower.contains(";base64");
        if header_lower.starts_with("image/svg+xml") {
            let svg = if is_base64 {
                let raw = decode_base64_bounded(payload, MAX_SVG_SIZE_BYTES)?;
                String::from_utf8(raw)
                    .map_err(|e| LabelError::Image(format!("Invalid UTF-8 SVG: {e}")))?
            } else {
                percent_decode(payload)?
            };
            validate_svg_bytes(&svg)?;
            return Ok(DecodedSource::Svg(svg));
        }
        if header_lower.starts_with("image/") && is_base64 {
            let raw = decode_base64_bounded(payload, MAX_IMAGE_ENCODED_BYTES)?;
            inspect_raster_dimensions_before_decode(&raw)?;
            let img = image::load_from_memory(&raw)
                .map_err(|e| LabelError::Image(format!("Failed to decode raster image: {e}")))?;
            let rgba_img = img.to_rgba8();
            let (w, h) = rgba_img.dimensions();
            validate_raster_dims(w, h)?;
            return Ok(DecodedSource::Raster {
                rgba: rgba_img.into_raw(),
                width: w,
                height: h,
            });
        }
    }
    Err(LabelError::Image(
        "Unsupported image source (expected SVG or base64 data URI)".into(),
    ))
}

#[allow(clippy::too_many_arguments)]
fn draw_rgba_image(
    pixmap: &mut Pixmap,
    rgba: &[u8],
    img_w: u32,
    img_h: u32,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    rotation: f64,
    quality: FilterQuality,
) -> Result<()> {
    if img_w == 0 || img_h == 0 || width <= 0.0 || height <= 0.0 {
        return Ok(());
    }
    validate_raster_dims(img_w, img_h)?;
    let size = IntSize::from_wh(img_w, img_h)
        .ok_or_else(|| LabelError::Image("Invalid image dimensions".into()))?;
    // Convert straight RGBA -> premultiplied RGBA as required by tiny_skia::PixmapRef.
    let mut premul = rgba.to_vec();
    for px in premul.as_chunks_mut::<4>().0 {
        let a = px[3] as u16;
        if a < 255 {
            px[0] = ((px[0] as u16 * a + 127) / 255) as u8;
            px[1] = ((px[1] as u16 * a + 127) / 255) as u8;
            px[2] = ((px[2] as u16 * a + 127) / 255) as u8;
        }
    }
    let img_pixmap = Pixmap::from_vec(premul, size)
        .ok_or_else(|| LabelError::Image("Failed to construct pixmap from RGBA".into()))?;
    let sx = (width as f32) / (img_w as f32);
    let sy = (height as f32) / (img_h as f32);
    let tr = Transform::from_scale(sx, sy)
        .post_rotate(rotation as f32)
        .post_translate(x as f32, y as f32);
    pixmap.draw_pixmap(
        0,
        0,
        img_pixmap.as_ref(),
        &PixmapPaint {
            quality,
            ..PixmapPaint::default()
        },
        tr,
        None,
    );
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn draw_svg_string(
    pixmap: &mut Pixmap,
    svg: &str,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    rotation: f64,
) -> Result<()> {
    let tree = usvg::Tree::from_str(svg, &usvg::Options::default())
        .map_err(|e| LabelError::InvalidSvg(e.to_string()))?;
    let size = tree.size();
    if !size.width().is_finite() || !size.height().is_finite() || size.width() <= 0.0 || size.height() <= 0.0 {
        return Err(LabelError::InvalidSvg("SVG com dimensões inválidas ou nulas.".into()));
    }
    let tr = Transform::from_scale((width as f32) / size.width(), (height as f32) / size.height())
        .post_rotate(rotation as f32)
        .post_translate(x as f32, y as f32);
    resvg::render(&tree, tr, &mut pixmap.as_mut());
    Ok(())
}

fn draw_src_image(
    pixmap: &mut Pixmap,
    src: &str,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    rotation: f64,
    b1_preparation: Option<&crate::model::ImageB1Preparation>,
) -> Result<()> {
    if width <= 0.0 || height <= 0.0 {
        return Ok(());
    }
    match decode_image_source(src)? {
        DecodedSource::Svg(svg_str) => {
            let opt = usvg::Options::default();
            let tree = usvg::Tree::from_str(&svg_str, &opt)
                .map_err(|e| LabelError::InvalidSvg(e.to_string()))?;
            let svg_size = tree.size();
            if !svg_size.width().is_finite()
                || !svg_size.height().is_finite()
                || svg_size.width() <= 0.0
                || svg_size.height() <= 0.0
            {
                return Err(LabelError::InvalidSvg(
                    "SVG com dimensões inválidas ou nulas.".into(),
                ));
            }
            if let Some(prep) = b1_preparation {
                // Rasterize SVG first if b1_preparation was requested on an SVG node.
                let rw = width.round().max(1.0) as u32;
                let rh = height.round().max(1.0) as u32;
                validate_raster_dims(rw, rh)?;
                let mut tmp = Pixmap::new(rw, rh)
                    .ok_or_else(|| LabelError::Image("Invalid SVG target size".into()))?;
                let tr = Transform::from_scale(
                    rw as f32 / svg_size.width(),
                    rh as f32 / svg_size.height(),
                );
                resvg::render(&tree, tr, &mut tmp.as_mut());
                let processed = process_icon_for_b1(
                    tmp.data(),
                    rw,
                    rh,
                    &IconB1ProcessingOptions {
                        crop: prep.crop.clone(),
                        object_width: rw,
                        object_height: rh,
                        threshold: prep.threshold,
                        thickening: prep.thickening,
                    },
                )?;
                draw_rgba_image(
                    pixmap,
                    &processed.rgba,
                    processed.bitmap.width,
                    processed.bitmap.height,
                    x,
                    y,
                    width,
                    height,
                    rotation,
                    FilterQuality::Bilinear,
                )?;
            } else {
                let sx = (width as f32) / svg_size.width();
                let sy = (height as f32) / svg_size.height();
                let tr = Transform::from_scale(sx, sy)
                    .post_rotate(rotation as f32)
                    .post_translate(x as f32, y as f32);
                resvg::render(&tree, tr, &mut pixmap.as_mut());
            }
        }
        DecodedSource::Raster {
            rgba,
            width: iw,
            height: ih,
        } => {
            if let Some(prep) = b1_preparation {
                let obj_w = width.round().max(1.0) as u32;
                let obj_h = height.round().max(1.0) as u32;
                validate_raster_dims(obj_w, obj_h)?;
                let processed = process_icon_for_b1(
                    &rgba,
                    iw,
                    ih,
                    &IconB1ProcessingOptions {
                        crop: prep.crop.clone(),
                        object_width: obj_w,
                        object_height: obj_h,
                        threshold: prep.threshold,
                        thickening: prep.thickening,
                    },
                )?;
                draw_rgba_image(
                    pixmap,
                    &processed.rgba,
                    processed.bitmap.width,
                    processed.bitmap.height,
                    x,
                    y,
                    width,
                    height,
                    rotation,
                    FilterQuality::Bilinear,
                )?;
            } else {
                draw_rgba_image(
                    pixmap,
                    &rgba,
                    iw,
                    ih,
                    x,
                    y,
                    width,
                    height,
                    rotation,
                    FilterQuality::Bilinear,
                )?;
            }
        }
    }
    Ok(())
}
