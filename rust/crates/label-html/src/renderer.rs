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
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{mpsc, Arc, Condvar, Mutex, OnceLock};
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

fn is_dangerous_css_char(ch: char) -> bool {
    ch.is_control()
        || matches!(
            ch,
            '\\' | ';'
                | ':'
                | '{'
                | '}'
                | '('
                | ')'
                | '"'
                | '\''
                | '/'
                | '*'
                | '!'
                | '<'
                | '>'
                | '&'
                | '='
                | '@'
        )
}

/// Escapes a variable value for safe interpolation inside a CSS declaration value
/// (`style="..."` attribute or `<style>...</style>` block) — mitigation for **H1**.
///
/// Uses CSS Syntax Level 3 hex escapes (`\XX `) for characters that could inject new CSS
/// declarations (`;`), rules (`{`, `}`), comments (`/*`, `*/`), CSS functions (`(`, `)`),
/// or break out of HTML `style="..."` quotes (`"`, `'`, `<`, `>`, `&`).
/// Safe CSS value tokens such as `#000`, `16px`, `100%`, `bold`, and `1px solid #000`
/// are preserved verbatim.
pub fn escape_css_value(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        if ch == '\0' {
            out.push_str("\\fffd ");
        } else if is_dangerous_css_char(ch) {
            use std::fmt::Write as _;
            let _ = write!(out, "\\{:x} ", ch as u32);
        } else {
            out.push(ch);
        }
    }
    out
}

/// Strictly validates that a variable value interpolated into a CSS context (`style="..."` or
/// `<style>`) contains no CSS-injection or HTML-breaking characters (**H1**).
pub fn validate_css_value(input: &str) -> Result<()> {
    if let Some(bad) = input.chars().find(|&ch| is_dangerous_css_char(ch)) {
        return Err(LabelError::Render(format!(
            "Valor de variável em contexto CSS contém caractere não permitido ({bad:?}); \
             use VariableSubstitutionMode::ContextAwareCss ou remova tokens CSS."
        )));
    }
    Ok(())
}

/// Strategy for substituting `{{var}}` placeholders in HTML templates (**H1**).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum VariableSubstitutionMode {
    /// Escapes HTML entities (`&`, `<`, `>`, `"`, `'`) everywhere, matching the TypeScript
    /// frontend `html-renderer.ts`.
    ///
    /// **Security Note (H1):** `{{var}}` inside `style="..."` or `<style>` can still inject CSS
    /// declarations (e.g. `;position:absolute;background:#000`). Prefer
    /// [`VariableSubstitutionMode::ContextAwareCss`] when variables come from untrusted input.
    HtmlOnly,
    /// Escapes HTML entities in text/regular attributes and automatically applies
    /// [`escape_css_value`] to `{{var}}` inside `style="..."` / `style='...'` attributes and
    /// `<style>...</style>` blocks.
    #[default]
    ContextAwareCss,
    /// Escapes HTML entities outside CSS contexts and fails with `Err(LabelError::Render(_))` if
    /// any `{{var}}` inside `style="..."` or `<style>...</style>` fails [`validate_css_value`].
    StrictCssValidation,
}

/// Replaces `{{name}}` placeholders with HTML-escaped variable values, matching
/// `frontend/src/lib/html-renderer.ts`. Unknown placeholders remain unchanged.
///
/// **Security Note (H1):** This helper only performs HTML entity escaping (`escape_html`) and does
/// not neutralize CSS syntax (`;`, `:`, `{`, `}`) when a placeholder sits inside `style="..."` or
/// `<style>`. For CSS-safe substitution, use [`substitute_html_variables_context_aware`],
/// [`substitute_html_variables_with_mode`], or [`escape_css_value`].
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

fn parse_placeholder_at(s: &str) -> Option<(usize, &str)> {
    let rest = s.strip_prefix("{{")?;
    let mut name_len = 0usize;
    for ch in rest.chars() {
        if ch.is_alphanumeric() || ch == '_' {
            name_len += ch.len_utf8();
        } else {
            break;
        }
    }
    if name_len == 0 {
        return None;
    }
    let after_name = &rest[name_len..];
    if after_name.starts_with("}}") {
        Some((2 + name_len + 2, &rest[..name_len]))
    } else {
        None
    }
}

