//! Preview rendering engine: 1-bit B1 bitmap (via `label-core::render`), tonal RGBA,
//! offline SVG icon thumbnails, image import encoding, and assisted text-fit.

use base64::Engine as _;
use label_assets::svg_import::{import_svg_icon, SvgImportOptions};
use label_core::geometry::{
    get_canvas_dims, get_effective_print_direction, get_profile_by_id, B1PrepareOptions,
    Bitmap1Bit,
};
use label_core::limits::{
    MAX_IMAGE_DATA_URI_BYTES, MAX_IMAGE_ENCODED_BYTES, MAX_RASTER_DIM, MAX_RASTER_PIXELS,
    MAX_SVG_SIZE_BYTES,
};
use label_core::model::{parse_canvas_json, CanvasNode, LabelDisplayOrientation, LabelMode, Template, Variable};
use label_core::{
    apply_variables, sanitize_svg_icon, suggest_text_fit, CanvasRenderer, CosmicTextMeasurer,
    FontStore, LabelError, RenderOptions, Result, TextFitRegion, TextFitResult, TextFitTypography,
};
use label_html::{validate_html_profile, BlitzHtmlRenderer, HtmlRenderOptions, HtmlValidationReport};
use resvg::{tiny_skia, usvg};
use std::collections::BTreeMap;

use crate::geometry::{estimate_text_height, is_node_visible};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum PreviewMode {
    #[default]
    B1,
    Tonal,
}

/// Rendered preview artifacts for a label snapshot.
///
/// `b1_bitmap` is produced by `label_core::CanvasRenderer::render_canvas_nodes_with_report`
/// with `RenderOptions::b1_ready()` — the exact same 1-bit bitmap sent to the printer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PreviewSnapshot {
    pub b1_bitmap: Bitmap1Bit,
    pub tonal_rgba: Vec<u8>,
    pub canvas_w: u32,
    pub canvas_h: u32,
    pub warnings: Vec<String>,
    pub html_validation: Option<HtmlValidationReport>,
    pub blocked_urls: Vec<String>,
    pub black_pixels: usize,
    pub revision: u64,
}

/// Stateful renderer wrapper reusing loaded system + embedded fonts across frames.
pub struct PreviewEngine {
    renderer: CanvasRenderer,
    html_renderer: Option<BlitzHtmlRenderer>,
    revision: u64,
}

impl Default for PreviewEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl PreviewEngine {
    pub fn new() -> Self {
        Self {
            renderer: CanvasRenderer::new(FontStore::from_system_fonts()),
            html_renderer: None,
            revision: 0,
        }
    }

    fn ensure_html_renderer(&mut self) -> &mut BlitzHtmlRenderer {
        self.html_renderer
            .get_or_insert_with(BlitzHtmlRenderer::new)
    }

    pub fn merged_vars(
        template_vars: &[Variable],
        user_vars: &BTreeMap<String, String>,
    ) -> BTreeMap<String, String> {
        let mut merged = BTreeMap::new();
        for v in template_vars {
            if let Some(def) = &v.default {
                merged.insert(v.name.clone(), def.clone());
            }
        }
        for (k, v) in user_vars {
            merged.insert(k.clone(), v.clone());
        }
        merged
    }

    /// Renders visible canvas nodes into both tonal canvas RGBA (`canvas_w x canvas_h`)
    /// and the exact B1 1-bit bitmap (`RenderOptions::b1_ready()`).
    pub fn render_nodes(
        &mut self,
        nodes: &[CanvasNode],
        profile_id: &str,
        orientation: LabelDisplayOrientation,
        template_vars: &[Variable],
        user_vars: &BTreeMap<String, String>,
    ) -> Result<PreviewSnapshot> {
        self.render_nodes_with_b1_options(
            nodes,
            profile_id,
            orientation,
            template_vars,
            user_vars,
            B1PrepareOptions::default(),
        )
    }

    /// Renders visible canvas nodes applying material-calibrated [`B1PrepareOptions`] offsets.
    pub fn render_nodes_with_b1_options(
        &mut self,
        nodes: &[CanvasNode],
        profile_id: &str,
        orientation: LabelDisplayOrientation,
        template_vars: &[Variable],
        user_vars: &BTreeMap<String, String>,
        b1_prepare: B1PrepareOptions,
    ) -> Result<PreviewSnapshot> {
        let profile = get_profile_by_id(profile_id);
        let dims = get_canvas_dims(profile, orientation);
        let print_dir = get_effective_print_direction(profile, orientation);
        let merged = Self::merged_vars(template_vars, user_vars);

        let visible_nodes: Vec<CanvasNode> = nodes
            .iter()
            .filter(|n| is_node_visible(n))
            .cloned()
            .collect();

        let mut render_opts = RenderOptions::b1_ready();
        render_opts.b1_prepare = b1_prepare;

        let report = self.renderer.render_canvas_nodes_with_report(
            &visible_nodes,
            dims.w,
            dims.h,
            print_dir,
            &merged,
            render_opts,
        )?;

        let (tonal_rgba, _) =
            self.renderer
                .render_canvas_rgba(&visible_nodes, dims.w, dims.h, &merged)?;

        self.revision = self.revision.saturating_add(1);
        let black_pixels = report.bitmap.black_pixel_count();

        Ok(PreviewSnapshot {
            b1_bitmap: report.bitmap,
            tonal_rgba,
            canvas_w: dims.w,
            canvas_h: dims.h,
            warnings: report.warnings,
            html_validation: None,
            blocked_urls: Vec::new(),
            black_pixels,
            revision: self.revision,
        })
    }

