//! UI-independent application state, editing commands, undo/redo, layers, alignment, and DB persistence.

use label_assets::frames::frame_by_id;
use label_assets::icons::{icon_by_id, icon_data_url};
use label_assets::starters::{starter_by_id, starter_templates};
use label_core::geometry::{get_canvas_dims, get_profile_by_id};
use label_core::model::{
    parse_canvas_json, LabelCornerStyle, LabelDisplayOrientation, LabelMode, Template, Variable,
    VariableType, VersionReason,
};
use label_core::qr::QrEcLevel;
use label_core::{CanvasNode, TextFitResult};
use label_store::{LabelStore, NewTemplate, TemplatePatch};
use serde_json::json;
use std::collections::{BTreeMap, BTreeSet};
use uuid::Uuid;

use crate::geometry::{
    canvas_to_local, estimate_text_height, get_node_bbox, is_node_locked, is_node_visible,
    node_center_canvas, node_contains_canvas, node_display_label, node_id,
    node_resize_handle_canvas, node_rotate_handle_canvas, node_rotation, node_xy,
    set_node_bbox_x, set_node_bbox_y, set_node_id, set_node_locked, set_node_rotation,
    set_node_visible, set_node_xy, AlignDirection, AlignDocDirection, DistributeDirection, Vec2,
};
use crate::i18n;
use crate::preview::{PreviewEngine, PreviewMode, PreviewSnapshot};

const MAX_UNDO_STEPS: usize = 80;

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

pub struct StudioState {
    pub store: LabelStore,
    pub db_path_label: String,
    pub templates: Vec<Template>,
    pub active_template_id: Option<String>,
    pub active_template_name: String,
    pub active_profile_id: String,
    pub active_orientation: LabelDisplayOrientation,
    pub active_density: u8,
    pub template_variables: Vec<Variable>,
    pub variable_values: BTreeMap<String, String>,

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
            .map(|p| p.display().to_string())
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
        let label = path.display().to_string();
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

        let mut state = Self {
            store,
            db_path_label,
            templates,
            active_template_id: None,
            active_template_name: "Etiqueta sem título".to_string(),
            active_profile_id: "simple-50x30".to_string(),
            active_orientation: LabelDisplayOrientation::Landscape,
            active_density: 3,
            template_variables: Vec::new(),
            variable_values: BTreeMap::new(),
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
        self.active_profile_id = tpl.label_profile.clone();
        self.active_orientation = tpl.display_orientation;
        self.active_density = tpl.density;
        self.template_variables = tpl.variables.clone();

        let mut vars = BTreeMap::new();
        for v in &tpl.variables {
            vars.insert(v.name.clone(), v.default.clone().unwrap_or_default());
        }
        self.variable_values = vars;

        self.nodes = match tpl.canvas_json.as_deref() {
            Some(cj) => parse_canvas_json(cj).map_err(|e| format!("canvas_json inválido: {e}"))?,
            None => Vec::new(),
        };

        // Restore saved draft if present (and mark dirty)
        self.is_dirty = false;
        if let Ok(Some(draft)) = self.store.get_draft(&tpl.id) {
            if let Some(cj) = draft.data.get("canvas_json").and_then(|v| v.as_str()) {
                if let Ok(draft_nodes) = parse_canvas_json(cj) {
                    self.nodes = draft_nodes;
                    self.is_dirty = true;
                }
            }
        }

        self.selected_ids.clear();
        self.undo_stack.clear();
        self.redo_stack.clear();
        self.inline_edit_node_id = None;
        self.drag = None;
        self.error_message = None;
        self.sync_detected_variables();
        self.refresh_preview();
        Ok(())
    }

    /// Creates a new empty 50x30 Canvas template in SQLite and opens it.
    pub fn create_blank_template(&mut self, name: &str) -> Result<Template, String> {
        let trimmed = name.trim();
        let final_name = if trimmed.is_empty() {
            "Nova Etiqueta"
        } else {
            trimmed
        };
        let empty_json = json!({ "version": 1, "nodes": [] }).to_string();
        let created = self
            .store
            .create_template(NewTemplate {
                name: final_name.to_string(),
                mode: LabelMode::Canvas,
                canvas_json: Some(empty_json),
                html: None,
                variables: Vec::new(),
                label_profile: "simple-50x30".to_string(),
                display_orientation: LabelDisplayOrientation::Landscape,
                corner_style: LabelCornerStyle::Rect,
                density: 3,
                print_rows: Vec::new(),
                variable_text: None,
                category: Some("Personalizado".to_string()),
                favorite: Some(false),
                material_config_id: None,
            })
            .map_err(|e| e.to_string())?;
        self.reload_templates()?;
        self.select_template(&created.id)?;
        self.status_message = Some(format!("Modelo \"{}\" criado.", created.name));
        Ok(created)
    }

