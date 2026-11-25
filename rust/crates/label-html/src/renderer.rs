use crate::limits::{validate_html_and_css_bounds, HtmlLimits};
use crate::net::{AssetAccessPolicy, StrictOfflineNetProvider};
use crate::preprocess::experimental_preprocess_tables_to_grid;
use crate::profile::{validate_html_profile, HtmlValidationReport};
use anyrender::ImageRenderer;
use anyrender_vello_cpu::VelloCpuImageRenderer;
use blitz_dom::{DocumentConfig, StyleThreading};
use blitz_html::HtmlDocument;
use blitz_paint::paint_scene;
use blitz_traits::shell::{ColorScheme, Viewport};
use label_core::geometry::{
    prepare_bitmap_for_b1, rgba_to_1bit_bitmap, B1PrepareOptions, Bitmap1Bit,
};
use label_core::limits::validate_canvas_dims;
use label_core::{
    apply_variables, FontStore, HtmlRenderer, LabelError, LabelPrintDirection, Result,
};
use parley::fontique::{Blob, Collection, CollectionOptions, GenericFamily};
use parley::FontContext;
use std::collections::BTreeMap;
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant};

/// Escapes `&`, `<`, `>`, `"`, `'` matching `escapeHtml()` in `frontend/src/lib/canvas-utils.ts`.
pub fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

/// Replaces `{{name}}` placeholders with HTML-escaped variable values, matching
/// `frontend/src/lib/html-renderer.ts`. Unknown placeholders remain unchanged.
pub fn substitute_html_variables(html: &str, vars: &BTreeMap<String, String>) -> String {
    if vars.is_empty() && !html.contains("{{") {
        return html.to_string();
    }
    let escaped: BTreeMap<String, String> = vars
        .iter()
        .map(|(k, v)| (k.clone(), escape_html(v)))
        .collect();
    apply_variables(html, &escaped)
}

/// Options controlling HTML rendering, offline asset policy, limits, and B1 window cropping.
#[derive(Debug, Clone)]
pub struct HtmlRenderOptions {
    pub b1_prepare: B1PrepareOptions,
    /// When `true` (default), crops the `rgba_to_1bit_bitmap` result to the 384-dot B1 printhead window.
    pub crop_to_b1: bool,
    /// Optional base URL for resolving relative asset URLs (default `None` -> `"about:blank"`).
    pub base_url: Option<String>,
    /// Filesystem/network policy (defaults to [`AssetAccessPolicy::StrictOffline`]).
    pub asset_policy: AssetAccessPolicy,
    /// Optional in-memory embedded assets (keyed by URL or relative path) accessible offline.
    pub embedded_assets: BTreeMap<String, Arc<[u8]>>,
    /// Anti-DoS bounds and render timeout.
    pub limits: HtmlLimits,
    /// When `true` (default), returns `Err(LabelError::LimitExceeded(_))` if a subresource (e.g.
    /// oversized `data:image/png`) exceeds `limits`.
    pub fail_on_resource_limit: bool,
    /// **EXPERIMENTAL / UNRELIABLE (OFF by default):** enables heuristic `<table> -> CSS Grid`
    /// rewriting. Scored **0/10 PASS** on blind validation of unseen tables in R0-D; keep `false`
    /// in production and rely on [`validate_html_profile`] warnings instead.
    pub experimental_table_grid_preprocess: bool,
}

impl Default for HtmlRenderOptions {
    fn default() -> Self {
        Self {
            b1_prepare: B1PrepareOptions::default(),
            crop_to_b1: true,
            base_url: None,
            asset_policy: AssetAccessPolicy::StrictOffline,
            embedded_assets: BTreeMap::new(),
            limits: HtmlLimits::default(),
            fail_on_resource_limit: true,
            experimental_table_grid_preprocess: false,
        }
    }
}

