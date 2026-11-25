use crate::limits::MAX_HTML_BYTES;
use scraper::{Html, Node};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Documented CSS and HTML features natively supported in `label-html` (Blitz 0.3 + `floats`).
pub const SUPPORTED_CSS_FEATURES: &[&str] = &[
    "display: block / inline / inline-block / flex / inline-flex / grid",
    "flex-wrap / gap / align-items / justify-content",
    "position: relative / absolute / z-index",
    "float: left / right / clear (via blitz-dom/floats)",
    "Seletores CSS3: classes, IDs, [attr], >, +, ~, :nth-child(), :not()",
    "Pseudo-elementos ::before e ::after (content:)",
    "Custom properties var(--*) e calc()",
    "border (solid/dashed/dotted), border-radius, box-shadow, text-shadow, text-decoration, linear-gradient",
    "transform 2D (rotate), overflow: hidden, white-space: nowrap, letter-spacing, line-height, object-fit",
    "SVG inline e <img> PNG/SVG em data: URL",
    "25 fontes curadas embutidas + Arial/Courier do sistema + @font-face local/data: base64 (TTF/OTF/WOFF/WOFF2)",
];

/// CSS features with partial support (renders, with known minor visual differences).
pub const PARTIAL_CSS_FEATURES: &[&str] = &[
    "text-overflow: ellipsis (recorta o texto no limite sem desenhar reticências '...')",
];

/// CSS/HTML features explicitly OUTSIDE the supported profile (warned non-blockingly).
pub const UNSUPPORTED_CSS_FEATURES: &[&str] = &[
    "<table> (layout tabular arbitrário obteve 0/10 na validação cega; prefira Flexbox ou CSS Grid)",
    "filter: (invert, blur, grayscale, contrast ignorados pelo backend CPU)",
    "position: sticky (desloca em Y como estático mesmo sem scroll)",
    ":has(...) (seletor relacional não suportado no motor de seletores)",
    "writing-mode: vertical-* (renderiza horizontal; use transform: rotate(90deg))",
    "Fontes remotas via URL (@font-face / @import / <link> externo bloqueados offline)",
    "Recursos externos http://, https://, file:// (bloqueados pelo NetProvider offline)",
    "<script> e handlers JS inline (nunca executam)",
];

/// Machine-readable warning codes returned by [`validate_html_profile`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HtmlWarningCode {
    TableElement,
    CssFilter,
    PositionSticky,
    SelectorHas,
    WritingMode,
    RemoteFontUrl,
    ScriptTag,
    ExternalResource,
    TextOverflowEllipsis,
    EmbeddedFrame,
}

/// Severity level for UI presentation of profile warnings.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HtmlWarningSeverity {
    /// Partial support (renders with minor divergence).
    Info,
    /// Outside the guaranteed CSS profile or blocked offline resource.
    Warning,
    /// Active/executable web construct (`<script>`, `javascript:`, `<iframe>`) ignored for safety.
    SecurityBlocked,
}

/// Structured warning emitted for UI display before or alongside HTML rendering.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct HtmlProfileWarning {
    pub code: HtmlWarningCode,
    pub severity: HtmlWarningSeverity,
    pub feature: &'static str,
    pub message: String,
    pub suggestion: &'static str,
    pub count: usize,
}

/// Non-blocking validation report describing out-of-profile features in an HTML template.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize)]
pub struct HtmlValidationReport {
    pub warnings: Vec<HtmlProfileWarning>,
    pub has_unsupported_features: bool,
    pub has_scripts: bool,
    pub has_external_resources: bool,
}

impl HtmlValidationReport {
    /// Returns `true` when no unsupported layout/CSS features or external/script risks were found.
    pub fn is_within_supported_profile(&self) -> bool {
        !self.has_unsupported_features && !self.has_scripts && !self.has_external_resources
    }
}

fn strip_css_comments(css: &str) -> String {
    let mut out = String::with_capacity(css.len());
    let bytes = css.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if i + 1 < bytes.len() && bytes[i] == b'/' && bytes[i + 1] == b'*' {
            i += 2;
            while i + 1 < bytes.len() && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                i += 1;
            }
            i = (i + 2).min(bytes.len());
        } else {
            if let Some(ch) = css[i..].chars().next() {
                out.push(ch);
                i += ch.len_utf8();
            } else {
                break;
            }
        }
    }
    out
}