    /// Renders an HTML/CSS template via `label-html` (`BlitzHtmlRenderer`) into both tonal RGBA
    /// and the exact B1 1-bit bitmap, plus non-blocking CSS profile validation warnings.
    pub fn render_html(
        &mut self,
        html: &str,
        profile_id: &str,
        orientation: LabelDisplayOrientation,
        template_vars: &[Variable],
        user_vars: &BTreeMap<String, String>,
    ) -> Result<PreviewSnapshot> {
        self.render_html_with_b1_options(
            html,
            profile_id,
            orientation,
            template_vars,
            user_vars,
            B1PrepareOptions::default(),
        )
    }

    /// Renders an HTML/CSS template applying material-calibrated [`B1PrepareOptions`] offsets.
    pub fn render_html_with_b1_options(
        &mut self,
        html: &str,
        profile_id: &str,
        orientation: LabelDisplayOrientation,
        template_vars: &[Variable],
        user_vars: &BTreeMap<String, String>,
        b1_prepare: B1PrepareOptions,
    ) -> Result<PreviewSnapshot> {
        let profile = get_profile_by_id(profile_id);
        let dims = get_canvas_dims(profile, orientation);
        let print_dir = get_effective_print_direction(profile, orientation);
        let merged = Self::merged_vars(template_vars, user_vars);

        let html_renderer = self.ensure_html_renderer();
        let mut opts: HtmlRenderOptions = html_renderer.default_options().clone();
        opts.b1_prepare = b1_prepare;

        let report =
            html_renderer.render_html_with_options(html, dims.w, dims.h, print_dir, &merged, &opts)?;

        self.revision = self.revision.saturating_add(1);
        let black_pixels = report.bitmap.black_pixel_count();
        let mut warnings: Vec<String> = report
            .validation
            .warnings
            .iter()
            .map(|w| format!("{}: {}", w.feature, w.message))
            .collect();
        for url in &report.blocked_urls {
            warnings.push(format!("Recurso externo bloqueado offline: {url}"));
        }

        Ok(PreviewSnapshot {
            b1_bitmap: report.bitmap,
            tonal_rgba: report.preview_rgba,
            canvas_w: report.preview_width,
            canvas_h: report.preview_height,
            warnings,
            html_validation: Some(report.validation),
            blocked_urls: report.blocked_urls,
            black_pixels,
            revision: self.revision,
        })
    }

    /// Renders a lightweight tonal RGBA thumbnail for a `Template` (used in gallery/versions).
    pub fn render_template_thumbnail(&mut self, tpl: &Template) -> Result<(Vec<u8>, u32, u32)> {
        let profile = get_profile_by_id(&tpl.label_profile);
        let dims = get_canvas_dims(profile, tpl.display_orientation);
        let mut vars = BTreeMap::new();
        for v in &tpl.variables {
            if let Some(ref d) = v.default {
                vars.insert(v.name.clone(), d.clone());
            }
        }
        if let Some(first_row) = tpl.print_rows.first() {
            for (k, v) in first_row {
                vars.insert(k.clone(), v.clone());
            }
        }

        match tpl.mode {
            LabelMode::Canvas => {
                let nodes = match tpl.canvas_json.as_deref() {
                    Some(cj) => parse_canvas_json(cj)?,
                    None => Vec::new(),
                };
                let visible: Vec<CanvasNode> =
                    nodes.into_iter().filter(is_node_visible).collect();
                let (rgba, _) =
                    self.renderer
                        .render_canvas_rgba(&visible, dims.w, dims.h, &vars)?;
                Ok((rgba, dims.w, dims.h))
            }
            LabelMode::Html => {
                let html = tpl.html.as_deref().unwrap_or("");
                let print_dir = get_effective_print_direction(profile, tpl.display_orientation);
                let report = self.ensure_html_renderer().render_html_with_report(
                    html,
                    dims.w,
                    dims.h,
                    print_dir,
                    &vars,
                )?;
                Ok((report.preview_rgba, report.preview_width, report.preview_height))
            }
        }
    }