/// Output of [`BlitzHtmlRenderer::render_html_with_report`], including 1-bit bitmap, straight
/// white-composited RGBA buffer (for UI preview), profile warnings, and blocked URLs.
#[derive(Debug, Clone)]
pub struct HtmlRenderReport {
    pub bitmap: Bitmap1Bit,
    pub preview_rgba: Vec<u8>,
    pub preview_width: u32,
    pub preview_height: u32,
    pub validation: HtmlValidationReport,
    pub blocked_urls: Vec<String>,
    pub elapsed_ms: f64,
}

fn build_parley_font_context(include_system_fonts: bool) -> FontContext {
    let mut collection = Collection::new(CollectionOptions {
        shared: false,
        system_fonts: include_system_fonts,
    });

    // Register all 25 embedded curated Google Fonts (49 TTFs) from label-core.
    let mut store = FontStore::embedded_only();
    let db = store.font_system_mut().db();
    for face in db.faces() {
        if face.index == 0 {
            db.with_face_data(face.id, |bytes, _| {
                let blob = Blob::new(Arc::new(bytes.to_vec()));
                collection.register_fonts(blob, None);
            });
        }
    }

    // Configure deterministic generic fallbacks if OS fonts are absent or in embedded_only mode.
    if !include_system_fonts || collection.family_id("Arial").is_none() {
        let sans_ids: Vec<_> = ["Inter", "Roboto", "Open Sans"]
            .iter()
            .filter_map(|name| collection.family_id(name))
            .collect();
        if !sans_ids.is_empty() {
            collection.append_generic_families(GenericFamily::SansSerif, sans_ids.into_iter());
        }
    }
    if !include_system_fonts || collection.family_id("Courier New").is_none() {
        let mono_ids: Vec<_> = ["Courier Prime", "JetBrains Mono", "Roboto Mono"]
            .iter()
            .filter_map(|name| collection.family_id(name))
            .collect();
        if !mono_ids.is_empty() {
            collection.append_generic_families(GenericFamily::Monospace, mono_ids.into_iter());
        }
    }
    if !include_system_fonts || collection.family_id("Times New Roman").is_none() {
        let serif_ids: Vec<_> = ["Lora", "Merriweather"]
            .iter()
            .filter_map(|name| collection.family_id(name))
            .collect();
        if !serif_ids.is_empty() {
            collection.append_generic_families(GenericFamily::Serif, serif_ids.into_iter());
        }
    }
    if !include_system_fonts {
        let cursive_ids: Vec<_> = ["Caveat", "Pacifico"]
            .iter()
            .filter_map(|name| collection.family_id(name))
            .collect();
        if !cursive_ids.is_empty() {
            collection.append_generic_families(GenericFamily::Cursive, cursive_ids.into_iter());
        }
    }

    FontContext {
        collection,
        ..FontContext::default()
    }
}

fn check_deadline(start: Instant, timeout: Duration) -> Result<()> {
    if !timeout.is_zero() && start.elapsed() > timeout {
        return Err(LabelError::LimitExceeded(format!(
            "Timeout de renderização HTML ({} ms) excedido.",
            timeout.as_millis()
        )));
    }
    Ok(())
}