    /// Instantiates one of the 24 starter templates into the store and opens it.
    pub fn create_from_starter(&mut self, starter_id: &str) -> Result<Template, String> {
        let starter = starter_by_id(starter_id)
            .ok_or_else(|| format!("Modelo pronto '{starter_id}' não encontrado."))?;
        let tpl = starter.to_template().map_err(|e| e.to_string())?;
        if tpl.mode != LabelMode::Canvas {
            return Err(format!(
                "O modelo \"{}\" é modo HTML (disponível no Marco 2).",
                tpl.name
            ));
        }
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
        self.reload_templates()?;
        self.select_template(&created.id)?;
        self.status_message = Some(format!("Modelo \"{}\" carregado.", created.name));
        Ok(created)
    }

    /// Loads starter nodes directly into memory (helpful for parity tests without extra DB copies).
    pub fn load_template_in_memory(&mut self, tpl: &Template) -> Result<(), String> {
        self.active_template_id = Some(tpl.id.clone());
        self.active_template_name = tpl.name.clone();
        self.active_profile_id = tpl.label_profile.clone();
        self.active_orientation = tpl.display_orientation;
        self.active_density = tpl.density;
        self.template_variables = tpl.variables.clone();
        self.variable_values.clear();
        for v in &tpl.variables {
            self.variable_values
                .insert(v.name.clone(), v.default.clone().unwrap_or_default());
        }
        self.nodes = match tpl.canvas_json.as_deref() {
            Some(cj) => parse_canvas_json(cj).map_err(|e| e.to_string())?,
            None => Vec::new(),
        };
        self.selected_ids.clear();
        self.undo_stack.clear();
        self.redo_stack.clear();
        self.is_dirty = false;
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

    pub fn delete_active_template(&mut self) -> Result<(), String> {
        let Some(id) = self.active_template_id.clone() else {
            return Err("Nenhum modelo ativo.".to_string());
        };
        let _ = self.store.delete_draft(&id);
        self.store.delete_template(&id).map_err(|e| e.to_string())?;
        self.reload_templates()?;
        let next_id = self
            .templates
            .iter()
            .find(|t| t.mode == LabelMode::Canvas)
            .or_else(|| self.templates.first())
            .map(|t| t.id.clone());
        if let Some(nid) = next_id {
            self.select_template(&nid)?;
        } else {
            self.active_template_id = None;
            self.nodes.clear();
            self.selected_ids.clear();
            self.refresh_preview();
        }
        self.status_message = Some("Modelo excluído.".to_string());
        Ok(())
    }

    pub fn serialize_canvas_json(&self) -> String {
        json!({ "version": 1, "nodes": self.nodes }).to_string()
    }

    pub fn save_active_template(&mut self) -> Result<(), String> {
        let Some(id) = self.active_template_id.clone() else {
            return Err("Nenhum modelo ativo para salvar.".to_string());
        };
        let cj = self.serialize_canvas_json();
        let updated = self
            .store
            .update_template(
                &id,
                TemplatePatch {
                    name: Some(self.active_template_name.clone()),
                    canvas_json: Some(Some(cj)),
                    variables: Some(self.template_variables.clone()),
                    label_profile: Some(self.active_profile_id.clone()),
                    display_orientation: Some(self.active_orientation),
                    density: Some(self.active_density),
                    ..Default::default()
                },
            )
            .map_err(|e| e.to_string())?;
        let _ = self
            .store
            .create_template_version(&updated, VersionReason::Manual);
        let _ = self.store.delete_draft(&id);
        self.is_dirty = false;
        self.reload_templates()?;
        self.status_message = Some(format!(
            "{} \"{}\".",
            i18n::tr("editor.saved", "Salvo"),
            updated.name
        ));
        Ok(())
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
        let _ = self
            .store
            .save_draft(&id, json!({ "canvas_json": cj }));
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
        match self.preview_engine.render_nodes(
            &self.nodes,
            &self.active_profile_id,
            self.active_orientation,
            &self.template_variables,
            &self.variable_values,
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

    fn sync_detected_variables(&mut self) {
        let mut names = BTreeSet::new();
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
        if self.active_profile_id == profile_id && self.active_orientation == orientation {
            return;
        }
        self.active_profile_id = profile_id.to_string();
        self.active_orientation = orientation;
        self.is_dirty = true;
        self.refresh_preview();
    }

    pub fn set_variable_value(&mut self, name: &str, val: String) {
        self.variable_values.insert(name.to_string(), val);
        self.refresh_preview();
    }

    pub fn layer_summary(&self, node: &CanvasNode) -> (String, bool, bool, f64) {
        (
            node_display_label(node),
            is_node_visible(node),
            is_node_locked(node),
            node_rotation(node),
        )
    }
}

fn extract_placeholders(s: &str, out: &mut BTreeSet<String>) {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i + 3 < bytes.len() {
        if bytes[i] == b'{' && bytes[i + 1] == b'{' {
            if let Some(end_rel) = s[i + 2..].find("}}") {
                let inner = s[i + 2..i + 2 + end_rel].trim();
                if !inner.is_empty()
                    && inner
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_')
                {
                    out.insert(inner.to_string());
                }
                i = i + 2 + end_rel + 2;
                continue;
            }
        }
        i += 1;
    }
}
