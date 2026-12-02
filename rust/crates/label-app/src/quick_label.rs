//! Quick 50x30 label creator matching `QuickLabelModal.tsx` & `quick-label.ts`.

use label_core::geometry::{Bitmap1Bit, DitherAlgorithm};
use label_core::model::{
    CanvasNode, IconGenerationMetadata, ImageB1Preparation, LabelDisplayOrientation,
    NormalizedIconCrop, TextHeightMode,
};
use label_core::{TextFitRegion, TextFitResult, TextFitTypography};
use std::collections::BTreeMap;
use uuid::Uuid;

use crate::preview::{encode_image_bytes_to_data_uri, PreviewEngine};

pub const QUICK_LABEL_PROFILE_ID: &str = "simple-50x30";
pub const QUICK_LABEL_WIDTH: u32 = 400;
pub const QUICK_LABEL_HEIGHT: u32 = 240;
pub const QUICK_LABEL_MAX_TEXT_LEN: usize = 160;
pub const QUICK_LABEL_MAX_PNG_BYTES: usize = 10 * 1024 * 1024;

const SAFE_LEFT: f64 = 8.0;
const SAFE_RIGHT: f64 = 392.0;
const SAFE_TOP: f64 = 0.0;
const SAFE_BOTTOM: f64 = 240.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum QuickLabelLayoutId {
    #[default]
    IconLeft,
    IconAbove,
    TextOnly,
}

impl QuickLabelLayoutId {
    pub const ALL: [Self; 3] = [Self::IconLeft, Self::IconAbove, Self::TextOnly];

