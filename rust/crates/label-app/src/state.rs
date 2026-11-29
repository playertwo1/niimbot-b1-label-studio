//! UI-independent application state, editing commands, undo/redo, layers, alignment, and DB persistence.

use chrono::{SecondsFormat, Utc};
use label_assets::frames::frame_by_id;
use label_assets::icons::{icon_by_id, icon_data_url};
use label_assets::starters::{starter_by_id, starter_templates};
use label_core::geometry::{get_canvas_dims, get_effective_print_direction, get_profile_by_id, B1PrepareOptions};
use label_core::model::restore::{
    MAX_MATERIAL_NAME_LENGTH, MAX_OFFSET_X_DOTS, MAX_OFFSET_Y_DOTS, MIN_OFFSET_X_DOTS,
    MIN_OFFSET_Y_DOTS, SUPPORTED_BACKUP_PROFILES,
};
use label_core::model::{
    parse_canvas_json, validate_material_config, BackupExportOptions, BackupSummary,
    IconGenerationMetadata, IconProcessingParameters, IconSource, IconSourceFormat,
    ImageB1Preparation, LabelCornerStyle, LabelDisplayOrientation, LabelMode, MaterialConfig,
    MaterialOrigin, MaterialTestStatus, PersonalIcon, RestoreMode, RestoreOptions, RestorePreview,
    Template, TemplateVersion, Variable, VariableType, VersionReason,
};
use label_core::qr::QrEcLevel;
use label_core::{
    get_print_preflight_warnings, CanvasNode, PrintPreflightOptions, TextFitResult,
};
use label_html::HtmlValidationReport;
use label_store::icons::{
    assert_unique_personal_icon_name, normalize_personal_icon_categories_csv,
    normalize_personal_icon_name,
};
use label_store::{
    summarize_basket, BasketItem, BasketSummary, LabelStore, NewBasketItem, NewPersonalIcon,
    NewTemplate, PersonalIconPatch, RestoreOutcome, TemplatePatch, RECOVERY_SNAPSHOT_SETTING_KEY,
};
use serde_json::json;
use std::collections::{BTreeMap, BTreeSet};
use uuid::Uuid;

use crate::csv_vars::{extract_placeholders, parse_csv_variables, serialize_csv_variables};
use crate::dates::{calculate_date_fields, DateFieldsOptions};
use crate::geometry::{
    canvas_to_local, clamp_node_coords, estimate_text_height, get_node_bbox, is_node_locked,
    is_node_visible, node_center_canvas, node_contains_canvas, node_display_label, node_id,
    node_resize_handle_canvas, node_rotate_handle_canvas, node_rotation, node_xy,
    set_node_bbox_x, set_node_bbox_y, set_node_id, set_node_locked, set_node_rotation,
    set_node_visible, set_node_xy, AlignDirection, AlignDocDirection, DistributeDirection, Vec2,
};
use crate::i18n;
use crate::icon_prepare::{import_personal_png_bytes, import_personal_svg_bytes};
use crate::preview::{PreviewEngine, PreviewMode, PreviewSnapshot};
use crate::quick_label::QUICK_LABEL_PROFILE_ID;
use crate::relay_host::{load_relay_settings, save_relay_settings, RelaySettings};
use crate::sequences::{
    apply_sequence_to_rows, generate_sequence_values, SequenceApplyMode, SequenceOptions,
};

const MAX_UNDO_STEPS: usize = 80;