    /// Validates HTML profile non-blockingly without running full Blitz rasterization.
    pub fn validate_html_only(html: &str) -> HtmlValidationReport {
        validate_html_profile(html)
    }

    /// Runs `label_core::suggest_text_fit` for an arbitrary text box using real loaded font metrics.
    pub fn suggest_text_fit_region(
        &mut self,
        text: &str,
        region: TextFitRegion,
        typography: &TextFitTypography,
    ) -> TextFitResult {
        let clamped_region = TextFitRegion {
            width: region.width.clamp(16.0, 2000.0),
            height: region.height.clamp(16.0, 2000.0),
        };
        let normalized = TextFitTypography {
            font_size: typography.font_size,
            font_family: typography.font_family.clone(),
            font_style: if typography.font_style.trim().is_empty() {
                "normal".to_string()
            } else {
                typography.font_style.clone()
            },
            line_height_multiplier: typography.line_height_multiplier,
        };
        let mut measurer = CosmicTextMeasurer::new(self.renderer.font_store_mut());
        suggest_text_fit(text, clamped_region, &normalized, &mut measurer)
    }

    /// Runs `label_core::suggest_text_fit` on a selected text node using real font metrics.
    pub fn suggest_text_fit_for_node(
        &mut self,
        node: &CanvasNode,
        template_vars: &[Variable],
        user_vars: &BTreeMap<String, String>,
    ) -> Option<TextFitResult> {
        let CanvasNode::Text {
            text,
            width,
            height,
            font_size,
            font_family,
            font_style,
            ..
        } = node
        else {
            return None;
        };

        let merged = Self::merged_vars(template_vars, user_vars);
        let resolved_text = apply_variables(text, &merged);
        let box_h = estimate_text_height(&resolved_text, *width, *font_size, *height).max(16.0);
        Some(self.suggest_text_fit_region(
            &resolved_text,
            TextFitRegion {
                width: *width,
                height: box_h,
            },
            &TextFitTypography {
                font_size: *font_size,
                font_family: font_family.clone(),
                font_style: font_style.clone(),
                line_height_multiplier: 1.2,
            },
        ))
    }
}

/// Converts a 1-bit `Bitmap1Bit` (`0` = black ink, `255` = white paper) into straight RGBA8.
pub fn b1_bitmap_to_rgba(bitmap: &Bitmap1Bit) -> Vec<u8> {
    let mut rgba = Vec::with_capacity(bitmap.data.len() * 4);
    for &px in &bitmap.data {
        let c = if px < 128 { 0 } else { 255 };
        rgba.extend_from_slice(&[c, c, c, 255]);
    }
    rgba
}

/// Rasterizes a sanitized SVG string onto a white `side x side` square RGBA buffer, offline.
pub fn render_svg_thumbnail(svg: &str, side: u32) -> Option<(Vec<u8>, u32, u32)> {
    if side == 0 || svg.len() > MAX_SVG_SIZE_BYTES {
        return None;
    }
    let sanitized = sanitize_svg_icon(svg);
    if !sanitized.valid {
        return None;
    }
    let opt = usvg::Options::default();
    let tree = usvg::Tree::from_str(&sanitized.sanitized_svg, &opt).ok()?;
    let tree_size = tree.size();
    let tw = tree_size.width();
    let th = tree_size.height();
    if tw <= 0.0 || th <= 0.0 {
        return None;
    }

    let mut pixmap = tiny_skia::Pixmap::new(side, side)?;
    pixmap.fill(tiny_skia::Color::WHITE);

    let pad = (side as f32) * 0.14;
    let avail = ((side as f32) - pad * 2.0).max(1.0);
    let scale = (avail / tw).min(avail / th);
    let tx = (side as f32 - tw * scale) * 0.5;
    let ty = (side as f32 - th * scale) * 0.5;
    let transform = tiny_skia::Transform::from_scale(scale, scale).post_translate(tx, ty);
    resvg::render(&tree, transform, &mut pixmap.as_mut());

    Some((pixmap.take(), side, side))
}

