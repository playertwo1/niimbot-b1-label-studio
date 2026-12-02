use crate::error::{LabelError, Result};
use crate::geometry::DitherAlgorithm;
use crate::qr::QrEcLevel;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LabelType {
    Simple,
    Double,
    Cable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LabelCornerStyle {
    Rect,
    Rounded,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LabelPrintDirection {
    Top,
    Left,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LabelDisplayOrientation {
    Landscape,
    Portrait,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LabelMode {
    Canvas,
    Html,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VariableType {
    Text,
    Number,
    Url,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Variable {
    pub name: String,
    #[serde(rename = "type")]
    pub kind: VariableType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default: Option<String>,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Template {
    pub id: String,
    pub name: String,
    pub mode: LabelMode,
    #[serde(default)]
    pub canvas_json: Option<String>,
    #[serde(default)]
    pub html: Option<String>,
    #[serde(default)]
    pub variables: Vec<Variable>,
    pub label_profile: String,
    #[serde(default = "default_display_orientation")]
    pub display_orientation: LabelDisplayOrientation,
    #[serde(default = "default_corner_style")]
    pub corner_style: LabelCornerStyle,
    #[serde(default = "default_density")]
    pub density: u8,
    #[serde(default)]
    pub print_rows: Vec<BTreeMap<String, String>>,
    #[serde(default)]
    pub variable_text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub category: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub favorite: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub material_config_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

fn default_display_orientation() -> LabelDisplayOrientation {
    LabelDisplayOrientation::Landscape
}

fn default_corner_style() -> LabelCornerStyle {
    LabelCornerStyle::Rect
}

fn default_density() -> u8 {
    3
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NormalizedIconCrop {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Default for NormalizedIconCrop {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 0.0,
            width: 1.0,
            height: 1.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ImageB1Preparation {
    pub crop: NormalizedIconCrop,
    pub threshold: u8,
    pub thickening: u8,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct IconGenerationMetadata {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub simplification: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub variation: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prompt: Option<String>,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum IconSourceFormat {
    Png,
    Svg,
    #[serde(untagged)]
    Other(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum IconSource {
    #[serde(rename = "local")]
    Local,
    #[serde(rename = "chatgpt-manual")]
    ChatgptManual,
    #[serde(untagged)]
    Other(String),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct IconProcessingParameters {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crop: Option<NormalizedIconCrop>,
    #[serde(default = "default_threshold")]
    pub threshold: u8,
    #[serde(default)]
    pub thickening: u8,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

fn default_threshold() -> u8 {
    128
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonalIcon {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub favorite: bool,
    pub original_png: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub original_svg: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_format: Option<IconSourceFormat>,
    pub width: u32,
    pub height: u32,
    pub source: IconSource,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub generation: Option<IconGenerationMetadata>,
    #[serde(default)]
    pub processing_parameters: IconProcessingParameters,
    pub created_at: String,
    pub updated_at: String,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MaterialOrigin {
    LocalCreated,
    ImportedPackage,
    Default,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MaterialTestStatus {
    Untested,
    TestedOk,
    TestedFailed,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MaterialConfig {
    pub id: String,
    pub name: String,
    pub profile_id: String,
    pub density: i64,
    pub offset_x_dots: f64,
    pub offset_y_dots: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    pub origin: MaterialOrigin,
    pub test_status: MaterialTestStatus,
    pub created_at: String,
    pub updated_at: String,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VersionReason {
    Save,
    Restore,
    Manual,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TemplateVersion {
    pub id: String,
    pub template_id: String,
    pub version_number: u32,
    pub name: String,
    pub label_profile: String,
    pub mode: LabelMode,
    pub display_orientation: LabelDisplayOrientation,
    pub density: u8,
    pub corner_style: LabelCornerStyle,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub material_config_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub canvas_json: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub html_content: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub variables: Option<Vec<Variable>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub variable_text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub print_rows: Option<Vec<BTreeMap<String, String>>>,
    pub created_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<VersionReason>,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DraftRecord {
    pub id: String,
    pub data: Value,
    pub updated_at: String,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PrintJobRecord {
    pub id: String,
    pub template_id: String,
    pub printed_at: String,
    #[serde(default)]
    pub variables_used: BTreeMap<String, String>,
    #[serde(default)]
    pub bitmap_png_b64: Option<String>,
    pub printer_name: String,
    pub success: bool,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SettingEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RawDbSnapshot {
    #[serde(default)]
    pub templates: Vec<Template>,
    #[serde(default)]
    pub drafts: Vec<DraftRecord>,
    #[serde(default)]
    pub personal_icons: Vec<PersonalIcon>,
    #[serde(default)]
    pub template_versions: Vec<TemplateVersion>,
    #[serde(default)]
    pub material_configs: Vec<MaterialConfig>,
    #[serde(default)]
    pub settings: Vec<SettingEntry>,
    #[serde(default)]
    pub print_history: Vec<PrintJobRecord>,
}

/// Text box height mode used by Konva canvas labels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TextHeightMode {
    Auto,
    Manual,
}

fn default_zero() -> f64 {
    0.0
}

fn default_text_width() -> f64 {
    120.0
}

fn default_dim() -> f64 {
    50.0
}

fn default_font_size() -> f64 {
    16.0
}

fn default_font_style() -> String {
    "normal".to_string()
}

fn default_font_family() -> String {
    "Arial".to_string()
}

fn default_align() -> String {
    "left".to_string()
}

fn default_black() -> String {
    "#000000".to_string()
}

fn default_transparent() -> String {
    "transparent".to_string()
}

fn default_line_stroke_width() -> f64 {
    2.0
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum CanvasNode {
    #[serde(rename_all = "camelCase")]
    Text {
        #[serde(default)]
        id: String,
        #[serde(default = "default_zero")]
        x: f64,
        #[serde(default = "default_zero")]
        y: f64,
        #[serde(default = "default_text_width")]
        width: f64,
        #[serde(default = "default_zero")]
        rotation: f64,
        #[serde(default)]
        text: String,
        #[serde(default = "default_font_size")]
        font_size: f64,
        #[serde(default = "default_font_style")]
        font_style: String,
        #[serde(default = "default_font_family")]
        font_family: String,
        #[serde(default = "default_align")]
        align: String,
        #[serde(default = "default_black")]
        fill: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        height: Option<f64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        height_mode: Option<TextHeightMode>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        vertical_align: Option<String>,
        #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
        extra: BTreeMap<String, Value>,
    },
    #[serde(rename_all = "camelCase")]
    Rect {
        #[serde(default)]
        id: String,
        #[serde(default = "default_zero")]
        x: f64,
        #[serde(default = "default_zero")]
        y: f64,
        #[serde(default = "default_dim")]
        width: f64,
        #[serde(default = "default_dim")]
        height: f64,
        #[serde(default = "default_zero")]
        rotation: f64,
        #[serde(default = "default_transparent")]
        fill: String,
        #[serde(default = "default_black")]
        stroke: String,
        #[serde(default = "default_zero")]
        stroke_width: f64,
        #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
        extra: BTreeMap<String, Value>,
    },
    #[serde(rename_all = "camelCase")]
    Circle {
        #[serde(default)]
        id: String,
        #[serde(default = "default_zero")]
        x: f64,
        #[serde(default = "default_zero")]
        y: f64,
        #[serde(default = "default_dim")]
        radius_x: f64,
        #[serde(default = "default_dim")]
        radius_y: f64,
        #[serde(default = "default_transparent")]
        fill: String,
        #[serde(default = "default_black")]
        stroke: String,
        #[serde(default = "default_zero")]
        stroke_width: f64,
        #[serde(default = "default_zero")]
        rotation: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        draggable: Option<bool>,
        #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
        extra: BTreeMap<String, Value>,
    },
    #[serde(rename_all = "camelCase")]
    Line {
        #[serde(default)]
        id: String,
        #[serde(default = "default_zero")]
        x: f64,
        #[serde(default = "default_zero")]
        y: f64,
        #[serde(default)]
        points: Vec<f64>,
        #[serde(default = "default_black")]
        stroke: String,
        #[serde(default = "default_line_stroke_width")]
        stroke_width: f64,
        #[serde(default = "default_zero")]
        rotation: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        draggable: Option<bool>,
        #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
        extra: BTreeMap<String, Value>,
    },
    #[serde(rename_all = "camelCase")]
    Image {
        #[serde(default)]
        id: String,
        #[serde(default = "default_zero")]
        x: f64,
        #[serde(default = "default_zero")]
        y: f64,
        #[serde(default = "default_dim")]
        width: f64,
        #[serde(default = "default_dim")]
        height: f64,
        #[serde(default = "default_zero")]
        rotation: f64,
        #[serde(default)]
        src: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        dither_algorithm: Option<DitherAlgorithm>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        dither_threshold: Option<u8>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        b1_preparation: Option<ImageB1Preparation>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        icon_generation: Option<IconGenerationMetadata>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        composition_icon: Option<bool>,
        #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
        extra: BTreeMap<String, Value>,
    },
    #[serde(rename_all = "camelCase")]
    Qr {
        #[serde(default)]
        id: String,
        #[serde(default = "default_zero")]
        x: f64,
        #[serde(default = "default_zero")]
        y: f64,
        #[serde(default = "default_dim")]
        width: f64,
        #[serde(default = "default_dim")]
        height: f64,
        #[serde(default = "default_zero")]
        rotation: f64,
        #[serde(default)]
        content: String,
        #[serde(default)]
        src: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error_correction_level: Option<QrEcLevel>,
        #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
        extra: BTreeMap<String, Value>,
    },
    #[serde(rename_all = "camelCase")]
    Barcode {
        #[serde(default)]
        id: String,
        #[serde(default = "default_zero")]
        x: f64,
        #[serde(default = "default_zero")]
        y: f64,
        #[serde(default = "default_dim")]
        width: f64,
        #[serde(default = "default_dim")]
        height: f64,
        #[serde(default = "default_zero")]
        rotation: f64,
        #[serde(default)]
        content: String,
        #[serde(default)]
        src: String,
        #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
        extra: BTreeMap<String, Value>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum CanvasDocument {
    Array(Vec<CanvasNode>),
    Versioned {
        version: u32,
        nodes: Vec<CanvasNode>,
    },
}

impl CanvasDocument {
    pub fn into_nodes(self) -> Vec<CanvasNode> {
        match self {
            Self::Array(nodes) => nodes,
            Self::Versioned { nodes, .. } => nodes,
        }
    }
}

/// Parses `canvas_json` in either legacy array `[...]` or versioned `{ "version": 1, "nodes": [...] }` form,
/// enforcing all safety bounds at parse time.
pub fn parse_canvas_json(canvas_json: &str) -> Result<Vec<CanvasNode>> {
    if canvas_json.len() > crate::limits::MAX_CANVAS_JSON_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "canvas_json de {} bytes excede o limite de {} bytes.",
            canvas_json.len(),
            crate::limits::MAX_CANVAS_JSON_BYTES
        )));
    }
    let trimmed = canvas_json.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let val: Value = serde_json::from_str(trimmed)?;
    let nodes = match val {
        Value::Array(items) => {
            if items.len() > crate::limits::MAX_CANVAS_NODES * 2 {
                return Err(LabelError::LimitExceeded(format!(
                    "Quantidade de itens no canvas ({}) excede o limite máximo.",
                    items.len()
                )));
            }
            let filtered: Vec<Value> = items
                .into_iter()
                .filter(|v| v.is_object() && v.get("type").is_some())
                .collect();
            if filtered.len() > crate::limits::MAX_CANVAS_NODES {
                return Err(LabelError::LimitExceeded(format!(
                    "Quantidade de nós ({}) excede o limite máximo de {}.",
                    filtered.len(),
                    crate::limits::MAX_CANVAS_NODES
                )));
            }
            filtered
                .into_iter()
                .map(|v| serde_json::from_value::<CanvasNode>(v).map_err(LabelError::from))
                .collect::<Result<Vec<CanvasNode>>>()?
        }
        Value::Object(ref obj) => {
            if let Some(Value::Array(items)) = obj.get("nodes") {
                if items.len() > crate::limits::MAX_CANVAS_NODES * 2 {
                    return Err(LabelError::LimitExceeded(format!(
                        "Quantidade de itens no canvas ({}) excede o limite máximo.",
                        items.len()
                    )));
                }
                let filtered: Vec<&Value> = items
                    .iter()
                    .filter(|v| v.is_object() && v.get("type").is_some())
                    .collect();
                if filtered.len() > crate::limits::MAX_CANVAS_NODES {
                    return Err(LabelError::LimitExceeded(format!(
                        "Quantidade de nós ({}) excede o limite máximo de {}.",
                        filtered.len(),
                        crate::limits::MAX_CANVAS_NODES
                    )));
                }
                filtered
                    .into_iter()
                    .map(|v| serde_json::from_value::<CanvasNode>(v.clone()).map_err(LabelError::from))
                    .collect::<Result<Vec<CanvasNode>>>()?
            } else {
                Vec::new()
            }
        }
        _ => Vec::new(),
    };
    crate::limits::validate_canvas_nodes(&nodes)?;
    Ok(nodes)
}