fn emit_substituted_span(
    span: &str,
    vars: &BTreeMap<String, String>,
    in_css_context: bool,
    mode: VariableSubstitutionMode,
    out: &mut String,
) -> Result<()> {
    let mut idx = 0usize;
    while idx < span.len() {
        if span.as_bytes()[idx] == b'{' {
            if let Some((total_len, name)) = parse_placeholder_at(&span[idx..]) {
                if let Some(val) = vars.get(name) {
                    if in_css_context {
                        match mode {
                            VariableSubstitutionMode::HtmlOnly => out.push_str(&escape_html(val)),
                            VariableSubstitutionMode::ContextAwareCss => {
                                out.push_str(&escape_css_value(val));
                            }
                            VariableSubstitutionMode::StrictCssValidation => {
                                validate_css_value(val)?;
                                out.push_str(&escape_html(val));
                            }
                        }
                    } else {
                        out.push_str(&escape_html(val));
                    }
                } else {
                    out.push_str(&span[idx..idx + total_len]);
                }
                idx += total_len;
                continue;
            }
        }
        if let Some(ch) = span[idx..].chars().next() {
            out.push(ch);
            idx += ch.len_utf8();
        } else {
            break;
        }
    }
    Ok(())
}

fn find_ascii_ci_str(haystack: &str, needle_lower: &str, from: usize) -> Option<usize> {
    let h = haystack.as_bytes();
    let n = needle_lower.as_bytes();
    if n.is_empty() || from + n.len() > h.len() {
        return None;
    }
    for i in from..=(h.len() - n.len()) {
        if h[i..i + n.len()]
            .iter()
            .zip(n.iter())
            .all(|(a, b)| a.to_ascii_lowercase() == *b)
        {
            return Some(i);
        }
    }
    None
}

