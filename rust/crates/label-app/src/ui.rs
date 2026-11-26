//! eframe/egui desktop UI for NIIMBOT B1 Label Studio (Marco 1).

use eframe::egui;
use eframe::egui::epaint::PathShape;
use eframe::egui::{
    Color32, ColorImage, CornerRadius, FontId, Key, Pos2, Rect, Sense, Stroke, StrokeKind,
    TextureHandle, TextureOptions, Vec2 as EguiVec2,
};
use label_assets::fonts::curated_fonts;
use label_assets::frames::frames;
use label_assets::icons::{categories as icon_categories, curated_icons, search_curated};
use label_assets::starters::starter_templates;
use label_core::geometry::{DitherAlgorithm, LABEL_PROFILES};
use label_core::model::{LabelDisplayOrientation, LabelMode};
use label_core::qr::QrEcLevel;
use label_core::{format_text_fit_preview, CanvasNode, TextFitResult};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use crate::geometry::{
    estimate_text_height, is_node_locked, is_node_visible, local_to_canvas, node_corners_canvas,
    node_display_label, node_id, node_resize_handle_canvas, node_rotate_handle_canvas,
    node_rotate_stem_base_canvas, Vec2,
};
use crate::i18n;
use crate::preview::{
    b1_bitmap_to_rgba, encode_image_bytes_to_data_uri, render_svg_thumbnail, PreviewMode,
};
use crate::state::{StudioState, Tool};

/// Optional headless/windowed QA automation parameters passed from CLI flags.
#[derive(Debug, Clone)]
pub struct QaOptions {
    pub screenshot_path: PathBuf,
    pub preview_mode: PreviewMode,
    pub open_icons_modal: bool,
    pub icon_query: String,
    pub select_first_node: bool,
}

pub struct LabelStudioApp {
    pub state: StudioState,
    tonal_texture: Option<(u64, TextureHandle)>,
    b1_texture: Option<(u64, TextureHandle)>,
    icon_textures: HashMap<String, TextureHandle>,

    show_icons_modal: bool,
    icon_query: String,
    icon_category: Option<String>,

    show_frames_modal: bool,
    frame_category: Option<String>,

    show_starters_modal: bool,
    starter_query: String,

    show_new_modal: bool,
    new_template_name: String,

    show_rename_modal: bool,
    rename_template_name: String,

    show_delete_confirm: bool,
    show_preview_lightbox: bool,

    show_grid: bool,
    show_b1_guide: bool,
    fit_zoom_requested: bool,

    qa: Option<QaOptions>,
    qa_frames_seen: u32,
    qa_screenshot_requested: bool,
    qa_screenshot_done: Arc<AtomicBool>,
}

impl LabelStudioApp {
    pub fn new(state: StudioState, qa: Option<QaOptions>) -> Self {
        let mut app = Self {
            state,
            tonal_texture: None,
            b1_texture: None,
            icon_textures: HashMap::new(),
            show_icons_modal: false,
            icon_query: String::new(),
            icon_category: None,
            show_frames_modal: false,
            frame_category: None,
            show_starters_modal: false,
            starter_query: String::new(),
            show_new_modal: false,
            new_template_name: "Nova Etiqueta".to_string(),
            show_rename_modal: false,
            rename_template_name: String::new(),
            show_delete_confirm: false,
            show_preview_lightbox: false,
            show_grid: true,
            show_b1_guide: true,
            fit_zoom_requested: false,
            qa: None,
            qa_frames_seen: 0,
            qa_screenshot_requested: false,
            qa_screenshot_done: Arc::new(AtomicBool::new(false)),
        };
        if let Some(q) = qa {
            app.state.preview_mode = q.preview_mode;
            app.show_icons_modal = q.open_icons_modal;
            app.icon_query = q.icon_query.clone();
            if q.select_first_node {
                if let Some(first_id) = app.state.nodes.first().map(|n| node_id(n).to_string()) {
                    app.state.select_only(&first_id);
                }
            }
            app.qa = Some(q);
        }
        app
    }

    fn sync_textures(&mut self, ctx: &egui::Context) {
        let Some(ref snap) = self.state.preview else {
            return;
        };
        let rev = snap.revision;

        let need_tonal = self
            .tonal_texture
            .as_ref()
            .map(|(r, _)| *r != rev)
            .unwrap_or(true);
        if need_tonal {
            let img = ColorImage::from_rgba_unmultiplied(
                [snap.canvas_w as usize, snap.canvas_h as usize],
                &snap.tonal_rgba,
            );
            let tex = ctx.load_texture("canvas_tonal_preview", img, TextureOptions::NEAREST);
            self.tonal_texture = Some((rev, tex));
        }

        let need_b1 = self
            .b1_texture
            .as_ref()
            .map(|(r, _)| *r != rev)
            .unwrap_or(true);
        if need_b1 {
            let b1_rgba = b1_bitmap_to_rgba(&snap.b1_bitmap);
            let img = ColorImage::from_rgba_unmultiplied(
                [snap.b1_bitmap.width as usize, snap.b1_bitmap.height as usize],
                &b1_rgba,
            );
            let tex = ctx.load_texture("b1_1bit_preview", img, TextureOptions::NEAREST);
            self.b1_texture = Some((rev, tex));
        }
    }

    fn handle_shortcuts(&mut self, ctx: &egui::Context) {
        // Inline edit escape
        if self.state.inline_edit_node_id.is_some() && ctx.input(|i| i.key_pressed(Key::Escape)) {
            self.state.inline_edit_node_id = None;
            return;
        }

        // Ctrl+Z / Ctrl+Y / Ctrl+S work globally unless typing inside multiline text?
        // Actually allow Ctrl+S anytime, and single-letter shortcuts only when no text widget has focus.
        let wants_kb = ctx.egui_wants_keyboard_input();
        let (ctrl, shift) = ctx.input(|i| (i.modifiers.command || i.modifiers.ctrl, i.modifiers.shift));

        if ctrl && ctx.input(|i| i.key_pressed(Key::S)) {
            if let Err(err) = self.state.save_active_template() {
                self.state.error_message = Some(err);
            }
            return;
        }

        if wants_kb {
            return;
        }

        if ctrl {
            if ctx.input(|i| i.key_pressed(Key::Z)) {
                if shift {
                    self.state.redo();
                } else {
                    self.state.undo();
                }
                return;
            }
            if ctx.input(|i| i.key_pressed(Key::Y)) {
                self.state.redo();
                return;
            }
            if ctx.input(|i| i.key_pressed(Key::C)) {
                self.state.copy_selected();
                return;
            }
            if ctx.input(|i| i.key_pressed(Key::V)) {
                self.state.paste_selected();
                return;
            }
        }

        if ctx.input(|i| i.key_pressed(Key::Delete) || i.key_pressed(Key::Backspace)) {
            self.state.delete_selected();
            return;
        }
        if ctx.input(|i| i.key_pressed(Key::Escape)) {
            self.state.clear_selection();
            self.state.active_tool = Tool::Select;
            return;
        }

        let step = if shift { 10.0 } else { 1.0 };
        if ctx.input(|i| i.key_pressed(Key::ArrowLeft)) {
            self.state.nudge_selected(-step, 0.0);
        } else if ctx.input(|i| i.key_pressed(Key::ArrowRight)) {
            self.state.nudge_selected(step, 0.0);
        } else if ctx.input(|i| i.key_pressed(Key::ArrowUp)) {
            self.state.nudge_selected(0.0, -step);
        } else if ctx.input(|i| i.key_pressed(Key::ArrowDown)) {
            self.state.nudge_selected(0.0, step);
        }

        if !ctrl {
            if ctx.input(|i| i.key_pressed(Key::V)) {
                self.state.active_tool = Tool::Select;
            } else if ctx.input(|i| i.key_pressed(Key::T)) {
                self.state.active_tool = Tool::Text;
            } else if ctx.input(|i| i.key_pressed(Key::R)) {
                self.state.active_tool = Tool::Rect;
            } else if ctx.input(|i| i.key_pressed(Key::C)) {
                self.state.active_tool = Tool::Circle;
            } else if ctx.input(|i| i.key_pressed(Key::L)) {
                self.state.active_tool = Tool::Line;
            } else if ctx.input(|i| i.key_pressed(Key::Q)) {
                self.state.active_tool = Tool::Qr;
            } else if ctx.input(|i| i.key_pressed(Key::B)) {
                self.state.active_tool = Tool::Barcode;
            }
        }
    }