fn render_blitz_rgba_inner(
    html: &str,
    width: u32,
    height: u32,
    font_ctx: FontContext,
    options: &HtmlRenderOptions,
    start: Instant,
) -> Result<(Vec<u8>, Vec<String>)> {
    let net_provider = Arc::new(StrictOfflineNetProvider::new(
        options.limits,
        options.asset_policy.clone(),
        options.embedded_assets.clone(),
    ));

    let config = DocumentConfig {
        viewport: Some(Viewport::new(width, height, 1.0, ColorScheme::Light)),
        base_url: options.base_url.clone(),
        net_provider: Some(net_provider.clone()),
        font_ctx: Some(font_ctx),
        style_threading: StyleThreading::Sequential,
        ..Default::default()
    };

    check_deadline(start, options.limits.render_timeout)?;
    let mut doc = HtmlDocument::from_html(html, config);

    for _ in 0..4 {
        check_deadline(start, options.limits.render_timeout)?;
        doc.handle_messages();
    }
    check_deadline(start, options.limits.render_timeout)?;
    doc.resolve(0.0);
    for _ in 0..2 {
        check_deadline(start, options.limits.render_timeout)?;
        doc.handle_messages();
    }
    check_deadline(start, options.limits.render_timeout)?;
    doc.resolve(0.0);

    if options.fail_on_resource_limit {
        if let Some(err_msg) = net_provider.take_limit_error() {
            return Err(LabelError::LimitExceeded(err_msg));
        }
    }

    check_deadline(start, options.limits.render_timeout)?;
    let mut renderer = VelloCpuImageRenderer::new(width, height);
    let mut rgba = Vec::new();
    renderer.render_to_vec(
        |scene| {
            paint_scene(scene, &mut doc, 1.0, width, height, 0, 0);
        },
        &mut rgba,
    );
    check_deadline(start, options.limits.render_timeout)?;

    // VelloCpuImageRenderer outputs premultiplied RGBA; composite onto opaque white so
    // `rgba_to_1bit_bitmap` receives straight white-composited RGBA matching Chromium/Canvas.
    let (rgba_pixels, _) = rgba.as_chunks_mut::<4>();
    for px in rgba_pixels {
        let a = px[3] as f32 / 255.0;
        let r = (px[0] as f32 + 255.0 * (1.0 - a))
            .round()
            .clamp(0.0, 255.0) as u8;
        let g = (px[1] as f32 + 255.0 * (1.0 - a))
            .round()
            .clamp(0.0, 255.0) as u8;
        let b = (px[2] as f32 + 255.0 * (1.0 - a))
            .round()
            .clamp(0.0, 255.0) as u8;
        px[0] = r;
        px[1] = g;
        px[2] = b;
        px[3] = 255;
    }

    Ok((rgba, net_provider.blocked_urls()))
}

/// Stateful production HTML-to-1-bit renderer backed by Blitz 0.3 (`floats` enabled) +
/// `anyrender_vello_cpu`.
///
/// Pre-warms `parley::FontContext` once with all 25 embedded curated Google Fonts from
/// `label-core` plus host OS fonts (`Arial`, `Courier New`, `Consolas`, etc.).
pub struct BlitzHtmlRenderer {
    base_font_ctx: FontContext,
    default_options: HtmlRenderOptions,
}

impl Default for BlitzHtmlRenderer {
    fn default() -> Self {
        Self::new()
    }
}

impl BlitzHtmlRenderer {
    /// Creates a renderer pre-warmed with the 25 embedded curated fonts from `label-core`
    /// plus host OS system fonts (`Arial`, `Courier New`, etc.) and strict offline policy.
    pub fn new() -> Self {
        Self {
            base_font_ctx: build_parley_font_context(true),
            default_options: HtmlRenderOptions::default(),
        }
    }

    /// Creates a renderer using ONLY the 25 embedded curated fonts from `label-core` (no OS fonts),
    /// with deterministic generic fallbacks (`Inter`, `Courier Prime`, `Lora`, `Caveat`).
    pub fn embedded_only() -> Self {
        Self {
            base_font_ctx: build_parley_font_context(false),
            default_options: HtmlRenderOptions::default(),
        }
    }

    pub fn with_options(options: HtmlRenderOptions) -> Self {
        Self {
            base_font_ctx: build_parley_font_context(true),
            default_options: options,
        }
    }

    pub fn default_options(&self) -> &HtmlRenderOptions {
        &self.default_options
    }

    pub fn default_options_mut(&mut self) -> &mut HtmlRenderOptions {
        &mut self.default_options
    }

    /// Renders HTML with `{{var}}` substitution using the renderer's default options and returns
    /// the full [`HtmlRenderReport`] (bitmap, preview RGBA, validation warnings, blocked URLs).
    pub fn render_html_with_report(
        &mut self,
        html: &str,
        width: u32,
        height: u32,
        print_direction: LabelPrintDirection,
        vars: &BTreeMap<String, String>,
    ) -> Result<HtmlRenderReport> {
        let opts = self.default_options.clone();
        self.render_html_with_options(html, width, height, print_direction, vars, &opts)
    }