/// Built-in offline HTML/CSS starter snippet for newly created HTML templates.
pub const DEFAULT_HTML_TEMPLATE: &str = r#"<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 400px;
    height: 240px;
    background: #fff;
    color: #000;
    font-family: Inter, Arial, sans-serif;
    padding: 14px 18px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .card {
    height: 100%;
    border: 3px solid #000;
    border-radius: 6px;
    padding: 10px 14px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .badge {
    background: #000;
    color: #fff;
    font-size: 13px;
    font-weight: 700;
    padding: 4px 8px;
    display: inline-block;
    letter-spacing: 0.04em;
  }
  .title {
    font-size: 28px;
    font-weight: 700;
    line-height: 1.15;
  }
  .footer {
    border-top: 2px solid #000;
    padding-top: 6px;
    display: flex;
    justify-content: space-between;
    font-size: 15px;
    font-weight: 700;
  }
</style>
</head>
<body>
  <div class="card">
    <div><span class="badge">NIIMBOT B1 · HTML</span></div>
    <div class="title">{{titulo}}</div>
    <div class="footer">
      <span>{{subtitulo}}</span>
      <span>LOTE: {{lote}}</span>
    </div>
  </div>
</body>
</html>"#;

/// Strips user profile/home directories from a DB display label so screenshots and logs never leak
/// local OS usernames.
pub fn sanitize_db_path_label(raw: &str) -> String {
    if raw == ":memory:" {
        return raw.to_string();
    }
    let lower = raw.to_ascii_lowercase();
    if let Some(pos) = lower.find("\\appdata\\local\\temp\\") {
        let rest = &raw[pos + "\\appdata\\local\\temp\\".len()..];
        return format!("<temp>\\{rest}");
    }
    if let Some(pos) = lower.find("\\appdata\\roaming\\") {
        let rest = &raw[pos + "\\appdata\\roaming\\".len()..];
        return format!("%APPDATA%\\{rest}");
    }
    for env_key in ["USERPROFILE", "HOME"] {
        if let Ok(home) = std::env::var(env_key) {
            if !home.is_empty() && raw.to_ascii_lowercase().starts_with(&home.to_ascii_lowercase()) {
                let rest = &raw[home.len()..];
                let prefix = if env_key == "USERPROFILE" { "%USERPROFILE%" } else { "~" };
                return format!("{prefix}{rest}");
            }
        }
    }
    if let Some(rest) = raw.strip_prefix("C:\\Users\\").or_else(|| raw.strip_prefix("c:\\users\\")) {
        if let Some(slash) = rest.find('\\') {
            return format!("%USERPROFILE%{}", &rest[slash..]);
        }
    }
    for prefix in ["/Users/", "/home/"] {
        if let Some(rest) = raw.strip_prefix(prefix) {
            if let Some(slash) = rest.find('/') {
                return format!("~{}", &rest[slash..]);
            }
        }
    }
    raw.to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Tool {
    #[default]
    Select,
    Text,
    Rect,
    Circle,
    Line,
    Qr,
    Barcode,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DragMode {
    Move,
    Resize,
    Rotate,
}

#[derive(Debug, Clone)]
struct ActiveDrag {
    node_id: String,
    mode: DragMode,
    start_pointer: Vec2,
    start_node: CanvasNode,
    before_nodes: Vec<CanvasNode>,
}

#[derive(Debug, Clone)]
pub struct MaterialConfigDraft {
    pub name: String,
    pub profile_id: String,
    pub density: i64,
    pub offset_x_dots: i32,
    pub offset_y_dots: i32,
    pub notes: String,
    pub test_status: MaterialTestStatus,
}

#[derive(Debug, Clone)]
pub struct PersonalIconImportRequest<'a> {
    pub name: &'a str,
    pub categories_csv: &'a str,
    pub bytes: &'a [u8],
    pub is_svg: bool,
    pub threshold: u8,
    pub thickening: u8,
    pub source: IconSource,
    pub generation: Option<IconGenerationMetadata>,
}

impl Default for MaterialConfigDraft {
    fn default() -> Self {
        Self {
            name: String::new(),
            profile_id: "simple-50x30".to_string(),
            density: 3,
            offset_x_dots: 0,
            offset_y_dots: 0,
            notes: String::new(),
            test_status: MaterialTestStatus::Untested,
        }
    }
}

pub struct StudioState {
    pub store: LabelStore,
    pub db_path_label: String,
    pub templates: Vec<Template>,
    pub active_template_id: Option<String>,
    pub active_template_name: String,
    pub active_mode: LabelMode,
    pub active_html: String,
    pub active_profile_id: String,
    pub active_orientation: LabelDisplayOrientation,
    pub active_corner_style: LabelCornerStyle,
    pub active_density: u8,
    pub active_material_config_id: Option<String>,
    pub material_configs: Vec<MaterialConfig>,
    pub personal_icons: Vec<PersonalIcon>,
    pub basket_items: Vec<BasketItem>,
    pub relay_settings: RelaySettings,
    pub template_variables: Vec<Variable>,
    pub variable_values: BTreeMap<String, String>,
    pub print_rows: Vec<BTreeMap<String, String>>,
    pub active_row_index: usize,
    pub variable_text: Option<String>,
    pub csv_warnings: Vec<String>,
    pub has_restored_draft: bool,
    pub versions_cache: Vec<TemplateVersion>,
    pub html_validation: HtmlValidationReport,
    pub html_blocked_urls: Vec<String>,

    pub nodes: Vec<CanvasNode>,
    pub selected_ids: Vec<String>,
    pub clipboard: Vec<CanvasNode>,
    pub undo_stack: Vec<Vec<CanvasNode>>,
    pub redo_stack: Vec<Vec<CanvasNode>>,
    pub is_dirty: bool,

    pub active_tool: Tool,
    pub zoom: f32,
    pub pan: Vec2,
    pub preview_mode: PreviewMode,
    pub inline_edit_node_id: Option<String>,
    pub cursor_canvas: Option<Vec2>,

    pub status_message: Option<String>,
    pub error_message: Option<String>,

    pub preview_engine: PreviewEngine,
    pub preview: Option<PreviewSnapshot>,

    drag: Option<ActiveDrag>,
}

impl StudioState {
    /// Opens the default `%APPDATA%` SQLite database via `label-store` and initializes state.
    pub fn open_default() -> Result<Self, String> {
        let db_path = label_store::default_db_path()
            .map(|p| sanitize_db_path_label(&p.display().to_string()))
            .unwrap_or_else(|_| "%APPDATA%\\niimbot\\label-store.db".to_string());
        let store = LabelStore::open_default()
            .map_err(|e| format!("Falha ao abrir banco em {db_path}: {e}"))?;
        Self::from_store(store, db_path, None)
    }

    /// Opens a file-backed SQLite database at `path` (useful for isolated QA and tests).
    pub fn open_path(
        path: &std::path::Path,
        initial_starter_id: Option<&str>,
    ) -> Result<Self, String> {
        let label = sanitize_db_path_label(&path.display().to_string());
        let store = LabelStore::open(path)
            .map_err(|e| format!("Falha ao abrir banco em {label}: {e}"))?;
        Self::from_store(store, label, initial_starter_id)
    }

    /// Creates an in-memory `StudioState` for headless unit/integration tests.
    pub fn open_in_memory(initial_starter_id: Option<&str>) -> Result<Self, String> {
        let store =
            LabelStore::open_in_memory().map_err(|e| format!("Falha ao abrir banco: {e}"))?;
        Self::from_store(store, ":memory:".to_string(), initial_starter_id)
    }

    pub fn from_store(
        mut store: LabelStore,
        db_path_label: String,
        initial_starter_id: Option<&str>,
    ) -> Result<Self, String> {
        let mut templates = store
            .list_templates()
            .map_err(|e| format!("Falha ao listar modelos: {e}"))?;

        let mut selected_template_id = None;

        if let Some(starter_id) = initial_starter_id {
            if let Some(starter) = starter_by_id(starter_id) {
                let tpl = starter
                    .to_template()
                    .map_err(|e| format!("Starter inválido: {e}"))?;
                let created = store
                    .create_template(NewTemplate {
                        name: tpl.name,
                        mode: tpl.mode,
                        canvas_json: tpl.canvas_json,
                        html: tpl.html,
                        variables: tpl.variables,
                        label_profile: tpl.label_profile,
                        display_orientation: tpl.display_orientation,
                        corner_style: tpl.corner_style,
                        density: tpl.density,
                        print_rows: tpl.print_rows,
                        variable_text: tpl.variable_text,
                        category: Some(starter.category.clone()),
                        favorite: Some(false),
                        material_config_id: None,
                    })
                    .map_err(|e| format!("Falha ao criar modelo inicial: {e}"))?;
                let _ = store.create_template_version(&created, VersionReason::Save);
                selected_template_id = Some(created.id.clone());
                templates = store
                    .list_templates()
                    .map_err(|e| format!("Falha ao listar modelos: {e}"))?;
            }
        } else if templates.is_empty() {
            let default_starter = starter_by_id("starter-box")
                .or_else(|| starter_templates().iter().find(|s| {
                    s.to_template()
                        .map(|t| t.mode == LabelMode::Canvas)
                        .unwrap_or(false)
                }));
            if let Some(starter) = default_starter {
                let tpl = starter
                    .to_template()
                    .map_err(|e| format!("Starter inválido: {e}"))?;
                let created = store
                    .create_template(NewTemplate {
                        name: tpl.name,
                        mode: tpl.mode,
                        canvas_json: tpl.canvas_json,
                        html: tpl.html,
                        variables: tpl.variables,
                        label_profile: tpl.label_profile,
                        display_orientation: tpl.display_orientation,
                        corner_style: tpl.corner_style,
                        density: tpl.density,
                        print_rows: tpl.print_rows,
                        variable_text: tpl.variable_text,
                        category: Some(starter.category.clone()),
                        favorite: Some(false),
                        material_config_id: None,
                    })
                    .map_err(|e| format!("Falha ao semear modelo inicial: {e}"))?;
                let _ = store.create_template_version(&created, VersionReason::Save);
                selected_template_id = Some(created.id.clone());
                templates = store
                    .list_templates()
                    .map_err(|e| format!("Falha ao listar modelos: {e}"))?;
            }
        }

        if selected_template_id.is_none() {
            selected_template_id = templates
                .iter()
                .find(|t| t.mode == LabelMode::Canvas)
                .or_else(|| templates.first())
                .map(|t| t.id.clone());
        }

        let material_configs = store
            .list_material_configs()
            .map_err(|e| format!("Falha ao carregar materiais: {e}"))?;
        let personal_icons = store.list_personal_icons().unwrap_or_default();
        let basket_items = store.list_basket_items().unwrap_or_default();
        let relay_settings = load_relay_settings(&store);

        let mut state = Self {
            store,
            db_path_label,
            templates,
            active_template_id: None,
            active_template_name: "Etiqueta sem título".to_string(),
            active_mode: LabelMode::Canvas,
            active_html: String::new(),
            active_profile_id: "simple-50x30".to_string(),
            active_orientation: LabelDisplayOrientation::Landscape,
            active_corner_style: LabelCornerStyle::Rect,
            active_density: 3,
            active_material_config_id: None,
            material_configs,
            personal_icons,
            basket_items,
            relay_settings,
            template_variables: Vec::new(),
            variable_values: BTreeMap::new(),
            print_rows: Vec::new(),
            active_row_index: 0,
            variable_text: None,
            csv_warnings: Vec::new(),
            has_restored_draft: false,
            versions_cache: Vec::new(),
            html_validation: HtmlValidationReport::default(),
            html_blocked_urls: Vec::new(),
            nodes: Vec::new(),
            selected_ids: Vec::new(),
            clipboard: Vec::new(),
            undo_stack: Vec::new(),
            redo_stack: Vec::new(),
            is_dirty: false,
            active_tool: Tool::Select,
            zoom: 1.5,
            pan: Vec2::ZERO,
            preview_mode: PreviewMode::B1,
            inline_edit_node_id: None,
            cursor_canvas: None,
            status_message: None,
            error_message: None,
            preview_engine: PreviewEngine::new(),
            preview: None,
            drag: None,
        };

        if let Some(id) = selected_template_id {
            state.select_template(&id)?;
        } else {
            state.refresh_preview();
        }
        Ok(state)
    }

    pub fn canvas_dims(&self) -> (u32, u32) {
        let profile = get_profile_by_id(&self.active_profile_id);
        let dims = get_canvas_dims(profile, self.active_orientation);
        (dims.w, dims.h)
    }

    pub fn active_template(&self) -> Option<&Template> {
        let id = self.active_template_id.as_deref()?;
        self.templates.iter().find(|t| t.id == id)
    }

    pub fn reload_templates(&mut self) -> Result<(), String> {
        self.templates = self
            .store
            .list_templates()
            .map_err(|e| format!("Falha ao recarregar modelos: {e}"))?;
        Ok(())
    }

    pub fn select_template(&mut self, template_id: &str) -> Result<(), String> {
        let Some(tpl) = self.store.get_template(template_id).map_err(|e| e.to_string())? else {
            return Err(format!("Modelo '{template_id}' não encontrado."));
        };

        self.active_template_id = Some(tpl.id.clone());
        self.active_template_name = tpl.name.clone();
        self.active_mode = tpl.mode;
        self.active_html = tpl.html.clone().unwrap_or_default();
        self.active_profile_id = tpl.label_profile.clone();
        self.active_orientation = tpl.display_orientation;
        self.active_corner_style = tpl.corner_style;
        self.active_density = tpl.density;
        self.active_material_config_id = tpl.material_config_id.clone();
        self.template_variables = tpl.variables.clone();
        self.print_rows = tpl.print_rows.clone();
        self.active_row_index = 0;
        self.variable_text = tpl.variable_text.clone();
        self.csv_warnings.clear();

        self.nodes = match tpl.canvas_json.as_deref() {
            Some(cj) => parse_canvas_json(cj).map_err(|e| format!("canvas_json inválido: {e}"))?,
            None => Vec::new(),
        };

        // Restore saved auto-draft if present (supports both Canvas and HTML modes)
        self.is_dirty = false;
        self.has_restored_draft = false;
        if let Ok(Some(draft)) = self.store.get_draft(&tpl.id) {
            let mut restored_any = false;
            if let Some(cj) = draft.data.get("canvas_json").and_then(|v| v.as_str()) {
                if let Ok(draft_nodes) = parse_canvas_json(cj) {
                    self.nodes = draft_nodes;
                    restored_any = true;
                }
            }
            if let Some(html) = draft.data.get("html").and_then(|v| v.as_str()) {
                self.active_html = html.to_string();
                restored_any = true;
            }
            if let Some(mode_val) = draft.data.get("mode") {
                if let Ok(mode) = serde_json::from_value::<LabelMode>(mode_val.clone()) {
                    self.active_mode = mode;
                    restored_any = true;
                }
            }
            if let Some(name) = draft.data.get("name").and_then(|v| v.as_str()) {
                if !name.trim().is_empty() {
                    self.active_template_name = name.to_string();
                    restored_any = true;
                }
            }
            if let Some(profile) = draft.data.get("label_profile").and_then(|v| v.as_str()) {
                self.active_profile_id = profile.to_string();
                restored_any = true;
            }
            if let Some(orient_val) = draft.data.get("display_orientation") {
                if let Ok(orient) =
                    serde_json::from_value::<LabelDisplayOrientation>(orient_val.clone())
                {
                    self.active_orientation = orient;
                    restored_any = true;
                }
            }
            if let Some(density) = draft.data.get("density").and_then(|v| v.as_u64()) {
                self.active_density = (density as u8).clamp(1, 5);
                restored_any = true;
            }
            if let Some(corner_val) = draft.data.get("corner_style") {
                if let Ok(corner) = serde_json::from_value::<LabelCornerStyle>(corner_val.clone()) {
                    self.active_corner_style = corner;
                    restored_any = true;
                }
            }
            if let Some(mat_val) = draft.data.get("material_config_id") {
                match mat_val {
                    serde_json::Value::Null => {
                        self.active_material_config_id = None;
                        restored_any = true;
                    }
                    serde_json::Value::String(s) => {
                        self.active_material_config_id = Some(s.clone());
                        restored_any = true;
                    }
                    _ => {}
                }
            }
            if let Some(vars_val) = draft.data.get("variables") {
                if let Ok(vars) = serde_json::from_value::<Vec<Variable>>(vars_val.clone()) {
                    self.template_variables = vars;
                    restored_any = true;
                }
            }
            if let Some(rows_val) = draft.data.get("print_rows") {
                if let Ok(rows) =
                    serde_json::from_value::<Vec<BTreeMap<String, String>>>(rows_val.clone())
                {
                    self.print_rows = rows;
                    restored_any = true;
                }
            }
            if let Some(vt) = draft.data.get("variable_text").and_then(|v| v.as_str()) {
                self.variable_text = Some(vt.to_string());
                restored_any = true;
            }
            if restored_any {
                self.is_dirty = true;
                self.has_restored_draft = true;
            }
        }

        if self.active_mode == LabelMode::Html && self.active_html.trim().is_empty() {
            self.active_html = DEFAULT_HTML_TEMPLATE.to_string();
        }

        self.rebuild_active_variable_values();
        self.selected_ids.clear();
        self.undo_stack.clear();
        self.redo_stack.clear();
        self.inline_edit_node_id = None;
        self.drag = None;
        self.error_message = None;
        self.sync_detected_variables();
        self.refresh_versions_cache();
        self.refresh_preview();
        Ok(())
    }

    fn rebuild_active_variable_values(&mut self) {
        let mut vars = BTreeMap::new();
        for v in &self.template_variables {
            vars.insert(v.name.clone(), v.default.clone().unwrap_or_default());
        }
        if let Some(row) = self.print_rows.get(self.active_row_index) {
            for (k, v) in row {
                vars.insert(k.clone(), v.clone());
            }
        }
        self.variable_values = vars;
    }

    pub fn refresh_versions_cache(&mut self) {
        self.versions_cache = match self.active_template_id.as_deref() {
            Some(id) => self.store.list_template_versions(id).unwrap_or_default(),
            None => Vec::new(),
        };
    }

    /// Creates a new empty 50x30 Canvas template in SQLite and opens it.
    pub fn create_blank_template(&mut self, name: &str) -> Result<Template, String> {
        self.create_blank_template_with_options(name, LabelMode::Canvas, "simple-50x30")
    }

    /// Creates a new Canvas or HTML template with the given label profile, records initial `v1`, and opens it.
    pub fn create_blank_template_with_options(
        &mut self,
        name: &str,
        mode: LabelMode,
        profile_id: &str,
    ) -> Result<Template, String> {
        let trimmed = name.trim();
        let final_name = if trimmed.is_empty() {
            "Nova Etiqueta"
        } else {
            trimmed
        };
        let empty_json = json!({ "version": 1, "nodes": [] }).to_string();
        let (html, variables, print_rows, var_text) = if mode == LabelMode::Html {
            let mut row = BTreeMap::new();
            row.insert("titulo".to_string(), "Café Especial".to_string());
            row.insert("subtitulo".to_string(), "Torra Média · 250g".to_string());
            row.insert("lote".to_string(), "L2026-01".to_string());
            let vars = vec![
                Variable {
                    name: "titulo".into(),
                    kind: VariableType::Text,
                    default: Some("Café Especial".into()),
                    extra: BTreeMap::new(),
                },
                Variable {
                    name: "subtitulo".into(),
                    kind: VariableType::Text,
                    default: Some("Torra Média · 250g".into()),
                    extra: BTreeMap::new(),
                },
                Variable {
                    name: "lote".into(),
                    kind: VariableType::Text,
                    default: Some("L2026-01".into()),
                    extra: BTreeMap::new(),
                },
            ];
            let rows = vec![row.clone()];
            let csv = serialize_csv_variables(&vars, &rows, &row);
            (Some(DEFAULT_HTML_TEMPLATE.to_string()), vars, rows, Some(csv))
        } else {
            (None, Vec::new(), Vec::new(), None)
        };

        let created = self
            .store
            .create_template(NewTemplate {
                name: final_name.to_string(),
                mode,
                canvas_json: Some(empty_json),
                html,
                variables,
                label_profile: profile_id.to_string(),
                display_orientation: LabelDisplayOrientation::Landscape,
                corner_style: LabelCornerStyle::Rect,
                density: 3,
                print_rows,
                variable_text: var_text,
                category: Some("Personalizado".to_string()),
                favorite: Some(false),
                material_config_id: None,
            })
            .map_err(|e| e.to_string())?;
        let _ = self
            .store
            .create_template_version(&created, VersionReason::Save);
        self.reload_templates()?;
        self.select_template(&created.id)?;
        self.status_message = Some(format!("Modelo \"{}\" criado.", created.name));
        Ok(created)
    }

    /// Instantiates one of the 24 starter templates into the store, records `v1`, and opens it.
    pub fn create_from_starter(&mut self, starter_id: &str) -> Result<Template, String> {
        let starter = starter_by_id(starter_id)
            .ok_or_else(|| format!("Modelo pronto '{starter_id}' não encontrado."))?;
        let tpl = starter.to_template().map_err(|e| e.to_string())?;
        let created = self
            .store
            .create_template(NewTemplate {
                name: tpl.name,
                mode: tpl.mode,
                canvas_json: tpl.canvas_json,
                html: tpl.html,
                variables: tpl.variables,
                label_profile: tpl.label_profile,
                display_orientation: tpl.display_orientation,
                corner_style: tpl.corner_style,
                density: tpl.density,
                print_rows: tpl.print_rows,
                variable_text: tpl.variable_text,
                category: Some(starter.category.clone()),
                favorite: Some(false),
                material_config_id: None,
            })
            .map_err(|e| e.to_string())?;
        let _ = self
            .store
            .create_template_version(&created, VersionReason::Save);
        self.reload_templates()?;
        self.select_template(&created.id)?;
        self.status_message = Some(format!("Modelo \"{}\" carregado.", created.name));
        Ok(created)
    }

    /// Duplicates `template_id` (preserving Canvas/HTML content and variables) and opens the copy.
    pub fn duplicate_template(&mut self, template_id: &str) -> Result<Template, String> {
        let Some(orig) = self
            .store
            .get_template(template_id)
            .map_err(|e| e.to_string())?
        else {
            return Err(format!("Modelo '{template_id}' não encontrado."));
        };

        let base_copy = format!("Cópia de {}", orig.name);
        let mut copy_name = base_copy.clone();
        let mut idx = 2usize;
        while self.templates.iter().any(|t| t.name == copy_name) {
            copy_name = format!("{base_copy} ({idx})");
            idx += 1;
        }

        // If duplicating the currently active dirty template, copy its live in-memory state.
        let is_active = self.active_template_id.as_deref() == Some(template_id);
        let (
            mode,
            canvas_json,
            html,
            variables,
            profile,
            orient,
            corner_style,
            density,
            material_config_id,
            print_rows,
            var_text,
        ) = if is_active {
            (
                self.active_mode,
                Some(self.serialize_canvas_json()),
                if self.active_html.is_empty() {
                    orig.html.clone()
                } else {
                    Some(self.active_html.clone())
                },
                self.template_variables.clone(),
                self.active_profile_id.clone(),
                self.active_orientation,
                self.active_corner_style,
                self.active_density,
                self.active_material_config_id.clone(),
                self.print_rows.clone(),
                self.variable_text.clone(),
            )
        } else {
            (
                orig.mode,
                orig.canvas_json.clone(),
                orig.html.clone(),
                orig.variables.clone(),
                orig.label_profile.clone(),
                orig.display_orientation,
                orig.corner_style,
                orig.density,
                orig.material_config_id.clone(),
                orig.print_rows.clone(),
                orig.variable_text.clone(),
            )
        };

        let created = self
            .store
            .create_template(NewTemplate {
                name: copy_name,
                mode,
                canvas_json,
                html,
                variables,
                label_profile: profile,
                display_orientation: orient,
                corner_style,
                density,
                print_rows,
                variable_text: var_text,
                category: orig.category,
                favorite: Some(false),
                material_config_id,
            })
            .map_err(|e| e.to_string())?;
        let _ = self
            .store
            .create_template_version(&created, VersionReason::Save);
        self.reload_templates()?;
        self.select_template(&created.id)?;
        self.status_message = Some(format!("Modelo duplicado como \"{}\".", created.name));
        Ok(created)
    }

    pub fn duplicate_active_template(&mut self) -> Result<Template, String> {
        let Some(id) = self.active_template_id.clone() else {
            return Err("Nenhum modelo ativo para duplicar.".to_string());
        };
        self.duplicate_template(&id)
    }

    pub fn toggle_template_favorite(&mut self, template_id: &str) -> Result<bool, String> {
        let Some(existing) = self.templates.iter().find(|t| t.id == template_id) else {
            return Err(format!("Modelo '{template_id}' não encontrado."));
        };
        let next_fav = !existing.favorite.unwrap_or(false);
        self.store
            .update_template(
                template_id,
                TemplatePatch {
                    favorite: Some(next_fav),
                    ..Default::default()
                },
            )
            .map_err(|e| e.to_string())?;
        self.reload_templates()?;
        Ok(next_fav)
    }

    /// Loads starter nodes directly into memory (helpful for parity tests without extra DB copies).
    pub fn load_template_in_memory(&mut self, tpl: &Template) -> Result<(), String> {
        self.active_template_id = Some(tpl.id.clone());
        self.active_template_name = tpl.name.clone();
        self.active_mode = tpl.mode;
        self.active_html = tpl.html.clone().unwrap_or_default();
        self.active_profile_id = tpl.label_profile.clone();
        self.active_orientation = tpl.display_orientation;
        self.active_corner_style = tpl.corner_style;
        self.active_density = tpl.density;
        self.active_material_config_id = tpl.material_config_id.clone();
        self.template_variables = tpl.variables.clone();
        self.print_rows = tpl.print_rows.clone();
        self.active_row_index = 0;
        self.variable_text = tpl.variable_text.clone();
        self.csv_warnings.clear();
        self.rebuild_active_variable_values();
        self.nodes = match tpl.canvas_json.as_deref() {
            Some(cj) => parse_canvas_json(cj).map_err(|e| e.to_string())?,
            None => Vec::new(),
        };
        self.selected_ids.clear();
        self.undo_stack.clear();
        self.redo_stack.clear();
        self.is_dirty = false;
        self.has_restored_draft = false;
        self.versions_cache.clear();
        self.sync_detected_variables();
        self.refresh_preview();
        Ok(())
    }

    pub fn rename_active_template(&mut self, new_name: &str) -> Result<(), String> {
        let Some(id) = self.active_template_id.clone() else {
            return Err("Nenhum modelo ativo.".to_string());
        };
        let updated = self
            .store
            .update_template(
                &id,
                TemplatePatch {
                    name: Some(new_name.to_string()),
                    ..Default::default()
                },
            )
            .map_err(|e| e.to_string())?;
        self.active_template_name = updated.name.clone();
        self.reload_templates()?;
        self.status_message = Some(format!("Modelo renomeado para \"{}\".", updated.name));
        Ok(())
    }

    pub fn delete_template_by_id(&mut self, template_id: &str) -> Result<(), String> {
        let was_active = self.active_template_id.as_deref() == Some(template_id);
        let _ = self.store.delete_draft(template_id);
        self.store
            .delete_template(template_id)
            .map_err(|e| e.to_string())?;
        self.reload_templates()?;

        if was_active {
            let next_id = self.templates.first().map(|t| t.id.clone());
            if let Some(nid) = next_id {
                self.select_template(&nid)?;
            } else {
                self.active_template_id = None;
                self.active_template_name = "Sem modelo".to_string();
                self.active_html.clear();
                self.nodes.clear();
                self.selected_ids.clear();
                self.versions_cache.clear();
                self.is_dirty = false;
                self.has_restored_draft = false;
                self.refresh_preview();
            }
        }
        self.status_message = Some("Modelo excluído.".to_string());
        Ok(())
    }

    pub fn delete_active_template(&mut self) -> Result<(), String> {
        let Some(id) = self.active_template_id.clone() else {
            return Err("Nenhum modelo ativo.".to_string());
        };
        self.delete_template_by_id(&id)
    }

    pub fn serialize_canvas_json(&self) -> String {
        json!({ "version": 1, "nodes": self.nodes }).to_string()
    }

    pub fn save_active_template(&mut self) -> Result<(), String> {
        let Some(id) = self.active_template_id.clone() else {
            return Err("Nenhum modelo ativo para salvar.".to_string());
        };
        let cj = self.serialize_canvas_json();
        let html_opt = if self.active_html.is_empty() {
            None
        } else {
            Some(self.active_html.clone())
        };
        let (updated, new_ver) = self
            .store
            .save_template_with_version(
                &id,
                TemplatePatch {
                    name: Some(self.active_template_name.clone()),
                    mode: Some(self.active_mode),
                    canvas_json: Some(Some(cj)),
                    html: Some(html_opt),
                    variables: Some(self.template_variables.clone()),
                    label_profile: Some(self.active_profile_id.clone()),
                    display_orientation: Some(self.active_orientation),
                    corner_style: Some(self.active_corner_style),
                    density: Some(self.active_density),
                    material_config_id: Some(self.active_material_config_id.clone()),
                    print_rows: Some(self.print_rows.clone()),
                    variable_text: Some(self.variable_text.clone()),
                    ..Default::default()
                },
                VersionReason::Save,
                true,
            )
            .map_err(|e| e.to_string())?;
        self.is_dirty = false;
        self.has_restored_draft = false;
        self.reload_templates()?;
        self.refresh_versions_cache();
        self.status_message = Some(match new_ver {
            Some(v) => format!(
                "{} \"{}\" (v{}).",
                i18n::tr("editor.saved", "Salvo"),
                updated.name,
                v.version_number
            ),
            None => format!("{} \"{}\".", i18n::tr("editor.saved", "Salvo"), updated.name),
        });
        Ok(())
    }

    pub fn restore_version(&mut self, version_id: &str) -> Result<TemplateVersion, String> {
        let Some(id) = self.active_template_id.clone() else {
            return Err("Nenhum modelo ativo.".to_string());
        };
        let (_restored, ver) = self
            .store
            .restore_template_version(&id, version_id)
            .map_err(|e| e.to_string())?;
        self.reload_templates()?;
        self.select_template(&id)?;
        self.status_message = Some(format!(
            "Versão restaurada (novo marco v{}).",
            ver.version_number
        ));
        Ok(ver)
    }

    pub fn revert_active_template(&mut self) -> Result<(), String> {
        let Some(id) = self.active_template_id.clone() else {
            return Err("Nenhum modelo ativo para reverter.".to_string());
        };
        let _ = self.store.delete_draft(&id);
        self.select_template(&id)?;
        self.status_message = Some("Alterações descartadas.".to_string());
        Ok(())
    }

    pub fn persist_draft(&mut self) {
        let Some(id) = self.active_template_id.clone() else {
            return;
        };
        let cj = self.serialize_canvas_json();
        let _ = self.store.save_draft(
            &id,
            json!({
                "mode": self.active_mode,
                "name": self.active_template_name,
                "canvas_json": cj,
                "html": self.active_html,
                "variables": self.template_variables,
                "variable_text": self.variable_text,
                "print_rows": self.print_rows,
                "label_profile": self.active_profile_id,
                "display_orientation": self.active_orientation,
                "corner_style": self.active_corner_style,
                "density": self.active_density,
                "material_config_id": self.active_material_config_id,
            }),
        );
    }

    // -------------------------------------------------------------------------
    // Undo / Redo & Mutation Helpers
    // -------------------------------------------------------------------------

    pub fn can_undo(&self) -> bool {
        !self.undo_stack.is_empty()
    }

    pub fn can_redo(&self) -> bool {
        !self.redo_stack.is_empty()
    }

    pub fn push_undo_snapshot(&mut self, before: Vec<CanvasNode>) {
        if before == self.nodes {
            return;
        }
        self.undo_stack.push(before);
        if self.undo_stack.len() > MAX_UNDO_STEPS {
            let overflow = self.undo_stack.len() - MAX_UNDO_STEPS;
            self.undo_stack.drain(0..overflow);
        }
        self.redo_stack.clear();
        self.after_nodes_mutated();
    }

    fn record_checkpoint_and_mutate(&mut self, f: impl FnOnce(&mut Self)) {
        let before = self.nodes.clone();
        f(self);
        if self.nodes != before {
            self.undo_stack.push(before);
            if self.undo_stack.len() > MAX_UNDO_STEPS {
                let overflow = self.undo_stack.len() - MAX_UNDO_STEPS;
                self.undo_stack.drain(0..overflow);
            }
            self.redo_stack.clear();
            self.after_nodes_mutated();
        }
    }

    fn after_nodes_mutated(&mut self) {
        let valid_ids: BTreeSet<&str> = self.nodes.iter().map(node_id).collect();
        self.selected_ids.retain(|id| valid_ids.contains(id.as_str()));
        if let Some(ref edit_id) = self.inline_edit_node_id {
            if !valid_ids.contains(edit_id.as_str()) {
                self.inline_edit_node_id = None;
            }
        }
        self.is_dirty = true;
        self.sync_detected_variables();
        self.persist_draft();
        self.refresh_preview();
    }

    pub fn undo(&mut self) -> bool {
        let Some(prev) = self.undo_stack.pop() else {
            return false;
        };
        self.redo_stack.push(self.nodes.clone());
        self.nodes = prev;
        self.inline_edit_node_id = None;
        self.after_nodes_mutated();
        self.status_message = Some(i18n::UNDO.to_string());
        true
    }

    pub fn redo(&mut self) -> bool {
        let Some(next) = self.redo_stack.pop() else {
            return false;
        };
        self.undo_stack.push(self.nodes.clone());
        self.nodes = next;
        self.inline_edit_node_id = None;
        self.after_nodes_mutated();
        self.status_message = Some(i18n::REDO.to_string());
        true
    }

    pub fn refresh_preview(&mut self) {
        let b1_prepare = self.active_b1_prepare_options();
        match self.active_mode {
            LabelMode::Canvas => {
                self.html_validation = HtmlValidationReport::default();
                self.html_blocked_urls.clear();
                match self.preview_engine.render_nodes_with_b1_options(
                    &self.nodes,
                    &self.active_profile_id,
                    self.active_orientation,
                    &self.template_variables,
                    &self.variable_values,
                    b1_prepare,
                ) {
                    Ok(snap) => {
                        self.preview = Some(snap);
                        self.error_message = None;
                    }
                    Err(e) => {
                        self.error_message = Some(e.to_string());
                    }
                }
            }
            LabelMode::Html => {
                match self.preview_engine.render_html_with_b1_options(
                    &self.active_html,
                    &self.active_profile_id,
                    self.active_orientation,
                    &self.template_variables,
                    &self.variable_values,
                    b1_prepare,
                ) {
                    Ok(snap) => {
                        self.html_validation =
                            snap.html_validation.clone().unwrap_or_default();
                        self.html_blocked_urls = snap.blocked_urls.clone();
                        self.preview = Some(snap);
                        self.error_message = None;
                    }
                    Err(e) => {
                        self.html_validation =
                            PreviewEngine::validate_html_only(&self.active_html);
                        self.error_message = Some(e.to_string());
                    }
                }
            }
        }
    }

    pub fn set_active_mode(&mut self, mode: LabelMode) {
        if self.active_mode == mode {
            return;
        }
        self.active_mode = mode;
        if mode == LabelMode::Html && self.active_html.trim().is_empty() {
            self.active_html = DEFAULT_HTML_TEMPLATE.to_string();
        }
        self.is_dirty = true;
        self.sync_detected_variables();
        self.persist_draft();
        self.refresh_preview();
    }

    pub fn set_html_content(&mut self, html: String) {
        if self.active_html == html {
            return;
        }
        self.active_html = html;
        self.is_dirty = true;
        self.sync_detected_variables();
        self.persist_draft();
        self.refresh_preview();
    }

    fn sync_detected_variables(&mut self) {
        let mut names = BTreeSet::new();
        match self.active_mode {
            LabelMode::Canvas => {
                for node in &self.nodes {
                    let content = match node {
                        CanvasNode::Text { text, .. } => text.as_str(),
                        CanvasNode::Qr { content, .. } | CanvasNode::Barcode { content, .. } => {
                            content.as_str()
                        }
                        _ => continue,
                    };
                    extract_placeholders(content, &mut names);
                }
            }
            LabelMode::Html => {
                extract_placeholders(&self.active_html, &mut names);
            }
        }
        for name in &names {
            self.variable_values.entry(name.clone()).or_default();
            if !self.template_variables.iter().any(|v| &v.name == name) {
                self.template_variables.push(Variable {
                    name: name.clone(),
                    kind: VariableType::Text,
                    default: self.variable_values.get(name).cloned(),
                    extra: BTreeMap::new(),
                });
            }
        }
    }

    // -------------------------------------------------------------------------
    // Element Creation
    // -------------------------------------------------------------------------

    fn next_id(prefix: &str) -> String {
        let short = Uuid::new_v4().simple().to_string();
        format!("{prefix}-{}", &short[..8])
    }

    fn stagger_offset(&self) -> f64 {
        ((self.nodes.len() % 5) as f64) * 10.0
    }

    pub fn add_text(&mut self, initial_text: Option<&str>) -> String {
        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let id = Self::next_id("txt");
        let w = 180.0_f64.min((cw as f64 - 24.0).max(40.0));
        let x = ((cw as f64 - w) * 0.5 + off).clamp(8.0, (cw as f64 - 40.0).max(8.0));
        let y = ((ch as f64) * 0.35 + off).clamp(8.0, (ch as f64 - 32.0).max(8.0));
        let node = CanvasNode::Text {
            id: id.clone(),
            x,
            y,
            width: w,
            rotation: 0.0,
            text: initial_text.unwrap_or("Novo Texto").to_string(),
            font_size: 24.0,
            font_style: "normal".to_string(),
            font_family: "Inter".to_string(),
            align: "left".to_string(),
            fill: "#000000".to_string(),
            height: None,
            height_mode: None,
            vertical_align: None,
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        id
    }

    pub fn add_rect(&mut self) -> String {
        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let id = Self::next_id("rect");
        let node = CanvasNode::Rect {
            id: id.clone(),
            x: ((cw as f64 - 96.0) * 0.5 + off).clamp(8.0, cw as f64 - 32.0),
            y: ((ch as f64 - 56.0) * 0.5 + off).clamp(8.0, ch as f64 - 32.0),
            width: 96.0,
            height: 56.0,
            rotation: 0.0,
            fill: "transparent".to_string(),
            stroke: "#000000".to_string(),
            stroke_width: 2.0,
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        id
    }

    pub fn add_circle(&mut self) -> String {
        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let id = Self::next_id("circle");
        let node = CanvasNode::Circle {
            id: id.clone(),
            x: ((cw as f64) * 0.5 + off).clamp(32.0, cw as f64 - 32.0),
            y: ((ch as f64) * 0.5 + off).clamp(32.0, ch as f64 - 32.0),
            radius_x: 34.0,
            radius_y: 34.0,
            fill: "transparent".to_string(),
            stroke: "#000000".to_string(),
            stroke_width: 2.0,
            rotation: 0.0,
            draggable: None,
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        id
    }

    pub fn add_line(&mut self) -> String {
        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let id = Self::next_id("line");
        let len = 140.0_f64.min((cw as f64 - 40.0).max(40.0));
        let node = CanvasNode::Line {
            id: id.clone(),
            x: ((cw as f64 - len) * 0.5 + off).clamp(8.0, cw as f64 - 40.0),
            y: ((ch as f64) * 0.5 + off).clamp(12.0, ch as f64 - 12.0),
            points: vec![0.0, 0.0, len, 0.0],
            stroke: "#000000".to_string(),
            stroke_width: 3.0,
            rotation: 0.0,
            draggable: None,
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        id
    }

    pub fn add_qr(&mut self, content: Option<&str>) -> String {
        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let id = Self::next_id("qr");
        let side = 88.0;
        let node = CanvasNode::Qr {
            id: id.clone(),
            x: ((cw as f64 - side) * 0.5 + off).clamp(8.0, cw as f64 - side - 8.0),
            y: ((ch as f64 - side) * 0.5 + off).clamp(8.0, ch as f64 - side - 8.0),
            width: side,
            height: side,
            rotation: 0.0,
            content: content.unwrap_or("https://exemplo.local").to_string(),
            src: String::new(),
            error_correction_level: Some(QrEcLevel::M),
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        id
    }

    pub fn add_barcode(&mut self, content: Option<&str>) -> String {
        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let id = Self::next_id("bc");
        let w = 160.0_f64.min(cw as f64 - 24.0);
        let h = 60.0;
        let node = CanvasNode::Barcode {
            id: id.clone(),
            x: ((cw as f64 - w) * 0.5 + off).clamp(8.0, cw as f64 - w - 8.0),
            y: ((ch as f64 - h) * 0.5 + off).clamp(8.0, ch as f64 - h - 8.0),
            width: w,
            height: h,
            rotation: 0.0,
            content: content.unwrap_or("7891234567890").to_string(),
            src: String::new(),
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        id
    }

    pub fn add_image_data_uri(&mut self, src: String, natural_w: u32, natural_h: u32) -> String {
        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let id = Self::next_id("img");
        let nw = (natural_w.max(1)) as f64;
        let nh = (natural_h.max(1)) as f64;
        let max_side = 120.0;
        let scale = (max_side / nw).min(max_side / nh).min(1.0);
        let w = (nw * scale).round().max(24.0);
        let h = (nh * scale).round().max(24.0);

        let node = CanvasNode::Image {
            id: id.clone(),
            x: ((cw as f64 - w) * 0.5 + off).clamp(8.0, (cw as f64 - w).max(8.0)),
            y: ((ch as f64 - h) * 0.5 + off).clamp(8.0, (ch as f64 - h).max(8.0)),
            width: w,
            height: h,
            rotation: 0.0,
            src,
            dither_algorithm: None,
            dither_threshold: None,
            b1_preparation: None,
            icon_generation: None,
            composition_icon: None,
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        id
    }

    pub fn insert_curated_icon(&mut self, icon_id: &str) -> Result<String, String> {
        let icon = icon_by_id(icon_id)
            .ok_or_else(|| format!("Ícone '{icon_id}' não encontrado no catálogo."))?;
        let src = icon_data_url(icon);
        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let id = Self::next_id("icon");
        let side = 64.0;
        let node = CanvasNode::Image {
            id: id.clone(),
            x: ((cw as f64 - side) * 0.5 + off).clamp(8.0, (cw as f64 - side).max(8.0)),
            y: ((ch as f64 - side) * 0.5 + off).clamp(8.0, (ch as f64 - side).max(8.0)),
            width: side,
            height: side,
            rotation: 0.0,
            src,
            dither_algorithm: None,
            dither_threshold: None,
            b1_preparation: None,
            icon_generation: None,
            composition_icon: Some(true),
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        self.status_message = Some(format!("Ícone \"{}\" inserido.", icon.name));
        Ok(id)
    }

    pub fn insert_frame(&mut self, frame_id: &str) -> Result<Vec<String>, String> {
        let frame = frame_by_id(frame_id)
            .ok_or_else(|| format!("Moldura '{frame_id}' não encontrada."))?;
        let (cw, ch) = self.canvas_dims();
        let mut frame_nodes = frame.create_nodes(cw, ch).map_err(|e| e.to_string())?;
        let mut new_ids = Vec::with_capacity(frame_nodes.len());
        for n in &mut frame_nodes {
            let nid = Self::next_id("frame");
            set_node_id(n, nid.clone());
            new_ids.push(nid);
        }
        let ids_copy = new_ids.clone();
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.extend(frame_nodes);
            s.selected_ids = ids_copy;
            s.active_tool = Tool::Select;
        });
        self.status_message = Some(format!("Moldura \"{}\" inserida.", frame.name));
        Ok(new_ids)
    }

    // -------------------------------------------------------------------------
    // Selection, Clipboard, Delete, Nudge
    // -------------------------------------------------------------------------

    pub fn primary_selected_id(&self) -> Option<&str> {
        self.selected_ids.first().map(String::as_str)
    }

    pub fn primary_selected_node(&self) -> Option<&CanvasNode> {
        let id = self.primary_selected_id()?;
        self.nodes.iter().find(|n| node_id(n) == id)
    }

    pub fn select_only(&mut self, id: &str) {
        if self.nodes.iter().any(|n| node_id(n) == id) {
            self.selected_ids = vec![id.to_string()];
            if self.inline_edit_node_id.as_deref() != Some(id) {
                self.inline_edit_node_id = None;
            }
        }
    }

    pub fn toggle_select(&mut self, id: &str) {
        if let Some(pos) = self.selected_ids.iter().position(|x| x == id) {
            self.selected_ids.remove(pos);
        } else if self.nodes.iter().any(|n| node_id(n) == id) {
            self.selected_ids.push(id.to_string());
        }
        self.inline_edit_node_id = None;
    }

    pub fn clear_selection(&mut self) {
        self.selected_ids.clear();
        self.inline_edit_node_id = None;
    }

    pub fn delete_selected(&mut self) -> usize {
        if self.selected_ids.is_empty() {
            return 0;
        }
        let to_remove: BTreeSet<String> = self
            .nodes
            .iter()
            .filter(|n| self.selected_ids.contains(&node_id(n).to_string()) && !is_node_locked(n))
            .map(|n| node_id(n).to_string())
            .collect();
        if to_remove.is_empty() {
            self.status_message = Some(i18n::LOCKED_NODE_HINT.to_string());
            return 0;
        }
        let removed_count = to_remove.len();
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.retain(|n| !to_remove.contains(node_id(n)));
            s.selected_ids.retain(|id| !to_remove.contains(id));
            s.inline_edit_node_id = None;
        });
        removed_count
    }

    pub fn delete_layer(&mut self, id: &str) -> bool {
        if !self.nodes.iter().any(|n| node_id(n) == id) {
            return false;
        }
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.retain(|n| node_id(n) != id);
            s.selected_ids.retain(|x| x != id);
        });
        true
    }

    pub fn copy_selected(&mut self) -> usize {
        let sel: BTreeSet<&str> = self.selected_ids.iter().map(String::as_str).collect();
        let copied: Vec<CanvasNode> = self
            .nodes
            .iter()
            .filter(|n| sel.contains(node_id(n)))
            .cloned()
            .collect();
        let count = copied.len();
        if count > 0 {
            self.clipboard = copied;
            self.status_message = Some(format!("{count} item(ns) copiado(s)."));
        }
        count
    }

    pub fn paste_selected(&mut self) -> Vec<String> {
        if self.clipboard.is_empty() {
            return Vec::new();
        }
        let (cw, ch) = self.canvas_dims();
        let mut pasted_nodes = Vec::with_capacity(self.clipboard.len());
        let mut new_ids = Vec::with_capacity(self.clipboard.len());
        for orig in &self.clipboard {
            let mut copy = orig.clone();
            let nid = Self::next_id("copy");
            set_node_id(&mut copy, nid.clone());
            let (ox, oy) = node_xy(&copy);
            set_node_xy(
                &mut copy,
                (ox + 12.0).min((cw as f64 - 16.0).max(0.0)),
                (oy + 12.0).min((ch as f64 - 16.0).max(0.0)),
            );
            set_node_locked(&mut copy, false);
            new_ids.push(nid);
            pasted_nodes.push(copy);
        }
        let ids_copy = new_ids.clone();
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.extend(pasted_nodes);
            s.selected_ids = ids_copy;
        });
        new_ids
    }

    pub fn nudge_selected(&mut self, dx: f64, dy: f64) -> bool {
        if self.selected_ids.is_empty() || (dx == 0.0 && dy == 0.0) {
            return false;
        }
        let sel: BTreeSet<String> = self.selected_ids.iter().cloned().collect();
        let mut moved = false;
        self.record_checkpoint_and_mutate(|s| {
            for node in &mut s.nodes {
                if sel.contains(node_id(node)) && !is_node_locked(node) {
                    let (nx, ny) = node_xy(node);
                    set_node_xy(node, nx + dx, ny + dy);
                    moved = true;
                }
            }
        });
        moved
    }

    // -------------------------------------------------------------------------
    // Layers (Z-order, Visibility, Lock)
    // -------------------------------------------------------------------------

    pub fn toggle_visible(&mut self, id: &str) {
        self.record_checkpoint_and_mutate(|s| {
            if let Some(node) = s.nodes.iter_mut().find(|n| node_id(n) == id) {
                let vis = is_node_visible(node);
                set_node_visible(node, !vis);
            }
        });
    }

    pub fn toggle_locked(&mut self, id: &str) {
        self.record_checkpoint_and_mutate(|s| {
            if let Some(node) = s.nodes.iter_mut().find(|n| node_id(n) == id) {
                let locked = is_node_locked(node);
                set_node_locked(node, !locked);
                if !locked && s.inline_edit_node_id.as_deref() == Some(id) {
                    s.inline_edit_node_id = None;
                }
            }
        });
    }

    pub fn move_forward(&mut self, id: &str) -> bool {
        let Some(idx) = self.nodes.iter().position(|n| node_id(n) == id) else {
            return false;
        };
        if idx + 1 >= self.nodes.len() {
            return false;
        }
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.swap(idx, idx + 1);
        });
        true
    }

    pub fn move_backward(&mut self, id: &str) -> bool {
        let Some(idx) = self.nodes.iter().position(|n| node_id(n) == id) else {
            return false;
        };
        if idx == 0 {
            return false;
        }
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.swap(idx, idx - 1);
        });
        true
    }

    pub fn move_to_front(&mut self, id: &str) -> bool {
        let Some(idx) = self.nodes.iter().position(|n| node_id(n) == id) else {
            return false;
        };
        if idx + 1 >= self.nodes.len() {
            return false;
        }
        self.record_checkpoint_and_mutate(|s| {
            let item = s.nodes.remove(idx);
            s.nodes.push(item);
        });
        true
    }

    pub fn move_to_back(&mut self, id: &str) -> bool {
        let Some(idx) = self.nodes.iter().position(|n| node_id(n) == id) else {
            return false;
        };
        if idx == 0 {
            return false;
        }
        self.record_checkpoint_and_mutate(|s| {
            let item = s.nodes.remove(idx);
            s.nodes.insert(0, item);
        });
        true
    }

    // -------------------------------------------------------------------------
    // Alignment & Distribution
    // -------------------------------------------------------------------------

    pub fn align_selected(&mut self, dir: AlignDirection) -> bool {
        let unlocked_indices: Vec<usize> = self
            .nodes
            .iter()
            .enumerate()
            .filter(|(_, n)| {
                self.selected_ids.contains(&node_id(n).to_string()) && !is_node_locked(n)
            })
            .map(|(i, _)| i)
            .collect();
        if unlocked_indices.len() < 2 {
            return false;
        }

        let boxes: Vec<(usize, crate::geometry::BBox)> = unlocked_indices
            .iter()
            .map(|&i| (i, get_node_bbox(&self.nodes[i])))
            .collect();

        let min_x = boxes.iter().map(|(_, b)| b.x).fold(f64::INFINITY, f64::min);
        let max_x = boxes
            .iter()
            .map(|(_, b)| b.x + b.width)
            .fold(f64::NEG_INFINITY, f64::max);
        let min_y = boxes.iter().map(|(_, b)| b.y).fold(f64::INFINITY, f64::min);
        let max_y = boxes
            .iter()
            .map(|(_, b)| b.y + b.height)
            .fold(f64::NEG_INFINITY, f64::max);
        let center_x = (min_x + max_x) * 0.5;
        let center_y = (min_y + max_y) * 0.5;

        self.record_checkpoint_and_mutate(|s| {
            for (i, bbox) in boxes {
                let node = &mut s.nodes[i];
                match dir {
                    AlignDirection::Left => set_node_bbox_x(node, min_x),
                    AlignDirection::CenterH => set_node_bbox_x(node, center_x - bbox.width * 0.5),
                    AlignDirection::Right => set_node_bbox_x(node, max_x - bbox.width),
                    AlignDirection::Top => set_node_bbox_y(node, min_y),
                    AlignDirection::MiddleV => set_node_bbox_y(node, center_y - bbox.height * 0.5),
                    AlignDirection::Bottom => set_node_bbox_y(node, max_y - bbox.height),
                }
            }
        });
        true
    }

    pub fn distribute_selected(&mut self, dir: DistributeDirection) -> bool {
        let mut items: Vec<(usize, crate::geometry::BBox)> = self
            .nodes
            .iter()
            .enumerate()
            .filter(|(_, n)| {
                self.selected_ids.contains(&node_id(n).to_string()) && !is_node_locked(n)
            })
            .map(|(i, n)| (i, get_node_bbox(n)))
            .collect();
        if items.len() < 3 {
            return false;
        }

        match dir {
            DistributeDirection::Horizontal => {
                items.sort_by(|a, b| a.1.x.total_cmp(&b.1.x));
                let first_start = items[0].1.x;
                let last_end = items.last().map(|(_, b)| b.x + b.width).unwrap_or(first_start);
                let total_item_w: f64 = items.iter().map(|(_, b)| b.width).sum();
                let gap = ((last_end - first_start) - total_item_w) / ((items.len() - 1) as f64);
                let mut cursor = first_start;
                self.record_checkpoint_and_mutate(|s| {
                    for (i, bbox) in &items {
                        set_node_bbox_x(&mut s.nodes[*i], cursor);
                        cursor += bbox.width + gap;
                    }
                });
            }
            DistributeDirection::Vertical => {
                items.sort_by(|a, b| a.1.y.total_cmp(&b.1.y));
                let first_start = items[0].1.y;
                let last_end = items.last().map(|(_, b)| b.y + b.height).unwrap_or(first_start);
                let total_item_h: f64 = items.iter().map(|(_, b)| b.height).sum();
                let gap = ((last_end - first_start) - total_item_h) / ((items.len() - 1) as f64);
                let mut cursor = first_start;
                self.record_checkpoint_and_mutate(|s| {
                    for (i, bbox) in &items {
                        set_node_bbox_y(&mut s.nodes[*i], cursor);
                        cursor += bbox.height + gap;
                    }
                });
            }
        }
        true
    }

    pub fn align_to_document(&mut self, dir: AlignDocDirection) -> bool {
        let (cw, ch) = self.canvas_dims();
        let doc_w = cw as f64;
        let doc_h = ch as f64;
        let indices: Vec<(usize, crate::geometry::BBox)> = self
            .nodes
            .iter()
            .enumerate()
            .filter(|(_, n)| {
                self.selected_ids.contains(&node_id(n).to_string()) && !is_node_locked(n)
            })
            .map(|(i, n)| (i, get_node_bbox(n)))
            .collect();
        if indices.is_empty() {
            return false;
        }
        self.record_checkpoint_and_mutate(|s| {
            for (i, bbox) in indices {
                let node = &mut s.nodes[i];
                match dir {
                    AlignDocDirection::Left => set_node_bbox_x(node, 0.0),
                    AlignDocDirection::CenterH => {
                        set_node_bbox_x(node, (doc_w - bbox.width) * 0.5)
                    }
                    AlignDocDirection::Right => set_node_bbox_x(node, doc_w - bbox.width),
                    AlignDocDirection::Top => set_node_bbox_y(node, 0.0),
                    AlignDocDirection::MiddleV => {
                        set_node_bbox_y(node, (doc_h - bbox.height) * 0.5)
                    }
                    AlignDocDirection::Bottom => set_node_bbox_y(node, doc_h - bbox.height),
                }
            }
        });
        true
    }

    // -------------------------------------------------------------------------
    // Pointer Interaction on Canvas
    // -------------------------------------------------------------------------

    /// Handles pointer interactions in canvas pixel coordinates (`0..canvas_w, 0..canvas_h`).
    pub fn handle_canvas_pointer(
        &mut self,
        pos: Vec2,
        pressed: bool,
        down: bool,
        double_clicked: bool,
        shift_held: bool,
    ) {
        self.cursor_canvas = Some(pos);

        if double_clicked {
            for node in self.nodes.iter().rev() {
                if !is_node_visible(node) {
                    continue;
                }
                if matches!(node, CanvasNode::Text { .. }) && node_contains_canvas(node, pos) {
                    if is_node_locked(node) {
                        self.status_message = Some(i18n::LOCKED_NODE_HINT.to_string());
                        return;
                    }
                    let id = node_id(node).to_string();
                    self.selected_ids = vec![id.clone()];
                    self.inline_edit_node_id = Some(id);
                    return;
                }
            }
        }

        if pressed {
            // Check resize/rotate handles of primary selected unlocked node first
            let handle_radius = (12.0 / self.zoom.max(0.5)).max(8.0);
            if let Some(primary) = self.primary_selected_node().cloned() {
                if !is_node_locked(&primary) && is_node_visible(&primary) {
                    if pos.distance(node_rotate_handle_canvas(&primary)) <= handle_radius {
                        self.inline_edit_node_id = None;
                        self.drag = Some(ActiveDrag {
                            node_id: node_id(&primary).to_string(),
                            mode: DragMode::Rotate,
                            start_pointer: pos,
                            start_node: primary,
                            before_nodes: self.nodes.clone(),
                        });
                        return;
                    }
                    if pos.distance(node_resize_handle_canvas(&primary)) <= handle_radius {
                        self.inline_edit_node_id = None;
                        self.drag = Some(ActiveDrag {
                            node_id: node_id(&primary).to_string(),
                            mode: DragMode::Resize,
                            start_pointer: pos,
                            start_node: primary,
                            before_nodes: self.nodes.clone(),
                        });
                        return;
                    }
                }
            }

            // If active tool is a creation tool, place element directly at click
            match self.active_tool {
                Tool::Text => {
                    let id = self.add_text(None);
                    if let Some(n) = self.nodes.iter_mut().find(|n| node_id(n) == id) {
                        set_node_xy(n, pos.x as f64, pos.y as f64);
                    }
                    self.refresh_preview();
                    return;
                }
                Tool::Rect => {
                    let id = self.add_rect();
                    if let Some(n) = self.nodes.iter_mut().find(|n| node_id(n) == id) {
                        set_node_xy(n, (pos.x as f64 - 48.0).max(0.0), (pos.y as f64 - 28.0).max(0.0));
                    }
                    self.refresh_preview();
                    return;
                }
                Tool::Circle => {
                    let id = self.add_circle();
                    if let Some(n) = self.nodes.iter_mut().find(|n| node_id(n) == id) {
                        set_node_xy(n, pos.x as f64, pos.y as f64);
                    }
                    self.refresh_preview();
                    return;
                }
                Tool::Line => {
                    let id = self.add_line();
                    if let Some(n) = self.nodes.iter_mut().find(|n| node_id(n) == id) {
                        set_node_xy(n, pos.x as f64, pos.y as f64);
                    }
                    self.refresh_preview();
                    return;
                }
                Tool::Qr => {
                    let id = self.add_qr(None);
                    if let Some(n) = self.nodes.iter_mut().find(|n| node_id(n) == id) {
                        set_node_xy(n, (pos.x as f64 - 44.0).max(0.0), (pos.y as f64 - 44.0).max(0.0));
                    }
                    self.refresh_preview();
                    return;
                }
                Tool::Barcode => {
                    let id = self.add_barcode(None);
                    if let Some(n) = self.nodes.iter_mut().find(|n| node_id(n) == id) {
                        set_node_xy(n, (pos.x as f64 - 80.0).max(0.0), (pos.y as f64 - 30.0).max(0.0));
                    }
                    self.refresh_preview();
                    return;
                }
                Tool::Select => {}
            }

            // Hit test nodes top-to-bottom
            let mut hit_node: Option<CanvasNode> = None;
            for node in self.nodes.iter().rev() {
                if !is_node_visible(node) {
                    continue;
                }
                if node_contains_canvas(node, pos) {
                    hit_node = Some(node.clone());
                    break;
                }
            }

            if let Some(hit) = hit_node {
                let hit_id = node_id(&hit).to_string();
                if self.inline_edit_node_id.as_deref() != Some(hit_id.as_str()) {
                    self.inline_edit_node_id = None;
                }
                if shift_held {
                    self.toggle_select(&hit_id);
                    return;
                }
                if !self.selected_ids.contains(&hit_id) {
                    self.selected_ids = vec![hit_id.clone()];
                }
                if is_node_locked(&hit) {
                    self.status_message = Some(i18n::LOCKED_NODE_HINT.to_string());
                    self.drag = None;
                    return;
                }
                self.drag = Some(ActiveDrag {
                    node_id: hit_id,
                    mode: DragMode::Move,
                    start_pointer: pos,
                    start_node: hit,
                    before_nodes: self.nodes.clone(),
                });
            } else {
                if !shift_held {
                    self.clear_selection();
                }
                self.drag = None;
            }
        } else if down {
            let Some(active) = self.drag.clone() else {
                return;
            };
            let (cw, ch) = self.canvas_dims();
            let Some(target) = self
                .nodes
                .iter_mut()
                .find(|n| node_id(n) == active.node_id)
            else {
                return;
            };
            match active.mode {
                DragMode::Move => {
                    let dx = (pos.x - active.start_pointer.x) as f64;
                    let dy = (pos.y - active.start_pointer.y) as f64;
                    let (sx, sy) = node_xy(&active.start_node);
                    set_node_xy(
                        target,
                        (sx + dx).clamp(-(cw as f64), cw as f64 * 1.5),
                        (sy + dy).clamp(-(ch as f64), ch as f64 * 1.5),
                    );
                }
                DragMode::Resize => {
                    let local = canvas_to_local(&active.start_node, pos);
                    match target {
                        CanvasNode::Text {
                            width,
                            height,
                            height_mode,
                            ..
                        } => {
                            *width = (local.x as f64).clamp(24.0, cw as f64 * 2.0);
                            if *height_mode == Some(label_core::model::TextHeightMode::Manual)
                                || height.is_some()
                            {
                                *height = Some((local.y as f64).clamp(16.0, ch as f64 * 2.0));
                            }
                        }
                        CanvasNode::Rect { width, height, .. }
                        | CanvasNode::Image { width, height, .. }
                        | CanvasNode::Barcode { width, height, .. } => {
                            *width = (local.x as f64).clamp(12.0, cw as f64 * 2.0);
                            *height = (local.y as f64).clamp(12.0, ch as f64 * 2.0);
                        }
                        CanvasNode::Qr { width, height, .. } => {
                            let side = (local.x.max(local.y) as f64).clamp(24.0, (cw.max(ch) as f64) * 1.5);
                            *width = side;
                            *height = side;
                        }
                        CanvasNode::Circle {
                            radius_x, radius_y, ..
                        } => {
                            *radius_x = (local.x.abs() as f64).clamp(6.0, cw as f64);
                            *radius_y = (local.y.abs() as f64).clamp(6.0, ch as f64);
                        }
                        CanvasNode::Line { points, .. } => {
                            if points.len() >= 4 {
                                let last = points.len();
                                points[last - 2] = (local.x as f64).clamp(-(cw as f64), cw as f64);
                                points[last - 1] = (local.y as f64).clamp(-(ch as f64), ch as f64);
                            }
                        }
                    }
                }
                DragMode::Rotate => {
                    let c = node_center_canvas(&active.start_node);
                    let mut angle = (pos.y - c.y).atan2(pos.x - c.x).to_degrees() + 90.0;
                    if shift_held {
                        angle = (angle / 15.0).round() * 15.0;
                    }
                    // Normalize to -180..=180
                    while angle > 180.0 {
                        angle -= 360.0;
                    }
                    while angle < -180.0 {
                        angle += 360.0;
                    }
                    set_node_rotation(target, (angle as f64).round());
                }
            }
            self.refresh_preview();
        } else {
            self.finish_drag();
        }
    }

    pub fn finish_drag(&mut self) {
        if let Some(active) = self.drag.take() {
            if self.nodes != active.before_nodes {
                self.push_undo_snapshot(active.before_nodes);
            }
        }
    }

    // -------------------------------------------------------------------------
    // Properties & Assisted Text Fit
    // -------------------------------------------------------------------------

    pub fn update_primary_node_with_undo(&mut self, mutate: impl FnOnce(&mut CanvasNode)) {
        let Some(id) = self.primary_selected_id().map(str::to_string) else {
            return;
        };
        self.record_checkpoint_and_mutate(|s| {
            if let Some(node) = s.nodes.iter_mut().find(|n| node_id(n) == id) {
                mutate(node);
                clamp_node_coords(node);
            }
        });
    }

    /// Updates the active selected node without pushing a new undo snapshot on every drag frame
    /// (caller can supply `before` when finishing a slider/drag edit).
    pub fn update_primary_node_live(&mut self, mutate: impl FnOnce(&mut CanvasNode)) {
        let Some(id) = self.primary_selected_id().map(str::to_string) else {
            return;
        };
        if let Some(node) = self.nodes.iter_mut().find(|n| node_id(n) == id) {
            let before = node.clone();
            mutate(node);
            clamp_node_coords(node);
            if *node != before {
                self.is_dirty = true;
                self.sync_detected_variables();
                self.refresh_preview();
            }
        }
    }

    pub fn set_inline_text(&mut self, id: &str, new_text: String) {
        if let Some(CanvasNode::Text { text, .. }) =
            self.nodes.iter_mut().find(|n| node_id(n) == id)
        {
            if *text != new_text {
                *text = new_text;
                self.is_dirty = true;
                self.sync_detected_variables();
                self.persist_draft();
                self.refresh_preview();
            }
        }
    }

    pub fn run_assisted_text_fit_on_selected(&mut self) -> Option<TextFitResult> {
        let node = self.primary_selected_node()?.clone();
        let res = self.preview_engine.suggest_text_fit_for_node(
            &node,
            &self.template_variables,
            &self.variable_values,
        )?;
        if let TextFitResult::Fit { font_size, .. } = &res {
            let fitted = *font_size as f64;
            self.update_primary_node_with_undo(|n| {
                if let CanvasNode::Text {
                    font_size: ref mut fs,
                    height,
                    width,
                    text,
                    ..
                } = n
                {
                    *fs = fitted;
                    if height.is_none() {
                        let _ = estimate_text_height(text, *width, fitted, None);
                    }
                }
            });
            self.status_message = Some(format!("Ajuste assistido aplicado: {fitted} px."));
        }
        Some(res)
    }

    pub fn set_profile_and_orientation(
        &mut self,
        profile_id: &str,
        orientation: LabelDisplayOrientation,
    ) {
        self.set_label_settings(
            profile_id,
            orientation,
            self.active_corner_style,
            self.active_density,
            self.active_material_config_id.clone(),
        );
    }

    pub fn set_label_settings(
        &mut self,
        profile_id: &str,
        orientation: LabelDisplayOrientation,
        corner_style: LabelCornerStyle,
        density: u8,
        material_config_id: Option<String>,
    ) {
        let clamped_density = density.clamp(1, 5);
        let effective_mat_id = material_config_id.filter(|id| {
            self.material_configs
                .iter()
                .any(|m| &m.id == id && m.profile_id == profile_id)
        });
        if self.active_profile_id == profile_id
            && self.active_orientation == orientation
            && self.active_corner_style == corner_style
            && self.active_density == clamped_density
            && self.active_material_config_id == effective_mat_id
        {
            return;
        }
        self.active_profile_id = profile_id.to_string();
        self.active_orientation = orientation;
        self.active_corner_style = corner_style;
        self.active_density = clamped_density;
        self.active_material_config_id = effective_mat_id;
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
    }

    pub fn set_variable_value(&mut self, name: &str, val: String) {
        self.variable_values.insert(name.to_string(), val.clone());
        if self.print_rows.is_empty() {
            self.print_rows.push(self.variable_values.clone());
            self.active_row_index = 0;
        } else if let Some(row) = self.print_rows.get_mut(self.active_row_index) {
            row.insert(name.to_string(), val.clone());
        }
        if let Some(var) = self.template_variables.iter_mut().find(|v| v.name == name) {
            if self.active_row_index == 0 {
                var.default = Some(val);
            }
        }
        self.variable_text = Some(self.export_csv_text());
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
    }

    pub fn add_variable(&mut self, name: &str, default_val: &str) -> Result<(), String> {
        let trimmed = name.trim();
        if trimmed.is_empty()
            || !trimmed
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            return Err("Nome de variável inválido. Use apenas letras, números e '_'.".into());
        }
        if !self.template_variables.iter().any(|v| v.name == trimmed) {
            self.template_variables.push(Variable {
                name: trimmed.to_string(),
                kind: VariableType::Text,
                default: Some(default_val.to_string()),
                extra: BTreeMap::new(),
            });
        }
        self.variable_values
            .insert(trimmed.to_string(), default_val.to_string());
        for row in &mut self.print_rows {
            row.entry(trimmed.to_string())
                .or_insert_with(|| default_val.to_string());
        }
        self.variable_text = Some(self.export_csv_text());
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
        Ok(())
    }

    pub fn remove_variable(&mut self, name: &str) {
        self.template_variables.retain(|v| v.name != name);
        self.variable_values.remove(name);
        for row in &mut self.print_rows {
            row.remove(name);
        }
        self.variable_text = Some(self.export_csv_text());
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
    }

    pub fn select_print_row(&mut self, idx: usize) {
        if self.print_rows.is_empty() {
            self.active_row_index = 0;
            return;
        }
        self.active_row_index = idx.min(self.print_rows.len() - 1);
        self.rebuild_active_variable_values();
        self.refresh_preview();
    }

    pub fn add_print_row(&mut self) {
        let mut row = BTreeMap::new();
        for v in &self.template_variables {
            row.insert(v.name.clone(), String::new());
        }
        self.print_rows.push(row);
        self.active_row_index = self.print_rows.len() - 1;
        self.rebuild_active_variable_values();
        self.variable_text = Some(self.export_csv_text());
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
    }

    pub fn duplicate_active_print_row(&mut self) {
        let row = self
            .print_rows
            .get(self.active_row_index)
            .cloned()
            .unwrap_or_else(|| self.variable_values.clone());
        self.print_rows.push(row);
        self.active_row_index = self.print_rows.len() - 1;
        self.rebuild_active_variable_values();
        self.variable_text = Some(self.export_csv_text());
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
    }

    pub fn remove_print_row(&mut self, idx: usize) {
        if idx >= self.print_rows.len() {
            return;
        }
        self.print_rows.remove(idx);
        if self.print_rows.is_empty() {
            self.active_row_index = 0;
        } else {
            self.active_row_index = self.active_row_index.min(self.print_rows.len() - 1);
        }
        self.rebuild_active_variable_values();
        self.variable_text = Some(self.export_csv_text());
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
    }

    pub fn import_csv_text(&mut self, csv_text: &str) -> Result<usize, String> {
        let parsed = parse_csv_variables(csv_text)?;
        self.template_variables = parsed.variables;
        self.print_rows = parsed.print_rows;
        self.csv_warnings = parsed.warnings;
        self.active_row_index = 0;
        self.variable_text = Some(csv_text.to_string());
        self.rebuild_active_variable_values();
        self.sync_detected_variables();
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
        let count = self.print_rows.len();
        self.status_message = Some(if self.csv_warnings.is_empty() {
            format!(
                "CSV importado: {} variável(is), {} linha(s).",
                self.template_variables.len(),
                count
            )
        } else {
            format!(
                "CSV importado com {} aviso(s): {} variável(is), {} linha(s).",
                self.csv_warnings.len(),
                self.template_variables.len(),
                count
            )
        });
        Ok(count)
    }

    // -------------------------------------------------------------------------
    // Backup / Restore (JSON v1 via label-store)
    // -------------------------------------------------------------------------

    pub fn backup_summary(
        &self,
        include_history: bool,
        include_relay: bool,
    ) -> Result<BackupSummary, String> {
        self.store
            .backup_summary(BackupExportOptions {
                include_print_history: include_history,
                include_relay_url: include_relay,
            })
            .map_err(|e| e.to_string())
    }

    pub fn export_backup_json(
        &self,
        include_history: bool,
        include_relay: bool,
    ) -> Result<String, String> {
        self.store
            .export_backup_json(
                BackupExportOptions {
                    include_print_history: include_history,
                    include_relay_url: include_relay,
                },
                true,
            )
            .map_err(|e| e.to_string())
    }

    pub fn preview_backup_json(&self, json: &str) -> Result<RestorePreview, String> {
        self.store
            .preview_backup_json(json)
            .map_err(|e| e.to_string())
    }

    pub fn preview_backup_file(&self, path: &std::path::Path) -> Result<RestorePreview, String> {
        self.store
            .preview_backup_file(path)
            .map_err(|e| e.to_string())
    }

    pub fn restore_backup_json(
        &mut self,
        json: &str,
        mode: RestoreMode,
        include_history: bool,
        include_relay: bool,
    ) -> Result<RestoreOutcome, String> {
        let outcome = self
            .store
            .restore_backup_json(
                json,
                RestoreOptions {
                    mode,
                    include_print_history: include_history,
                    include_relay_url: include_relay,
                },
            )
            .map_err(|e| e.to_string())?;
        self.reload_after_restore(&outcome)?;
        Ok(outcome)
    }

    pub fn restore_backup_file(
        &mut self,
        path: &std::path::Path,
        mode: RestoreMode,
        include_history: bool,
        include_relay: bool,
    ) -> Result<RestoreOutcome, String> {
        let outcome = self
            .store
            .restore_backup_file(
                path,
                RestoreOptions {
                    mode,
                    include_print_history: include_history,
                    include_relay_url: include_relay,
                },
            )
            .map_err(|e| e.to_string())?;
        self.reload_after_restore(&outcome)?;
        Ok(outcome)
    }

    pub fn has_recovery_snapshot(&self) -> bool {
        self.store
            .get_setting(RECOVERY_SNAPSHOT_SETTING_KEY)
            .ok()
            .flatten()
            .is_some()
    }

    pub fn restore_from_recovery_snapshot(&mut self) -> Result<RestoreOutcome, String> {
        let Some(snapshot_json) = self
            .store
            .get_setting(RECOVERY_SNAPSHOT_SETTING_KEY)
            .map_err(|e| e.to_string())?
        else {
            return Err("Nenhum snapshot automático de recuperação encontrado.".to_string());
        };
        self.restore_backup_json(&snapshot_json, RestoreMode::Replace, true, true)
    }

    fn reload_after_restore(&mut self, outcome: &RestoreOutcome) -> Result<(), String> {
        self.reload_templates()?;
        self.reload_material_configs()?;
        self.reload_personal_icons();
        self.reload_basket_items();
        self.reload_relay_settings();
        let next_id = self
            .active_template_id
            .as_deref()
            .filter(|id| self.templates.iter().any(|t| t.id == *id))
            .map(str::to_string)
            .or_else(|| self.templates.first().map(|t| t.id.clone()));
        if let Some(id) = next_id {
            self.select_template(&id)?;
        } else {
            self.active_template_id = None;
            self.nodes.clear();
            self.active_html.clear();
            self.versions_cache.clear();
            self.refresh_preview();
        }
        self.status_message = Some(format!(
            "Restauração concluída: {} modelo(s), {} versão(ões), {} ícone(s).",
            outcome.templates_restored, outcome.versions_restored, outcome.icons_restored
        ));
        Ok(())
    }

    pub fn export_csv_text(&self) -> String {
        serialize_csv_variables(
            &self.template_variables,
            &self.print_rows,
            &self.variable_values,
        )
    }

    pub fn layer_summary(&self, node: &CanvasNode) -> (String, bool, bool, f64) {
        (
            node_display_label(node),
            is_node_visible(node),
            is_node_locked(node),
            node_rotation(node),
        )
    }

    // -------------------------------------------------------------------------
    // R7-M1: Material Configs, Sequences, Dates, QR Wizard, Quick Label
    // -------------------------------------------------------------------------

    pub fn active_material(&self) -> Option<&MaterialConfig> {
        let id = self.active_material_config_id.as_deref()?;
        self.material_configs.iter().find(|m| m.id == id)
    }

    pub fn active_b1_prepare_options(&self) -> B1PrepareOptions {
        let Some(mat) = self.active_material() else {
            return B1PrepareOptions::default();
        };
        B1PrepareOptions {
            offset_transverse_dots: mat
                .offset_x_dots
                .round()
                .clamp(MIN_OFFSET_X_DOTS, MAX_OFFSET_X_DOTS) as i32,
            offset_feed_dots: mat
                .offset_y_dots
                .round()
                .clamp(MIN_OFFSET_Y_DOTS, MAX_OFFSET_Y_DOTS) as i32,
        }
    }

    pub fn reload_material_configs(&mut self) -> Result<(), String> {
        self.material_configs = self
            .store
            .list_material_configs()
            .map_err(|e| format!("Falha ao carregar materiais: {e}"))?;
        Ok(())
    }

    pub fn reload_personal_icons(&mut self) {
        self.personal_icons = self.store.list_personal_icons().unwrap_or_default();
    }

    pub fn select_material_config(&mut self, material_id: Option<&str>) -> Result<(), String> {
        let Some(id) = material_id else {
            self.active_material_config_id = None;
            self.is_dirty = true;
            self.persist_draft();
            self.refresh_preview();
            return Ok(());
        };
        let mat = self
            .material_configs
            .iter()
            .find(|m| m.id == id)
            .cloned()
            .ok_or_else(|| format!("Configuração de material '{id}' não encontrada."))?;

        self.active_profile_id = mat.profile_id.clone();
        self.active_density = (mat.density as u8).clamp(1, 5);
        self.active_material_config_id = Some(mat.id);
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
        self.status_message = Some(format!(
            "Material \"{}\" ativado (densidade {}, offset X={} pt, Y={} pt).",
            mat.name,
            self.active_density,
            mat.offset_x_dots.round() as i32,
            mat.offset_y_dots.round() as i32
        ));
        Ok(())
    }

    pub fn save_material_config(
        &mut self,
        draft: MaterialConfigDraft,
        editing_id: Option<&str>,
    ) -> Result<MaterialConfig, String> {
        let now = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        let existing = editing_id.and_then(|id| self.material_configs.iter().find(|m| m.id == id));
        let trimmed_notes = draft.notes.trim();
        let config = MaterialConfig {
            id: existing
                .map(|m| m.id.clone())
                .unwrap_or_else(|| format!("mat-{}", &Uuid::new_v4().simple().to_string()[..10])),
            name: draft.name.trim().to_string(),
            profile_id: draft.profile_id.trim().to_string(),
            density: draft.density,
            offset_x_dots: draft.offset_x_dots as f64,
            offset_y_dots: draft.offset_y_dots as f64,
            notes: if trimmed_notes.is_empty() {
                None
            } else {
                Some(trimmed_notes.to_string())
            },
            origin: existing
                .map(|m| m.origin)
                .unwrap_or(MaterialOrigin::LocalCreated),
            test_status: draft.test_status,
            created_at: existing
                .map(|m| m.created_at.clone())
                .unwrap_or_else(|| now.clone()),
            updated_at: now,
            extra: existing.map(|m| m.extra.clone()).unwrap_or_default(),
        };

        let check = validate_material_config(&config, &SUPPORTED_BACKUP_PROFILES);
        if !check.valid {
            return Err(check.errors.join(" "));
        }

        self.store
            .save_material_config(config.clone())
            .map_err(|e| e.to_string())?;
        self.reload_material_configs()?;
        if self.active_material_config_id.as_deref() == Some(config.id.as_str()) {
            self.refresh_preview();
        }
        self.status_message = Some(format!(
            "Configuração de material \"{}\" salva.",
            config.name
        ));
        Ok(config)
    }

    /// Clones a material config as `LocalCreated` and resets `test_status` to `Untested` (E15).
    pub fn duplicate_material_config(&mut self, id: &str) -> Result<MaterialConfig, String> {
        let source = self
            .material_configs
            .iter()
            .find(|m| m.id == id)
            .cloned()
            .ok_or_else(|| format!("Material '{id}' não encontrado."))?;
        let now = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        let raw_name = format!("Cópia de {}", source.name);
        let name: String = raw_name.chars().take(MAX_MATERIAL_NAME_LENGTH).collect();
        let copy = MaterialConfig {
            id: format!("mat-{}", &Uuid::new_v4().simple().to_string()[..10]),
            name,
            profile_id: source.profile_id,
            density: source.density,
            offset_x_dots: source.offset_x_dots,
            offset_y_dots: source.offset_y_dots,
            notes: source.notes,
            origin: MaterialOrigin::LocalCreated,
            test_status: MaterialTestStatus::Untested,
            created_at: now.clone(),
            updated_at: now,
            extra: BTreeMap::new(),
        };
        self.store
            .save_material_config(copy.clone())
            .map_err(|e| e.to_string())?;
        self.reload_material_configs()?;
        self.status_message = Some(format!("Material duplicado como \"{}\".", copy.name));
        Ok(copy)
    }

    pub fn delete_material_config(&mut self, id: &str) -> Result<(), String> {
        let target = self
            .material_configs
            .iter()
            .find(|m| m.id == id)
            .cloned()
            .ok_or_else(|| format!("Material '{id}' não encontrado."))?;
        if target.origin == MaterialOrigin::Default {
            return Err("Configurações de material padrão não podem ser excluídas.".to_string());
        }
        self.store
            .delete_material_config(id)
            .map_err(|e| e.to_string())?;
        if self.active_material_config_id.as_deref() == Some(id) {
            self.active_material_config_id = None;
            self.is_dirty = true;
            self.persist_draft();
            self.refresh_preview();
        }
        self.reload_material_configs()?;
        self.status_message = Some(format!("Material \"{}\" excluído.", target.name));
        Ok(())
    }

    fn ensure_template_variable(&mut self, var_name: &str, default_val: &str) {
        if !self.template_variables.iter().any(|v| v.name == var_name) {
            self.template_variables.push(Variable {
                name: var_name.to_string(),
                kind: VariableType::Text,
                default: Some(default_val.to_string()),
                extra: BTreeMap::new(),
            });
        }
    }

    fn commit_batch_variable_changes(&mut self) {
        self.variable_text = Some(self.export_csv_text());
        self.rebuild_active_variable_values();
        self.is_dirty = true;
        self.persist_draft();
        self.refresh_preview();
    }

    /// Generates and applies a sequential numbering batch (`SequenceOptions`) into `print_rows` and CSV.
    pub fn apply_sequence(
        &mut self,
        opts: &SequenceOptions,
        mode: SequenceApplyMode,
    ) -> Result<usize, String> {
        let values = generate_sequence_values(opts).map_err(|errs| errs.join(" "))?;
        let target_var = opts.target_variable.trim().to_string();
        let first_val = values.first().cloned().unwrap_or_default();
        self.ensure_template_variable(&target_var, &first_val);

        let default_others: BTreeMap<String, String> = self
            .template_variables
            .iter()
            .map(|v| (v.name.clone(), v.default.clone().unwrap_or_default()))
            .collect();

        let updated_rows = apply_sequence_to_rows(
            &self.print_rows,
            &values,
            &target_var,
            mode,
            &default_others,
        );
        self.print_rows = updated_rows;
        self.active_row_index = 0;
        self.commit_batch_variable_changes();
        let generated_count = values.len();
        self.status_message = Some(format!(
            "Sequência de {generated_count} etiquetas gerada para \"{target_var}\"."
        ));
        Ok(generated_count)
    }

    /// Calculates and freezes calendar date fields (`dd/MM/yyyy`) into template variables and rows.
    pub fn apply_date_fields(
        &mut self,
        opts: &DateFieldsOptions,
        apply_to_all_rows: bool,
    ) -> Result<BTreeMap<String, String>, String> {
        let calc = calculate_date_fields(opts).map_err(|errs| errs.join(" "))?;
        let mut entries = BTreeMap::new();
        entries.insert(
            opts.target_base_var.trim().to_string(),
            calc.base_date_formatted,
        );
        if opts.include_expiry {
            if let Some(exp) = calc.expiry_date_formatted {
                entries.insert(opts.target_expiry_var.trim().to_string(), exp);
            }
        }
        if opts.include_review {
            if let Some(rev) = calc.review_date_formatted {
                entries.insert(opts.target_review_var.trim().to_string(), rev);
            }
        }

        for (var_name, val) in &entries {
            self.ensure_template_variable(var_name, val);
        }

        if self.print_rows.is_empty() {
            self.print_rows.push(entries.clone());
            self.active_row_index = 0;
        } else if apply_to_all_rows {
            for row in &mut self.print_rows {
                for (k, v) in &entries {
                    row.insert(k.clone(), v.clone());
                }
            }
        } else {
            let idx = self.active_row_index.min(self.print_rows.len() - 1);
            for (k, v) in &entries {
                self.print_rows[idx].insert(k.clone(), v.clone());
            }
        }

        self.commit_batch_variable_changes();
        self.status_message = Some("Datas aplicadas com sucesso nas variáveis do lote.".to_string());
        Ok(entries)
    }

    /// Updates an existing QR node or creates a new `CanvasNode::Qr` from the QR Wizard.
    pub fn apply_qr_wizard(
        &mut self,
        target_node_id: Option<&str>,
        payload: String,
        size_dots: u32,
        ec_level: QrEcLevel,
    ) -> Result<String, String> {
        if payload.trim().is_empty() {
            return Err("O conteúdo do QR Code não pode ficar vazio.".to_string());
        }
        let side = (size_dots as f64).clamp(48.0, 400.0);
        if let Some(tid) = target_node_id {
            let mut found = false;
            self.record_checkpoint_and_mutate(|s| {
                if let Some(CanvasNode::Qr {
                    content,
                    width,
                    height,
                    error_correction_level,
                    ..
                }) = s.nodes.iter_mut().find(|n| node_id(n) == tid)
                {
                    *content = payload.clone();
                    *width = side;
                    *height = side;
                    *error_correction_level = Some(ec_level);
                    found = true;
                }
            });
            if !found {
                return Err(format!("Nó QR '{tid}' não encontrado."));
            }
            self.status_message = Some("QR Code atualizado pelo assistente.".to_string());
            return Ok(tid.to_string());
        }

        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let id = Self::next_id("qr");
        let x = ((cw as f64 - side) * 0.5 + off).clamp(8.0, (cw as f64 - side - 8.0).max(8.0));
        let y = ((ch as f64 - side) * 0.5 + off).clamp(0.0, (ch as f64 - side).max(0.0));
        let node = CanvasNode::Qr {
            id: id.clone(),
            x,
            y,
            width: side,
            height: side,
            rotation: 0.0,
            content: payload,
            src: String::new(),
            error_correction_level: Some(ec_level),
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        self.status_message = Some("QR Code inserido pelo assistente.".to_string());
        Ok(id)
    }

    /// Creates a new independent 50x30 Canvas template from Quick Label while preserving any open draft.
    pub fn create_quick_label(
        &mut self,
        title: &str,
        nodes: Vec<CanvasNode>,
    ) -> Result<Template, String> {
        let trimmed = title.trim();
        if trimmed.is_empty() {
            return Err("O título é obrigatório para criar a etiqueta rápida.".to_string());
        }
        self.persist_draft();

        let raw_name = format!("Etiqueta rápida — {trimmed}");
        let name: String = raw_name.chars().take(100).collect();
        let canvas_json = serde_json::json!({ "version": 1, "nodes": nodes }).to_string();

        let created = self
            .store
            .create_template(NewTemplate {
                name,
                mode: LabelMode::Canvas,
                canvas_json: Some(canvas_json),
                html: None,
                variables: Vec::new(),
                label_profile: QUICK_LABEL_PROFILE_ID.to_string(),
                display_orientation: LabelDisplayOrientation::Landscape,
                corner_style: LabelCornerStyle::Rect,
                density: 3,
                print_rows: Vec::new(),
                variable_text: None,
                category: Some("Rápida".to_string()),
                favorite: Some(false),
                material_config_id: None,
            })
            .map_err(|e| e.to_string())?;

        let _ = self
            .store
            .create_template_version(&created, VersionReason::Save);
        self.reload_templates()?;
        self.select_template(&created.id)?;
        self.status_message =
            Some("Nova etiqueta 50×30 criada como modelo independente.".to_string());
        Ok(created)
    }

    // -------------------------------------------------------------------------
    // R7-M2: Composition, Icon Preparation, Personal Icons, Basket, Relay
    // -------------------------------------------------------------------------

    /// Appends validated composed `CanvasNode`s to the active Canvas label preserving existing objects.
    pub fn insert_composed_nodes(&mut self, mut nodes: Vec<CanvasNode>) -> Result<Vec<String>, String> {
        if self.active_mode != LabelMode::Canvas {
            return Err("A composição editável só pode ser inserida no modo Canvas.".to_string());
        }
        if nodes.is_empty() {
            return Err("A composição não contém objetos para inserir.".to_string());
        }
        let mut new_ids = Vec::with_capacity(nodes.len());
        for node in &mut nodes {
            let prefix = match node {
                CanvasNode::Image { .. } => "compose_icon",
                CanvasNode::Text { .. } => "compose_text",
                _ => "compose",
            };
            let id = Self::next_id(prefix);
            set_node_id(node, id.clone());
            new_ids.push(id);
        }
        let ids_copy = new_ids.clone();
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.extend(nodes);
            s.selected_ids = ids_copy;
            s.active_tool = Tool::Select;
        });
        self.status_message = Some(format!(
            "{} objeto(s) inserido(s) no canvas.",
            new_ids.len()
        ));
        Ok(new_ids)
    }

    /// Updates non-destructive `b1_preparation` parameters on an existing `CanvasNode::Image`.
    pub fn apply_image_b1_preparation(
        &mut self,
        target_node_id: &str,
        prep: ImageB1Preparation,
    ) -> Result<(), String> {
        let mut found = false;
        self.record_checkpoint_and_mutate(|s| {
            if let Some(CanvasNode::Image {
                b1_preparation, ..
            }) = s.nodes.iter_mut().find(|n| node_id(n) == target_node_id)
            {
                *b1_preparation = Some(prep.clone());
                found = true;
            }
        });
        if !found {
            return Err(format!("Imagem '{target_node_id}' não encontrada no canvas."));
        }
        self.status_message = Some("Preparação B1 aplicada à imagem (original preservado).".to_string());
        Ok(())
    }

    /// Strictly validates and imports an SVG (`label-assets::svg_import` + `label-store`) or PNG
    /// (`<= 10 MiB`), saves it into `personal_icons`, and reloads `self.personal_icons`.
    pub fn save_personal_icon_bytes(
        &mut self,
        req: PersonalIconImportRequest<'_>,
    ) -> Result<(PersonalIcon, Vec<String>), String> {
        let norm_name = normalize_personal_icon_name(req.name).map_err(|e| e.to_string())?;
        let norm_cats = normalize_personal_icon_categories_csv(req.categories_csv)
            .map_err(|e| e.to_string())?;
        assert_unique_personal_icon_name(&norm_name, &self.personal_icons, None)
            .map_err(|e| e.to_string())?;

        let (original_png, original_svg, source_format, width, height, warnings, fmt_label) =
            if req.is_svg {
                let imported =
                    import_personal_svg_bytes(req.bytes, req.threshold, req.thickening)?;
                (
                    imported.png_data_url,
                    Some(imported.sanitized_svg),
                    IconSourceFormat::Svg,
                    imported.width,
                    imported.height,
                    imported.warnings,
                    "SVG",
                )
            } else {
                let (png_data_url, width, height) = import_personal_png_bytes(req.bytes)?;
                (
                    png_data_url,
                    None,
                    IconSourceFormat::Png,
                    width,
                    height,
                    Vec::new(),
                    "PNG",
                )
            };

        let created = self
            .store
            .create_personal_icon(NewPersonalIcon {
                name: norm_name,
                categories: norm_cats,
                favorite: false,
                original_png,
                original_svg,
                source_format: Some(source_format),
                width,
                height,
                source: req.source,
                generation: req.generation,
                processing_parameters: IconProcessingParameters {
                    crop: None,
                    threshold: req.threshold,
                    thickening: req.thickening.min(2),
                    extra: BTreeMap::new(),
                },
            })
            .map_err(|e| e.to_string())?;
        self.reload_personal_icons();
        self.status_message = Some(format!(
            "Ícone {fmt_label} \"{}\" salvo em Meus ícones.",
            created.name
        ));
        Ok((created, warnings))
    }

    /// Inserts a saved `PersonalIcon` onto the active Canvas preserving `b1_preparation` & metadata.
    pub fn insert_personal_icon(&mut self, icon_id: &str) -> Result<String, String> {
        let icon = self
            .personal_icons
            .iter()
            .find(|i| i.id == icon_id)
            .cloned()
            .ok_or_else(|| format!("Ícone pessoal '{icon_id}' não encontrado."))?;
        let (cw, ch) = self.canvas_dims();
        let off = self.stagger_offset();
        let nw = f64::from(icon.width.max(1));
        let nh = f64::from(icon.height.max(1));
        let scale = (96.0 / nw).min(96.0 / nh).min(1.0);
        let w = (nw * scale).round().max(24.0);
        let h = (nh * scale).round().max(24.0);
        let id = Self::next_id("picon");

        let b1_prep = ImageB1Preparation {
            crop: icon.processing_parameters.crop.clone().unwrap_or_default(),
            threshold: icon.processing_parameters.threshold,
            thickening: icon.processing_parameters.thickening.min(2),
        };
        let node = CanvasNode::Image {
            id: id.clone(),
            x: ((f64::from(cw) - w) * 0.5 + off).clamp(8.0, (f64::from(cw) - w).max(8.0)),
            y: ((f64::from(ch) - h) * 0.5 + off).clamp(0.0, (f64::from(ch) - h).max(0.0)),
            width: w,
            height: h,
            rotation: 0.0,
            src: icon.original_png,
            dither_algorithm: Some(label_core::DitherAlgorithm::Threshold),
            dither_threshold: Some(icon.processing_parameters.threshold),
            b1_preparation: Some(b1_prep),
            icon_generation: icon.generation,
            composition_icon: Some(true),
            extra: BTreeMap::new(),
        };
        self.record_checkpoint_and_mutate(|s| {
            s.nodes.push(node);
            s.selected_ids = vec![id.clone()];
            s.active_tool = Tool::Select;
        });
        self.status_message = Some(format!("Ícone \"{}\" inserido.", icon.name));
        Ok(id)
    }

    pub fn toggle_personal_icon_favorite(&mut self, icon_id: &str) -> Result<(), String> {
        let fav = self
            .personal_icons
            .iter()
            .find(|i| i.id == icon_id)
            .map(|i| !i.favorite)
            .ok_or_else(|| format!("Ícone '{icon_id}' não encontrado."))?;
        self.store
            .update_personal_icon(
                icon_id,
                PersonalIconPatch {
                    favorite: Some(fav),
                    ..Default::default()
                },
            )
            .map_err(|e| e.to_string())?;
        self.reload_personal_icons();
        Ok(())
    }

    pub fn rename_personal_icon(
        &mut self,
        icon_id: &str,
        name: &str,
        categories_csv: &str,
    ) -> Result<(), String> {
        let norm_name = normalize_personal_icon_name(name).map_err(|e| e.to_string())?;
        let norm_cats =
            normalize_personal_icon_categories_csv(categories_csv).map_err(|e| e.to_string())?;
        assert_unique_personal_icon_name(&norm_name, &self.personal_icons, Some(icon_id))
            .map_err(|e| e.to_string())?;
        self.store
            .update_personal_icon(
                icon_id,
                PersonalIconPatch {
                    name: Some(norm_name.clone()),
                    categories: Some(norm_cats),
                    ..Default::default()
                },
            )
            .map_err(|e| e.to_string())?;
        self.reload_personal_icons();
        self.status_message = Some(format!("Ícone \"{norm_name}\" atualizado."));
        Ok(())
    }

    pub fn delete_personal_icon(&mut self, icon_id: &str) -> Result<(), String> {
        self.store
            .delete_personal_icon(icon_id)
            .map_err(|e| e.to_string())?;
        self.reload_personal_icons();
        self.status_message = Some("Ícone excluído da biblioteca pessoal.".to_string());
        Ok(())
    }

    pub fn reload_basket_items(&mut self) {
        self.basket_items = self.store.list_basket_items().unwrap_or_default();
    }

    pub fn basket_summary(&self) -> BasketSummary {
        summarize_basket(&self.basket_items)
    }

    /// Captures an immutable snapshot of the currently active template and adds it to SQLite `print_basket_items`.
    pub fn add_active_template_to_basket(&mut self, quantity: u32) -> Result<BasketItem, String> {
        let profile = get_profile_by_id(&self.active_profile_id);
        let core_dir = get_effective_print_direction(profile, self.active_orientation);
        let b1_prepare = self.active_b1_prepare_options();
        let snap = match self.active_mode {
            LabelMode::Canvas => self
                .preview_engine
                .render_nodes_with_b1_options(
                    &self.nodes,
                    &self.active_profile_id,
                    self.active_orientation,
                    &self.template_variables,
                    &self.variable_values,
                    b1_prepare,
                )
                .map_err(|e| e.to_string())?,
            LabelMode::Html => self
                .preview_engine
                .render_html_with_b1_options(
                    &self.active_html,
                    &self.active_profile_id,
                    self.active_orientation,
                    &self.template_variables,
                    &self.variable_values,
                    b1_prepare,
                )
                .map_err(|e| e.to_string())?,
        };
        let canvas_json = if self.active_mode == LabelMode::Canvas {
            Some(self.serialize_canvas_json())
        } else {
            None
        };
        let mut warnings = snap.warnings.clone();
        for w in get_print_preflight_warnings(&PrintPreflightOptions {
            canvas_json: canvas_json.as_deref(),
            bitmap: Some(&snap.b1_bitmap),
            print_direction: core_dir,
            profile_id: &self.active_profile_id,
        }) {
            if !warnings.iter().any(|existing| existing == w) {
                warnings.push(w.to_string());
            }
        }

        let created = self
            .store
            .add_basket_item(NewBasketItem {
                template_id: self
                    .active_template_id
                    .clone()
                    .unwrap_or_else(|| "unsaved".to_string()),
                template_name: self.active_template_name.clone(),
                label_profile: self.active_profile_id.clone(),
                display_orientation: self.active_orientation,
                density: self.active_density.clamp(1, 5),
                quantity: quantity.clamp(1, 1000),
                variable_values: self.variable_values.clone(),
                canvas_json,
                bitmap: snap.b1_bitmap.data,
                bitmap_width: snap.b1_bitmap.width,
                bitmap_height: snap.b1_bitmap.height,
                preflight_warnings: warnings,
            })
            .map_err(|e| e.to_string())?;
        self.reload_basket_items();
        self.status_message = Some(format!(
            "\"{}\" adicionado à cesta de impressão.",
            created.template_name
        ));
        Ok(created)
    }

    pub fn reorder_basket_items(&mut self, from_idx: usize, to_idx: usize) -> Result<(), String> {
        self.basket_items = self
            .store
            .reorder_basket_items(from_idx, to_idx)
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn remove_basket_item(&mut self, id: &str) -> Result<(), String> {
        self.store.remove_basket_item(id).map_err(|e| e.to_string())?;
        self.reload_basket_items();
        Ok(())
    }

    pub fn update_basket_item_quantity(&mut self, id: &str, quantity: u32) -> Result<(), String> {
        self.store
            .update_basket_item_quantity(id, quantity)
            .map_err(|e| e.to_string())?;
        self.reload_basket_items();
        Ok(())
    }

    pub fn update_basket_item_density(&mut self, id: &str, density: u8) -> Result<(), String> {
        self.store
            .update_basket_item_density(id, density)
            .map_err(|e| e.to_string())?;
        self.reload_basket_items();
        Ok(())
    }

    pub fn clear_basket(&mut self) -> Result<(), String> {
        self.store.clear_basket().map_err(|e| e.to_string())?;
        self.reload_basket_items();
        self.status_message = Some("Cesta de impressão limpa.".to_string());
        Ok(())
    }

    pub fn reload_relay_settings(&mut self) {
        self.relay_settings = load_relay_settings(&self.store);
    }

    pub fn save_relay_settings(&mut self, settings: RelaySettings) -> Result<(), String> {
        save_relay_settings(&mut self.store, &settings)?;
        self.relay_settings = settings;
        // Never include the token string in status messages or logs.
        self.status_message = Some(if self.relay_settings.enabled {
            format!(
                "Relay configurado em 127.0.0.1:{} (somente revisão, nunca imprime direto).",
                self.relay_settings.port
            )
        } else {
            "Configurações salvas (relay local desligado).".to_string()
        });
        Ok(())
    }
}