    fn handle_dropped_files(&mut self, ctx: &egui::Context) {
        let dropped = ctx.input(|i| i.raw.dropped_files.clone());
        for file in dropped {
            let path = file.path();
            let file_name = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("imagem.png")
                .to_string();

            match std::fs::read(path) {
                Ok(bytes) => match encode_image_bytes_to_data_uri(&bytes, &file_name) {
                    Ok((uri, w, h)) => {
                        self.state.add_image_data_uri(uri, w, h);
                        self.state.status_message =
                            Some(format!("Imagem \"{file_name}\" adicionada ({w}×{h})."));
                    }
                    Err(e) => {
                        self.state.error_message = Some(e.to_string());
                    }
                },
                Err(e) => {
                    self.state.error_message =
                        Some(format!("Falha ao ler {}: {e}", path.display()));
                }
            }
        }
    }

    fn pick_and_import_image(&mut self) {
        let picked = rfd::FileDialog::new()
            .set_title("Importar Imagem ou SVG")
            .add_filter("Imagens", &["png", "jpg", "jpeg", "svg"])
            .pick_file();
        let Some(path) = picked else {
            return;
        };
        let file_name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("imagem.png")
            .to_string();
        match std::fs::read(&path) {
            Ok(bytes) => match encode_image_bytes_to_data_uri(&bytes, &file_name) {
                Ok((uri, w, h)) => {
                    self.state.add_image_data_uri(uri, w, h);
                    self.state.status_message =
                        Some(format!("Imagem \"{file_name}\" adicionada ({w}×{h})."));
                }
                Err(e) => {
                    self.state.error_message = Some(e.to_string());
                }
            },
            Err(e) => {
                self.state.error_message = Some(format!("Erro ao ler arquivo: {e}"));
            }
        }
    }

    fn draw_top_bar(&mut self, ui: &mut egui::Ui) {
        egui::Panel::top("top_toolbar").show(ui, |ui| {
            ui.horizontal_wrapped(|ui| {
                ui.strong(i18n::APP_TITLE);
                ui.separator();

                // Active template selector
                let active_label = if self.state.is_dirty {
                    format!("{} *", self.state.active_template_name)
                } else {
                    self.state.active_template_name.clone()
                };
                let mut switch_to: Option<String> = None;
                egui::ComboBox::from_id_salt("template_selector")
                    .selected_text(active_label)
                    .width(190.0)
                    .show_ui(ui, |ui| {
                        for tpl in &self.state.templates {
                            let selected =
                                self.state.active_template_id.as_deref() == Some(tpl.id.as_str());
                            let suffix = if tpl.mode == LabelMode::Html {
                                " [HTML]"
                            } else {
                                ""
                            };
                            if ui
                                .selectable_label(selected, format!("{}{}", tpl.name, suffix))
                                .clicked()
                            {
                                switch_to = Some(tpl.id.clone());
                            }
                        }
                    });
                if let Some(id) = switch_to {
                    if let Err(err) = self.state.select_template(&id) {
                        self.state.error_message = Some(err);
                    }
                }

                if ui.button(i18n::NEW_TEMPLATE_BTN).clicked() {
                    self.new_template_name = "Nova Etiqueta".to_string();
                    self.show_new_modal = true;
                }
                if ui.button(i18n::READY_TEMPLATES_BTN).clicked() {
                    self.starter_query.clear();
                    self.show_starters_modal = true;
                }
                if ui.button(i18n::RENAME_BTN).clicked() {
                    self.rename_template_name = self.state.active_template_name.clone();
                    self.show_rename_modal = true;
                }
                if ui.button(i18n::DELETE_BTN).clicked() && self.state.active_template_id.is_some()
                {
                    self.show_delete_confirm = true;
                }

                let save_lbl = i18n::tr("editor.save", "Salvar");
                if ui
                    .add_enabled(
                        self.state.active_template_id.is_some(),
                        egui::Button::new(save_lbl),
                    )
                    .clicked()
                {
                    if let Err(err) = self.state.save_active_template() {
                        self.state.error_message = Some(err);
                    }
                }
                if ui
                    .add_enabled(self.state.is_dirty, egui::Button::new("Reverter"))
                    .clicked()
                {
                    if let Err(err) = self.state.revert_active_template() {
                        self.state.error_message = Some(err);
                    }
                }

                ui.separator();

                if ui
                    .add_enabled(self.state.can_undo(), egui::Button::new(i18n::UNDO))
                    .on_hover_text("Ctrl+Z")
                    .clicked()
                {
                    self.state.undo();
                }
                if ui
                    .add_enabled(self.state.can_redo(), egui::Button::new(i18n::REDO))
                    .on_hover_text("Ctrl+Y")
                    .clicked()
                {
                    self.state.redo();
                }
                if ui
                    .add_enabled(
                        !self.state.selected_ids.is_empty(),
                        egui::Button::new(i18n::COPY),
                    )
                    .on_hover_text("Ctrl+C")
                    .clicked()
                {
                    self.state.copy_selected();
                }
                if ui
                    .add_enabled(
                        !self.state.clipboard.is_empty(),
                        egui::Button::new(i18n::PASTE),
                    )
                    .on_hover_text("Ctrl+V")
                    .clicked()
                {
                    self.state.paste_selected();
                }

                ui.separator();

                // Profile + orientation
                let mut next_profile = self.state.active_profile_id.clone();
                egui::ComboBox::from_id_salt("profile_selector")
                    .selected_text(
                        LABEL_PROFILES
                            .iter()
                            .find(|p| p.id == self.state.active_profile_id)
                            .map(|p| p.name)
                            .unwrap_or("50×30mm"),
                    )
                    .width(110.0)
                    .show_ui(ui, |ui| {
                        for p in &LABEL_PROFILES {
                            ui.selectable_value(&mut next_profile, p.id.to_string(), p.name);
                        }
                    });
                let mut next_orient = self.state.active_orientation;
                let orient_txt = match next_orient {
                    LabelDisplayOrientation::Landscape => "Paisagem",
                    LabelDisplayOrientation::Portrait => "Retrato",
                };
                if ui.button(orient_txt).clicked() {
                    next_orient = match next_orient {
                        LabelDisplayOrientation::Landscape => LabelDisplayOrientation::Portrait,
                        LabelDisplayOrientation::Portrait => LabelDisplayOrientation::Landscape,
                    };
                }
                self.state
                    .set_profile_and_orientation(&next_profile, next_orient);

                ui.separator();

                // Zoom + guides
                if ui.button("-").clicked() {
                    self.state.zoom = (self.state.zoom - 0.2).clamp(0.4, 4.0);
                }
                if ui
                    .button(format!("{:.0}%", self.state.zoom * 100.0))
                    .clicked()
                {
                    self.state.zoom = 1.0;
                    self.state.pan = Vec2::ZERO;
                }
                if ui.button("+").clicked() {
                    self.state.zoom = (self.state.zoom + 0.2).clamp(0.4, 4.0);
                }
                if ui.button(i18n::FIT_ZOOM).clicked() {
                    self.fit_zoom_requested = true;
                }
                ui.checkbox(&mut self.show_grid, "Grade 1mm");
                ui.checkbox(&mut self.show_b1_guide, "Janela B1 (384px)");
            });
        });
    }

