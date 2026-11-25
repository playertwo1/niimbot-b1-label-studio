use label_core::limits::{
    validate_image_source_bounds, validate_svg_bytes, MAX_CANVAS_JSON_BYTES,
    MAX_IMAGE_DATA_URI_BYTES, MAX_IMAGE_ENCODED_BYTES, MAX_RASTER_DIM, MAX_RASTER_PIXELS,
    MAX_SVG_SIZE_BYTES,
};
use label_core::{LabelError, Result};
use scraper::{Html, Node};
use std::time::Duration;

/// Maximum input or variable-expanded HTML size in bytes (reuses `label_core::MAX_CANVAS_JSON_BYTES` = 8 MiB).
pub const MAX_HTML_BYTES: usize = MAX_CANVAS_JSON_BYTES;
/// Maximum number of DOM nodes permitted in a single HTML document.
pub const MAX_HTML_NODES: usize = 4096;
/// Maximum DOM tree nesting depth permitted in a single HTML document.
pub const MAX_HTML_DEPTH: usize = 128;
/// Maximum cumulative CSS payload size (inline `<style>` + `style=""` attributes) in bytes (2 MiB).
pub const MAX_CSS_BYTES: usize = 2 * 1024 * 1024;
/// Maximum number of CSS rule blocks (`{ ... }`) permitted in `<style>` blocks.
pub const MAX_CSS_RULES: usize = 4096;
/// Maximum CSS curly-brace nesting depth (guards against deeply nested CSS/at-rule bombs).
pub const MAX_CSS_BRACE_DEPTH: usize = 32;
/// Maximum CSS parenthesis nesting depth (guards against recursive `calc()` / `var()` bombs).
pub const MAX_CSS_PAREN_DEPTH: usize = 48;
/// Maximum decoded `@font-face` payload size in bytes (16 MiB).
pub const MAX_FONT_DATA_BYTES: usize = 16 * 1024 * 1024;
/// Maximum cumulative decoded raster image pixels across all `<img>` elements in one HTML document.
pub const MAX_DOCUMENT_IMAGE_PIXELS: u64 = MAX_RASTER_PIXELS * 4;
/// Default render timeout budget for a single HTML-to-bitmap conversion.
pub const DEFAULT_RENDER_TIMEOUT: Duration = Duration::from_secs(5);

/// Re-exported image/URI limits from `label_core::limits`.
pub const MAX_DATA_URI_BYTES: usize = MAX_IMAGE_DATA_URI_BYTES;
pub const MAX_ENCODED_IMAGE_BYTES: usize = MAX_IMAGE_ENCODED_BYTES;
pub const MAX_IMAGE_DIM: u32 = MAX_RASTER_DIM;
pub const MAX_IMAGE_PIXELS: u64 = MAX_RASTER_PIXELS;
pub const MAX_INLINE_SVG_BYTES: usize = MAX_SVG_SIZE_BYTES;

/// Configurable anti-DoS resource and complexity limits for HTML rendering.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HtmlLimits {
    pub max_html_bytes: usize,
    pub max_dom_nodes: usize,
    pub max_dom_depth: usize,
    pub max_css_bytes: usize,
    pub max_css_rules: usize,
    pub max_css_brace_depth: usize,
    pub max_css_paren_depth: usize,
    pub max_data_uri_bytes: usize,
    pub max_encoded_image_bytes: usize,
    pub max_total_image_pixels: u64,
    pub max_font_bytes: usize,
    pub render_timeout: Duration,
}

