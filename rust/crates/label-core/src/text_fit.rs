use crate::error::{LabelError, Result};
use crate::fonts::FontStore;
use cosmic_text::{
    Attrs, Buffer as TextBuffer, Family, Metrics, Shaping, Style as FontStyle, Weight, Wrap,
};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::time::{Duration, Instant};

pub const TEXT_FIT_MIN_FONT_SIZE: u32 = 16;
pub const TEXT_FIT_MAX_FONT_SIZE: u32 = 512;
pub const MAX_TEXT_FIT_BYTES: usize = 16_384;
pub const MAX_TEXT_FIT_REGION_DIM: f64 = 4096.0;
pub const MAX_TEXT_FIT_MEASURE_CALLS: usize = 50_000;
// Debug builds run unoptimized (~12-20x slower cosmic-text shaping) and contend under parallel tests.
#[cfg(debug_assertions)]
const MAX_TEXT_FIT_DURATION: Duration = Duration::from_millis(2500);
#[cfg(not(debug_assertions))]
const MAX_TEXT_FIT_DURATION: Duration = Duration::from_millis(500);

struct LayoutBudget {
    calls: usize,
    max_calls: usize,
    deadline: Instant,
}

impl LayoutBudget {
    fn new() -> Self {
        Self {
            calls: 0,
            max_calls: MAX_TEXT_FIT_MEASURE_CALLS,
            deadline: Instant::now() + MAX_TEXT_FIT_DURATION,
        }
    }