    fn draw_status_bar(&self, ui: &mut egui::Ui) {
        let (cw, ch) = self.state.canvas_dims();
        egui::Panel::bottom("status_bar").show(ui, |ui| {
            ui.horizontal_wrapped(|ui| {
                ui.small(format!(
                    "Banco: {}  |  Modelos: {}  |  Canvas: {cw}×{ch} px (8 px/mm)",
                    self.state.db_path_label,
                    self.state.templates.len()
                ));
                if let Some(cursor) = self.state.cursor_canvas {
                    ui.separator();
                    ui.small(format!("Cursor: {:.0}, {:.0} px", cursor.x, cursor.y));
                }
                ui.separator();
                ui.small(format!("Zoom: {:.0}%", self.state.zoom * 100.0));

                if let Some(ref err) = self.state.error_message {
                    ui.separator();
                    ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                } else if let Some(ref msg) = self.state.status_message {
                    ui.separator();
                    ui.colored_label(Color32::from_rgb(56, 189, 248), msg);
                }
            });
        });
    }

    fn draw_tool_sidebar(&mut self, ui: &mut egui::Ui) {
        egui::Panel::left("tool_sidebar")
            .resizable(false)
            .default_size(144.0)
            .show(ui, |ui| {
                ui.add_space(4.0);
                ui.heading("Ferramentas");
                ui.separator();

                let mut tool_btn = |ui: &mut egui::Ui, label: &str, tool: Tool, shortcut: &str| {
                    let active = self.state.active_tool == tool;
                    let resp = ui
                        .add_sized(
                            [ui.available_width(), 28.0],
                            egui::Button::selectable(active, label),
                        )
                        .on_hover_text(shortcut);
                    if resp.clicked() {
                        self.state.active_tool = tool;
                    }
                };

                tool_btn(
                    ui,
                    &format!("{} (V)", i18n::tr("tools.select", "Selecionar")),
                    Tool::Select,
                    "Selecionar / Mover (V)",
                );
                if ui
                    .add_sized(
                        [ui.available_width(), 28.0],
                        egui::Button::selectable(
                            self.state.active_tool == Tool::Text,
                            format!("{} (T)", i18n::tr("tools.text", "Texto")),
                        ),
                    )
                    .on_hover_text("Clique para inserir texto no centro ou clique no canvas")
                    .clicked()
                {
                    self.state.add_text(None);
                }
                if ui
                    .add_sized(
                        [ui.available_width(), 28.0],
                        egui::Button::selectable(
                            self.state.active_tool == Tool::Rect,
                            format!("{} (R)", i18n::tr("tools.rect", "Retângulo")),
                        ),
                    )
                    .clicked()
                {
                    self.state.add_rect();
                }
                if ui
                    .add_sized(
                        [ui.available_width(), 28.0],
                        egui::Button::selectable(
                            self.state.active_tool == Tool::Circle,
                            format!("{} (C)", i18n::tr("tools.circle", "Círculo / Elipse")),
                        ),
                    )
                    .clicked()
                {
                    self.state.add_circle();
                }
                if ui
                    .add_sized(
                        [ui.available_width(), 28.0],
                        egui::Button::selectable(
                            self.state.active_tool == Tool::Line,
                            format!("{} (L)", i18n::tr("tools.line", "Linha")),
                        ),
                    )
                    .clicked()
                {
                    self.state.add_line();
                }

                if ui
                    .add_sized(
                        [ui.available_width(), 28.0],
                        egui::Button::new(i18n::tr("tools.frames", "Molduras")),
                    )
                    .clicked()
                {
                    self.show_frames_modal = true;
                }

                if ui
                    .add_sized(
                        [ui.available_width(), 28.0],
                        egui::Button::selectable(
                            self.state.active_tool == Tool::Qr,
                            format!("{} (Q)", i18n::tr("tools.qr", "QR Code")),
                        ),
                    )
                    .clicked()
                {
                    self.state.add_qr(None);
                }
                if ui
                    .add_sized(
                        [ui.available_width(), 28.0],
                        egui::Button::selectable(
                            self.state.active_tool == Tool::Barcode,
                            format!("{} (B)", i18n::tr("tools.barcode", "Cód. Barras")),
                        ),
                    )
                    .clicked()
                {
                    self.state.add_barcode(None);
                }

                if ui
                    .add_sized(
                        [ui.available_width(), 28.0],
                        egui::Button::new(format!("{} (I)", i18n::tr("tools.image", "Imagem"))),
                    )
                    .clicked()
                {
                    self.pick_and_import_image();
                }

                if ui
                    .add_sized(
                        [ui.available_width(), 28.0],
                        egui::Button::new(i18n::tr("tools.icons", "Ícones")),
                    )
                    .clicked()
                {
                    self.show_icons_modal = true;
                }

                ui.separator();
                if ui
                    .add_enabled(
                        !self.state.selected_ids.is_empty(),
                        egui::Button::new(format!(
                            "{} (Del)",
                            i18n::tr("tools.delete", "Excluir")
                        ))
                        .min_size(EguiVec2::new(ui.available_width(), 28.0)),
                    )
                    .clicked()
                {
                    self.state.delete_selected();
                }
            });
    }

    fn draw_right_sidebar(&mut self, ui: &mut egui::Ui) {
        egui::Panel::right("inspector_sidebar")
            .default_size(336.0)
            .min_size(290.0)
            .show(ui, |ui| {
                egui::ScrollArea::vertical().show(ui, |ui| {
                    self.draw_preview_panel(ui);
                    ui.separator();

                    if !self.state.variable_values.is_empty() {
                        self.draw_variables_panel(ui);
                        ui.separator();
                    }

                    if !self.state.selected_ids.is_empty() {
                        self.draw_align_panel(ui);
                        ui.separator();
                    }

                    self.draw_properties_panel(ui);
                    ui.separator();
                    self.draw_layers_panel(ui);
                });
            });
    }

    fn draw_preview_panel(&mut self, ui: &mut egui::Ui) {
        ui.heading(i18n::tr("preview.title", "Prévia do Bitmap"));
        ui.horizontal(|ui| {
            if ui
                .selectable_label(
                    self.state.preview_mode == PreviewMode::B1,
                    i18n::PREVIEW_B1_BTN,
                )
                .clicked()
            {
                self.state.preview_mode = PreviewMode::B1;
            }
            if ui
                .selectable_label(
                    self.state.preview_mode == PreviewMode::Tonal,
                    i18n::PREVIEW_TONAL_BTN,
                )
                .clicked()
            {
                self.state.preview_mode = PreviewMode::Tonal;
            }
        });

        let tex_info = match self.state.preview_mode {
            PreviewMode::B1 => self.b1_texture.as_ref().map(|(_, t)| (t.id(), t.size_vec2())),
            PreviewMode::Tonal => self
                .tonal_texture
                .as_ref()
                .map(|(_, t)| (t.id(), t.size_vec2())),
        };

        if let Some((tex_id, raw_sz)) = tex_info {
            let max_w = (ui.available_width() - 4.0).max(180.0);
            let scale = (max_w / raw_sz.x.max(1.0)).min(180.0 / raw_sz.y.max(1.0));
            let display_sz = raw_sz * scale;
            let (rect, resp) = ui.allocate_exact_size(display_sz, Sense::click());
            ui.painter().rect_filled(rect, CornerRadius::same(4), Color32::WHITE);
            ui.painter().image(
                tex_id,
                rect,
                Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                Color32::WHITE,
            );
            ui.painter().rect_stroke(
                rect,
                CornerRadius::same(4),
                Stroke::new(1.0, Color32::from_rgb(71, 85, 105)),
                StrokeKind::Outside,
            );
            if resp
                .on_hover_text("Clique para ampliar a prévia")
                .clicked()
            {
                self.show_preview_lightbox = true;
            }
        }

        if let Some(ref snap) = self.state.preview {
            let mode_desc = match self.state.preview_mode {
                PreviewMode::B1 => format!(
                    "Bitmap B1 (idêntico à impressora): {}×{} px · {} dots pretos",
                    snap.b1_bitmap.width, snap.b1_bitmap.height, snap.black_pixels
                ),
                PreviewMode::Tonal => format!(
                    "Canvas tonal RGBA: {}×{} px",
                    snap.canvas_w, snap.canvas_h
                ),
            };
            ui.small(mode_desc);
            for w in &snap.warnings {
                ui.colored_label(Color32::from_rgb(251, 191, 36), format!("Aviso: {w}"));
            }
        }
    }