/// Replaces `{{name}}` placeholders with context-aware escaping (**H1**):
/// - Outside CSS (`<div>{{var}}</div>`, `title="{{var}}"`): escapes HTML via [`escape_html`].
/// - Inside `style="..."` / `style='...'` attributes or `<style>...</style>` blocks:
///   uses [`escape_css_value`] (in [`VariableSubstitutionMode::ContextAwareCss`]) or
///   [`validate_css_value`] (in [`VariableSubstitutionMode::StrictCssValidation`]).
pub fn substitute_html_variables_with_mode(
    html: &str,
    vars: &BTreeMap<String, String>,
    mode: VariableSubstitutionMode,
) -> Result<String> {
    if matches!(mode, VariableSubstitutionMode::HtmlOnly) {
        return Ok(substitute_html_variables(html, vars));
    }
    if vars.is_empty() && !html.contains("{{") {
        return Ok(html.to_string());
    }

    let bytes = html.as_bytes();
    let mut out = String::with_capacity(html.len());
    let mut i = 0usize;
    let mut in_style_block = false;

    while i < bytes.len() {
        if in_style_block {
            if let Some(close_pos) = find_ascii_ci_str(html, "</style", i) {
                emit_substituted_span(&html[i..close_pos], vars, true, mode, &mut out)?;
                let tag_end = bytes[close_pos..]
                    .iter()
                    .position(|&b| b == b'>')
                    .map_or(bytes.len(), |rel| close_pos + rel + 1);
                out.push_str(&html[close_pos..tag_end]);
                i = tag_end;
                in_style_block = false;
            } else {
                emit_substituted_span(&html[i..], vars, true, mode, &mut out)?;
                break;
            }
            continue;
        }

        if bytes[i] == b'<' {
            if bytes[i..].starts_with(b"<!--") {
                let end = find_ascii_ci_str(html, "-->", i + 4).map_or(bytes.len(), |pos| pos + 3);
                emit_substituted_span(&html[i..end], vars, false, mode, &mut out)?;
                i = end;
                continue;
            }
            if bytes.get(i + 1).is_some_and(|b| b.is_ascii_alphabetic()) {
                let name_start = i + 1;
                let mut name_end = name_start;
                while name_end < bytes.len()
                    && (bytes[name_end].is_ascii_alphanumeric()
                        || bytes[name_end] == b'-'
                        || bytes[name_end] == b':')
                {
                    name_end += 1;
                }
                let tag_name = &html[name_start..name_end];
                out.push_str(&html[i..name_end]);
                i = name_end;

                while i < bytes.len() {
                    if bytes[i].is_ascii_whitespace() {
                        let ws_start = i;
                        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                            i += 1;
                        }
                        out.push_str(&html[ws_start..i]);
                        continue;
                    }
                    if bytes[i] == b'>' {
                        out.push('>');
                        i += 1;
                        if tag_name.eq_ignore_ascii_case("style") {
                            in_style_block = true;
                        }
                        break;
                    }
                    if bytes[i] == b'/' && bytes.get(i + 1) == Some(&b'>') {
                        out.push_str("/>");
                        i += 2;
                        break;
                    }

                    // Parse attribute name
                    let attr_start = i;
                    while i < bytes.len()
                        && !bytes[i].is_ascii_whitespace()
                        && !matches!(bytes[i], b'=' | b'>' | b'/')
                    {
                        i += 1;
                    }
                    if i == attr_start {
                        // Unexpected byte inside tag (e.g. stray '/' or '{{' outside attr value)
                        let ch_len = html[i..].chars().next().map_or(1, char::len_utf8);
                        emit_substituted_span(&html[i..i + ch_len], vars, false, mode, &mut out)?;
                        i += ch_len;
                        continue;
                    }
                    let attr_name = &html[attr_start..i];
                    out.push_str(attr_name);

                    let ws_eq_start = i;
                    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                        i += 1;
                    }
                    if bytes.get(i) != Some(&b'=') {
                        out.push_str(&html[ws_eq_start..i]);
                        continue;
                    }
                    i += 1; // consume '='
                    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                        i += 1;
                    }
                    out.push_str(&html[ws_eq_start..i]);

                    let is_style_attr = attr_name.eq_ignore_ascii_case("style");
                    if let Some(&q @ (b'"' | b'\'')) = bytes.get(i) {
                        out.push(q as char);
                        i += 1;
                        let val_start = i;
                        while i < bytes.len() && bytes[i] != q {
                            i += 1;
                        }
                        emit_substituted_span(
                            &html[val_start..i],
                            vars,
                            is_style_attr,
                            mode,
                            &mut out,
                        )?;
                        if i < bytes.len() && bytes[i] == q {
                            out.push(q as char);
                            i += 1;
                        }
                    } else {
                        let val_start = i;
                        while i < bytes.len() && !bytes[i].is_ascii_whitespace() && bytes[i] != b'>'
                        {
                            i += 1;
                        }
                        emit_substituted_span(
                            &html[val_start..i],
                            vars,
                            is_style_attr,
                            mode,
                            &mut out,
                        )?;
                    }
                }
                continue;
            }
        }

        // Plain HTML text or closing/special tag: scan up to the next '<'
        let next_lt = bytes[i..]
            .iter()
            .position(|&b| b == b'<')
            .map_or(bytes.len(), |rel| i + rel);
        let end = if next_lt == i { i + 1 } else { next_lt };
        emit_substituted_span(&html[i..end], vars, false, mode, &mut out)?;
        i = end;
    }

    Ok(out)
}

/// Convenience wrapper for [`substitute_html_variables_with_mode`] using
/// [`VariableSubstitutionMode::ContextAwareCss`].
pub fn substitute_html_variables_context_aware(
    html: &str,
    vars: &BTreeMap<String, String>,
) -> String {
    substitute_html_variables_with_mode(html, vars, VariableSubstitutionMode::ContextAwareCss)
        .unwrap_or_else(|_| substitute_html_variables(html, vars))
}

struct RenderSlot {
    busy: Mutex<bool>,
    cv: Condvar,
}

struct RenderSlotGuard<'a> {
    slot: &'a RenderSlot,
}

