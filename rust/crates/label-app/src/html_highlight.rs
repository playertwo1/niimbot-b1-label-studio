//! Lightweight offline syntax highlighter for HTML, embedded CSS, and `{{var}}` placeholders.

use eframe::egui::text::{LayoutJob, TextFormat};
use eframe::egui::{Color32, FontId};
use std::ops::Range;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HtmlTokenKind {
    Plain,
    TagBracket,
    TagName,
    AttrName,
    StringLit,
    Comment,
    Placeholder,
    CssProperty,
}

impl HtmlTokenKind {
    pub fn color(self) -> Color32 {
        match self {
            Self::Plain => Color32::from_rgb(226, 232, 240),
            Self::TagBracket => Color32::from_rgb(100, 116, 139),
            Self::TagName => Color32::from_rgb(56, 189, 248),
            Self::AttrName => Color32::from_rgb(251, 191, 36),
            Self::StringLit => Color32::from_rgb(52, 211, 153),
            Self::Comment => Color32::from_rgb(148, 163, 184),
            Self::Placeholder => Color32::from_rgb(232, 121, 249),
            Self::CssProperty => Color32::from_rgb(125, 211, 252),
        }
    }
}

fn push_span(out: &mut Vec<(Range<usize>, HtmlTokenKind)>, start: usize, end: usize, kind: HtmlTokenKind) {
    if start >= end {
        return;
    }
    if let Some((prev_range, prev_kind)) = out.last_mut() {
        if *prev_kind == kind && prev_range.end == start {
            prev_range.end = end;
            return;
        }
    }
    out.push((start..end, kind));
}

fn find_placeholder_end(s: &str, start: usize) -> Option<usize> {
    let rest = s.get(start + 2..)?;
    let end_rel = rest.find("}}")?;
    let inner = rest[..end_rel].trim();
    if !inner.is_empty() && inner.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        Some(start + 2 + end_rel + 2)
    } else {
        None
    }
}

fn tokenize_text_with_placeholders(
    s: &str,
    base: usize,
    end: usize,
    default_kind: HtmlTokenKind,
    out: &mut Vec<(Range<usize>, HtmlTokenKind)>,
) {
    let mut i = base;
    let bytes = s.as_bytes();
    while i < end {
        if i + 3 < end && bytes[i] == b'{' && bytes[i + 1] == b'{' {
            if let Some(ph_end) = find_placeholder_end(&s[..end], i) {
                push_span(out, i, ph_end, HtmlTokenKind::Placeholder);
                i = ph_end;
                continue;
            }
        }
        let ch_len = s[i..end].chars().next().map_or(1, char::len_utf8);
        push_span(out, i, i + ch_len, default_kind);
        i += ch_len;
    }
}

fn tokenize_css_region(
    s: &str,
    base: usize,
    end: usize,
    out: &mut Vec<(Range<usize>, HtmlTokenKind)>,
) {
    let mut i = base;
    let bytes = s.as_bytes();
    let mut in_braces = false;

    while i < end {
        if i + 1 < end && bytes[i] == b'/' && bytes[i + 1] == b'*' {
            let c_end = s[i + 2..end]
                .find("*/")
                .map_or(end, |rel| i + 2 + rel + 2);
            push_span(out, i, c_end, HtmlTokenKind::Comment);
            i = c_end;
            continue;
        }
        if bytes[i] == b'"' || bytes[i] == b'\'' {
            let q = bytes[i];
            let mut j = i + 1;
            while j < end && bytes[j] != q {
                j += s[j..end].chars().next().map_or(1, char::len_utf8);
            }
            if j < end {
                j += 1;
            }
            tokenize_text_with_placeholders(s, i, j, HtmlTokenKind::StringLit, out);
            i = j;
            continue;
        }
        if i + 3 < end && bytes[i] == b'{' && bytes[i + 1] == b'{' {
            if let Some(ph_end) = find_placeholder_end(&s[..end], i) {
                push_span(out, i, ph_end, HtmlTokenKind::Placeholder);
                i = ph_end;
                continue;
            }
        }
        if bytes[i] == b'{' {
            in_braces = true;
            push_span(out, i, i + 1, HtmlTokenKind::TagBracket);
            i += 1;
            continue;
        }
        if bytes[i] == b'}' {
            in_braces = false;
            push_span(out, i, i + 1, HtmlTokenKind::TagBracket);
            i += 1;
            continue;
        }
        if in_braces && (bytes[i].is_ascii_alphabetic() || bytes[i] == b'-') {
            let prop_start = i;
            let mut j = i;
            while j < end && (bytes[j].is_ascii_alphanumeric() || bytes[j] == b'-') {
                j += 1;
            }
            let mut k = j;
            while k < end && bytes[k].is_ascii_whitespace() {
                k += 1;
            }
            if k < end && bytes[k] == b':' {
                push_span(out, prop_start, j, HtmlTokenKind::CssProperty);
                i = j;
                continue;
            }
        }
        let ch_len = s[i..end].chars().next().map_or(1, char::len_utf8);
        push_span(out, i, i + ch_len, HtmlTokenKind::Plain);
        i += ch_len;
    }
}