    fn draw_variables_panel(&mut self, ui: &mut egui::Ui) {
        ui.strong("Variáveis (prévia ao vivo)");
        let keys: Vec<String> = self.state.variable_values.keys().cloned().collect();
        let mut changed: Option<(String, String)> = None;
        for k in keys {
            let mut val = self
                .state
                .variable_values
                .get(&k)
                .cloned()
                .unwrap_or_default();
            ui.horizontal(|ui| {
                ui.label(format!("{k}:"));
                if ui.text_edit_singleline(&mut val).changed() {
                    changed = Some((k, val));
                }
            });
        }
        if let Some((k, v)) = changed {
            self.state.set_variable_value(&k, v);
        }
    }

    fn draw_align_panel(&mut self, ui: &mut egui::Ui) {
        use crate::geometry::{AlignDirection, AlignDocDirection, DistributeDirection};

        if self.state.selected_ids.len() >= 2 {
            ui.strong(i18n::tr("align.title", "Alinhar Seleção"));
            ui.horizontal_wrapped(|ui| {
                if ui.small_button("Esq").clicked() {
                    self.state.align_selected(AlignDirection::Left);
                }
                if ui.small_button("Centro H").clicked() {
                    self.state.align_selected(AlignDirection::CenterH);
                }
                if ui.small_button("Dir").clicked() {
                    self.state.align_selected(AlignDirection::Right);
                }
                if ui.small_button("Topo").clicked() {
                    self.state.align_selected(AlignDirection::Top);
                }
                if ui.small_button("Centro V").clicked() {
                    self.state.align_selected(AlignDirection::MiddleV);
                }
                if ui.small_button("Base").clicked() {
                    self.state.align_selected(AlignDirection::Bottom);
                }
            });
            if self.state.selected_ids.len() >= 3 {
                ui.horizontal(|ui| {
                    ui.small("Distribuir:");
                    if ui.small_button("Horizontal").clicked() {
                        self.state
                            .distribute_selected(DistributeDirection::Horizontal);
                    }
                    if ui.small_button("Vertical").clicked() {
                        self.state
                            .distribute_selected(DistributeDirection::Vertical);
                    }
                });
            }
        }

        ui.strong(i18n::tr("docAlign.title", "Alinhar ao Documento"));
        ui.horizontal_wrapped(|ui| {
            if ui.small_button("Esq").clicked() {
                self.state.align_to_document(AlignDocDirection::Left);
            }
            if ui.small_button("Centro H").clicked() {
                self.state.align_to_document(AlignDocDirection::CenterH);
            }
            if ui.small_button("Dir").clicked() {
                self.state.align_to_document(AlignDocDirection::Right);
            }
            if ui.small_button("Topo").clicked() {
                self.state.align_to_document(AlignDocDirection::Top);
            }
            if ui.small_button("Centro V").clicked() {
                self.state.align_to_document(AlignDocDirection::MiddleV);
            }
            if ui.small_button("Base").clicked() {
                self.state.align_to_document(AlignDocDirection::Bottom);
            }
        });
    }