/// Reads image header dimensions (`into_dimensions`) and enforces strict `image::Limits`
/// (`MAX_RASTER_DIM` / `MAX_RASTER_PIXELS`) BEFORE allocating pixel buffers (E2).
pub fn decode_bounded_image(
    bytes: &[u8],
    expected_format: Option<image::ImageFormat>,
) -> Result<image::DynamicImage> {
    if bytes.is_empty() {
        return Err(LabelError::Image("Arquivo de imagem vazio.".into()));
    }
    if bytes.len() > MAX_IMAGE_ENCODED_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "Imagem de {} bytes excede o limite máximo de {} bytes.",
            bytes.len(),
            MAX_IMAGE_ENCODED_BYTES
        )));
    }
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(MAX_RASTER_DIM);
    limits.max_image_height = Some(MAX_RASTER_DIM);
    limits.max_alloc = Some(MAX_RASTER_PIXELS * 4);

    let make_reader = || -> Result<image::ImageReader<std::io::Cursor<&[u8]>>> {
        match expected_format {
            Some(fmt) => Ok(image::ImageReader::with_format(
                std::io::Cursor::new(bytes),
                fmt,
            )),
            None => image::ImageReader::new(std::io::Cursor::new(bytes))
                .with_guessed_format()
                .map_err(|e| LabelError::Image(format!("Falha ao identificar formato da imagem: {e}"))),
        }
    };

    let mut header = make_reader()?;
    header.limits(limits.clone());
    let (w, h) = header.into_dimensions().map_err(|e| {
        LabelError::LimitExceeded(format!(
            "Dimensões da imagem inválidas ou acima do limite de {MAX_RASTER_DIM}×{MAX_RASTER_DIM}: {e}"
        ))
    })?;
    if w == 0
        || h == 0
        || w > MAX_RASTER_DIM
        || h > MAX_RASTER_DIM
        || (u64::from(w) * u64::from(h)) > MAX_RASTER_PIXELS
    {
        return Err(LabelError::LimitExceeded(format!(
            "Dimensões da imagem ({w}×{h}) fora dos limites permitidos (máximo {MAX_RASTER_DIM}×{MAX_RASTER_DIM})."
        )));
    }

    let mut reader = make_reader()?;
    reader.limits(limits);
    reader
        .decode()
        .map_err(|e| LabelError::Image(format!("Falha ao decodificar imagem: {e}")))
}

/// Validates and converts an uploaded image file (`.png`, `.jpg`, `.jpeg`, `.svg`) into a
/// canvas-ready `data:` URI along with suggested natural `(width, height)`.
pub fn encode_image_bytes_to_data_uri(bytes: &[u8], file_name: &str) -> Result<(String, u32, u32)> {
    if bytes.is_empty() {
        return Err(LabelError::Image("Arquivo de imagem vazio.".into()));
    }

    let lower_name = file_name.to_ascii_lowercase();
    let looks_like_svg = lower_name.ends_with(".svg") || {
        let head = String::from_utf8_lossy(&bytes[..bytes.len().min(256)]);
        let trimmed = head.trim_start();
        trimmed.starts_with("<svg") || trimmed.starts_with("<?xml")
    };

    if looks_like_svg {
        if bytes.len() > MAX_SVG_SIZE_BYTES {
            return Err(LabelError::LimitExceeded(format!(
                "SVG de {} bytes excede o limite de {} bytes.",
                bytes.len(),
                MAX_SVG_SIZE_BYTES
            )));
        }
        let svg_str = std::str::from_utf8(bytes)
            .map_err(|_| LabelError::InvalidSvg("Arquivo SVG não é UTF-8 válido.".into()))?;
        let imported = import_svg_icon(svg_str, SvgImportOptions::default())?;
        let data_uri = svg_to_data_url(&imported.sanitized_svg);
        if data_uri.len() > MAX_IMAGE_DATA_URI_BYTES {
            return Err(LabelError::LimitExceeded(
                "SVG sanitizado excede o limite de URI do canvas.".into(),
            ));
        }
        let w = imported.icon_width.clamp(24, 160);
        let h = imported.icon_height.clamp(24, 160);
        return Ok((data_uri, w, h));
    }

    let dyn_img = decode_bounded_image(bytes, None)?;
    let w = dyn_img.width();
    let h = dyn_img.height();

    let mut png_bytes = Vec::new();
    {
        use image::ImageEncoder as _;
        let rgba = dyn_img.to_rgba8();
        let encoder = image::codecs::png::PngEncoder::new(&mut png_bytes);
        encoder
            .write_image(rgba.as_raw(), w, h, image::ExtendedColorType::Rgba8)
            .map_err(|e| LabelError::Image(format!("Falha ao codificar PNG: {e}")))?;
    }

    let b64 = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    let data_uri = format!("data:image/png;base64,{b64}");
    if data_uri.len() > MAX_IMAGE_DATA_URI_BYTES {
        return Err(LabelError::LimitExceeded(
            "Imagem codificada excede o limite de tamanho para o canvas.".into(),
        ));
    }

    Ok((data_uri, w, h))
}

fn svg_to_data_url(svg: &str) -> String {
    let mut out = String::from("data:image/svg+xml;utf8,");
    for b in svg.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
            out.push(b as char);
        } else {
            out.push('%');
            out.push_str(&format!("{b:02X}"));
        }
    }
    out
}