    fn tick(&mut self) -> Result<()> {
        self.calls += 1;
        if self.calls > self.max_calls {
            return Err(LabelError::LimitExceeded(format!(
                "Orçamento de medições do ajuste de texto ({}) excedido.",
                self.max_calls
            )));
        }
        if self.calls.is_multiple_of(64) && Instant::now() > self.deadline {
            return Err(LabelError::LimitExceeded(
                "Tempo limite do algoritmo de ajuste de texto excedido.".into(),
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct TextFitRegion {
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextFitTypography {
    pub font_size: f64,
    pub font_family: String,
    pub font_style: String,
    pub line_height_multiplier: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextFitLayout {
    pub line_break_offsets: Vec<usize>,
    pub line_count: usize,
    pub fits: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "kebab-case")]
pub enum TextFitResult {
    #[serde(rename_all = "camelCase")]
    Fit {
        original_text: String,
        font_size: u32,
        line_break_offsets: Vec<usize>,
        line_count: usize,
    },
    #[serde(rename_all = "camelCase")]
    Impossible {
        original_text: String,
        minimum_font_size: u32,
        line_break_offsets: Vec<usize>,
        line_count: usize,
        reason: &'static str,
    },
    #[serde(rename_all = "camelCase")]
    MeasurementError {
        original_text: String,
        message: String,
    },
    #[serde(rename_all = "camelCase")]
    InvalidInput {
        original_text: String,
        message: String,
    },
}

/// Callback interface matching TS `TextFitMeasure` (with UTF-16 offsets semantics).
pub trait TextMeasure {
    fn measure_width(&mut self, text: &str, font_size: f64, typography: &TextFitTypography) -> Result<f64>;
}

impl<F> TextMeasure for F
where
    F: FnMut(&str, f64, &TextFitTypography) -> Result<f64>,
{
    fn measure_width(&mut self, text: &str, font_size: f64, typography: &TextFitTypography) -> Result<f64> {
        self(text, font_size, typography)
    }
}

/// Real `cosmic-text` width measurer using the loaded `FontStore`.
pub struct CosmicTextMeasurer<'a> {
    font_store: &'a mut FontStore,
}

impl<'a> CosmicTextMeasurer<'a> {
    pub fn new(font_store: &'a mut FontStore) -> Self {
        Self { font_store }
    }
}

impl<'a> TextMeasure for CosmicTextMeasurer<'a> {
    fn measure_width(
        &mut self,
        text: &str,
        font_size: f64,
        typography: &TextFitTypography,
    ) -> Result<f64> {
        if text.len() > MAX_TEXT_FIT_BYTES {
            return Err(LabelError::LimitExceeded(format!(
                "Texto de {} bytes excede o limite de {MAX_TEXT_FIT_BYTES} bytes.",
                text.len()
            )));
        }
        if !font_size.is_finite() || font_size < 1.0 || font_size > TEXT_FIT_MAX_FONT_SIZE as f64 {
            return Err(LabelError::LimitExceeded(format!(
                "Tamanho de fonte ({font_size}) fora do intervalo permitido [1, {TEXT_FIT_MAX_FONT_SIZE}]."
            )));
        }
        if !typography.line_height_multiplier.is_finite()
            || typography.line_height_multiplier <= 0.0
            || typography.line_height_multiplier > 10.0
        {
            return Err(LabelError::LimitExceeded(
                "Multiplicador de altura de linha fora dos limites permitidos.".into(),
            ));
        }

        let resolution = self.font_store.resolve_font_status(&typography.font_family);
        let style_lower = typography.font_style.to_ascii_lowercase();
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
        let metrics = Metrics::new(font_size as f32, (font_size * typography.line_height_multiplier) as f32);
        let font_system = self
            .font_store
            .font_system_for_family_mut(&resolution.resolved_family);
        let mut buf = TextBuffer::new(font_system, metrics);
        buf.set_wrap(Wrap::None);
        let attrs = Attrs::new()
            .family(Family::Name(&resolution.resolved_family))
            .weight(weight)
            .style(style);
        buf.set_text(text, &attrs, Shaping::Advanced, None);
        buf.shape_until_scroll(font_system, false);
        let max_w = buf
            .layout_runs()
            .map(|r| r.line_w as f64)
            .fold(0.0f64, f64::max);
        Ok(max_w)
    }
}

/// Splits text into grapheme/UTF-16 unit strings matching Konva `stringToArray` (code-point slices).
fn split_chars(s: &str) -> Vec<&str> {
    s.char_indices()
        .map(|(idx, ch)| &s[idx..idx + ch.len_utf8()])
        .collect()
}

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

struct WrappedParagraph {
    breaks: Vec<usize>,
    line_count: usize,
    fits: bool,
}

fn wrap_paragraph<M: TextMeasure>(
    text: &str,
    paragraph_start_utf16: usize,
    font_size: f64,
    max_width: f64,
    measure: &mut M,
    typography: &TextFitTypography,
    budget: &mut LayoutBudget,
) -> Result<WrappedParagraph> {
    let mut breaks = Vec::new();
    let mut remainder = text.to_string();
    let mut source_offset_utf16 = 0usize;
    let mut line_count = 0usize;

    while !remainder.is_empty() {
        budget.tick()?;
        let width = measure.measure_width(&remainder, font_size, typography)?;
        if !width.is_finite() || width < 0.0 {
            return Err(LabelError::Render(
                "A medição da fonte retornou uma largura inválida.".into(),
            ));
        }
        if width <= max_width {
            return Ok(WrappedParagraph {
                breaks,
                line_count: line_count + 1,
                fits: true,
            });
        }

        let characters = split_chars(&remainder);
        let mut low = 0usize;
        let mut high = characters.len();
        let mut fit_count = 0usize;

        while low < high {
            budget.tick()?;
            let middle = (low + high) >> 1;
            let prefix: String = characters[..=middle].concat();
            let prefix_width = measure.measure_width(&prefix, font_size, typography)?;
            if !prefix_width.is_finite() || prefix_width < 0.0 {
                return Err(LabelError::Render(
                    "A medição da fonte retornou uma largura inválida.".into(),
                ));
            }
            if prefix_width <= max_width {
                fit_count = middle + 1;
                low = middle + 1;
            } else {
                high = middle;
            }
        }

        if fit_count == 0 {
            return Ok(WrappedParagraph {
                breaks,
                line_count: line_count + 1,
                fits: false,
            });
        }

        let next_character = characters.get(fit_count).copied();
        let mut wrap_count = fit_count;
        if next_character != Some(" ") && next_character != Some("-") {
            let prefix_chars = &characters[..fit_count];
            let last_space = prefix_chars.iter().rposition(|&c| c == " ");
            let last_dash = prefix_chars.iter().rposition(|&c| c == "-");
            let boundary = match (last_space, last_dash) {
                (Some(a), Some(b)) => Some(a.max(b) + 1),
                (Some(a), None) => Some(a + 1),
                (None, Some(b)) => Some(b + 1),
                (None, None) => None,
            };
            if let Some(wb) = boundary {
                if wb > 0 {
                    wrap_count = wb;
                }
            }
        }

        let line: String = characters[..wrap_count].concat();
        let raw_remainder: String = characters[wrap_count..].concat();
        let next_line = raw_remainder.trim_start().to_string();
        line_count += 1;
        if next_line.is_empty() {
            return Ok(WrappedParagraph {
                breaks,
                line_count,
                fits: true,
            });
        }
        let skipped_ws_utf16 = utf16_len(&raw_remainder) - utf16_len(&next_line);
        source_offset_utf16 += utf16_len(&line) + skipped_ws_utf16;
        breaks.push(paragraph_start_utf16 + source_offset_utf16);
        remainder = next_line;
    }

    Ok(WrappedParagraph {
        breaks,
        line_count: line_count.max(1),
        fits: true,
    })
}

fn layout_at_size<M: TextMeasure>(
    text: &str,
    font_size: f64,
    region: TextFitRegion,
    typography: &TextFitTypography,
    measure: &mut M,
    budget: &mut LayoutBudget,
) -> Result<WrappedParagraph> {
    let mut breaks = Vec::new();
    let mut line_count = 1usize;
    let mut utf16_offset = 0usize;
    let mut byte_idx = 0usize;
    let bytes = text.as_bytes();

    while byte_idx < bytes.len() {
        let mut nl_start = byte_idx;
        let mut nl_len = 0usize;
        while nl_start < bytes.len() {
            if bytes[nl_start] == b'\r' {
                nl_len = if nl_start + 1 < bytes.len() && bytes[nl_start + 1] == b'\n' {
                    2
                } else {
                    1
                };
                break;
            } else if bytes[nl_start] == b'\n' {
                nl_len = 1;
                break;
            }
            nl_start += 1;
        }
        if nl_len == 0 {
            break;
        }
        let segment = &text[byte_idx..nl_start];
        let res = wrap_paragraph(
            segment,
            utf16_offset,
            font_size,
            region.width,
            measure,
            typography,
            budget,
        )?;
        breaks.extend(res.breaks);
        line_count += res.line_count - 1;
        if !res.fits {
            return Ok(WrappedParagraph {
                breaks,
                line_count,
                fits: false,
            });
        }
        utf16_offset += utf16_len(segment) + nl_len;
        byte_idx = nl_start + nl_len;
        line_count += 1;
    }

    let tail = &text[byte_idx..];
    let res = wrap_paragraph(
        tail,
        utf16_offset,
        font_size,
        region.width,
        measure,
        typography,
        budget,
    )?;
    breaks.extend(res.breaks);
    line_count += res.line_count - 1;
    if !res.fits {
        return Ok(WrappedParagraph {
            breaks,
            line_count,
            fits: false,
        });
    }

    let line_height = font_size * typography.line_height_multiplier;
    Ok(WrappedParagraph {
        breaks,
        line_count,
        fits: (line_count as f64) * line_height <= region.height,
    })
}

pub fn layout_text_at_size<M: TextMeasure>(
    text: &str,
    region: TextFitRegion,
    typography: &TextFitTypography,
    measure: &mut M,
) -> TextFitLayout {
    if text.len() > MAX_TEXT_FIT_BYTES
        || !region.width.is_finite()
        || region.width <= 0.0
        || region.width > MAX_TEXT_FIT_REGION_DIM
        || !region.height.is_finite()
        || region.height <= 0.0
        || region.height > MAX_TEXT_FIT_REGION_DIM
        || !typography.font_size.is_finite()
        || typography.font_size < 1.0
        || typography.font_size > TEXT_FIT_MAX_FONT_SIZE as f64
        || !typography.line_height_multiplier.is_finite()
        || typography.line_height_multiplier <= 0.0
        || typography.line_height_multiplier > 10.0
    {
        return TextFitLayout {
            line_break_offsets: Vec::new(),
            line_count: 0,
            fits: false,
        };
    }
    let mut budget = LayoutBudget::new();
    match layout_at_size(
        text,
        typography.font_size,
        region,
        typography,
        measure,
        &mut budget,
    ) {
        Ok(layout) => TextFitLayout {
            line_break_offsets: layout.breaks,
            line_count: layout.line_count,
            fits: layout.fits,
        },
        Err(_) => TextFitLayout {
            line_break_offsets: Vec::new(),
            line_count: 0,
            fits: false,
        },
    }
}

/// Suggests a font size (`16..=512 px`) and soft-wrap UTF-16 offsets without mutating the source text,
/// matching `frontend/src/lib/text-fit.ts` and bounded against pathological inputs.
pub fn suggest_text_fit<M: TextMeasure>(
    text: &str,
    region: TextFitRegion,
    typography: &TextFitTypography,
    measure: &mut M,
) -> TextFitResult {
    if text.len() > MAX_TEXT_FIT_BYTES {
        return TextFitResult::InvalidInput {
            original_text: String::new(),
            message: format!(
                "Texto de {} bytes excede o limite de {MAX_TEXT_FIT_BYTES} bytes.",
                text.len()
            ),
        };
    }
    if !region.width.is_finite()
        || region.width <= 0.0
        || region.width > MAX_TEXT_FIT_REGION_DIM
        || !region.height.is_finite()
        || region.height <= 0.0
        || region.height > MAX_TEXT_FIT_REGION_DIM
    {
        return TextFitResult::InvalidInput {
            original_text: text.to_string(),
            message: format!(
                "A região deve ter largura e altura positivas e até {MAX_TEXT_FIT_REGION_DIM} px."
            ),
        };
    }
    if !typography.font_size.is_finite()
        || typography.font_size <= 0.0
        || typography.font_size > TEXT_FIT_MAX_FONT_SIZE as f64
        || !typography.line_height_multiplier.is_finite()
        || typography.line_height_multiplier <= 0.0
        || typography.line_height_multiplier > 10.0
        || typography.font_family.trim().is_empty()
        || typography.font_style.trim().is_empty()
    {
        return TextFitResult::InvalidInput {
            original_text: text.to_string(),
            message: format!(
                "As propriedades tipográficas são inválidas (fontSize máximo permitido: {TEXT_FIT_MAX_FONT_SIZE} px)."
            ),
        };
    }

    let largest_size = (typography.font_size.floor() as u32)
        .clamp(TEXT_FIT_MIN_FONT_SIZE, TEXT_FIT_MAX_FONT_SIZE);
    let mut minimum_layout: Option<WrappedParagraph> = None;
    let mut budget = LayoutBudget::new();

    for fs in (TEXT_FIT_MIN_FONT_SIZE..=largest_size).rev() {
        let layout = match layout_at_size(text, fs as f64, region, typography, measure, &mut budget) {
            Ok(l) => l,
            Err(e) => {
                return TextFitResult::MeasurementError {
                    original_text: text.to_string(),
                    message: e.to_string(),
                };
            }
        };
        if fs == TEXT_FIT_MIN_FONT_SIZE {
            minimum_layout = Some(WrappedParagraph {
                breaks: layout.breaks.clone(),
                line_count: layout.line_count,
                fits: layout.fits,
            });
        }
        if layout.fits {
            return TextFitResult::Fit {
                original_text: text.to_string(),
                font_size: fs,
                line_break_offsets: layout.breaks,
                line_count: layout.line_count,
            };
        }
    }

    TextFitResult::Impossible {
        original_text: text.to_string(),
        minimum_font_size: TEXT_FIT_MIN_FONT_SIZE,
        line_break_offsets: minimum_layout.as_ref().map_or_else(Vec::new, |m| m.breaks.clone()),
        line_count: minimum_layout.map_or(1, |m| m.line_count),
        reason: "content-exceeds-region",
    }
}

/// Inserts preview-only `\n` breaks at UTF-16 offsets, matching `formatTextFitPreview` in `text-fit-canvas.ts`.
pub fn format_text_fit_preview(text: &str, offsets: &[usize]) -> String {
    let breaks: HashSet<usize> = offsets.iter().copied().collect();
    let units: Vec<u16> = text.encode_utf16().collect();
    let mut out_units: Vec<u16> = Vec::with_capacity(units.len() + offsets.len());
    for (i, &u) in units.iter().enumerate() {
        if breaks.contains(&i) && i > 0 {
            let prev = units[i - 1];
            if prev != b'\r' as u16 && prev != b'\n' as u16 {
                out_units.push(b'\n' as u16);
            }
        }
        out_units.push(u);
    }
    String::from_utf16_lossy(&out_units)
}