    fn draw_properties_panel(&mut self, ui: &mut egui::Ui) {
        ui.heading(i18n::tr("props.title", "Propriedades"));

        if self.state.selected_ids.is_empty() {
            ui.small(i18n::NO_SELECTION_HINT);
            return;
        }
        if self.state.selected_ids.len() > 1 {
            ui.label(format!(
                "{} elementos selecionados",
                self.state.selected_ids.len()
            ));
            ui.small(i18n::MULTI_SELECTION_HINT);
            return;
        }

        let Some(node_snapshot) = self.state.primary_selected_node().cloned() else {
            return;
        };
        let locked = is_node_locked(&node_snapshot);
        if locked {
            ui.colored_label(Color32::from_rgb(251, 191, 36), i18n::LOCKED_NODE_HINT);
            return;
        }

        let mut edited = node_snapshot.clone();
        let mut trigger_text_fit = false;

        ui.horizontal(|ui| {
            match &mut edited {
                CanvasNode::Text { x, y, rotation, .. }
                | CanvasNode::Rect { x, y, rotation, .. }
                | CanvasNode::Circle { x, y, rotation, .. }
                | CanvasNode::Line { x, y, rotation, .. }
                | CanvasNode::Image { x, y, rotation, .. }
                | CanvasNode::Qr { x, y, rotation, .. }
                | CanvasNode::Barcode { x, y, rotation, .. } => {
                    ui.label("X:");
                    ui.add(egui::DragValue::new(x).speed(1.0).max_decimals(0));
                    ui.label("Y:");
                    ui.add(egui::DragValue::new(y).speed(1.0).max_decimals(0));
                    ui.label("Rot:");
                    ui.add(
                        egui::DragValue::new(rotation)
                            .speed(1.0)
                            .range(-180.0..=180.0)
                            .suffix("°"),
                    );
                }
            }
        });

        match &mut edited {
            CanvasNode::Text {
                text,
                width,
                font_size,
                font_style,
                font_family,
                align,
                fill,
                ..
            } => {
                ui.label("Conteúdo:");
                ui.add(
                    egui::TextEdit::multiline(text)
                        .desired_rows(2)
                        .desired_width(f32::INFINITY),
                );
                ui.horizontal(|ui| {
                    ui.label("Largura:");
                    ui.add(egui::DragValue::new(width).range(24.0..=1200.0).speed(1.0));
                    ui.label("Fonte:");
                    ui.add(
                        egui::DragValue::new(font_size)
                            .range(8.0..=140.0)
                            .speed(0.5)
                            .suffix(" px"),
                    );
                });

                ui.horizontal(|ui| {
                    ui.label("Família:");
                    egui::ComboBox::from_id_salt("font_family_combo")
                        .selected_text(font_family.as_str())
                        .width(170.0)
                        .show_ui(ui, |ui| {
                            ui.selectable_value(font_family, "Arial".to_string(), "Arial");
                            ui.selectable_value(
                                font_family,
                                "Courier New".to_string(),
                                "Courier New",
                            );
                            for f in curated_fonts() {
                                ui.selectable_value(font_family, f.family.clone(), &f.name);
                            }
                        });
                });

                ui.horizontal(|ui| {
                    ui.label("Estilo:");
                    for (val, lbl) in [
                        ("normal", "Normal"),
                        ("bold", "Negrito"),
                        ("italic", "Itálico"),
                        ("bold italic", "N+I"),
                    ] {
                        if ui.selectable_label(font_style == val, lbl).clicked() {
                            *font_style = val.to_string();
                        }
                    }
                });

                ui.horizontal(|ui| {
                    ui.label("Alinh:");
                    for (val, lbl) in [("left", "Esq"), ("center", "Centro"), ("right", "Dir")] {
                        if ui.selectable_label(align == val, lbl).clicked() {
                            *align = val.to_string();
                        }
                    }
                    ui.label("Cor:");
                    if ui
                        .selectable_label(fill.eq_ignore_ascii_case("#000000"), "Preto")
                        .clicked()
                    {
                        *fill = "#000000".to_string();
                    }
                    if ui
                        .selectable_label(fill.eq_ignore_ascii_case("#ffffff"), "Branco")
                        .clicked()
                    {
                        *fill = "#ffffff".to_string();
                    }
                });

                if ui.button("Ajuste assistido de fonte").clicked() {
                    trigger_text_fit = true;
                }
            }
            CanvasNode::Rect {
                width,
                height,
                fill,
                stroke,
                stroke_width,
                ..
            } => {
                ui.horizontal(|ui| {
                    ui.label("L:");
                    ui.add(egui::DragValue::new(width).range(4.0..=1200.0).speed(1.0));
                    ui.label("A:");
                    ui.add(egui::DragValue::new(height).range(4.0..=1200.0).speed(1.0));
                    ui.label("Borda:");
                    ui.add(
                        egui::DragValue::new(stroke_width)
                            .range(0.0..=24.0)
                            .speed(0.5),
                    );
                });
                ui.horizontal(|ui| {
                    ui.label("Fundo:");
                    for (val, lbl) in [
                        ("transparent", "Transp."),
                        ("#000000", "Preto"),
                        ("#ffffff", "Branco"),
                    ] {
                        if ui.selectable_label(fill == val, lbl).clicked() {
                            *fill = val.to_string();
                        }
                    }
                });
                ui.horizontal(|ui| {
                    ui.label("Traço:");
                    for (val, lbl) in [("#000000", "Preto"), ("#ffffff", "Branco")] {
                        if ui.selectable_label(stroke == val, lbl).clicked() {
                            *stroke = val.to_string();
                        }
                    }
                });
            }
            CanvasNode::Circle {
                radius_x,
                radius_y,
                fill,
                stroke,
                stroke_width,
                ..
            } => {
                ui.horizontal(|ui| {
                    ui.label("Rx:");
                    ui.add(
                        egui::DragValue::new(radius_x)
                            .range(2.0..=600.0)
                            .speed(1.0),
                    );
                    ui.label("Ry:");
                    ui.add(
                        egui::DragValue::new(radius_y)
                            .range(2.0..=600.0)
                            .speed(1.0),
                    );
                    ui.label("Borda:");
                    ui.add(
                        egui::DragValue::new(stroke_width)
                            .range(0.0..=24.0)
                            .speed(0.5),
                    );
                });
                ui.horizontal(|ui| {
                    ui.label("Fundo:");
                    for (val, lbl) in [
                        ("transparent", "Transp."),
                        ("#000000", "Preto"),
                        ("#ffffff", "Branco"),
                    ] {
                        if ui.selectable_label(fill == val, lbl).clicked() {
                            *fill = val.to_string();
                        }
                    }
                    ui.label("Traço:");
                    if ui
                        .selectable_label(stroke == "#000000", "Preto")
                        .clicked()
                    {
                        *stroke = "#000000".to_string();
                    }
                });
            }
            CanvasNode::Line {
                points,
                stroke_width,
                ..
            } => {
                if points.len() >= 4 {
                    let last = points.len();
                    ui.horizontal(|ui| {
                        ui.label("dX:");
                        ui.add(egui::DragValue::new(&mut points[last - 2]).speed(1.0));
                        ui.label("dY:");
                        ui.add(egui::DragValue::new(&mut points[last - 1]).speed(1.0));
                        ui.label("Esp.:");
                        ui.add(
                            egui::DragValue::new(stroke_width)
                                .range(1.0..=24.0)
                                .speed(0.5),
                        );
                    });
                }
            }
            CanvasNode::Qr {
                content,
                width,
                height,
                error_correction_level,
                ..
            } => {
                ui.label("Conteúdo QR:");
                ui.text_edit_singleline(content);
                ui.horizontal(|ui| {
                    ui.label("Tamanho:");
                    let mut side = *width;
                    if ui
                        .add(egui::DragValue::new(&mut side).range(24.0..=400.0).speed(1.0))
                        .changed()
                    {
                        *width = side;
                        *height = side;
                    }
                    ui.label("EC:");
                    let mut ec = error_correction_level.unwrap_or(QrEcLevel::M);
                    for (lvl, lbl) in [
                        (QrEcLevel::L, "L"),
                        (QrEcLevel::M, "M"),
                        (QrEcLevel::Q, "Q"),
                        (QrEcLevel::H, "H"),
                    ] {
                        if ui.selectable_label(ec == lvl, lbl).clicked() {
                            ec = lvl;
                        }
                    }
                    *error_correction_level = Some(ec);
                });
            }
            CanvasNode::Barcode {
                content,
                width,
                height,
                ..
            } => {
                ui.label("Conteúdo (Code 128):");
                ui.text_edit_singleline(content);
                ui.horizontal(|ui| {
                    ui.label("L:");
                    ui.add(egui::DragValue::new(width).range(40.0..=800.0).speed(1.0));
                    ui.label("A:");
                    ui.add(egui::DragValue::new(height).range(20.0..=400.0).speed(1.0));
                });
            }
            CanvasNode::Image {
                width,
                height,
                dither_algorithm,
                dither_threshold,
                ..
            } => {
                ui.horizontal(|ui| {
                    ui.label("L:");
                    ui.add(egui::DragValue::new(width).range(12.0..=1200.0).speed(1.0));
                    ui.label("A:");
                    ui.add(egui::DragValue::new(height).range(12.0..=1200.0).speed(1.0));
                });
                let mut alg = dither_algorithm.unwrap_or(DitherAlgorithm::Threshold);
                ui.horizontal_wrapped(|ui| {
                    ui.label("Dither:");
                    for (a, lbl) in [
                        (DitherAlgorithm::Threshold, "Limiar"),
                        (DitherAlgorithm::FloydSteinberg, "Floyd"),
                        (DitherAlgorithm::Atkinson, "Atkinson"),
                        (DitherAlgorithm::Ordered, "Ordenado"),
                    ] {
                        if ui.selectable_label(alg == a, lbl).clicked() {
                            alg = a;
                        }
                    }
                });
                *dither_algorithm = Some(alg);

                let mut thr = dither_threshold.unwrap_or(128) as i32;
                if ui
                    .add(egui::Slider::new(&mut thr, 16..=240).text("Limiar B1"))
                    .changed()
                {
                    *dither_threshold = Some(thr as u8);
                }
            }
        }

        if edited != node_snapshot {
            let before = self.state.nodes.clone();
            self.state.update_primary_node_live(|n| *n = edited);
            if !ui.ctx().input(|i| i.pointer.any_down()) {
                self.state.push_undo_snapshot(before);
            }
        }

        if trigger_text_fit {
            if let Some(res) = self.state.run_assisted_text_fit_on_selected() {
                match &res {
                    TextFitResult::Fit { .. } => {}
                    TextFitResult::Impossible {
                        original_text,
                        minimum_font_size,
                        line_break_offsets,
                        ..
                    } => {
                        let preview = format_text_fit_preview(original_text, line_break_offsets);
                        self.state.status_message = Some(format!(
                            "Texto não coube (mín. {minimum_font_size} px): {preview}"
                        ));
                    }
                    TextFitResult::MeasurementError { message, .. }
                    | TextFitResult::InvalidInput { message, .. } => {
                        self.state.status_message = Some(message.clone());
                    }
                }
            }
        }
    }