impl Default for HtmlLimits {
    fn default() -> Self {
        Self {
            max_html_bytes: MAX_HTML_BYTES,
            max_dom_nodes: MAX_HTML_NODES,
            max_dom_depth: MAX_HTML_DEPTH,
            max_css_bytes: MAX_CSS_BYTES,
            max_css_rules: MAX_CSS_RULES,
            max_css_brace_depth: MAX_CSS_BRACE_DEPTH,
            max_css_paren_depth: MAX_CSS_PAREN_DEPTH,
            max_data_uri_bytes: MAX_IMAGE_DATA_URI_BYTES,
            max_encoded_image_bytes: MAX_IMAGE_ENCODED_BYTES,
            max_total_image_pixels: MAX_DOCUMENT_IMAGE_PIXELS,
            max_font_bytes: MAX_FONT_DATA_BYTES,
            render_timeout: DEFAULT_RENDER_TIMEOUT,
        }
    }
}

/// Inspects a CSS snippet linearly for size, rule count, brace depth, and parenthesis depth.
pub(crate) fn validate_css_complexity(
    css: &str,
    limits: &HtmlLimits,
    accumulated_css_bytes: &mut usize,
    accumulated_rules: &mut usize,
) -> Result<()> {
    *accumulated_css_bytes = accumulated_css_bytes.saturating_add(css.len());
    if *accumulated_css_bytes > limits.max_css_bytes {
        return Err(LabelError::LimitExceeded(format!(
            "CSS acumulado ({} bytes) excede o limite de {} bytes.",
            *accumulated_css_bytes, limits.max_css_bytes
        )));
    }

    let bytes = css.as_bytes();
    let mut i = 0usize;
    let mut brace_depth = 0usize;
    let mut paren_depth = 0usize;
    let mut quote: Option<u8> = None;

    while i < bytes.len() {
        let b = bytes[i];
        if let Some(q) = quote {
            if b == b'\\' {
                i = i.saturating_add(2);
                continue;
            }
            if b == q {
                quote = None;
            }
            i += 1;
            continue;
        }
        if b == b'/' && i + 1 < bytes.len() && bytes[i + 1] == b'*' {
            i += 2;
            while i + 1 < bytes.len() && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                i += 1;
            }
            i = (i + 2).min(bytes.len());
            continue;
        }
        match b {
            b'"' | b'\'' => quote = Some(b),
            b'{' => {
                brace_depth += 1;
                *accumulated_rules += 1;
                if brace_depth > limits.max_css_brace_depth {
                    return Err(LabelError::LimitExceeded(format!(
                        "Profundidade de chaves CSS ({brace_depth}) excede o limite de {}.",
                        limits.max_css_brace_depth
                    )));
                }
                if *accumulated_rules > limits.max_css_rules {
                    return Err(LabelError::LimitExceeded(format!(
                        "Quantidade de regras CSS ({}) excede o limite de {}.",
                        *accumulated_rules, limits.max_css_rules
                    )));
                }
            }
            b'}' => {
                brace_depth = brace_depth.saturating_sub(1);
            }
            b'(' => {
                paren_depth += 1;
                if paren_depth > limits.max_css_paren_depth {
                    return Err(LabelError::LimitExceeded(format!(
                        "Profundidade de parênteses CSS ({paren_depth}) excede o limite de {} (possível recursão calc/var).",
                        limits.max_css_paren_depth
                    )));
                }
            }
            b')' => {
                paren_depth = paren_depth.saturating_sub(1);
            }
            _ => {}
        }
        i += 1;
    }

    Ok(())
}

fn find_ascii_case_insensitive(haystack: &[u8], needle_lower: &[u8], from: usize) -> Option<usize> {
    if needle_lower.is_empty() || from + needle_lower.len() > haystack.len() {
        return None;
    }
    for i in from..=(haystack.len() - needle_lower.len()) {
        if haystack[i..i + needle_lower.len()]
            .iter()
            .zip(needle_lower.iter())
            .all(|(a, b)| a.to_ascii_lowercase() == *b)
        {
            return Some(i);
        }
    }
    None
}

fn starts_with_tag(bytes: &[u8], pos: usize, tag_lower: &[u8]) -> bool {
    let end = pos + tag_lower.len();
    if end > bytes.len() {
        return false;
    }
    let matches_name = bytes[pos..end]
        .iter()
        .zip(tag_lower.iter())
        .all(|(a, b)| a.to_ascii_lowercase() == *b);
    if !matches_name {
        return false;
    }
    bytes
        .get(end)
        .is_some_and(|b| b.is_ascii_whitespace() || *b == b'>' || *b == b'/')
}