fn extract_css_urls(input: &str) -> Vec<String> {
    let mut urls = Vec::new();
    let lower = input.to_ascii_lowercase();
    let mut search_from = 0usize;
    while let Some(rel) = lower[search_from..].find("url(") {
        let start = search_from + rel + 4;
        if let Some(end_rel) = input[start..].find(')') {
            let raw = input[start..start + end_rel]
                .trim()
                .trim_matches(|c| c == '\'' || c == '"')
                .trim();
            if !raw.is_empty() {
                urls.push(raw.to_string());
            }
            search_from = start + end_rel + 1;
        } else {
            break;
        }
    }
    urls
}

fn is_external_or_remote_url(raw: &str) -> bool {
    let u = raw.trim().to_ascii_lowercase();
    if u.is_empty() || u.starts_with("data:") || u.starts_with('#') {
        return false;
    }
    u.starts_with("http://")
        || u.starts_with("https://")
        || u.starts_with("//")
        || u.starts_with("ftp://")
        || u.starts_with("ws://")
        || u.starts_with("wss://")
        || u.starts_with("file://")
        || !u.contains(':')
}

fn is_remote_network_url(raw: &str) -> bool {
    let u = raw.trim().to_ascii_lowercase();
    u.starts_with("http://")
        || u.starts_with("https://")
        || u.starts_with("//")
        || u.starts_with("ftp://")
        || u.starts_with("ws://")
        || u.starts_with("wss://")
}

fn check_css_declarations(
    decls_text: &str,
    counts: &mut BTreeMap<HtmlWarningCode, usize>,
) {
    for part in decls_text.split(';') {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        let Some((prop_raw, val_raw)) = part.split_once(':') else {
            continue;
        };
        let prop = prop_raw.trim().to_ascii_lowercase();
        let val = val_raw.trim().to_ascii_lowercase();

        match prop.as_str() {
            "filter" if val != "none" => {
                *counts.entry(HtmlWarningCode::CssFilter).or_insert(0) += 1;
            }
            "position" if val.split_whitespace().next() == Some("sticky") => {
                *counts.entry(HtmlWarningCode::PositionSticky).or_insert(0) += 1;
            }
            "writing-mode"
                if !matches!(val.as_str(), "horizontal-tb" | "inherit" | "initial" | "unset") =>
            {
                *counts.entry(HtmlWarningCode::WritingMode).or_insert(0) += 1;
            }
            "text-overflow" if val.contains("ellipsis") => {
                *counts
                    .entry(HtmlWarningCode::TextOverflowEllipsis)
                    .or_insert(0) += 1;
            }
            _ => {}
        }

        for u in extract_css_urls(val_raw) {
            if is_external_or_remote_url(&u) {
                *counts.entry(HtmlWarningCode::ExternalResource).or_insert(0) += 1;
            }
        }
    }
}

fn scan_stylesheet(css: &str, counts: &mut BTreeMap<HtmlWarningCode, usize>) {
    let clean = strip_css_comments(css);
    let bytes = clean.as_bytes();
    let mut idx = 0usize;

    while idx < bytes.len() {
        let rest = &clean[idx..];
        let lower_rest = rest.to_ascii_lowercase();
        // Check @import before rule brace search
        if lower_rest.trim_start().starts_with("@import") {
            if let Some(semi) = rest.find(';') {
                let import_stmt = &rest[..semi];
                let has_url = !extract_css_urls(import_stmt).is_empty()
                    || import_stmt.contains('"')
                    || import_stmt.contains('\'');
                if has_url && !import_stmt.to_ascii_lowercase().contains("data:") {
                    *counts.entry(HtmlWarningCode::RemoteFontUrl).or_insert(0) += 1;
                    *counts.entry(HtmlWarningCode::ExternalResource).or_insert(0) += 1;
                }
                idx += semi + 1;
                continue;
            }
        }

        let Some(open_rel) = rest.find('{') else {
            break;
        };
        let header = rest[..open_rel].trim();
        let after_open = idx + open_rel + 1;
        let mut depth = 1usize;
        let mut pos = after_open;
        while pos < bytes.len() && depth > 0 {
            if bytes[pos] == b'{' {
                depth += 1;
            } else if bytes[pos] == b'}' {
                depth -= 1;
            }
            pos += 1;
        }
        let body = &clean[after_open..pos.saturating_sub(1)];
        idx = pos;

        let header_lower = header.to_ascii_lowercase();
        if header_lower.contains(":has(") {
            *counts.entry(HtmlWarningCode::SelectorHas).or_insert(0) += 1;
        }

        if header_lower.starts_with("@font-face") {
            for u in extract_css_urls(body) {
                if is_external_or_remote_url(&u) {
                    *counts.entry(HtmlWarningCode::RemoteFontUrl).or_insert(0) += 1;
                    if is_remote_network_url(&u) {
                        *counts.entry(HtmlWarningCode::ExternalResource).or_insert(0) += 1;
                    }
                }
            }
            continue;
        }

        if header_lower.starts_with('@') {
            // Recurse iteratively via inner rules when @media / @supports wraps rules.
            if body.contains('{') {
                scan_stylesheet(body, counts);
            } else {
                check_css_declarations(body, counts);
            }
            continue;
        }

        check_css_declarations(body, counts);
    }
}