    fn draw_layers_panel(&mut self, ui: &mut egui::Ui) {
        ui.heading(format!(
            "{} ({})",
            i18n::tr("layers.title", "Camadas"),
            self.state.nodes.len()
        ));

        if self.state.nodes.is_empty() {
            ui.small("Nenhuma camada no canvas.");
            return;
        }

        let layers: Vec<(String, String, bool, bool)> = self
            .state
            .nodes
            .iter()
            .rev()
            .map(|n| {
                (
                    node_id(n).to_string(),
                    node_display_label(n),
                    is_node_visible(n),
                    is_node_locked(n),
                )
            })
            .collect();

        let shift = ui.ctx().input(|i| i.modifiers.shift);
        for (idx_rev, (id, label, visible, locked)) in layers.iter().enumerate() {
            let selected = self.state.selected_ids.contains(id);
            ui.horizontal(|ui| {
                let controls_w = 140.0;
                let label_w = (ui.available_width() - controls_w).max(80.0);
                let short_label = if label.chars().count() > 15 {
                    let prefix: String = label.chars().take(14).collect();
                    format!("{prefix}…")
                } else {
                    label.clone()
                };
                if ui
                    .add_sized(
                        [label_w, 20.0],
                        egui::Button::selectable(selected, short_label),
                    )
                    .on_hover_text(format!("{label}\nClique para selecionar (Shift+clique para múltipla)"))
                    .clicked()
                {
                    if shift {
                        self.state.toggle_select(id);
                    } else {
                        self.state.select_only(id);
                    }
                }

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui
                        .small_button("X")
                        .on_hover_text(i18n::DELETE_BTN)
                        .clicked()
                    {
                        self.state.delete_layer(id);
                    }
                    if ui
                        .add_enabled(idx_rev + 1 < layers.len(), egui::Button::new("v").small())
                        .on_hover_text("Enviar para trás")
                        .clicked()
                    {
                        self.state.move_backward(id);
                    }
                    if ui
                        .add_enabled(idx_rev > 0, egui::Button::new("^").small())
                        .on_hover_text("Trazer para frente")
                        .clicked()
                    {
                        self.state.move_forward(id);
                    }
                    let lock_txt = if *locked { "Blq" } else { "Liv" };
                    if ui
                        .small_button(lock_txt)
                        .on_hover_text(if *locked {
                            i18n::UNLOCK_LAYER
                        } else {
                            i18n::LOCK_LAYER
                        })
                        .clicked()
                    {
                        self.state.toggle_locked(id);
                    }
                    let vis_txt = if *visible { "Vis" } else { "Oc" };
                    if ui
                        .small_button(vis_txt)
                        .on_hover_text(if *visible {
                            i18n::HIDE_LAYER
                        } else {
                            i18n::SHOW_LAYER
                        })
                        .clicked()
                    {
                        self.state.toggle_visible(id);
                    }
                });
            });
        }
    }

    fn draw_canvas_workspace(&mut self, ui: &mut egui::Ui) {
        egui::CentralPanel::default().show(ui, |ui| {
            let (cw, ch) = self.state.canvas_dims();
            let cw_f = cw as f32;
            let ch_f = ch as f32;
            let avail = ui.available_size();

            if self.fit_zoom_requested {
                let zx = ((avail.x - 48.0) / cw_f).max(0.5);
                let zy = ((avail.y - 48.0) / ch_f).max(0.5);
                self.state.zoom = zx.min(zy).clamp(0.4, 3.5);
                self.state.pan = Vec2::ZERO;
                self.fit_zoom_requested = false;
            }

            let (work_rect, work_resp) =
                ui.allocate_exact_size(avail, Sense::click_and_drag());

            // Dark slate canvas backdrop
            ui.painter()
                .rect_filled(work_rect, CornerRadius::ZERO, Color32::from_rgb(15, 23, 42));

            // Ctrl + Scroll zoom & middle-drag / Space+drag pan
            let (ctrl_held, space_held, scroll_y) = ui.input(|i| {
                (
                    i.modifiers.ctrl || i.modifiers.command,
                    i.key_down(Key::Space),
                    i.smooth_scroll_delta.y,
                )
            });
            if work_resp.hovered() && ctrl_held && scroll_y.abs() > 0.1 {
                let factor = if scroll_y > 0.0 { 1.1 } else { 0.9 };
                self.state.zoom = (self.state.zoom * factor).clamp(0.4, 4.0);
            }
            if work_resp.dragged_by(egui::PointerButton::Middle)
                || (space_held && work_resp.dragged_by(egui::PointerButton::Primary))
            {
                let d = work_resp.drag_delta();
                self.state.pan.x += d.x;
                self.state.pan.y += d.y;
            }

            let z = self.state.zoom;
            let sheet_size = EguiVec2::new(cw_f * z, ch_f * z);
            let sheet_min = Pos2::new(
                work_rect.center().x - sheet_size.x * 0.5 + self.state.pan.x,
                work_rect.center().y - sheet_size.y * 0.5 + self.state.pan.y,
            );
            let sheet_rect = Rect::from_min_size(sheet_min, sheet_size);

            let to_screen =
                |p: Vec2| Pos2::new(sheet_min.x + p.x * z, sheet_min.y + p.y * z);
            let to_canvas = |p: Pos2| Vec2::new((p.x - sheet_min.x) / z, (p.y - sheet_min.y) / z);

            let painter = ui.painter_at(work_rect);

            // Drop shadow + white label paper
            painter.rect_filled(
                sheet_rect.translate(EguiVec2::new(0.0, 4.0)),
                CornerRadius::same(4),
                Color32::from_rgba_unmultiplied(0, 0, 0, 100),
            );
            painter.rect_filled(sheet_rect, CornerRadius::same(2), Color32::WHITE);

            // Render exact `label-core` RGBA canvas output inside sheet
            if let Some((_, ref tex)) = self.tonal_texture {
                painter.image(
                    tex.id(),
                    sheet_rect,
                    Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                    Color32::WHITE,
                );
            }

            // Optional 1mm (8 px) grid
            if self.show_grid {
                let grid_stroke = Stroke::new(1.0, Color32::from_rgba_unmultiplied(15, 23, 42, 22));
                let mut gx = 8.0f32;
                while gx < cw_f {
                    painter.line_segment(
                        [
                            to_screen(Vec2::new(gx, 0.0)),
                            to_screen(Vec2::new(gx, ch_f)),
                        ],
                        grid_stroke,
                    );
                    gx += 8.0;
                }
                let mut gy = 8.0f32;
                while gy < ch_f {
                    painter.line_segment(
                        [
                            to_screen(Vec2::new(0.0, gy)),
                            to_screen(Vec2::new(cw_f, gy)),
                        ],
                        grid_stroke,
                    );
                    gy += 8.0;
                }
            }

            // B1 384px print window guide on 400x240 landscape labels
            if self.show_b1_guide && cw == 400 && ch == 240 {
                let b1_rect = Rect::from_min_max(
                    to_screen(Vec2::new(8.0, 0.0)),
                    to_screen(Vec2::new(392.0, 240.0)),
                );
                painter.rect_stroke(
                    b1_rect,
                    CornerRadius::ZERO,
                    Stroke::new(1.0, Color32::from_rgba_unmultiplied(14, 165, 233, 120)),
                    StrokeKind::Inside,
                );
            }

            // Sheet outer border
            painter.rect_stroke(
                sheet_rect,
                CornerRadius::same(2),
                Stroke::new(1.5, Color32::from_rgb(71, 85, 105)),
                StrokeKind::Outside,
            );

            // Canvas pointer hit testing (only when not panning with middle button / space)
            let primary_interaction = !space_held
                && !ui.input(|i| i.pointer.button_down(egui::PointerButton::Middle))
                && !self.show_icons_modal
                && !self.show_frames_modal
                && !self.show_starters_modal
                && !self.show_new_modal
                && !self.show_rename_modal
                && !self.show_delete_confirm
                && !self.show_preview_lightbox;

            if primary_interaction {
                let shift_held = ui.input(|i| i.modifiers.shift);
                if let Some(p) = work_resp.interact_pointer_pos() {
                    let cp = to_canvas(p);
                    let pressed = work_resp.drag_started_by(egui::PointerButton::Primary)
                        || work_resp.clicked_by(egui::PointerButton::Primary);
                    let down = work_resp.dragged_by(egui::PointerButton::Primary);
                    let double_clicked = work_resp.double_clicked();
                    self.state
                        .handle_canvas_pointer(cp, pressed, down, double_clicked, shift_held);
                } else if let Some(hover_p) = work_resp.hover_pos() {
                    self.state.cursor_canvas = Some(to_canvas(hover_p));
                }

                if !ui.input(|i| i.pointer.button_down(egui::PointerButton::Primary)) {
                    self.state.finish_drag();
                }
            }

            // Draw selection overlays & handles
            let selected_set = self.state.selected_ids.clone();
            for node in &self.state.nodes {
                let nid = node_id(node);
                if !selected_set.iter().any(|s| s == nid) {
                    continue;
                }
                let locked = is_node_locked(node);
                let accent = if locked {
                    Color32::from_rgb(245, 158, 11)
                } else {
                    Color32::from_rgb(56, 189, 248)
                };
                let corners: Vec<Pos2> = node_corners_canvas(node)
                    .into_iter()
                    .map(to_screen)
                    .collect();
                painter.add(PathShape::closed_line(corners.clone(), Stroke::new(1.5, accent)));

                // Corner dots
                for c in &corners {
                    painter.circle_filled(*c, 3.0, accent);
                }

                // Handles for primary unlocked node
                if self.state.primary_selected_id() == Some(nid) && !locked {
                    let rh = to_screen(node_resize_handle_canvas(node));
                    painter.rect_filled(
                        Rect::from_center_size(rh, EguiVec2::splat(10.0)),
                        CornerRadius::same(2),
                        Color32::from_rgb(56, 189, 248),
                    );
                    let stem_base = to_screen(node_rotate_stem_base_canvas(node));
                    let roth = to_screen(node_rotate_handle_canvas(node));
                    painter.line_segment(
                        [stem_base, roth],
                        Stroke::new(1.5, Color32::from_rgb(245, 158, 11)),
                    );
                    painter.circle_filled(roth, 6.0, Color32::from_rgb(245, 158, 11));
                }
            }

            // Inline Text Editor overlay (double-click on unlocked Text node)
            if let Some(edit_id) = self.state.inline_edit_node_id.clone() {
                if let Some(CanvasNode::Text {
                    x,
                    y,
                    width,
                    height,
                    text,
                    font_size,
                    ..
                }) = self
                    .state
                    .nodes
                    .iter()
                    .find(|n| node_id(n) == edit_id)
                    .cloned()
                {
                    let est_h = estimate_text_height(&text, width, font_size, height);
                    let tl = to_screen(local_to_canvas(
                        &CanvasNode::Text {
                            id: edit_id.clone(),
                            x,
                            y,
                            width,
                            rotation: 0.0,
                            text: text.clone(),
                            font_size,
                            font_style: "normal".into(),
                            font_family: "Inter".into(),
                            align: "left".into(),
                            fill: "#000000".into(),
                            height,
                            height_mode: None,
                            vertical_align: None,
                            extra: Default::default(),
                        },
                        0.0,
                        0.0,
                    ));
                    let area_rect = Rect::from_min_size(
                        tl,
                        EguiVec2::new((width as f32 * z).max(80.0), (est_h as f32 * z).max(32.0)),
                    );
                    let mut draft_text = text;
                    ui.scope_builder(egui::UiBuilder::new().max_rect(area_rect), |ui| {
                        let resp = ui.add(
                            egui::TextEdit::multiline(&mut draft_text)
                                .font(FontId::proportional((font_size as f32 * z).clamp(11.0, 42.0)))
                                .desired_width(area_rect.width()),
                        );
                        if !resp.has_focus() {
                            resp.request_focus();
                        }
                        if resp.changed() {
                            self.state.set_inline_text(&edit_id, draft_text.clone());
                        }
                    });
                }
            }
        });
    }

    fn draw_modals(&mut self, ctx: &egui::Context) {
        self.draw_icons_modal(ctx);
        self.draw_frames_modal(ctx);
        self.draw_starters_modal(ctx);
        self.draw_new_template_modal(ctx);
        self.draw_rename_template_modal(ctx);
        self.draw_delete_confirm_modal(ctx);
        self.draw_preview_lightbox(ctx);
    }

    fn ensure_icon_texture(&mut self, ctx: &egui::Context, id: &str, svg: &str) -> Option<TextureHandle> {
        if let Some(tex) = self.icon_textures.get(id) {
            return Some(tex.clone());
        }
        let (rgba, w, h) = render_svg_thumbnail(svg, 48)?;
        let img = ColorImage::from_rgba_unmultiplied([w as usize, h as usize], &rgba);
        let tex = ctx.load_texture(format!("icon_thumb_{id}"), img, TextureOptions::LINEAR);
        self.icon_textures.insert(id.to_string(), tex.clone());
        Some(tex)
    }

    fn draw_icons_modal(&mut self, ctx: &egui::Context) {
        if !self.show_icons_modal {
            return;
        }
        let mut open = self.show_icons_modal;
        let mut insert_id: Option<String> = None;

        egui::Window::new("Biblioteca de Ícones Curados (pt-BR)")
            .open(&mut open)
            .default_size([620.0, 460.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.label("Buscar:");
                    ui.add(
                        egui::TextEdit::singleline(&mut self.icon_query)
                            .hint_text("Ex.: café, atenção, frágil, seta, caixa...")
                            .desired_width(240.0),
                    );
                    if ui.button("Limpar").clicked() {
                        self.icon_query.clear();
                        self.icon_category = None;
                    }
                    ui.small(format!("Catálogo: {} ícones", curated_icons().len()));
                });

                ui.horizontal_wrapped(|ui| {
                    if ui
                        .selectable_label(self.icon_category.is_none(), "Todas")
                        .clicked()
                    {
                        self.icon_category = None;
                    }
                    for (cat, count) in icon_categories() {
                        let active = self.icon_category.as_deref() == Some(cat);
                        if ui
                            .selectable_label(active, format!("{cat} ({count})"))
                            .clicked()
                        {
                            self.icon_category = Some(cat.to_string());
                        }
                    }
                });
                ui.separator();

                let results =
                    search_curated(&self.icon_query, self.icon_category.as_deref());
                ui.small(format!("{} resultado(s)", results.len()));

                egui::ScrollArea::vertical().max_height(320.0).show(ui, |ui| {
                    egui::Grid::new("curated_icons_grid")
                        .num_columns(5)
                        .spacing([8.0, 8.0])
                        .show(ui, |ui| {
                            for (idx, icon) in results.iter().take(100).enumerate() {
                                let tex = self.ensure_icon_texture(ctx, &icon.id, &icon.svg);
                                ui.vertical(|ui| {
                                    ui.set_width(104.0);
                                    let resp = if let Some(tex) = tex {
                                        ui.add(
                                            egui::Button::image(egui::load::SizedTexture::new(
                                                tex.id(),
                                                EguiVec2::splat(48.0),
                                            ))
                                            .corner_radius(CornerRadius::same(6)),
                                        )
                                    } else {
                                        ui.button(&icon.name)
                                    };
                                    if resp.on_hover_text(&icon.category).clicked() {
                                        insert_id = Some(icon.id.clone());
                                    }
                                    ui.small(&icon.name);
                                });
                                if idx % 5 == 4 {
                                    ui.end_row();
                                }
                            }
                        });
                });
            });

        self.show_icons_modal = open;
        if let Some(id) = insert_id {
            match self.state.insert_curated_icon(&id) {
                Ok(_) => self.show_icons_modal = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn draw_frames_modal(&mut self, ctx: &egui::Context) {
        if !self.show_frames_modal {
            return;
        }
        let mut open = self.show_frames_modal;
        let mut insert_frame_id: Option<String> = None;

        egui::Window::new("Molduras Térmicas")
            .open(&mut open)
            .default_size([460.0, 360.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .show(ctx, |ui| {
                let all_frames = frames();
                let (cw, ch) = self.state.canvas_dims();
                ui.small(format!("Compatível com canvas atual: {cw}×{ch} px"));
                ui.separator();

                let mut cats: Vec<&str> = Vec::new();
                for f in all_frames {
                    if !cats.contains(&f.category.as_str()) {
                        cats.push(&f.category);
                    }
                }
                ui.horizontal_wrapped(|ui| {
                    if ui
                        .selectable_label(self.frame_category.is_none(), "Todas")
                        .clicked()
                    {
                        self.frame_category = None;
                    }
                    for cat in cats {
                        if ui
                            .selectable_label(self.frame_category.as_deref() == Some(cat), cat)
                            .clicked()
                        {
                            self.frame_category = Some(cat.to_string());
                        }
                    }
                });
                ui.separator();

                egui::ScrollArea::vertical().max_height(240.0).show(ui, |ui| {
                    for f in all_frames {
                        if let Some(ref cat) = self.frame_category {
                            if &f.category != cat {
                                continue;
                            }
                        }
                        let supported = f.nodes.contains_key(&format!("{cw}x{ch}"));
                        ui.horizontal(|ui| {
                            ui.vertical(|ui| {
                                ui.strong(&f.name);
                                ui.small(&f.description);
                            });
                            ui.with_layout(
                                egui::Layout::right_to_left(egui::Align::Center),
                                |ui| {
                                    if ui
                                        .add_enabled(supported, egui::Button::new("Inserir"))
                                        .clicked()
                                    {
                                        insert_frame_id = Some(f.id.clone());
                                    }
                                },
                            );
                        });
                        ui.separator();
                    }
                });
            });

        self.show_frames_modal = open;
        if let Some(id) = insert_frame_id {
            match self.state.insert_frame(&id) {
                Ok(_) => self.show_frames_modal = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn draw_starters_modal(&mut self, ctx: &egui::Context) {
        if !self.show_starters_modal {
            return;
        }
        let mut open = self.show_starters_modal;
        let mut load_starter_id: Option<String> = None;

        egui::Window::new(i18n::READY_TEMPLATES_BTN)
            .open(&mut open)
            .default_size([560.0, 420.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.label("Filtrar:");
                    ui.text_edit_singleline(&mut self.starter_query);
                });
                ui.separator();

                let q = label_assets::icons::fold(&self.starter_query);
                egui::ScrollArea::vertical().max_height(330.0).show(ui, |ui| {
                    for s in starter_templates() {
                        if !q.is_empty()
                            && !label_assets::icons::fold(&s.name).contains(&q)
                            && !label_assets::icons::fold(&s.category).contains(&q)
                            && !label_assets::icons::fold(&s.description).contains(&q)
                        {
                            continue;
                        }
                        let is_canvas = s
                            .to_template()
                            .map(|t| t.mode == LabelMode::Canvas)
                            .unwrap_or(false);
                        ui.horizontal(|ui| {
                            ui.vertical(|ui| {
                                ui.strong(format!("{} ({})", s.name, s.category));
                                ui.small(&s.description);
                            });
                            ui.with_layout(
                                egui::Layout::right_to_left(egui::Align::Center),
                                |ui| {
                                    let btn_lbl = if is_canvas {
                                        "Usar modelo"
                                    } else {
                                        "HTML (Marco 2)"
                                    };
                                    if ui
                                        .add_enabled(is_canvas, egui::Button::new(btn_lbl))
                                        .clicked()
                                    {
                                        load_starter_id = Some(s.id.clone());
                                    }
                                },
                            );
                        });
                        ui.separator();
                    }
                });
            });

        self.show_starters_modal = open;
        if let Some(id) = load_starter_id {
            match self.state.create_from_starter(&id) {
                Ok(_) => self.show_starters_modal = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn draw_new_template_modal(&mut self, ctx: &egui::Context) {
        if !self.show_new_modal {
            return;
        }
        let mut open = self.show_new_modal;
        let mut create = false;
        egui::Window::new("Novo Modelo em Branco")
            .open(&mut open)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.label("Nome do modelo:");
                let resp = ui.text_edit_singleline(&mut self.new_template_name);
                if resp.lost_focus() && ui.input(|i| i.key_pressed(Key::Enter)) {
                    create = true;
                }
                ui.horizontal(|ui| {
                    if ui.button("Criar").clicked() {
                        create = true;
                    }
                    if ui.button("Cancelar").clicked() {
                        self.show_new_modal = false;
                    }
                });
            });
        self.show_new_modal = open;
        if create {
            match self.state.create_blank_template(&self.new_template_name) {
                Ok(_) => self.show_new_modal = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn draw_rename_template_modal(&mut self, ctx: &egui::Context) {
        if !self.show_rename_modal {
            return;
        }
        let mut open = self.show_rename_modal;
        let mut apply = false;
        egui::Window::new("Renomear Modelo")
            .open(&mut open)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.label("Novo nome:");
                let resp = ui.text_edit_singleline(&mut self.rename_template_name);
                if resp.lost_focus() && ui.input(|i| i.key_pressed(Key::Enter)) {
                    apply = true;
                }
                ui.horizontal(|ui| {
                    if ui.button("Salvar Nome").clicked() {
                        apply = true;
                    }
                    if ui.button("Cancelar").clicked() {
                        self.show_rename_modal = false;
                    }
                });
            });
        self.show_rename_modal = open;
        if apply {
            match self.state.rename_active_template(&self.rename_template_name) {
                Ok(_) => self.show_rename_modal = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn draw_delete_confirm_modal(&mut self, ctx: &egui::Context) {
        if !self.show_delete_confirm {
            return;
        }
        let mut open = self.show_delete_confirm;
        let mut confirm = false;
        egui::Window::new("Excluir Modelo")
            .open(&mut open)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.label(format!(
                    "Deseja excluir permanentemente \"{}\"?",
                    self.state.active_template_name
                ));
                ui.horizontal(|ui| {
                    if ui.button("Confirmar Exclusão").clicked() {
                        confirm = true;
                    }
                    if ui.button("Cancelar").clicked() {
                        self.show_delete_confirm = false;
                    }
                });
            });
        self.show_delete_confirm = open;
        if confirm {
            match self.state.delete_active_template() {
                Ok(_) => self.show_delete_confirm = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn draw_preview_lightbox(&mut self, ctx: &egui::Context) {
        if !self.show_preview_lightbox {
            return;
        }
        let mut open = self.show_preview_lightbox;
        egui::Window::new("Prévia Ampliada")
            .open(&mut open)
            .default_size([560.0, 380.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .show(ctx, |ui| {
                let tex_info = match self.state.preview_mode {
                    PreviewMode::B1 => self.b1_texture.as_ref().map(|(_, t)| (t.id(), t.size_vec2())),
                    PreviewMode::Tonal => self
                        .tonal_texture
                        .as_ref()
                        .map(|(_, t)| (t.id(), t.size_vec2())),
                };
                if let Some((tex_id, raw_sz)) = tex_info {
                    let max_w = ui.available_width().max(240.0);
                    let scale = (max_w / raw_sz.x.max(1.0)).min(320.0 / raw_sz.y.max(1.0));
                    ui.image(egui::load::SizedTexture::new(tex_id, raw_sz * scale));
                }
            });
        self.show_preview_lightbox = open;
    }

    fn tick_qa_screenshot(&mut self, ctx: &egui::Context) {
        let Some(ref qa) = self.qa else {
            return;
        };
        if self.qa_screenshot_done.load(Ordering::SeqCst) {
            ctx.send_viewport_cmd(egui::ViewportCommand::Close);
            return;
        }
        self.qa_frames_seen = self.qa_frames_seen.saturating_add(1);
        if self.qa_frames_seen < 6 {
            ctx.request_repaint();
            return;
        }
        if !self.qa_screenshot_requested {
            self.qa_screenshot_requested = true;
            let out_path = qa.screenshot_path.clone();
            let done_flag = Arc::clone(&self.qa_screenshot_done);
            let ctx_clone = ctx.clone();
            ctx.request_screenshot(move |img| {
                let _ = save_color_image_png(&img, &out_path);
                done_flag.store(true, Ordering::SeqCst);
                ctx_clone.send_viewport_cmd(egui::ViewportCommand::Close);
                ctx_clone.request_repaint();
            });
            ctx.request_repaint();
        }
    }
    /// Renders the full studio interface inside `ui` (shared by `eframe::App` and headless smoke tests).
    pub fn render_ui(&mut self, ui: &mut egui::Ui) {
        let ctx = ui.ctx().clone();
        ctx.set_visuals(egui::Visuals::dark());

        self.sync_textures(&ctx);
        self.handle_shortcuts(&ctx);
        self.handle_dropped_files(&ctx);

        self.draw_top_bar(ui);
        self.draw_status_bar(ui);
        self.draw_tool_sidebar(ui);
        self.draw_right_sidebar(ui);
        self.draw_canvas_workspace(ui);
        self.draw_modals(&ctx);
        self.tick_qa_screenshot(&ctx);
    }
}

impl eframe::App for LabelStudioApp {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        self.render_ui(ui);
    }
}

fn save_color_image_png(img: &ColorImage, path: &PathBuf) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let w = img.width() as u32;
    let h = img.height() as u32;
    let mut raw = Vec::with_capacity((w * h * 4) as usize);
    for c in &img.pixels {
        raw.extend_from_slice(&c.to_array());
    }
    let rgba = image::RgbaImage::from_raw(w, h, raw)
        .ok_or_else(|| "Buffer de screenshot inválido.".to_string())?;
    rgba.save(path).map_err(|e| e.to_string())
}