/// Performs fast linear pre-parse checks and iterative DOM tree bounds validation before Blitz runs.
pub fn validate_html_and_css_bounds(html: &str, limits: &HtmlLimits) -> Result<()> {
    if html.len() > limits.max_html_bytes {
        return Err(LabelError::LimitExceeded(format!(
            "HTML de {} bytes excede o limite máximo de {} bytes.",
            html.len(),
            limits.max_html_bytes
        )));
    }

    // Fast linear byte pre-scan before building an html5ever DOM tree.
    let bytes = html.as_bytes();
    let max_raw_tags = limits.max_dom_nodes.saturating_mul(4);
    let mut raw_open_tags = 0usize;
    let mut i = 0usize;
    let mut total_css_bytes = 0usize;
    let mut total_css_rules = 0usize;

    while i < bytes.len() {
        if bytes[i] == b'<' {
            if bytes[i..].starts_with(b"<!--") {
                if let Some(end_rel) = find_ascii_case_insensitive(bytes, b"-->", i + 4) {
                    i = end_rel + 3;
                    continue;
                }
                break;
            }
            if starts_with_tag(bytes, i + 1, b"style") {
                if let Some(gt) = bytes[i..].iter().position(|&b| b == b'>') {
                    let body_start = i + gt + 1;
                    if let Some(close_pos) =
                        find_ascii_case_insensitive(bytes, b"</style", body_start)
                    {
                        let css_slice = &html[body_start..close_pos];
                        validate_css_complexity(
                            css_slice,
                            limits,
                            &mut total_css_bytes,
                            &mut total_css_rules,
                        )?;
                        i = close_pos + 7;
                        continue;
                    }
                }
            }
            if starts_with_tag(bytes, i + 1, b"svg") {
                if let Some(close_pos) = find_ascii_case_insensitive(bytes, b"</svg", i + 4) {
                    let svg_slice = &html[i..close_pos + 6];
                    validate_svg_bytes(svg_slice)?;
                }
            }
            if bytes.get(i + 1).is_some_and(|b| b.is_ascii_alphabetic()) {
                raw_open_tags += 1;
                if raw_open_tags > max_raw_tags {
                    return Err(LabelError::LimitExceeded(format!(
                        "HTML contém mais de {max_raw_tags} tags de abertura (limite de {} nós).",
                        limits.max_dom_nodes
                    )));
                }
            }
        }
        i += 1;
    }

    let doc = Html::parse_document(html);
    let mut stack = vec![(doc.tree.root(), 0usize)];
    let mut node_count = 0usize;

    while let Some((node, depth)) = stack.pop() {
        node_count += 1;
        if node_count > limits.max_dom_nodes {
            return Err(LabelError::LimitExceeded(format!(
                "Documento HTML excede o limite máximo de {} nós DOM.",
                limits.max_dom_nodes
            )));
        }
        if depth > limits.max_dom_depth {
            return Err(LabelError::LimitExceeded(format!(
                "Profundidade DOM ({depth}) excede o limite máximo de {}.",
                limits.max_dom_depth
            )));
        }
        if let Node::Element(el) = node.value() {
            if let Some(inline_style) = el.attr("style") {
                validate_css_complexity(
                    inline_style,
                    limits,
                    &mut total_css_bytes,
                    &mut total_css_rules,
                )?;
            }
            if el.name().eq_ignore_ascii_case("img") {
                if let Some(src) = el.attr("src") {
                    if let Err(err @ LabelError::LimitExceeded(_)) =
                        validate_image_source_bounds(src)
                    {
                        return Err(err);
                    }
                }
            }
        }
        for child in node.children() {
            stack.push((child, depth + 1));
        }
    }

    Ok(())
}