    pub fn label(self) -> &'static str {
        match self {
            Self::IconLeft => "Ícone à esquerda",
            Self::IconAbove => "Ícone acima",
            Self::TextOnly => "Somente texto",
        }
    }

    pub fn description(self) -> &'static str {
        match self {
            Self::IconLeft => "Ícone ao lado dos textos.",
            Self::IconAbove => "Ícone acima dos textos.",
            Self::TextOnly => "Título e complemento sem ícone.",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct QuickLabelIcon {
    pub src: String,
    pub width: u32,
    pub height: u32,
    pub name: String,
    pub b1_preparation: Option<ImageB1Preparation>,
    pub icon_generation: Option<IconGenerationMetadata>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct QuickLabelFields {
    pub title: String,
    pub complement: String,
    pub icon: Option<QuickLabelIcon>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct QuickTextFitSuggestion {
    pub node_index: usize,
    pub is_title: bool,
    pub source_font_size: f64,
    pub result: TextFitResult,
}

#[derive(Debug, Clone)]
pub struct QuickLabelOption {
    pub id: QuickLabelLayoutId,
    pub label: &'static str,
    pub description: &'static str,
    pub nodes: Vec<CanvasNode>,
    pub b1_bitmap: Bitmap1Bit,
    pub text_overflow: bool,
    pub text_fit_suggestions: Vec<QuickTextFitSuggestion>,
}

pub fn validate_quick_label_fields(fields: &QuickLabelFields) -> Result<(), String> {
    if fields.title.trim().is_empty() {
        return Err("O título é obrigatório. Digite um título para continuar.".to_string());
    }
    if fields.title.chars().count() > QUICK_LABEL_MAX_TEXT_LEN {
        return Err(format!(
            "O título deve ter no máximo {QUICK_LABEL_MAX_TEXT_LEN} caracteres."
        ));
    }
    if fields.complement.chars().count() > QUICK_LABEL_MAX_TEXT_LEN {
        return Err(format!(
            "O complemento deve ter no máximo {QUICK_LABEL_MAX_TEXT_LEN} caracteres."
        ));
    }
    if let Some(icon) = &fields.icon {
        if icon.width == 0 || icon.height == 0 {
            return Err(
                "A imagem do ícone não tem dimensões válidas. Selecione outro PNG.".to_string(),
            );
        }
    }
    Ok(())
}

/// Validates PNG magic bytes (up to 10 MiB) and produces a `QuickLabelIcon` preserving natural dimensions.
pub fn load_quick_label_png_bytes(bytes: &[u8], file_name: &str) -> Result<QuickLabelIcon, String> {
    if bytes.len() > QUICK_LABEL_MAX_PNG_BYTES {
        return Err("O PNG do ícone deve ter no máximo 10 MB.".to_string());
    }
    const PNG_SIG: [u8; 8] = [137, 80, 78, 71, 13, 10, 26, 10];
    if bytes.len() < PNG_SIG.len() || bytes[..8] != PNG_SIG {
        return Err("O arquivo selecionado não tem uma assinatura PNG válida.".to_string());
    }
    let (src, width, height) =
        encode_image_bytes_to_data_uri(bytes, file_name).map_err(|e| e.to_string())?;
    Ok(QuickLabelIcon {
        src,
        width,
        height,
        name: file_name.to_string(),
        b1_preparation: Some(ImageB1Preparation {
            crop: NormalizedIconCrop::default(),
            threshold: 128,
            thickening: 0,
        }),
        icon_generation: None,
    })
}

fn next_quick_id(prefix: &str) -> String {
    let short = Uuid::new_v4().simple().to_string();
    format!("{prefix}-{}", &short[..8])
}

#[allow(clippy::too_many_arguments)]
fn make_text_node(
    text: &str,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    font_size: f64,
    font_style: &str,
    align: &str,
) -> Option<CanvasNode> {
    if text.trim().is_empty() {
        return None;
    }
    Some(CanvasNode::Text {
        id: next_quick_id("qtxt"),
        x: x.round(),
        y: y.round(),
        width: width.round(),
        rotation: 0.0,
        text: text.to_string(),
        font_size,
        font_style: font_style.to_string(),
        font_family: "Arial".to_string(),
        align: align.to_string(),
        fill: "#000000".to_string(),
        height: Some(height.round()),
        height_mode: Some(TextHeightMode::Manual),
        vertical_align: None,
        extra: BTreeMap::new(),
    })
}

fn fitted_image_node(icon: &QuickLabelIcon, bx: f64, by: f64, bw: f64, bh: f64) -> CanvasNode {
    let iw = icon.width as f64;
    let ih = icon.height as f64;
    let scale = (bw / iw).min(bh / ih);
    let width = (iw * scale).round().max(1.0);
    let height = (ih * scale).round().max(1.0);
    let x = (bx + (bw - width) / 2.0).round();
    let y = (by + (bh - height) / 2.0).round();

    CanvasNode::Image {
        id: next_quick_id("qimg"),
        x,
        y,
        width,
        height,
        rotation: 0.0,
        src: icon.src.clone(),
        dither_algorithm: Some(DitherAlgorithm::Threshold),
        dither_threshold: Some(128),
        b1_preparation: icon.b1_preparation.clone(),
        icon_generation: icon.icon_generation.clone(),
        composition_icon: Some(true),
        extra: BTreeMap::new(),
    }
}

/// Builds node drafts for the chosen 50x30 composition matching `buildQuickLabelNodeDrafts` in `quick-label.ts`.
pub fn build_quick_label_nodes(
    fields: &QuickLabelFields,
    layout: QuickLabelLayoutId,
) -> Result<Vec<CanvasNode>, String> {
    validate_quick_label_fields(fields)?;
    let has_icon = fields.icon.is_some() && layout != QuickLabelLayoutId::TextOnly;
    let has_comp = !fields.complement.trim().is_empty();
    let mut nodes = Vec::new();

    if has_icon {
        if let Some(icon) = &fields.icon {
            let (bx, by, bw, bh) = match layout {
                QuickLabelLayoutId::IconLeft => (SAFE_LEFT + 12.0, 68.0, 100.0, 104.0),
                QuickLabelLayoutId::IconAbove => (104.0, 12.0, 192.0, 78.0),
                QuickLabelLayoutId::TextOnly => (0.0, 0.0, 0.0, 0.0),
            };
            nodes.push(fitted_image_node(icon, bx, by, bw, bh));
        }
    }

    match layout {
        QuickLabelLayoutId::IconLeft => {
            if has_icon {
                if let Some(t) = make_text_node(
                    &fields.title,
                    132.0,
                    if has_comp { 72.0 } else { 94.0 },
                    248.0,
                    56.0,
                    30.0,
                    "bold",
                    "left",
                ) {
                    nodes.push(t);
                }
                if let Some(c) =
                    make_text_node(&fields.complement, 132.0, 138.0, 248.0, 52.0, 22.0, "normal", "left")
                {
                    nodes.push(c);
                }
            } else {
                if let Some(t) = make_text_node(
                    &fields.title,
                    24.0,
                    if has_comp { 76.0 } else { 96.0 },
                    352.0,
                    56.0,
                    32.0,
                    "bold",
                    "left",
                ) {
                    nodes.push(t);
                }
                if let Some(c) =
                    make_text_node(&fields.complement, 24.0, 138.0, 352.0, 48.0, 22.0, "normal", "left")
                {
                    nodes.push(c);
                }
            }
        }
        QuickLabelLayoutId::IconAbove => {
            let title_y = if has_icon {
                106.0
            } else if has_comp {
                78.0
            } else {
                96.0
            };
            let comp_y = if has_icon { 162.0 } else { 138.0 };
            if let Some(t) =
                make_text_node(&fields.title, 24.0, title_y, 352.0, 52.0, 31.0, "bold", "center")
            {
                nodes.push(t);
            }
            if let Some(c) = make_text_node(
                &fields.complement,
                24.0,
                comp_y,
                352.0,
                46.0,
                22.0,
                "normal",
                "center",
            ) {
                nodes.push(c);
            }
        }
        QuickLabelLayoutId::TextOnly => {
            if let Some(t) = make_text_node(
                &fields.title,
                20.0,
                if has_comp { 72.0 } else { 94.0 },
                360.0,
                60.0,
                36.0,
                "bold",
                "center",
            ) {
                nodes.push(t);
            }
            if let Some(c) = make_text_node(
                &fields.complement,
                20.0,
                140.0,
                360.0,
                48.0,
                24.0,
                "normal",
                "center",
            ) {
                nodes.push(c);
            }
        }
    }

    // Verify safe B1 window bounds
    for node in &nodes {
        let (x, y, w, h) = match node {
            CanvasNode::Text {
                x, y, width, height, ..
            } => (*x, *y, *width, height.unwrap_or(0.0)),
            CanvasNode::Image {
                x, y, width, height, ..
            } => (*x, *y, *width, *height),
            _ => continue,
        };
        if x < SAFE_LEFT || y < SAFE_TOP || x + w > SAFE_RIGHT || y + h > SAFE_BOTTOM {
            return Err(
                "A composição ultrapassa a área segura da etiqueta 50×30 mm.".to_string(),
            );
        }
    }

    Ok(nodes)
}

/// Prepares a single layout option with exact B1 1-bit preview and `suggest_text_fit` overflow checks.
pub fn prepare_quick_label_option(
    engine: &mut PreviewEngine,
    fields: &QuickLabelFields,
    layout: QuickLabelLayoutId,
    font_sizes_by_node_index: &BTreeMap<usize, f64>,
) -> Result<QuickLabelOption, String> {
    let mut nodes = build_quick_label_nodes(fields, layout)?;
    for (idx, node) in nodes.iter_mut().enumerate() {
        if let (Some(&fs), CanvasNode::Text { font_size, .. }) =
            (font_sizes_by_node_index.get(&idx), node)
        {
            if fs.is_finite() && fs >= 16.0 {
                *font_size = fs;
            }
        }
    }

    let mut text_overflow = false;
    let mut text_fit_suggestions = Vec::new();
    for (node_index, node) in nodes.iter().enumerate() {
        if let CanvasNode::Text {
            text,
            width,
            height,
            font_size,
            font_family,
            font_style,
            ..
        } = node
        {
            let h = height.unwrap_or(60.0).max(16.0);
            let fit = engine.suggest_text_fit_region(
                text,
                TextFitRegion {
                    width: *width,
                    height: h,
                },
                &TextFitTypography {
                    font_size: *font_size,
                    font_family: font_family.clone(),
                    font_style: font_style.clone(),
                    line_height_multiplier: 1.0,
                },
            );
            match &fit {
                TextFitResult::Fit {
                    font_size: fitted, ..
                } if (*fitted as f64) < *font_size => {
                    text_overflow = true;
                }
                TextFitResult::Impossible { .. }
                | TextFitResult::MeasurementError { .. }
                | TextFitResult::InvalidInput { .. } => {
                    text_overflow = true;
                }
                _ => {}
            }
            let is_title = font_style.eq_ignore_ascii_case("bold");
            text_fit_suggestions.push(QuickTextFitSuggestion {
                node_index,
                is_title,
                source_font_size: *font_size,
                result: fit,
            });
        }
    }

    let empty_vars = BTreeMap::new();
    let snap = engine
        .render_nodes(
            &nodes,
            QUICK_LABEL_PROFILE_ID,
            LabelDisplayOrientation::Landscape,
            &[],
            &empty_vars,
        )
        .map_err(|e| e.to_string())?;

    Ok(QuickLabelOption {
        id: layout,
        label: layout.label(),
        description: layout.description(),
        nodes,
        b1_bitmap: snap.b1_bitmap,
        text_overflow,
        text_fit_suggestions,
    })
}

/// Prepares all 3 quick label compositions locally without external calls.
pub fn prepare_all_quick_label_options(
    engine: &mut PreviewEngine,
    fields: &QuickLabelFields,
) -> Result<Vec<QuickLabelOption>, String> {
    let empty_overrides = BTreeMap::new();
    QuickLabelLayoutId::ALL
        .iter()
        .map(|&layout| prepare_quick_label_option(engine, fields, layout, &empty_overrides))
        .collect()
}