    /// Renders HTML with explicit [`HtmlRenderOptions`].
    pub fn render_html_with_options(
        &mut self,
        html: &str,
        width: u32,
        height: u32,
        print_direction: LabelPrintDirection,
        vars: &BTreeMap<String, String>,
        options: &HtmlRenderOptions,
    ) -> Result<HtmlRenderReport> {
        let start = Instant::now();
        validate_canvas_dims(width, height)?;

        if html.len() > options.limits.max_html_bytes {
            return Err(LabelError::LimitExceeded(format!(
                "HTML de {} bytes excede o limite máximo de {} bytes.",
                html.len(),
                options.limits.max_html_bytes
            )));
        }

        let processed_html = substitute_html_variables(html, vars);
        if processed_html.len() > options.limits.max_html_bytes {
            return Err(LabelError::LimitExceeded(format!(
                "HTML após substituição de variáveis ({} bytes) excede o limite máximo de {} bytes.",
                processed_html.len(),
                options.limits.max_html_bytes
            )));
        }

        validate_html_and_css_bounds(&processed_html, &options.limits)?;
        let validation = validate_html_profile(&processed_html);

        let effective_html = if options.experimental_table_grid_preprocess {
            experimental_preprocess_tables_to_grid(&processed_html)
        } else {
            processed_html
        };

        let timeout = options.limits.render_timeout;
        let (preview_rgba, blocked_urls) = if timeout.is_zero() {
            render_blitz_rgba_inner(
                &effective_html,
                width,
                height,
                self.base_font_ctx.clone(),
                options,
                start,
            )?
        } else {
            let font_ctx = self.base_font_ctx.clone();
            let opts_cloned = options.clone();
            let (tx, rx) = mpsc::sync_channel::<Result<(Vec<u8>, Vec<String>)>>(1);
            let spawn_res = std::thread::Builder::new()
                .name("label-html-blitz".to_string())
                .spawn(move || {
                    let res = render_blitz_rgba_inner(
                        &effective_html,
                        width,
                        height,
                        font_ctx,
                        &opts_cloned,
                        start,
                    );
                    let _ = tx.send(res);
                });
            if let Err(e) = spawn_res {
                return Err(LabelError::Render(format!(
                    "Falha ao iniciar worker de renderização HTML: {e}"
                )));
            }
            let remaining = timeout.saturating_sub(start.elapsed());
            match rx.recv_timeout(remaining.max(Duration::from_millis(1))) {
                Ok(res) => res?,
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    return Err(LabelError::LimitExceeded(format!(
                        "Timeout de renderização HTML ({} ms) excedido.",
                        timeout.as_millis()
                    )));
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    return Err(LabelError::Render(
                        "Worker de renderização HTML encerrou inesperadamente.".to_string(),
                    ));
                }
            }
        };

        let raw_bitmap = rgba_to_1bit_bitmap(&preview_rgba, width, height)?;
        let bitmap = if options.crop_to_b1 {
            prepare_bitmap_for_b1(&raw_bitmap, print_direction, options.b1_prepare)?
        } else {
            raw_bitmap
        };

        Ok(HtmlRenderReport {
            bitmap,
            preview_rgba,
            preview_width: width,
            preview_height: height,
            validation,
            blocked_urls,
            elapsed_ms: start.elapsed().as_secs_f64() * 1000.0,
        })
    }
}

impl HtmlRenderer for BlitzHtmlRenderer {
    fn render_html_to_bitmap(
        &mut self,
        html: &str,
        width: u32,
        height: u32,
        print_direction: LabelPrintDirection,
        vars: &BTreeMap<String, String>,
    ) -> Result<Bitmap1Bit> {
        Ok(self
            .render_html_with_report(html, width, height, print_direction, vars)?
            .bitmap)
    }
}