impl Drop for RenderSlotGuard<'_> {
    fn drop(&mut self) {
        IN_FLIGHT_RENDER_COUNT.fetch_sub(1, Ordering::SeqCst);
        let mut busy = self
            .slot
            .busy
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *busy = false;
        self.slot.cv.notify_one();
    }
}

impl RenderSlot {
    fn acquire_blocking(&self) -> RenderSlotGuard<'static>
    where
        Self: 'static,
    {
        let mut busy = self
            .busy
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        while *busy {
            busy = self
                .cv
                .wait(busy)
                .unwrap_or_else(|poisoned| poisoned.into_inner());
        }
        *busy = true;
        IN_FLIGHT_RENDER_COUNT.fetch_add(1, Ordering::SeqCst);
        // SAFETY/lifetime: global_render_slot() is &'static
        RenderSlotGuard {
            slot: global_render_slot(),
        }
    }

    fn acquire_timeout(&self, timeout: Duration) -> Result<RenderSlotGuard<'static>>
    where
        Self: 'static,
    {
        let deadline = Instant::now() + timeout;
        let mut busy = self
            .busy
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        while *busy {
            let rem = deadline.saturating_duration_since(Instant::now());
            if rem.is_zero() {
                return Err(LabelError::LimitExceeded(
                    "Outro render HTML ainda está em execução (limite de 1 render simultâneo em voo)."
                        .to_string(),
                ));
            }
            let (guard, wait_res) = self
                .cv
                .wait_timeout(busy, rem)
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            busy = guard;
            if *busy && wait_res.timed_out() {
                return Err(LabelError::LimitExceeded(
                    "Outro render HTML ainda está em execução (limite de 1 render simultâneo em voo)."
                        .to_string(),
                ));
            }
        }
        *busy = true;
        IN_FLIGHT_RENDER_COUNT.fetch_add(1, Ordering::SeqCst);
        Ok(RenderSlotGuard {
            slot: global_render_slot(),
        })
    }
}

static GLOBAL_RENDER_SLOT: OnceLock<RenderSlot> = OnceLock::new();
static IN_FLIGHT_RENDER_COUNT: AtomicUsize = AtomicUsize::new(0);

fn global_render_slot() -> &'static RenderSlot {
    GLOBAL_RENDER_SLOT.get_or_init(|| RenderSlot {
        busy: Mutex::new(false),
        cv: Condvar::new(),
    })
}