/// Tokenizes `text` into contiguous byte-range spans covering `0..text.len()`.
pub fn tokenize_html_spans(text: &str) -> Vec<(Range<usize>, HtmlTokenKind)> {
    let mut out = Vec::new();
    let bytes = text.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;
    let mut in_style = false;

    while i < len {
        if in_style {
            let lower_rest = text[i..].to_ascii_lowercase();
            if let Some(close_rel) = lower_rest.find("</style") {
                let css_end = i + close_rel;
                tokenize_css_region(text, i, css_end, &mut out);
                i = css_end;
                in_style = false;
                continue;
            } else {
                tokenize_css_region(text, i, len, &mut out);
                break;
            }
        }

        if bytes[i] == b'<' {
            if text[i..].starts_with("<!--") {
                let end = text[i + 4..]
                    .find("-->")
                    .map_or(len, |rel| i + 4 + rel + 3);
                push_span(&mut out, i, end, HtmlTokenKind::Comment);
                i = end;
                continue;
            }

            let is_closing = bytes.get(i + 1) == Some(&b'/');
            let name_start = if is_closing { i + 2 } else { i + 1 };
            if bytes.get(name_start).is_some_and(|b| b.is_ascii_alphabetic()) {
                push_span(&mut out, i, name_start, HtmlTokenKind::TagBracket);
                let mut name_end = name_start;
                while name_end < len
                    && (bytes[name_end].is_ascii_alphanumeric()
                        || bytes[name_end] == b'-'
                        || bytes[name_end] == b':')
                {
                    name_end += 1;
                }
                let tag_name = &text[name_start..name_end];
                push_span(&mut out, name_start, name_end, HtmlTokenKind::TagName);
                i = name_end;

                while i < len {
                    if bytes[i] == b'>' {
                        push_span(&mut out, i, i + 1, HtmlTokenKind::TagBracket);
                        i += 1;
                        if !is_closing && tag_name.eq_ignore_ascii_case("style") {
                            in_style = true;
                        }
                        break;
                    }
                    if bytes[i] == b'/' && bytes.get(i + 1) == Some(&b'>') {
                        push_span(&mut out, i, i + 2, HtmlTokenKind::TagBracket);
                        i += 2;
                        break;
                    }
                    if bytes[i] == b'"' || bytes[i] == b'\'' {
                        let q = bytes[i];
                        let mut j = i + 1;
                        while j < len && bytes[j] != q {
                            j += text[j..len].chars().next().map_or(1, char::len_utf8);
                        }
                        if j < len {
                            j += 1;
                        }
                        tokenize_text_with_placeholders(text, i, j, HtmlTokenKind::StringLit, &mut out);
                        i = j;
                        continue;
                    }
                    if bytes[i].is_ascii_alphabetic() || bytes[i] == b'-' || bytes[i] == b'_' {
                        let attr_start = i;
                        while i < len
                            && (bytes[i].is_ascii_alphanumeric()
                                || matches!(bytes[i], b'-' | b'_' | b':'))
                        {
                            i += 1;
                        }
                        push_span(&mut out, attr_start, i, HtmlTokenKind::AttrName);
                        continue;
                    }
                    let ch_len = text[i..len].chars().next().map_or(1, char::len_utf8);
                    push_span(&mut out, i, i + ch_len, HtmlTokenKind::Plain);
                    i += ch_len;
                }
                continue;
            }
        }

        let next_lt = bytes[i..]
            .iter()
            .position(|&b| b == b'<')
            .map_or(len, |rel| i + rel);
        let seg_end = if next_lt == i { i + 1 } else { next_lt };
        tokenize_text_with_placeholders(text, i, seg_end, HtmlTokenKind::Plain, &mut out);
        i = seg_end;
    }

    out
}

/// Builds an `egui::text::LayoutJob` with syntax highlighting for HTML/CSS/`{{var}}`.
pub fn build_html_layout_job(text: &str, wrap_width: f32) -> LayoutJob {
    let mut job = LayoutJob::default();
    job.wrap.max_width = wrap_width;
    let font_id = FontId::monospace(13.0);

    for (range, kind) in tokenize_html_spans(text) {
        let mut fmt = TextFormat {
            font_id: font_id.clone(),
            color: kind.color(),
            ..Default::default()
        };
        if kind == HtmlTokenKind::Comment {
            fmt.italics = true;
        }
        job.append(&text[range], 0.0, fmt);
    }

    job
}