/// Analyzes HTML/CSS without blocking rendering and produces structured warnings for features
/// outside the guaranteed `label-html` CSS profile (`<table>`, `filter`, `position: sticky`,
/// `:has()`, `writing-mode`, remote/URL fonts, `<script>`, external resources, `text-overflow: ellipsis`).
pub fn validate_html_profile(html: &str) -> HtmlValidationReport {
    // Bound analysis slice on pathological multi-megabyte inputs so validation never stalls.
    let bounded = if html.len() > MAX_HTML_BYTES {
        let mut end = MAX_HTML_BYTES;
        while end > 0 && !html.is_char_boundary(end) {
            end -= 1;
        }
        &html[..end]
    } else {
        html
    };

    let doc = Html::parse_document(bounded);
    let mut counts: BTreeMap<HtmlWarningCode, usize> = BTreeMap::new();
    let mut stack = vec![doc.tree.root()];
    let mut visited = 0usize;

    while let Some(node) = stack.pop() {
        visited += 1;
        if visited > 16_384 {
            break;
        }

        if let Node::Element(el) = node.value() {
            let tag = el.name().to_ascii_lowercase();
            match tag.as_str() {
                "table" => {
                    *counts.entry(HtmlWarningCode::TableElement).or_insert(0) += 1;
                }
                "script" => {
                    *counts.entry(HtmlWarningCode::ScriptTag).or_insert(0) += 1;
                }
                "iframe" | "object" | "embed" => {
                    *counts.entry(HtmlWarningCode::EmbeddedFrame).or_insert(0) += 1;
                }
                "style" => {
                    let mut css_text = String::new();
                    for child in node.children() {
                        if let Node::Text(txt) = child.value() {
                            css_text.push_str(&txt.text);
                        }
                    }
                    scan_stylesheet(&css_text, &mut counts);
                }
                "link" => {
                    let rel = el
                        .attr("rel")
                        .map(str::to_ascii_lowercase)
                        .unwrap_or_default();
                    if let Some(href) = el.attr("href") {
                        if is_external_or_remote_url(href) {
                            *counts.entry(HtmlWarningCode::ExternalResource).or_insert(0) += 1;
                            if rel.contains("stylesheet") {
                                *counts.entry(HtmlWarningCode::RemoteFontUrl).or_insert(0) += 1;
                            }
                        }
                    }
                }
                _ => {}
            }

            if let Some(inline_style) = el.attr("style") {
                let clean = strip_css_comments(inline_style);
                check_css_declarations(&clean, &mut counts);
            }

            for (attr_name, attr_val) in el.attrs() {
                let aname = attr_name.to_ascii_lowercase();
                if aname.starts_with("on") && aname.len() > 2 {
                    *counts.entry(HtmlWarningCode::ScriptTag).or_insert(0) += 1;
                }
                if matches!(aname.as_str(), "src" | "href" | "poster" | "data") {
                    let val_lower = attr_val.trim().to_ascii_lowercase();
                    if val_lower.starts_with("javascript:") {
                        *counts.entry(HtmlWarningCode::ScriptTag).or_insert(0) += 1;
                    } else if tag != "link" && is_external_or_remote_url(attr_val) {
                        *counts.entry(HtmlWarningCode::ExternalResource).or_insert(0) += 1;
                    }
                }
            }
        }

        for child in node.children() {
            stack.push(child);
        }
    }

    let mut warnings = Vec::with_capacity(counts.len());
    for (code, count) in &counts {
        let count = *count;
        let warning = match code {
            HtmlWarningCode::TableElement => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::Warning,
                feature: "<table>",
                message: format!(
                    "Elemento <table> detectado ({count}x). Tabelas arbitrárias estão fora do perfil garantido (0/10 na validação cega) e podem desalinhar colunas."
                ),
                suggestion: "Substitua <table> por layout Flexbox (display: flex) ou CSS Grid (display: grid).",
                count,
            },
            HtmlWarningCode::CssFilter => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::Warning,
                feature: "CSS filter",
                message: format!(
                    "Propriedade CSS 'filter' detectada ({count}x). Filtros (invert, blur, grayscale) são ignorados pelo renderizador CPU."
                ),
                suggestion: "Remova 'filter' e use cores sólidas preto/branco (#000/#fff) diretamente.",
                count,
            },
            HtmlWarningCode::PositionSticky => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::Warning,
                feature: "position: sticky",
                message: format!(
                    "Propriedade 'position: sticky' detectada ({count}x). No renderizador estático, 'sticky' desloca como offset fixo."
                ),
                suggestion: "Use 'position: relative' ou 'position: absolute' dentro de um container posicionado.",
                count,
            },
            HtmlWarningCode::SelectorHas => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::Warning,
                feature: ":has()",
                message: format!(
                    "Seletor relacional ':has(...)' detectado ({count}x). Não é suportado pelo motor de seletores atual."
                ),
                suggestion: "Aplique classes explícitas no elemento pai em vez de ':has(...)'.",
                count,
            },
            HtmlWarningCode::WritingMode => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::Warning,
                feature: "writing-mode",
                message: format!(
                    "Propriedade 'writing-mode' detectada ({count}x). Texto vertical via writing-mode renderiza na horizontal."
                ),
                suggestion: "Use 'transform: rotate(90deg)' ou 'rotate(-90deg)' no elemento.",
                count,
            },
            HtmlWarningCode::RemoteFontUrl => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::Warning,
                feature: "Fonte por URL",
                message: format!(
                    "Fonte referenciada por URL/import externo detectada ({count}x). Requisições externas são bloqueadas offline."
                ),
                suggestion: "Use uma das 25 fontes curadas embutidas, Arial/Courier do sistema, ou @font-face em data: base64.",
                count,
            },
            HtmlWarningCode::ScriptTag => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::SecurityBlocked,
                feature: "<script> / JS",
                message: format!(
                    "Script ou evento JS detectado ({count}x). Por segurança, JavaScript nunca é executado no renderizador HTML."
                ),
                suggestion: "Remova tags <script> e eventos inline; use CSS puro e variáveis {{var}}.",
                count,
            },
            HtmlWarningCode::ExternalResource => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::Warning,
                feature: "Recurso externo",
                message: format!(
                    "Recurso externo ou caminho fora de assets embutidos detectado ({count}x). Será bloqueado pelo provedor offline."
                ),
                suggestion: "Embuta imagens/fontes como data: URI (PNG/SVG/TTF base64) ou SVG inline.",
                count,
            },
            HtmlWarningCode::TextOverflowEllipsis => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::Info,
                feature: "text-overflow: ellipsis",
                message: format!(
                    "Propriedade 'text-overflow: ellipsis' detectada ({count}x). O texto será recortado sem desenhar reticências '...'."
                ),
                suggestion: "Ajuste o tamanho da fonte ou largura do texto para caber na etiqueta.",
                count,
            },
            HtmlWarningCode::EmbeddedFrame => HtmlProfileWarning {
                code: *code,
                severity: HtmlWarningSeverity::SecurityBlocked,
                feature: "<iframe> / <embed>",
                message: format!(
                    "Elemento incorporado (<iframe>/<object>/<embed>) detectado ({count}x). Subdocumentos externos são bloqueados."
                ),
                suggestion: "Coloque o conteúdo HTML/SVG diretamente no documento da etiqueta.",
                count,
            },
        };
        warnings.push(warning);
    }

    let has_unsupported_features = warnings.iter().any(|w| {
        matches!(
            w.code,
            HtmlWarningCode::TableElement
                | HtmlWarningCode::CssFilter
                | HtmlWarningCode::PositionSticky
                | HtmlWarningCode::SelectorHas
                | HtmlWarningCode::WritingMode
                | HtmlWarningCode::RemoteFontUrl
                | HtmlWarningCode::EmbeddedFrame
        )
    });
    let has_scripts = counts.contains_key(&HtmlWarningCode::ScriptTag);
    let has_external_resources = counts.contains_key(&HtmlWarningCode::ExternalResource)
        || counts.contains_key(&HtmlWarningCode::RemoteFontUrl);

    HtmlValidationReport {
        warnings,
        has_unsupported_features,
        has_scripts,
        has_external_resources,
    }
}