/// Returns the number of HTML renders currently in flight (`0` or `1`, enforcing **H2**).
pub fn in_flight_render_count() -> usize {
    IN_FLIGHT_RENDER_COUNT.load(Ordering::SeqCst)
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
    /// Controls how `{{var}}` placeholders are escaped in HTML vs CSS contexts (**H1**).
    /// Defaults to [`VariableSubstitutionMode::ContextAwareCss`].
    pub variable_mode: VariableSubstitutionMode,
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
            variable_mode: VariableSubstitutionMode::ContextAwareCss,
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

        let processed_html =
            substitute_html_variables_with_mode(html, vars, options.variable_mode)?;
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
        let font_ctx = self.base_font_ctx.clone();
        let opts_cloned = options.clone();
        let (preview_rgba, blocked_urls) = run_with_render_slot(timeout, start, move || {
            render_blitz_rgba_inner(
                &effective_html,
                width,
                height,
                font_ctx,
                &opts_cloned,
                start,
            )
        })?;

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

fn run_with_render_slot<T, F>(timeout: Duration, start: Instant, work: F) -> Result<T>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T> + Send + 'static,
{
    if timeout.is_zero() {
        let _slot_guard = global_render_slot().acquire_blocking();
        return work();
    }

    let remaining = timeout.saturating_sub(start.elapsed());
    if remaining.is_zero() {
        return Err(LabelError::LimitExceeded(format!(
            "Timeout de renderização HTML ({} ms) excedido.",
            timeout.as_millis()
        )));
    }

    let slot_guard = global_render_slot().acquire_timeout(remaining)?;
    let remaining = timeout.saturating_sub(start.elapsed());
    if remaining.is_zero() {
        drop(slot_guard);
        return Err(LabelError::LimitExceeded(format!(
            "Timeout de renderização HTML ({} ms) excedido.",
            timeout.as_millis()
        )));
    }

    let (tx, rx) = mpsc::sync_channel::<Result<T>>(1);
    let spawn_res = std::thread::Builder::new()
        .name("label-html-blitz".to_string())
        .spawn(move || {
            let guard = slot_guard;
            let res = work();
            // Release the slot and decrement IN_FLIGHT_RENDER_COUNT before notifying the caller
            // so post-return checks and immediate back-to-back renders never observe a stale slot.
            drop(guard);
            let _ = tx.send(res);
        });
    if let Err(e) = spawn_res {
        return Err(LabelError::Render(format!(
            "Falha ao iniciar worker de renderização HTML: {e}"
        )));
    }

    let remaining = timeout.saturating_sub(start.elapsed());
    match rx.recv_timeout(remaining.max(Duration::from_millis(1))) {
        Ok(res) => res,
        Err(mpsc::RecvTimeoutError::Timeout) => Err(LabelError::LimitExceeded(format!(
            "Timeout de renderização HTML ({} ms) excedido.",
            timeout.as_millis()
        ))),
        Err(mpsc::RecvTimeoutError::Disconnected) => Err(LabelError::Render(
            "Worker de renderização HTML encerrou inesperadamente.".to_string(),
        )),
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

#[cfg(test)]
mod tests {
    use super::*;

    static H2_TEST_SERIAL: Mutex<()> = Mutex::new(());

    #[test]
    fn h2_single_in_flight_render_prevents_thread_accumulation_on_timeout() {
        let _serial = H2_TEST_SERIAL
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        assert_eq!(in_flight_render_count(), 0);

        let (entered_tx, entered_rx) = mpsc::channel::<()>();
        let (release_tx, release_rx) = mpsc::channel::<()>();
        let spawns = Arc::new(AtomicUsize::new(0));
        let spawns_1 = spawns.clone();

        // Render #1 starts, enters worker, and blocks until release_tx fires.
        // Its 30ms timeout expires while the worker is still blocked.
        let err1 = run_with_render_slot(Duration::from_millis(30), Instant::now(), move || {
            spawns_1.fetch_add(1, Ordering::SeqCst);
            let _ = entered_tx.send(());
            let _ = release_rx.recv();
            Ok::<_, LabelError>(42u32)
        })
        .expect_err("first render must time out while worker is blocked");
        assert!(matches!(err1, LabelError::LimitExceeded(_)));

        // Wait until worker #1 is definitely inside the blocked closure.
        entered_rx
            .recv_timeout(Duration::from_secs(1))
            .expect("worker #1 must have entered");
        assert_eq!(
            in_flight_render_count(),
            1,
            "timed-out worker still holds the single in-flight slot"
        );
        assert_eq!(spawns.load(Ordering::SeqCst), 1);

        // Render #2 arrives while worker #1 is still stuck; it must fail fast without
        // spawning a second worker thread.
        let spawns_2 = spawns.clone();
        let err2 = run_with_render_slot(Duration::from_millis(20), Instant::now(), move || {
            spawns_2.fetch_add(1, Ordering::SeqCst);
            Ok::<_, LabelError>(99u32)
        })
        .expect_err("second render must be rejected while first worker is still in flight");
        assert!(matches!(err2, LabelError::LimitExceeded(_)));
        assert_eq!(
            spawns.load(Ordering::SeqCst),
            1,
            "no additional worker thread may be spawned while one is in flight"
        );
        assert_eq!(in_flight_render_count(), 1);

        // Unblock worker #1 and wait for it to drop the RenderSlotGuard.
        release_tx.send(()).expect("release worker #1");

        // Render #3 must now acquire the freed slot and succeed.
        let spawns_3 = spawns.clone();
        let ok3 = run_with_render_slot(Duration::from_secs(2), Instant::now(), move || {
            spawns_3.fetch_add(1, Ordering::SeqCst);
            Ok::<_, LabelError>(7u32)
        })
        .expect("render #3 must succeed once worker #1 completes");
        assert_eq!(ok3, 7);
        assert_eq!(spawns.load(Ordering::SeqCst), 2);
        assert_eq!(in_flight_render_count(), 0);
    }
}
