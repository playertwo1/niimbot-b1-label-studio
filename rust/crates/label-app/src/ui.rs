//! eframe/egui desktop UI for NIIMBOT B1 Label Studio (Marco 2).

use eframe::egui;
use eframe::egui::epaint::PathShape;
use eframe::egui::{
    Color32, ColorImage, CornerRadius, FontId, Key, Pos2, Rect, Sense, Stroke, StrokeKind,
    TextureHandle, TextureOptions, Vec2 as EguiVec2,
};
use label_assets::fonts::curated_fonts;
use label_assets::frames::frames;
use label_assets::starters::starter_templates;
use label_core::geometry::{DitherAlgorithm, LABEL_PROFILES};
use label_core::model::{
    LabelDisplayOrientation, LabelMode, MaterialTestStatus, RestoreMode, RestorePreview,
    TemplateVersion, VersionReason,
};
use label_core::qr::QrEcLevel;
use label_core::{format_text_fit_preview, CanvasNode, TextFitResult, MAX_COORD_ABS};
use label_html::{
    HtmlWarningSeverity, PARTIAL_CSS_FEATURES, SUPPORTED_CSS_FEATURES, UNSUPPORTED_CSS_FEATURES,
};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use crate::geometry::{
    estimate_text_height, is_node_locked, is_node_visible, local_to_canvas, node_corners_canvas,
    node_display_label, node_id, node_resize_handle_canvas, node_rotate_handle_canvas,
    node_rotate_stem_base_canvas, Vec2,
};
use crate::html_highlight::build_html_layout_job;
use crate::i18n;
use crate::modals_r7::{
    DatesModalState, MaterialModalState, QrWizardModalState, QuickLabelModalState,
    QuickLabelStep, SequenceModalState,
};
use crate::modals_r7_m2::{
    AboutModalState, BasketModalState, ComposeModalState, IconPrepareModalState,
    PersonalIconsUiState, RelaySettingsModalState,
};
use crate::preview::{
    b1_bitmap_to_rgba, encode_image_bytes_to_data_uri, render_svg_thumbnail, PreviewMode,
};
use crate::print::{
    ActivePrintTask, DiscoverTask, PrintPaperKind, PrintReviewSession, PrintReviewState,
    PrinterCandidate, PrinterTransportKind,
};
use crate::qr_wizard::{QrPayloadMode, QrWifiAuth};
use crate::quick_label::{prepare_all_quick_label_options, QuickLabelFields};
use crate::relay_host::{describe_review_job, RelayRuntime};
use crate::state::{StudioState, Tool, DEFAULT_HTML_TEMPLATE};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
enum TemplatesModalTab {
    #[default]
    Gallery,
    Saved,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
enum VariablesTab {
    #[default]
    Table,
    Csv,
}

/// Optional headless/windowed QA automation parameters passed from CLI flags.
#[derive(Debug, Clone)]
pub struct QaOptions {
    pub screenshot_path: PathBuf,
    pub preview_mode: PreviewMode,
    pub open_icons_modal: bool,
    pub icon_query: String,
    pub select_first_node: bool,
    pub open_gallery_modal: bool,
    pub open_versions_modal: bool,
    pub setup_html_demo: bool,
    pub open_print_dialog: bool,
    pub open_print_batch_dialog: bool,
    pub open_print_progress_qa: bool,
    pub open_backup_modal: bool,
    pub open_qr_wizard: bool,
    pub open_sequence_modal: bool,
    pub open_dates_modal: bool,
    pub open_quick_label_modal: bool,
    pub open_materials_modal: bool,
    pub open_compose_modal: bool,
    pub open_icon_prepare_modal: bool,
    pub open_basket_modal: bool,
    pub open_relay_settings_modal: bool,
    pub open_about_modal: bool,
}

pub struct LabelStudioApp {
    pub state: StudioState,
    tonal_texture: Option<(u64, TextureHandle)>,
    b1_texture: Option<(u64, TextureHandle)>,
    icon_textures: HashMap<String, TextureHandle>,
    starter_textures: HashMap<String, TextureHandle>,
    version_preview_texture: Option<(String, TextureHandle)>,
    pub(crate) print_preview_texture: Option<(usize, TextureHandle)>,

    pub(crate) show_icons_modal: bool,
    pub(crate) icon_query: String,
    pub(crate) icon_category: Option<String>,

    show_frames_modal: bool,
    frame_category: Option<String>,

    show_starters_modal: bool,
    templates_tab: TemplatesModalTab,
    starter_query: String,
    starter_category: Option<String>,
    saved_query: String,

    show_versions_modal: bool,
    selected_version_id: Option<String>,

    show_css_profile_modal: bool,

    show_new_modal: bool,
    new_template_name: String,
    new_template_mode: LabelMode,
    new_template_profile: String,

    show_rename_modal: bool,
    rename_template_name: String,

    delete_confirm_target: Option<(String, String)>,
    show_preview_lightbox: bool,

    pub(crate) print_session: Option<PrintReviewSession>,
    pub(crate) active_print_task: Option<ActivePrintTask>,
    pub(crate) active_discover_task: Option<DiscoverTask>,
    tokio_runtime: Option<tokio::runtime::Runtime>,

    show_backup_modal: bool,
    backup_include_history: bool,
    backup_include_relay: bool,
    backup_import_json: Option<String>,
    backup_import_preview: Option<RestorePreview>,
    backup_restore_mode: RestoreMode,
    backup_restore_history: bool,
    backup_restore_relay: bool,
    backup_last_outcome: Option<String>,

    var_tab: VariablesTab,
    pub(crate) csv_editor_buf: String,
    csv_editor_synced_rev: u64,
    new_var_name: String,
    new_var_default: String,

    pub(crate) seq_modal: SequenceModalState,
    pub(crate) dates_modal: DatesModalState,
    pub(crate) qr_modal: QrWizardModalState,
    pub(crate) quick_modal: QuickLabelModalState,
    pub(crate) material_modal: MaterialModalState,
    pub(crate) show_label_settings_modal: bool,
    pub(crate) compose_modal: ComposeModalState,
    pub(crate) icon_prepare_modal: IconPrepareModalState,
    pub(crate) personal_icons_ui: PersonalIconsUiState,
    pub(crate) basket_modal: BasketModalState,
    pub(crate) relay_modal: RelaySettingsModalState,
    pub(crate) about_modal: AboutModalState,
    pub(crate) relay_runtime: RelayRuntime,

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
        let initial_csv = state.export_csv_text();
        let mut app = Self {
            state,
            tonal_texture: None,
            b1_texture: None,
            icon_textures: HashMap::new(),
            starter_textures: HashMap::new(),
            version_preview_texture: None,
            print_preview_texture: None,
            show_icons_modal: false,
            icon_query: String::new(),
            icon_category: None,
            show_frames_modal: false,
            frame_category: None,
            show_starters_modal: false,
            templates_tab: TemplatesModalTab::Gallery,
            starter_query: String::new(),
            starter_category: None,
            saved_query: String::new(),
            show_versions_modal: false,
            selected_version_id: None,
            show_css_profile_modal: false,
            show_new_modal: false,
            new_template_name: "Nova Etiqueta".to_string(),
            new_template_mode: LabelMode::Canvas,
            new_template_profile: "simple-50x30".to_string(),
            show_rename_modal: false,
            rename_template_name: String::new(),
            delete_confirm_target: None,
            show_preview_lightbox: false,
            print_session: None,
            active_print_task: None,
            active_discover_task: None,
            tokio_runtime: None,
            show_backup_modal: false,
            backup_include_history: true,
            backup_include_relay: false,
            backup_import_json: None,
            backup_import_preview: None,
            backup_restore_mode: RestoreMode::AddCopies,
            backup_restore_history: false,
            backup_restore_relay: false,
            backup_last_outcome: None,
            var_tab: VariablesTab::Table,
            csv_editor_buf: initial_csv,
            csv_editor_synced_rev: 0,
            new_var_name: String::new(),
            new_var_default: String::new(),
            seq_modal: SequenceModalState::default(),
            dates_modal: DatesModalState::default(),
            qr_modal: QrWizardModalState::default(),
            quick_modal: QuickLabelModalState::default(),
            material_modal: MaterialModalState::default(),
            show_label_settings_modal: false,
            compose_modal: ComposeModalState::default(),
            icon_prepare_modal: IconPrepareModalState::default(),
            personal_icons_ui: PersonalIconsUiState::default(),
            basket_modal: BasketModalState::default(),
            relay_modal: RelaySettingsModalState::default(),
            about_modal: AboutModalState::default(),
            relay_runtime: RelayRuntime::new(),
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
            app.show_starters_modal = q.open_gallery_modal;
            if q.setup_html_demo
                && app
                    .state
                    .create_blank_template_with_options(
                        "Etiqueta HTML + Tabela",
                        LabelMode::Html,
                        "simple-50x30",
                    )
                    .is_ok()
            {
                    let demo_html = concat!(
                        "<style>\n",
                        "  * { box-sizing: border-box; margin: 0; padding: 0; }\n",
                        "  body { width: 400px; height: 240px; background: #fff; color: #000;\n",
                        "         font-family: Inter, Arial, sans-serif; padding: 12px 16px; }\n",
                        "  .hdr { background: #000; color: #fff; padding: 5px 10px;\n",
                        "         font-size: 16px; font-weight: 700; display: flex; justify-content: space-between; }\n",
                        "  .box { border: 2px solid #000; padding: 8px 10px; margin-top: 8px; }\n",
                        "  .big { font-size: 24px; font-weight: 700; }\n",
                        "  table { width: 100%; margin-top: 6px; font-size: 14px; }\n",
                        "</style>\n",
                        "<div class=\"hdr\"><span>{{produto}}</span><span>{{codigo}}</span></div>\n",
                        "<div class=\"box\">\n",
                        "  <div class=\"big\">{{lote}}</div>\n",
                        "  <table><tr><td>Validade:</td><td>{{validade}}</td></tr></table>\n",
                        "</div>"
                    );
                    app.state.set_html_content(demo_html.to_string());
                    let _ = app.state.import_csv_text(
                        "produto,codigo,lote,validade\nCafé Especial,SKU-042,L2026-11,12/2027\nChá Verde,SKU-099,L2026-12,03/2028",
                    );
                    app.csv_editor_buf = app.state.export_csv_text();
            }
            if q.open_versions_modal {
                let _ = app.state.save_active_template();
                app.state.add_text(Some("FRÁGIL · LOTE 02"));
                app.state.nudge_selected(0.0, 82.0);
                let _ = app.state.save_active_template();
                app.state.add_rect();
                app.state.nudge_selected(0.0, -76.0);
                let _ = app.state.save_active_template();
                app.show_versions_modal = true;
                app.selected_version_id = app
                    .state
                    .versions_cache
                    .get(1)
                    .or_else(|| app.state.versions_cache.first())
                    .map(|v| v.id.clone());
            }
            if q.select_first_node {
                if let Some(first_id) = app.state.nodes.first().map(|n| node_id(n).to_string()) {
                    app.state.select_only(&first_id);
                }
            }
            if q.open_print_batch_dialog || q.open_print_progress_qa {
                if app
                    .state
                    .create_blank_template_with_options(
                        "Lote CSV (Prévia)",
                        LabelMode::Html,
                        "simple-50x30",
                    )
                    .is_ok()
                {
                    let _ = app.state.import_csv_text(
                        "titulo,subtitulo,lote\nCafé Especial,Torra Média · 250g,L-001\nChá Verde Orgânico,Folhas Nobres · 100g,L-002\nCacau 70%,Origem Bahia · 180g,L-003",
                    );
                    if let Ok(mut session) = PrintReviewSession::prepare_from_state(&mut app.state) {
                        if q.open_print_progress_qa {
                            session.set_candidates(vec![PrinterCandidate {
                                kind: PrinterTransportKind::Ble,
                                id: "AA:BB:CC:DD:EE:FF".to_string(),
                                label: "NIIMBOT B1 (BLE)".to_string(),
                            }]);
                            session.transport_kind = PrinterTransportKind::Ble;
                            session.status = PrintReviewState::Printing { current: 2, total: 3 };
                        }
                        app.print_session = Some(session);
                    }
                }
            } else if q.open_print_dialog {
                if let Ok(session) = PrintReviewSession::prepare_from_state(&mut app.state) {
                    app.print_session = Some(session);
                }
            }
            if q.open_backup_modal {
                app.show_backup_modal = true;
                if let Ok(exported) = app.state.export_backup_json(true, false) {
                    if let Ok(prev) = app.state.preview_backup_json(&exported) {
                        app.backup_import_json = Some(exported);
                        app.backup_import_preview = Some(prev);
                    }
                }
            }
            if q.open_qr_wizard {
                app.open_qr_wizard_modal(None);
                app.qr_modal.wizard.mode = QrPayloadMode::Wifi;
                app.qr_modal.wizard.wifi_ssid = "Oficina_B1".to_string();
                app.qr_modal.wizard.wifi_auth = QrWifiAuth::Wpa;
                app.qr_modal.wizard.wifi_password = "SenhaDemo123".to_string();
                app.qr_modal.wizard.target_size_dots = 120;
            }
            if q.open_sequence_modal {
                app.open_sequence_modal();
            }
            if q.open_dates_modal {
                app.open_dates_modal();
                app.dates_modal.base_date_input = "28/02/2028".to_string();
                app.dates_modal.expiry_days = 1;
                app.dates_modal.include_review = true;
                app.dates_modal.review_days = 180;
            }
            if q.open_quick_label_modal {
                app.open_quick_label_modal();
                app.quick_modal.fields = QuickLabelFields {
                    title: "CARREGADOR".to_string(),
                    complement: "USB-C · 65 W".to_string(),
                    icon: None,
                };
                if let Ok(options) =
                    prepare_all_quick_label_options(&mut app.state.preview_engine, &app.quick_modal.fields)
                {
                    app.quick_modal.options = options;
                    app.quick_modal.step = QuickLabelStep::Options;
                }
            }
            if q.open_materials_modal {
                app.open_material_modal();
            }
            if q.open_compose_modal {
                app.open_compose_modal();
                app.compose_modal.description =
                    "Etiqueta para cabo USB-C com ícone de raio e aviso 65 W".to_string();
                app.compose_modal.json = serde_json::json!({
                    "version": 1,
                    "canvas": { "width": 400, "height": 240 },
                    "objects": [
                        { "type": "icon", "description": "Raio de alta potência", "x": 20, "y": 40, "width": 64, "height": 64 },
                        { "type": "text", "x": 100, "y": 44, "width": 280, "height": 44, "text": "CABO USB-C 65 W", "fontSize": 24, "fontStyle": "bold", "align": "left" }
                    ]
                })
                .to_string();
            }
            if q.open_icon_prepare_modal {
                if let Some(first_icon) = label_assets::icons::curated_icons().first() {
                    if let Ok(nid) = app.state.insert_curated_icon(&first_icon.id) {
                        app.open_icon_prepare_modal(&nid);
                        app.icon_prepare_modal.thickening = 1;
                    }
                }
            }
            if q.open_basket_modal {
                if app.state.basket_items.is_empty() {
                    let _ = app.state.add_active_template_to_basket(2);
                }
                app.open_basket_modal();
            }
            if q.open_relay_settings_modal {
                app.open_relay_settings_modal();
                // Synthetic masked placeholder token solely to verify password masking in UI screenshot.
                app.relay_modal.token_input = "qa-masked-token-demo".to_string();
            }
            if q.open_about_modal {
                app.open_about_modal();
            }
            app.qa = Some(q);
        } else if app.state.relay_settings.enabled {
            let settings = app.state.relay_settings.clone();
            if let Ok(handle) = app.ensure_tokio_runtime().map(|rt| rt.handle().clone()) {
                let _ = app.relay_runtime.sync_with_settings(&handle, &settings);
            }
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

        if wants_kb || self.state.active_mode != LabelMode::Canvas {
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
                    .width(175.0)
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
                    self.new_template_mode = self.state.active_mode;
                    self.new_template_profile = self.state.active_profile_id.clone();
                    self.show_new_modal = true;
                }
                if ui.button("Etiqueta rápida").clicked() {
                    self.open_quick_label_modal();
                }
                if self.state.active_mode == LabelMode::Canvas
                    && ui.button("Compor").clicked()
                {
                    self.open_compose_modal();
                }
                if ui.button(i18n::READY_TEMPLATES_BTN).clicked() {
                    self.starter_query.clear();
                    self.templates_tab = TemplatesModalTab::Gallery;
                    self.show_starters_modal = true;
                }
                if ui.button(i18n::MY_TEMPLATES_BTN).clicked() {
                    self.saved_query.clear();
                    self.templates_tab = TemplatesModalTab::Saved;
                    self.show_starters_modal = true;
                }
                if ui
                    .add_enabled(
                        self.state.active_template_id.is_some(),
                        egui::Button::new(i18n::DUPLICATE_BTN),
                    )
                    .clicked()
                {
                    if let Err(err) = self.state.duplicate_active_template() {
                        self.state.error_message = Some(err);
                    }
                }
                if ui
                    .add_enabled(
                        self.state.active_template_id.is_some(),
                        egui::Button::new(i18n::RENAME_BTN),
                    )
                    .clicked()
                {
                    self.rename_template_name = self.state.active_template_name.clone();
                    self.show_rename_modal = true;
                }
                if ui
                    .add_enabled(
                        self.state.active_template_id.is_some(),
                        egui::Button::new(i18n::DELETE_BTN),
                    )
                    .clicked()
                {
                    if let Some(id) = self.state.active_template_id.clone() {
                        self.delete_confirm_target =
                            Some((id, self.state.active_template_name.clone()));
                    }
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

                let ver_label = format!(
                    "{} ({})",
                    i18n::VERSIONS_BTN,
                    self.state.versions_cache.len()
                );
                if ui
                    .add_enabled(
                        self.state.active_template_id.is_some(),
                        egui::Button::new(ver_label),
                    )
                    .clicked()
                {
                    self.state.refresh_versions_cache();
                    self.selected_version_id =
                        self.state.versions_cache.first().map(|v| v.id.clone());
                    self.version_preview_texture = None;
                    self.show_versions_modal = true;
                }
                if ui.button("Etiqueta...").clicked() {
                    self.show_label_settings_modal = true;
                }
                if ui.button("Materiais").clicked() {
                    self.open_material_modal();
                }
                if ui.button(i18n::BACKUP_BTN).clicked() {
                    self.backup_last_outcome = None;
                    self.show_backup_modal = true;
                }
                let relay_lbl = if self.relay_runtime.is_running() {
                    "Relay [ON]"
                } else {
                    "Relay"
                };
                if ui.button(relay_lbl).clicked() {
                    self.open_relay_settings_modal();
                }
                if ui.button("Sobre").clicked() {
                    self.open_about_modal();
                }
                if ui
                    .add_enabled(
                        self.state.active_template_id.is_some(),
                        egui::Button::new("+ Cesta"),
                    )
                    .clicked()
                {
                    if let Err(e) = self.state.add_active_template_to_basket(1) {
                        self.state.error_message = Some(e);
                    }
                }
                let basket_total: u64 = self
                    .state
                    .basket_items
                    .iter()
                    .map(|i| u64::from(i.quantity))
                    .sum();
                if ui
                    .button(format!("Cesta ({basket_total})"))
                    .clicked()
                {
                    self.open_basket_modal();
                }
                if ui
                    .add_enabled(
                        self.state.active_template_id.is_some(),
                        egui::Button::new(i18n::PRINT_BTN),
                    )
                    .clicked()
                {
                    match PrintReviewSession::prepare_from_state(&mut self.state) {
                        Ok(session) => {
                            self.print_preview_texture = None;
                            self.active_print_task = None;
                            self.active_discover_task = None;
                            self.print_session = Some(session);
                        }
                        Err(e) => self.state.error_message = Some(e),
                    }
                }

                ui.separator();

                // Mode switch: Canvas | HTML
                let is_canvas = self.state.active_mode == LabelMode::Canvas;
                if ui.selectable_label(is_canvas, "Canvas").clicked() {
                    self.state.set_active_mode(LabelMode::Canvas);
                }
                if ui.selectable_label(!is_canvas, "HTML").clicked() {
                    self.state.set_active_mode(LabelMode::Html);
                }

                if is_canvas {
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
                if is_canvas && ui.button(i18n::FIT_ZOOM).clicked() {
                    self.fit_zoom_requested = true;
                }
                if is_canvas {
                    ui.checkbox(&mut self.show_grid, "Grade 1mm");
                }
                ui.checkbox(&mut self.show_b1_guide, "Janela B1 (384px)");
            });
        });

        if self.state.has_restored_draft {
            egui::Panel::top("draft_restore_banner").show(ui, |ui| {
                ui.horizontal(|ui| {
                    ui.colored_label(
                        Color32::from_rgb(251, 191, 36),
                        "Rascunho automático restaurado (alterações locais ainda não salvas).",
                    );
                    if ui.small_button("Salvar versão").clicked() {
                        if let Err(err) = self.state.save_active_template() {
                            self.state.error_message = Some(err);
                        }
                    }
                    if ui.small_button("Descartar rascunho").clicked() {
                        if let Err(err) = self.state.revert_active_template() {
                            self.state.error_message = Some(err);
                        }
                    }
                });
            });
        }
    }

    fn draw_status_bar(&self, ui: &mut egui::Ui) {
        let (cw, ch) = self.state.canvas_dims();
        let mode_label = match self.state.active_mode {
            LabelMode::Canvas => "Canvas",
            LabelMode::Html => "HTML (label-html)",
        };
        egui::Panel::bottom("status_bar").show(ui, |ui| {
            ui.horizontal_wrapped(|ui| {
                ui.small(format!(
                    "Banco: {}  |  Modelos: {}  |  Modo: {mode_label}  |  Etiqueta: {cw}×{ch} px (8 px/mm)",
                    self.state.db_path_label,
                    self.state.templates.len()
                ));
                if self.state.active_mode == LabelMode::Canvas {
                    if let Some(cursor) = self.state.cursor_canvas {
                        ui.separator();
                        ui.small(format!("Cursor: {:.0}, {:.0} px", cursor.x, cursor.y));
                    }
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
        if self.state.active_mode == LabelMode::Html {
            egui::Panel::left("tool_sidebar")
                .resizable(false)
                .default_size(164.0)
                .show(ui, |ui| {
                    ui.add_space(4.0);
                    ui.heading("HTML / CSS");
                    ui.separator();

                    let warn_count = self.state.html_validation.warnings.len()
                        + self.state.html_blocked_urls.len();
                    if warn_count == 0 {
                        ui.colored_label(
                            Color32::from_rgb(52, 211, 153),
                            "Perfil CSS: OK (0 avisos)",
                        );
                    } else {
                        ui.colored_label(
                            Color32::from_rgb(251, 191, 36),
                            format!("{warn_count} aviso(s) de perfil"),
                        );
                    }
                    if ui
                        .add_sized([ui.available_width(), 26.0], egui::Button::new("Ver Perfil CSS"))
                        .clicked()
                    {
                        self.show_css_profile_modal = true;
                    }

                    ui.separator();
                    ui.strong("Modelos / Trechos");
                    if ui
                        .add_sized(
                            [ui.available_width(), 26.0],
                            egui::Button::new("Card Flex Padrão"),
                        )
                        .clicked()
                    {
                        self.state.set_html_content(DEFAULT_HTML_TEMPLATE.to_string());
                    }
                    if ui
                        .add_sized(
                            [ui.available_width(), 26.0],
                            egui::Button::new("+ Bloco Grid 2 Col"),
                        )
                        .clicked()
                    {
                        let mut next = self.state.active_html.clone();
                        next.push_str("\n<div style=\"display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:6px;border:1px solid #000;\">\n  <div>{{col_a}}</div>\n  <div>{{col_b}}</div>\n</div>");
                        self.state.set_html_content(next);
                    }
                    if ui
                        .add_sized(
                            [ui.available_width(), 26.0],
                            egui::Button::new("+ Inserir {{var}}"),
                        )
                        .clicked()
                    {
                        let mut next = self.state.active_html.clone();
                        next.push_str("\n<div>{{variavel}}</div>");
                        self.state.set_html_content(next);
                    }
                    ui.separator();
                    ui.small("Dica: prefira Flexbox ou CSS Grid em vez de <table>. Recursos externos e <script> são bloqueados offline.");
                });
            return;
        }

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
                        [ui.available_width(), 26.0],
                        egui::Button::new("Assistente QR..."),
                    )
                    .on_hover_text("Assistente guiado para URL, Wi-Fi, vCard/MECARD e Texto")
                    .clicked()
                {
                    self.open_qr_wizard_modal(None);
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
            .default_size(348.0)
            .min_size(300.0)
            .show(ui, |ui| {
                egui::ScrollArea::vertical().show(ui, |ui| {
                    self.draw_preview_panel(ui);
                    ui.separator();

                    let show_vars = self.state.active_mode == LabelMode::Html
                        || !self.state.variable_values.is_empty()
                        || !self.state.template_variables.is_empty()
                        || !self.state.print_rows.is_empty();
                    if show_vars {
                        self.draw_variables_panel(ui);
                        ui.separator();
                    }

                    if self.state.active_mode == LabelMode::Canvas {
                        if !self.state.selected_ids.is_empty() {
                            self.draw_align_panel(ui);
                            ui.separator();
                        }

                        self.draw_properties_panel(ui);
                        ui.separator();
                        self.draw_layers_panel(ui);
                    }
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
        let rev = self.state.preview.as_ref().map(|p| p.revision).unwrap_or(0);
        if self.csv_editor_synced_rev != rev {
            self.csv_editor_synced_rev = rev;
            self.csv_editor_buf = self.state.export_csv_text();
        }

        ui.horizontal(|ui| {
            ui.strong("Variáveis {{var}} & CSV");
            if ui
                .small_button("+ Sequência")
                .on_hover_text("Gerador de numeração sequencial")
                .clicked()
            {
                self.open_sequence_modal();
            }
            if ui
                .small_button("+ Datas")
                .on_hover_text("Assistente de datas (fabricação, validade, revisão)")
                .clicked()
            {
                self.open_dates_modal();
            }
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if ui
                    .selectable_label(self.var_tab == VariablesTab::Csv, "CSV")
                    .clicked()
                {
                    self.csv_editor_buf = self.state.export_csv_text();
                    self.var_tab = VariablesTab::Csv;
                }
                if ui
                    .selectable_label(self.var_tab == VariablesTab::Table, "Tabela")
                    .clicked()
                {
                    self.var_tab = VariablesTab::Table;
                }
            });
        });

        if !self.state.csv_warnings.is_empty() {
            for w in &self.state.csv_warnings {
                ui.colored_label(Color32::from_rgb(251, 191, 36), format!("Aviso CSV: {w}"));
            }
        }

        let row_count = self.state.print_rows.len();
        if row_count > 0 {
            let cur = self.state.active_row_index.min(row_count - 1);
            ui.horizontal(|ui| {
                if ui.add_enabled(cur > 0, egui::Button::new("<").small()).clicked() {
                    self.state.select_print_row(cur.saturating_sub(1));
                }
                ui.small(format!("Linha {}/{}", cur + 1, row_count));
                if ui
                    .add_enabled(cur + 1 < row_count, egui::Button::new(">").small())
                    .clicked()
                {
                    self.state.select_print_row(cur + 1);
                }
                if ui.small_button("+ Linha").clicked() {
                    self.state.add_print_row();
                }
                if ui.small_button("Dup").clicked() {
                    self.state.duplicate_active_print_row();
                }
                if ui
                    .add_enabled(row_count > 1, egui::Button::new("-").small())
                    .clicked()
                {
                    self.state.remove_print_row(cur);
                }
            });
        } else {
            ui.horizontal(|ui| {
                if ui.small_button("+ Adicionar linha de dados").clicked() {
                    self.state.add_print_row();
                }
            });
        }

        match self.var_tab {
            VariablesTab::Table => {
                let keys: Vec<String> = self
                    .state
                    .template_variables
                    .iter()
                    .map(|v| v.name.clone())
                    .collect();

                if keys.is_empty() {
                    ui.small("Use {{nome}} no HTML/texto ou importe um CSV.");
                } else {
                    let mut changed: Option<(String, String)> = None;
                    let mut remove_key: Option<String> = None;
                    egui::Grid::new("variables_kv_grid")
                        .num_columns(3)
                        .spacing([6.0, 4.0])
                        .show(ui, |ui| {
                            ui.small("Variável");
                            ui.small("Valor (prévia ao vivo)");
                            ui.small("");
                            ui.end_row();
                            for k in &keys {
                                let mut val = self
                                    .state
                                    .variable_values
                                    .get(k)
                                    .cloned()
                                    .unwrap_or_default();
                                ui.label(format!("{{{{{k}}}}}"));
                                if ui
                                    .add(egui::TextEdit::singleline(&mut val).desired_width(145.0))
                                    .changed()
                                {
                                    changed = Some((k.clone(), val));
                                }
                                if ui.small_button("x").on_hover_text("Remover variável").clicked() {
                                    remove_key = Some(k.clone());
                                }
                                ui.end_row();
                            }
                        });
                    if let Some((k, v)) = changed {
                        self.state.set_variable_value(&k, v);
                    }
                    if let Some(k) = remove_key {
                        self.state.remove_variable(&k);
                    }
                }

                ui.horizontal(|ui| {
                    ui.add(
                        egui::TextEdit::singleline(&mut self.new_var_name)
                            .hint_text("nova_var")
                            .desired_width(86.0),
                    );
                    ui.add(
                        egui::TextEdit::singleline(&mut self.new_var_default)
                            .hint_text("valor padrão")
                            .desired_width(110.0),
                    );
                    if ui.small_button("+ Var").clicked() {
                        match self
                            .state
                            .add_variable(&self.new_var_name, &self.new_var_default)
                        {
                            Ok(()) => {
                                self.new_var_name.clear();
                                self.new_var_default.clear();
                            }
                            Err(e) => self.state.error_message = Some(e),
                        }
                    }
                });

                if self.state.print_rows.len() > 1 && !keys.is_empty() {
                    ui.add_space(4.0);
                    ui.small("Linhas CSV (clique para visualizar na prévia):");
                    let mut select_row: Option<usize> = None;
                    egui::ScrollArea::horizontal()
                        .max_height(110.0)
                        .show(ui, |ui| {
                            egui::Grid::new("csv_rows_preview_grid")
                                .striped(true)
                                .spacing([8.0, 2.0])
                                .show(ui, |ui| {
                                    ui.small("#");
                                    for k in &keys {
                                        ui.strong(k);
                                    }
                                    ui.end_row();
                                    for (idx, row) in self.state.print_rows.iter().enumerate() {
                                        let active = idx == self.state.active_row_index;
                                        if ui
                                            .selectable_label(active, format!("{}", idx + 1))
                                            .clicked()
                                        {
                                            select_row = Some(idx);
                                        }
                                        for k in &keys {
                                            ui.small(
                                                row.get(k).map(String::as_str).unwrap_or(""),
                                            );
                                        }
                                        ui.end_row();
                                    }
                                });
                        });
                    if let Some(idx) = select_row {
                        self.state.select_print_row(idx);
                    }
                }
            }
            VariablesTab::Csv => {
                ui.small("Linha 1 = nomes das variáveis; linhas seguintes = dados:");
                ui.add(
                    egui::TextEdit::multiline(&mut self.csv_editor_buf)
                        .code_editor()
                        .desired_rows(5)
                        .desired_width(f32::INFINITY),
                );
                ui.horizontal_wrapped(|ui| {
                    if ui.small_button("Aplicar CSV").clicked() {
                        match self.state.import_csv_text(&self.csv_editor_buf) {
                            Ok(_) => self.csv_editor_buf = self.state.export_csv_text(),
                            Err(e) => self.state.error_message = Some(e),
                        }
                    }
                    if ui.small_button("Importar .csv...").clicked() {
                        if let Some(path) = rfd::FileDialog::new()
                            .set_title("Importar CSV de Variáveis")
                            .add_filter("CSV", &["csv", "txt"])
                            .pick_file()
                        {
                            match std::fs::read_to_string(&path) {
                                Ok(txt) => match self.state.import_csv_text(&txt) {
                                    Ok(_) => self.csv_editor_buf = self.state.export_csv_text(),
                                    Err(e) => self.state.error_message = Some(e),
                                },
                                Err(e) => {
                                    self.state.error_message =
                                        Some(format!("Erro ao ler CSV: {e}"));
                                }
                            }
                        }
                    }
                    if ui.small_button("Exportar .csv...").clicked() {
                        let csv_out = self.state.export_csv_text();
                        if let Some(path) = rfd::FileDialog::new()
                            .set_title("Exportar CSV de Variáveis")
                            .set_file_name("variaveis.csv")
                            .add_filter("CSV", &["csv"])
                            .save_file()
                        {
                            if let Err(e) = std::fs::write(&path, csv_out.as_bytes()) {
                                self.state.error_message =
                                    Some(format!("Erro ao salvar CSV: {e}"));
                            } else {
                                self.state.status_message = Some("CSV exportado.".to_string());
                            }
                        }
                    }
                });
            }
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
        let mut trigger_qr_wizard = false;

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
                    ui.add(
                        egui::DragValue::new(x)
                            .range(-MAX_COORD_ABS..=MAX_COORD_ABS)
                            .speed(1.0)
                            .max_decimals(0),
                    );
                    ui.label("Y:");
                    ui.add(
                        egui::DragValue::new(y)
                            .range(-MAX_COORD_ABS..=MAX_COORD_ABS)
                            .speed(1.0)
                            .max_decimals(0),
                    );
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
                        ui.add(
                            egui::DragValue::new(&mut points[last - 2])
                                .range(-MAX_COORD_ABS..=MAX_COORD_ABS)
                                .speed(1.0),
                        );
                        ui.label("dY:");
                        ui.add(
                            egui::DragValue::new(&mut points[last - 1])
                                .range(-MAX_COORD_ABS..=MAX_COORD_ABS)
                                .speed(1.0),
                        );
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
                if ui
                    .button("Assistente QR (URL, Wi-Fi, vCard, Texto)")
                    .clicked()
                {
                    trigger_qr_wizard = true;
                }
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

        if matches!(node_snapshot, CanvasNode::Image { .. })
            && ui
                .button("Preparar imagem para B1 (recorte / limiar / engrossar)...")
                .clicked()
        {
            self.open_icon_prepare_modal(node_id(&node_snapshot));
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
        if trigger_qr_wizard {
            self.open_qr_wizard_modal(Some(node_id(&node_snapshot).to_string()));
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
                && !self.show_versions_modal
                && !self.show_css_profile_modal
                && !self.show_new_modal
                && !self.show_rename_modal
                && self.delete_confirm_target.is_none()
                && !self.show_preview_lightbox
                && self.print_session.is_none()
                && !self.show_backup_modal
                && !self.seq_modal.open
                && !self.dates_modal.open
                && !self.qr_modal.open
                && !self.quick_modal.open
                && !self.material_modal.open
                && !self.show_label_settings_modal
                && !self.compose_modal.open
                && !self.icon_prepare_modal.open
                && !self.basket_modal.open
                && !self.relay_modal.open
                && !self.about_modal.open;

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

    fn draw_html_workspace(&mut self, ui: &mut egui::Ui) {
        egui::CentralPanel::default().show(ui, |ui| {
            let avail = ui.available_size();
            let (cw, ch) = self.state.canvas_dims();

            ui.horizontal(|ui| {
                ui.heading("Modo HTML (Blitz Offline · Zero WebView/JS)");
                ui.separator();
                let lines = self.state.active_html.lines().count().max(1);
                let bytes = self.state.active_html.len();
                ui.small(format!("{lines} linhas · {bytes} bytes"));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.small_button("Perfil CSS").clicked() {
                        self.show_css_profile_modal = true;
                    }
                    if ui.small_button("Restaurar exemplo").clicked() {
                        self.state.set_html_content(DEFAULT_HTML_TEMPLATE.to_string());
                    }
                });
            });
            ui.separator();

            // Non-blocking CSS profile warnings banner (always visible when warnings or blocked URLs exist)
            let warnings = self.state.html_validation.warnings.clone();
            let blocked = self.state.html_blocked_urls.clone();
            if !warnings.is_empty() || !blocked.is_empty() {
                egui::Frame::group(ui.style())
                    .fill(Color32::from_rgb(45, 32, 16))
                    .stroke(Stroke::new(1.0, Color32::from_rgb(245, 158, 11)))
                    .corner_radius(CornerRadius::same(6))
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.colored_label(
                                Color32::from_rgb(251, 191, 36),
                                format!(
                                    "Avisos do Perfil CSS ({}) — não bloqueiam a renderização:",
                                    warnings.len() + blocked.len()
                                ),
                            );
                        });
                        for w in &warnings {
                            let color = match w.severity {
                                HtmlWarningSeverity::SecurityBlocked => {
                                    Color32::from_rgb(248, 113, 113)
                                }
                                HtmlWarningSeverity::Warning => Color32::from_rgb(251, 191, 36),
                                HtmlWarningSeverity::Info => Color32::from_rgb(56, 189, 248),
                            };
                            ui.colored_label(
                                color,
                                format!("• {} ({}×): {} — {}", w.feature, w.count, w.message, w.suggestion),
                            );
                        }
                        for url in &blocked {
                            ui.colored_label(
                                Color32::from_rgb(248, 113, 113),
                                format!("• Recurso externo bloqueado offline: {url}"),
                            );
                        }
                    });
                ui.add_space(6.0);
            } else {
                ui.colored_label(
                    Color32::from_rgb(52, 211, 153),
                    "Perfil CSS suportado: 0 avisos (Flexbox/Grid/SVG/fontes embutidas prontos para B1)",
                );
                ui.add_space(4.0);
            }

            let editor_h = ((avail.y - 260.0).max(200.0)).min(avail.y * 0.56);
            let mut html_buf = self.state.active_html.clone();
            let mut layouter =
                |ui: &egui::Ui, buf: &dyn egui::TextBuffer, wrap_width: f32| {
                    let job = build_html_layout_job(buf.as_str(), wrap_width);
                    ui.ctx().fonts_mut(|f| f.layout_job(job))
                };

            egui::Frame::group(ui.style())
                .fill(Color32::from_rgb(15, 23, 42))
                .stroke(Stroke::new(1.0, Color32::from_rgb(51, 65, 85)))
                .show(ui, |ui| {
                    egui::ScrollArea::vertical()
                        .id_salt("html_code_scroll")
                        .max_height(editor_h)
                        .show(ui, |ui| {
                            let resp = ui.add(
                                egui::TextEdit::multiline(&mut html_buf)
                                    .id_salt("html_code_editor")
                                    .code_editor()
                                    .desired_width(f32::INFINITY)
                                    .desired_rows(16)
                                    .layouter(&mut layouter),
                            );
                            if resp.changed() {
                                self.state.set_html_content(html_buf);
                            }
                        });
                });

            ui.add_space(8.0);
            ui.horizontal(|ui| {
                ui.strong("Prévia Ao Vivo (HTML -> Bitmap B1)");
                ui.small(format!(
                    "Canvas: {cw}×{ch} px · Modo: {}",
                    match self.state.preview_mode {
                        PreviewMode::B1 => "B1 1-bit (384 px)",
                        PreviewMode::Tonal => "Tonal RGBA",
                    }
                ));
            });

            let tex_info = match self.state.preview_mode {
                PreviewMode::B1 => self.b1_texture.as_ref().map(|(_, t)| (t.id(), t.size_vec2())),
                PreviewMode::Tonal => self
                    .tonal_texture
                    .as_ref()
                    .map(|(_, t)| (t.id(), t.size_vec2())),
            };

            if let Some((tex_id, raw_sz)) = tex_info {
                let rem_h = ui.available_height().max(120.0);
                let max_w = (ui.available_width() - 16.0).max(240.0);
                let scale = (max_w / raw_sz.x.max(1.0))
                    .min((rem_h - 12.0) / raw_sz.y.max(1.0))
                    .min(self.state.zoom)
                    .max(0.5);
                let display_sz = raw_sz * scale;
                let (rect, resp) = ui.allocate_exact_size(display_sz, Sense::click());
                ui.painter().rect_filled(rect, CornerRadius::same(4), Color32::WHITE);
                ui.painter().image(
                    tex_id,
                    rect,
                    Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                    Color32::WHITE,
                );
                if self.show_b1_guide
                    && self.state.preview_mode == PreviewMode::Tonal
                    && cw == 400
                    && ch == 240
                {
                    let b1_rect = Rect::from_min_max(
                        Pos2::new(rect.min.x + 8.0 * scale, rect.min.y),
                        Pos2::new(rect.min.x + 392.0 * scale, rect.max.y),
                    );
                    ui.painter().rect_stroke(
                        b1_rect,
                        CornerRadius::ZERO,
                        Stroke::new(1.0, Color32::from_rgba_unmultiplied(14, 165, 233, 140)),
                        StrokeKind::Inside,
                    );
                }
                ui.painter().rect_stroke(
                    rect,
                    CornerRadius::same(4),
                    Stroke::new(1.5, Color32::from_rgb(71, 85, 105)),
                    StrokeKind::Outside,
                );
                if resp.on_hover_text("Clique para ampliar").clicked() {
                    self.show_preview_lightbox = true;
                }
            }
        });
    }

    pub(crate) fn ensure_tokio_runtime(&mut self) -> Result<&tokio::runtime::Runtime, String> {
        if self.tokio_runtime.is_none() {
            let rt = tokio::runtime::Builder::new_multi_thread()
                .worker_threads(2)
                .enable_all()
                .build()
                .map_err(|e| format!("Falha ao iniciar runtime assíncrono: {e}"))?;
            self.tokio_runtime = Some(rt);
        }
        self.tokio_runtime
            .as_ref()
            .ok_or_else(|| "Runtime assíncrono indisponível.".to_string())
    }

    fn poll_relay_background(&mut self, ctx: &egui::Context) {
        if !self.relay_runtime.is_running() {
            return;
        }
        let received = self.relay_runtime.poll_incoming_jobs();
        if received > 0 {
            self.state.status_message = Some(format!(
                "Relay recebeu {received} job(s) aguardando revisão do operador."
            ));
        }
        if self.print_session.is_none() && self.qa.is_none() {
            if let Some(job) = self.relay_runtime.pop_next_job() {
                let label = describe_review_job(&job);
                match PrintReviewSession::prepare_from_relay_job(&mut self.state, &job) {
                    Ok(session) => {
                        self.print_preview_texture = None;
                        self.active_print_task = None;
                        self.active_discover_task = None;
                        self.print_session = Some(session);
                        self.state.status_message = Some(format!("{label} aberto para revisão."));
                    }
                    Err(e) => self.state.error_message = Some(e),
                }
            }
        }
        if self.relay_runtime.is_running() {
            ctx.request_repaint_after(std::time::Duration::from_millis(250));
        }
    }

    fn draw_modals(&mut self, ctx: &egui::Context) {
        self.draw_frames_modal(ctx);
        self.draw_starters_modal(ctx);
        self.draw_versions_modal(ctx);
        self.draw_css_profile_modal(ctx);
        self.draw_new_template_modal(ctx);
        self.draw_rename_template_modal(ctx);
        self.draw_delete_confirm_modal(ctx);
        self.draw_preview_lightbox(ctx);
        self.draw_print_dialog_modal(ctx);
        self.draw_backup_modal(ctx);
        self.draw_r7_modals(ctx);
        self.draw_r7_m2_modals(ctx);
    }

    fn ensure_print_preview_texture(
        &mut self,
        ctx: &egui::Context,
        carousel_idx: usize,
        bmp: &label_core::Bitmap1Bit,
    ) -> TextureHandle {
        if let Some((idx, ref tex)) = self.print_preview_texture {
            if idx == carousel_idx {
                return tex.clone();
            }
        }
        let rgba = b1_bitmap_to_rgba(bmp);
        let img = ColorImage::from_rgba_unmultiplied([bmp.width as usize, bmp.height as usize], &rgba);
        let tex = ctx.load_texture("print_dialog_b1_preview", img, TextureOptions::NEAREST);
        self.print_preview_texture = Some((carousel_idx, tex.clone()));
        tex
    }

    fn poll_print_background_tasks(
        &mut self,
        ctx: &egui::Context,
        session: &mut PrintReviewSession,
    ) {
        if let Some(discover) = self.active_discover_task.take() {
            match discover.receiver.try_recv() {
                Ok(Ok((cands, ble_devs))) => {
                    if session.transport_kind == discover.kind {
                        let count = session.apply_discovered_devices(cands, ble_devs);
                        self.state.status_message =
                            Some(format!("{count} dispositivo(s) listado(s) sem conectar."));
                    }
                }
                Ok(Err(err)) => {
                    self.state.error_message = Some(err);
                }
                Err(std::sync::mpsc::TryRecvError::Empty) => {
                    self.active_discover_task = Some(discover);
                    ctx.request_repaint_after(std::time::Duration::from_millis(50));
                }
                Err(std::sync::mpsc::TryRecvError::Disconnected) => {
                    self.state.error_message =
                        Some("Busca de dispositivos encerrada inesperadamente.".to_string());
                }
            }
        }

        if let Some(mut task) = self.active_print_task.take() {
            let finished = session.apply_worker_events(&mut task, Some(&mut self.state.store));
            if finished {
                match &session.status {
                    PrintReviewState::Completed { printed_labels } => {
                        self.state.status_message = Some(format!(
                            "Impressão autorizada concluída ({printed_labels} etiqueta(s))."
                        ));
                    }
                    PrintReviewState::Cancelled { sent_labels } => {
                        self.state.status_message = Some(if *sent_labels == 0 {
                            "Impressão cancelada — 0 pacotes enviados.".to_string()
                        } else {
                            format!(
                                "Impressão cancelada após enviar {sent_labels} etiqueta(s); restantes não enviadas."
                            )
                        });
                    }
                    PrintReviewState::Failed(err) => {
                        self.state.error_message = Some(err.clone());
                    }
                    _ => {}
                }
            } else {
                self.active_print_task = Some(task);
                ctx.request_repaint_after(std::time::Duration::from_millis(50));
            }
        }
    }

    fn draw_print_dialog_modal(&mut self, ctx: &egui::Context) {
        let Some(mut session) = self.print_session.take() else {
            return;
        };
        self.poll_print_background_tasks(ctx, &mut session);

        let mut open = true;
        let mut close_after = false;
        let mut trigger_discover = false;
        let mut trigger_confirm_print = false;
        let mut trigger_cancel_printing = false;
        let mut settings_changed = false;

        let discovering = self.active_discover_task.is_some();
        let cancel_requested = self
            .active_print_task
            .as_ref()
            .is_some_and(|t| t.cancel_requested);
        let is_printing = matches!(session.status, PrintReviewState::Printing { .. });

        let current_tex = session
            .current_entry()
            .map(|e| self.ensure_print_preview_texture(ctx, session.carousel_index, &e.b1_bitmap));

        let title = if session.is_batch_mode {
            format!(
                "Imprimir Lote CSV — {} ({} linhas)",
                session.template_name,
                session.entries.len()
            )
        } else {
            format!("Revisão de Impressão B1 — {}", session.template_name)
        };

        egui::Window::new(title)
            .open(&mut open)
            .default_size([720.0, 500.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .show(ctx, |ui| {
                ui.small(
                    "Revisão imutável offline: nenhuma conexão ou envio acontece até você clicar em Confirmar e Imprimir.",
                );
                ui.separator();

                ui.columns(2, |cols| {
                    // Left column: Exact B1 1-bit preview + carousel + warnings
                    cols[0].strong("Prévia B1 Exata (1-bit)");
                    if session.entries.len() > 1 {
                        let total = session.entries.len();
                        cols[0].horizontal(|ui| {
                            if ui
                                .add_enabled(session.carousel_index > 0, egui::Button::new("<"))
                                .clicked()
                            {
                                session.carousel_index = session.carousel_index.saturating_sub(1);
                                self.print_preview_texture = None;
                            }
                            ui.label(format!(
                                "Etiqueta {} de {}",
                                session.carousel_index + 1,
                                total
                            ));
                            if ui
                                .add_enabled(
                                    session.carousel_index + 1 < total,
                                    egui::Button::new(">"),
                                )
                                .clicked()
                            {
                                session.carousel_index += 1;
                                self.print_preview_texture = None;
                            }
                        });
                    }

                    if let (Some(entry), Some(tex)) = (session.current_entry(), current_tex) {
                        let raw_sz = tex.size_vec2();
                        let scale = (320.0 / raw_sz.x.max(1.0)).min(210.0 / raw_sz.y.max(1.0));
                        let display_sz = raw_sz * scale;
                        let (rect, _) = cols[0].allocate_exact_size(display_sz, Sense::hover());
                        cols[0]
                            .painter()
                            .rect_filled(rect, CornerRadius::same(4), Color32::WHITE);
                        cols[0].painter().image(
                            tex.id(),
                            rect,
                            Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                            Color32::WHITE,
                        );
                        cols[0].painter().rect_stroke(
                            rect,
                            CornerRadius::same(4),
                            Stroke::new(1.0, Color32::from_rgb(71, 85, 105)),
                            StrokeKind::Outside,
                        );
                        cols[0].small(format!(
                            "{} · {}×{} px · {} pacotes B1",
                            entry.row_label,
                            entry.b1_bitmap.width,
                            entry.b1_bitmap.height,
                            entry.packet_count
                        ));

                        if entry.warnings.is_empty() {
                            cols[0].colored_label(
                                Color32::from_rgb(52, 211, 153),
                                "Preflight B1: sem avisos.",
                            );
                        } else {
                            for w in &entry.warnings {
                                cols[0].colored_label(
                                    Color32::from_rgb(251, 191, 36),
                                    format!("Aviso: {w}"),
                                );
                            }
                        }
                    }

                    // Right column: Transport (list only on demand), settings, batch selection
                    let awaiting =
                        session.status == PrintReviewState::AwaitingOperatorAction && !discovering;
                    cols[1].strong("Impressora & Parâmetros");
                    cols[1].horizontal(|ui| {
                        ui.label("Transporte:");
                        if ui
                            .add_enabled(
                                awaiting,
                                egui::Button::selectable(
                                    session.transport_kind == PrinterTransportKind::Serial,
                                    "Serial / USB",
                                ),
                            )
                            .clicked()
                        {
                            session.transport_kind = PrinterTransportKind::Serial;
                            session.set_candidates(Vec::new());
                        }
                        if ui
                            .add_enabled(
                                awaiting,
                                egui::Button::selectable(
                                    session.transport_kind == PrinterTransportKind::Ble,
                                    "Bluetooth BLE",
                                ),
                            )
                            .clicked()
                        {
                            session.transport_kind = PrinterTransportKind::Ble;
                            session.set_candidates(Vec::new());
                        }
                    });

                    let list_btn_lbl = if discovering {
                        match session.transport_kind {
                            PrinterTransportKind::Serial => "Listando portas seriais...",
                            PrinterTransportKind::Ble => "Escaneando BLE (3s)...",
                        }
                    } else {
                        match session.transport_kind {
                            PrinterTransportKind::Serial => "Listar portas seriais",
                            PrinterTransportKind::Ble => "Escanear Bluetooth BLE",
                        }
                    };
                    cols[1].horizontal(|ui| {
                        if ui
                            .add_enabled(awaiting && self.qa.is_none(), egui::Button::new(list_btn_lbl))
                            .on_hover_text("Apenas enumera dispositivos disponíveis sem conectar")
                            .clicked()
                        {
                            trigger_discover = true;
                        }
                        if discovering {
                            ui.spinner();
                        } else {
                            ui.small(format!("{} encontrada(s)", session.candidates.len()));
                        }
                    });

                    if session.candidates.is_empty() {
                        cols[1].small(
                            "Nenhum dispositivo listado. Clique no botão acima para enumerar sem conectar.",
                        );
                    } else {
                        let mut sel = session.selected_candidate.unwrap_or(0);
                        let sel_text = session
                            .candidates
                            .get(sel)
                            .map(|c| c.label.as_str())
                            .unwrap_or("Selecione...");
                        egui::ComboBox::from_id_salt("print_candidate_combo")
                            .selected_text(sel_text)
                            .width(280.0)
                            .show_ui(&mut cols[1], |ui| {
                                for (idx, cand) in session.candidates.iter().enumerate() {
                                    ui.selectable_value(&mut sel, idx, &cand.label);
                                }
                            });
                        session.selected_candidate = Some(sel);
                    }

                    cols[1].add_space(6.0);
                    if let Some(ref mat_name) = session.material_name {
                        let (status_txt, status_col) = match session.material_test_status {
                            Some(MaterialTestStatus::TestedOk) => {
                                ("✓ Aprovado em teste", Color32::from_rgb(52, 211, 153))
                            }
                            Some(MaterialTestStatus::TestedFailed) => {
                                ("✕ Falhou em teste", Color32::from_rgb(248, 113, 113))
                            }
                            _ => ("Não testado", Color32::from_rgb(156, 163, 175)),
                        };
                        egui::Frame::group(cols[1].style()).show(&mut cols[1], |ui| {
                            ui.horizontal(|ui| {
                                ui.small("Material:");
                                ui.strong(mat_name);
                                ui.colored_label(status_col, status_txt);
                            });
                            ui.small(format!(
                                "Deslocamento B1: X={} pt | Y={} pt",
                                session.offset_x_dots, session.offset_y_dots
                            ));
                        });
                    }
                    cols[1].horizontal(|ui| {
                        ui.label("Densidade:");
                        let mut d = session.density as i32;
                        if ui
                            .add_enabled(awaiting, egui::Slider::new(&mut d, 1..=5))
                            .changed()
                        {
                            session.density = d as u8;
                            settings_changed = true;
                        }
                    });
                    cols[1].horizontal(|ui| {
                        ui.label("Cópias por etiqueta:");
                        let mut c = session.copies as i32;
                        if ui
                            .add_enabled(awaiting, egui::DragValue::new(&mut c).range(1..=100))
                            .changed()
                        {
                            session.copies = c as u16;
                            settings_changed = true;
                        }
                    });
                    cols[1].horizontal(|ui| {
                        ui.label("Papel:");
                        egui::ComboBox::from_id_salt("print_paper_combo")
                            .selected_text(session.paper.label())
                            .show_ui(ui, |ui| {
                                for pk in [
                                    PrintPaperKind::WithGaps,
                                    PrintPaperKind::BlackMark,
                                    PrintPaperKind::Transparent,
                                ] {
                                    if ui
                                        .selectable_value(&mut session.paper, pk, pk.label())
                                        .changed()
                                    {
                                        settings_changed = true;
                                    }
                                }
                            });
                    });

                    if session.is_batch_mode {
                        cols[1].separator();
                        cols[1].horizontal(|ui| {
                            ui.strong(format!(
                                "Linhas do Lote ({}/{})",
                                session.selected_count(),
                                session.entries.len()
                            ));
                            if ui.add_enabled(awaiting, egui::Button::new("Todas").small()).clicked() {
                                session.select_all_entries(true);
                            }
                            if ui.add_enabled(awaiting, egui::Button::new("Nenhuma").small()).clicked() {
                                session.select_all_entries(false);
                            }
                        });
                        egui::ScrollArea::vertical()
                            .id_salt("print_batch_rows_scroll")
                            .max_height(145.0)
                            .show(&mut cols[1], |ui| {
                                for idx in 0..session.entries.len() {
                                    let label = session.entries[idx].row_label.clone();
                                    let is_cur = idx == session.carousel_index;
                                    ui.horizontal(|ui| {
                                        ui.add_enabled(
                                            awaiting,
                                            egui::Checkbox::without_text(&mut session.entries[idx].selected),
                                        );
                                        if ui.selectable_label(is_cur, label).clicked() {
                                            session.carousel_index = idx;
                                            self.print_preview_texture = None;
                                        }
                                    });
                                }
                            });
                    }
                });

                ui.separator();
                match &session.status {
                    PrintReviewState::AwaitingOperatorAction => {
                        ui.small(format!(
                            "Resumo da autorização: {} etiqueta(s) × {} cópia(s) = {} impressão(ões) total(is).",
                            session.selected_count(),
                            session.copies,
                            session.total_copies_to_print()
                        ));
                    }
                    PrintReviewState::Printing { current, total } => {
                        ui.horizontal(|ui| {
                            ui.spinner();
                            if cancel_requested {
                                ui.colored_label(
                                    Color32::from_rgb(251, 191, 36),
                                    format!(
                                        "Cancelando envio ({current} de {total}) — etapas restantes não serão enviadas..."
                                    ),
                                );
                            } else {
                                ui.colored_label(
                                    Color32::from_rgb(56, 189, 248),
                                    format!("Enviando etiqueta {current} de {total}..."),
                                );
                            }
                        });
                    }
                    PrintReviewState::Completed { printed_labels } => {
                        ui.colored_label(
                            Color32::from_rgb(52, 211, 153),
                            format!("Impressão concluída: {printed_labels} etiqueta(s) enviada(s)."),
                        );
                    }
                    PrintReviewState::Failed(err) => {
                        ui.colored_label(
                            Color32::from_rgb(248, 113, 113),
                            format!("Falha (sem reimpressão automática): {err}"),
                        );
                    }
                    PrintReviewState::Cancelled { sent_labels } => {
                        if *sent_labels == 0 {
                            ui.small("Revisão cancelada — 0 pacotes enviados.");
                        } else {
                            ui.colored_label(
                                Color32::from_rgb(251, 191, 36),
                                format!(
                                    "Impressão cancelada após enviar {sent_labels} etiqueta(s); restantes não enviadas."
                                ),
                            );
                        }
                    }
                }

                ui.horizontal(|ui| {
                    let can_confirm = session.status == PrintReviewState::AwaitingOperatorAction
                        && !discovering
                        && session.selected_candidate.is_some()
                        && session.selected_count() > 0;
                    let confirm_lbl = if session.is_batch_mode {
                        format!(
                            "Confirmar e Imprimir Lote ({} etiqueta(s))",
                            session.total_copies_to_print()
                        )
                    } else {
                        format!(
                            "Confirmar e Imprimir ({} cópia(s))",
                            session.total_copies_to_print()
                        )
                    };
                    if ui
                        .add_enabled(can_confirm && self.qa.is_none(), egui::Button::new(confirm_lbl))
                        .clicked()
                    {
                        trigger_confirm_print = true;
                    }
                    let (cancel_lbl, cancel_enabled) = if is_printing {
                        if cancel_requested {
                            ("Cancelando...", false)
                        } else {
                            ("Cancelar", true)
                        }
                    } else if matches!(
                        session.status,
                        PrintReviewState::Completed { .. }
                            | PrintReviewState::Cancelled { .. }
                            | PrintReviewState::Failed(_)
                    ) {
                        ("Fechar", true)
                    } else {
                        ("Cancelar", true)
                    };
                    if ui
                        .add_enabled(cancel_enabled, egui::Button::new(cancel_lbl))
                        .clicked()
                    {
                        if is_printing {
                            trigger_cancel_printing = true;
                        } else {
                            session.cancel();
                            close_after = true;
                        }
                    }
                });
            });

        if settings_changed {
            if let Err(e) = session.recompute_offline_jobs() {
                self.state.error_message = Some(e);
            }
        }
        if trigger_cancel_printing {
            if let Some(ref mut task) = self.active_print_task {
                task.request_cancel();
            }
            session.cancel();
            self.state.status_message = Some("Cancelamento solicitado...".to_string());
        }
        if trigger_discover && self.qa.is_none() && self.active_discover_task.is_none() {
            match self.ensure_tokio_runtime().map(|_| ()) {
                Ok(()) => {
                    if let Some(ref rt) = self.tokio_runtime {
                        let wake_ctx = ctx.clone();
                        let cb: Arc<dyn Fn() + Send + Sync> =
                            Arc::new(move || wake_ctx.request_repaint());
                        match session.start_discover_explicitly(rt.handle().clone(), Some(cb)) {
                            Ok(task) => {
                                self.active_discover_task = Some(task);
                                self.state.status_message =
                                    Some("Buscando dispositivos sem conectar...".to_string());
                            }
                            Err(e) => self.state.error_message = Some(e),
                        }
                    }
                }
                Err(e) => self.state.error_message = Some(e),
            }
        }
        if trigger_confirm_print && self.qa.is_none() && self.active_print_task.is_none() {
            let rt_res = self.ensure_tokio_runtime().map(|_| ());
            match rt_res {
                Ok(()) => {
                    if let Some(ref rt) = self.tokio_runtime {
                        let wake_ctx = ctx.clone();
                        let cb: Arc<dyn Fn() + Send + Sync> =
                            Arc::new(move || wake_ctx.request_repaint());
                        match session.start_send_real(rt.handle().clone(), Some(cb)) {
                            Ok(task) => {
                                self.active_print_task = Some(task);
                            }
                            Err(e) => self.state.error_message = Some(e),
                        }
                    }
                }
                Err(e) => self.state.error_message = Some(e),
            }
        }

        if open && !close_after {
            self.print_session = Some(session);
        } else {
            if let Some(mut task) = self.active_print_task.take() {
                task.request_cancel();
            }
            self.active_discover_task = None;
            session.cancel();
            self.print_preview_texture = None;
        }
    }

    fn draw_backup_modal(&mut self, ctx: &egui::Context) {
        if !self.show_backup_modal {
            return;
        }
        let mut open = self.show_backup_modal;
        let summary = self
            .state
            .backup_summary(self.backup_include_history, self.backup_include_relay);
        let has_recovery = self.state.has_recovery_snapshot();

        egui::Window::new("Backup & Restauração (JSON v1)")
            .open(&mut open)
            .default_size([640.0, 480.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .show(ctx, |ui| {
                ui.strong("1. Exportar Backup Completo (Schema v1)");
                match summary {
                    Ok(s) => {
                        ui.small(format!(
                            "Modelos: {} · Versões: {} · Rascunhos: {} · Ícones: {} · Materiais: {} · Histórico: {} (~{} bytes)",
                            s.templates_count,
                            s.versions_count,
                            s.drafts_count,
                            s.personal_icons_count,
                            s.material_configs_count,
                            s.print_history_count,
                            s.estimated_bytes
                        ));
                    }
                    Err(e) => {
                        ui.colored_label(Color32::from_rgb(248, 113, 113), e);
                    }
                }
                ui.horizontal(|ui| {
                    ui.checkbox(&mut self.backup_include_history, "Incluir histórico de impressão");
                    ui.checkbox(&mut self.backup_include_relay, "Incluir URL do relay");
                });
                if ui.button("Exportar Backup JSON v1...").clicked() {
                    match self
                        .state
                        .export_backup_json(self.backup_include_history, self.backup_include_relay)
                    {
                        Ok(json) => {
                            if let Some(path) = rfd::FileDialog::new()
                                .set_title("Salvar Backup NIIMBOT B1 (JSON v1)")
                                .set_file_name("niimbot-b1-backup-v1.json")
                                .add_filter("JSON", &["json"])
                                .save_file()
                            {
                                if let Err(e) = std::fs::write(&path, json.as_bytes()) {
                                    self.state.error_message =
                                        Some(format!("Falha ao gravar backup: {e}"));
                                } else {
                                    self.backup_last_outcome =
                                        Some("Backup JSON v1 exportado com sucesso.".to_string());
                                }
                            }
                        }
                        Err(e) => self.state.error_message = Some(e),
                    }
                }

                ui.separator();
                ui.strong("2. Importar & Restaurar Backup JSON v1");
                if ui.button("Selecionar arquivo de backup .json...").clicked() {
                    if let Some(path) = rfd::FileDialog::new()
                        .set_title("Selecionar Backup JSON v1")
                        .add_filter("JSON", &["json"])
                        .pick_file()
                    {
                        match label_store::backup_io::read_bounded_utf8_file(
                            &path,
                            label_core::MAX_BACKUP_JSON_BYTES,
                        ) {
                            Ok(json) => match self.state.preview_backup_json(&json) {
                                Ok(prev) => {
                                    self.backup_import_json = Some(json);
                                    self.backup_import_preview = Some(prev);
                                    self.backup_last_outcome = None;
                                }
                                Err(e) => self.state.error_message = Some(e),
                            },
                            Err(e) => self.state.error_message = Some(e.to_string()),
                        }
                    }
                }

                if let Some(ref prev) = self.backup_import_preview.clone() {
                    egui::Frame::group(ui.style())
                        .fill(Color32::from_rgb(24, 32, 48))
                        .corner_radius(CornerRadius::same(6))
                        .show(ui, |ui| {
                            ui.strong("Prévia da Importação");
                            ui.small(format!(
                                "Formato: {} v{} · Exportado em: {}",
                                prev.format, prev.version, prev.exported_at
                            ));
                            ui.small(format!(
                                "Conteúdo: {} modelo(s), {} versão(ões), {} rascunho(s), {} ícone(s), {} material(is), {} impressão(ões)",
                                prev.templates_count,
                                prev.versions_count,
                                prev.drafts_count,
                                prev.personal_icons_count,
                                prev.material_configs_count,
                                prev.print_history_count
                            ));

                            let col = &prev.conflicts;
                            let total_cols = col.template_id_collisions.len()
                                + col.template_name_collisions.len()
                                + col.personal_icon_id_collisions.len()
                                + col.personal_icon_name_collisions.len();
                            if total_cols == 0 {
                                ui.colored_label(
                                    Color32::from_rgb(52, 211, 153),
                                    "Colisões detectadas: nenhuma.",
                                );
                            } else {
                                ui.colored_label(
                                    Color32::from_rgb(251, 191, 36),
                                    format!(
                                        "Colisões detectadas: {} ID(s) e {} nome(s) de modelo; {} ID(s) e {} nome(s) de ícone.",
                                        col.template_id_collisions.len(),
                                        col.template_name_collisions.len(),
                                        col.personal_icon_id_collisions.len(),
                                        col.personal_icon_name_collisions.len(),
                                    ),
                                );
                                for nc in col.template_name_collisions.iter().take(4) {
                                    ui.small(format!("  • Modelo colidente: \"{}\"", nc.original_name));
                                }
                            }

                            ui.add_space(4.0);
                            ui.horizontal(|ui| {
                                ui.label("Modo:");
                                ui.radio_value(
                                    &mut self.backup_restore_mode,
                                    RestoreMode::AddCopies,
                                    "Adicionar cópias (preserva atuais + sufixa colisões)",
                                );
                            });
                            ui.horizontal(|ui| {
                                ui.add_space(42.0);
                                ui.radio_value(
                                    &mut self.backup_restore_mode,
                                    RestoreMode::Replace,
                                    "Substituir tudo (salva snapshot automático antes)",
                                );
                            });
                            ui.horizontal(|ui| {
                                ui.checkbox(&mut self.backup_restore_history, "Restaurar histórico");
                                ui.checkbox(&mut self.backup_restore_relay, "Restaurar URL do relay");
                            });

                            if ui.button("Aplicar Restauração").clicked() {
                                if let Some(ref json) = self.backup_import_json.clone() {
                                    match self.state.restore_backup_json(
                                        json,
                                        self.backup_restore_mode,
                                        self.backup_restore_history,
                                        self.backup_restore_relay,
                                    ) {
                                        Ok(out) => {
                                            self.backup_last_outcome = Some(format!(
                                                "Restaurado ({:?}): {} modelo(s), {} versão(ões), snapshot={}.",
                                                out.mode,
                                                out.templates_restored,
                                                out.versions_restored,
                                                out.has_recovery_snapshot
                                            ));
                                            self.backup_import_preview = None;
                                            self.backup_import_json = None;
                                        }
                                        Err(e) => self.state.error_message = Some(e),
                                    }
                                }
                            }
                        });
                }

                if has_recovery {
                    ui.separator();
                    ui.horizontal(|ui| {
                        ui.colored_label(
                            Color32::from_rgb(56, 189, 248),
                            "Snapshot automático de recuperação disponível.",
                        );
                        if ui.small_button("Reverter último 'Substituir tudo'").clicked() {
                            match self.state.restore_from_recovery_snapshot() {
                                Ok(out) => {
                                    self.backup_last_outcome = Some(format!(
                                        "Snapshot restaurado: {} modelo(s).",
                                        out.templates_restored
                                    ));
                                }
                                Err(e) => self.state.error_message = Some(e),
                            }
                        }
                    });
                }

                if let Some(ref msg) = self.backup_last_outcome {
                    ui.add_space(4.0);
                    ui.colored_label(Color32::from_rgb(52, 211, 153), msg);
                }
            });

        self.show_backup_modal = open;
    }

    pub(crate) fn ensure_icon_texture(
        &mut self,
        ctx: &egui::Context,
        id: &str,
        svg: &str,
    ) -> Option<TextureHandle> {
        if let Some(tex) = self.icon_textures.get(id) {
            return Some(tex.clone());
        }
        let (rgba, w, h) = render_svg_thumbnail(svg, 48)?;
        let img = ColorImage::from_rgba_unmultiplied([w as usize, h as usize], &rgba);
        let tex = ctx.load_texture(format!("icon_thumb_{id}"), img, TextureOptions::LINEAR);
        self.icon_textures.insert(id.to_string(), tex.clone());
        Some(tex)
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

    fn ensure_starter_texture(
        &mut self,
        ctx: &egui::Context,
        starter: &label_assets::starters::StarterTemplate,
    ) -> Option<(egui::TextureId, EguiVec2)> {
        if let Some(tex) = self.starter_textures.get(&starter.id) {
            return Some((tex.id(), tex.size_vec2()));
        }
        let tpl = starter.to_template().ok()?;
        let (rgba, w, h) = self.state.preview_engine.render_template_thumbnail(&tpl).ok()?;
        let img = ColorImage::from_rgba_unmultiplied([w as usize, h as usize], &rgba);
        let tex = ctx.load_texture(format!("starter_thumb_{}", starter.id), img, TextureOptions::LINEAR);
        let res = (tex.id(), tex.size_vec2());
        self.starter_textures.insert(starter.id.clone(), tex);
        Some(res)
    }

    fn ensure_version_preview_texture(
        &mut self,
        ctx: &egui::Context,
        ver: &TemplateVersion,
    ) -> Option<(egui::TextureId, EguiVec2)> {
        if let Some((ref vid, ref tex)) = self.version_preview_texture {
            if vid == &ver.id {
                return Some((tex.id(), tex.size_vec2()));
            }
        }
        let tpl = label_store::reconstruct_template_from_version(ver, None, &ver.created_at);
        let (rgba, w, h) = self.state.preview_engine.render_template_thumbnail(&tpl).ok()?;
        let img = ColorImage::from_rgba_unmultiplied([w as usize, h as usize], &rgba);
        let tex = ctx.load_texture("version_preview_thumb", img, TextureOptions::LINEAR);
        let res = (tex.id(), tex.size_vec2());
        self.version_preview_texture = Some((ver.id.clone(), tex));
        Some(res)
    }

    fn draw_starters_modal(&mut self, ctx: &egui::Context) {
        if !self.show_starters_modal {
            return;
        }
        let mut open = self.show_starters_modal;
        let mut load_starter_id: Option<String> = None;
        let mut open_saved_id: Option<String> = None;
        let mut dup_saved_id: Option<String> = None;
        let mut fav_saved_id: Option<String> = None;
        let mut del_saved: Option<(String, String)> = None;

        egui::Window::new("Galeria (24 Prontos) & Meus Modelos")
            .open(&mut open)
            .default_size([740.0, 520.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    if ui
                        .selectable_label(
                            self.templates_tab == TemplatesModalTab::Gallery,
                            format!("Galeria ({} Modelos Iniciais)", starter_templates().len()),
                        )
                        .clicked()
                    {
                        self.templates_tab = TemplatesModalTab::Gallery;
                    }
                    if ui
                        .selectable_label(
                            self.templates_tab == TemplatesModalTab::Saved,
                            format!("Meus Modelos ({})", self.state.templates.len()),
                        )
                        .clicked()
                    {
                        self.templates_tab = TemplatesModalTab::Saved;
                    }
                });
                ui.separator();

                match self.templates_tab {
                    TemplatesModalTab::Gallery => {
                        ui.horizontal(|ui| {
                            ui.label("Buscar:");
                            ui.add(
                                egui::TextEdit::singleline(&mut self.starter_query)
                                    .hint_text("Nome, categoria ou descrição...")
                                    .desired_width(240.0),
                            );
                            if ui.button("Limpar").clicked() {
                                self.starter_query.clear();
                                self.starter_category = None;
                            }
                        });

                        let mut cats: Vec<&str> = Vec::new();
                        for s in starter_templates() {
                            if !cats.contains(&s.category.as_str()) {
                                cats.push(&s.category);
                            }
                        }
                        ui.horizontal_wrapped(|ui| {
                            if ui
                                .selectable_label(self.starter_category.is_none(), "Todas")
                                .clicked()
                            {
                                self.starter_category = None;
                            }
                            for cat in cats {
                                if ui
                                    .selectable_label(
                                        self.starter_category.as_deref() == Some(cat),
                                        cat,
                                    )
                                    .clicked()
                                {
                                    self.starter_category = Some(cat.to_string());
                                }
                            }
                        });
                        ui.separator();

                        let q = label_assets::icons::fold(&self.starter_query);
                        let filtered: Vec<_> = starter_templates()
                            .iter()
                            .filter(|s| {
                                if let Some(ref cat) = self.starter_category {
                                    if &s.category != cat {
                                        return false;
                                    }
                                }
                                if q.is_empty() {
                                    return true;
                                }
                                label_assets::icons::fold(&s.name).contains(&q)
                                    || label_assets::icons::fold(&s.category).contains(&q)
                                    || label_assets::icons::fold(&s.description).contains(&q)
                            })
                            .collect();
                        ui.small(format!("{} modelo(s) exibido(s)", filtered.len()));

                        egui::ScrollArea::vertical().max_height(360.0).show(ui, |ui| {
                            egui::Grid::new("starters_gallery_grid")
                                .num_columns(3)
                                .spacing([12.0, 12.0])
                                .show(ui, |ui| {
                                    for (idx, s) in filtered.iter().enumerate() {
                                        let thumb = self.ensure_starter_texture(ctx, s);
                                        egui::Frame::group(ui.style())
                                            .fill(Color32::from_rgb(24, 32, 48))
                                            .corner_radius(CornerRadius::same(6))
                                            .show(ui, |ui| {
                                                ui.vertical(|ui| {
                                                    ui.set_width(214.0);
                                                    ui.set_min_height(205.0);
                                                    if let Some((tid, rsz)) = thumb {
                                                        let scale = (210.0 / rsz.x.max(1.0))
                                                            .min(104.0 / rsz.y.max(1.0));
                                                        let dsz = rsz * scale;
                                                        let (rect, _) = ui.allocate_exact_size(
                                                            dsz,
                                                            Sense::hover(),
                                                        );
                                                        ui.painter().rect_filled(
                                                            rect,
                                                            CornerRadius::same(3),
                                                            Color32::WHITE,
                                                        );
                                                        ui.painter().image(
                                                            tid,
                                                            rect,
                                                            Rect::from_min_max(
                                                                Pos2::ZERO,
                                                                Pos2::new(1.0, 1.0),
                                                            ),
                                                            Color32::WHITE,
                                                        );
                                                    }
                                                    ui.add_space(4.0);
                                                    ui.strong(&s.name);
                                                    ui.small(format!("Categoria: {}", s.category));
                                                    ui.add(
                                                        egui::Label::new(
                                                            egui::RichText::new(&s.description).small(),
                                                        )
                                                        .wrap(),
                                                    );
                                                    ui.add_space(4.0);
                                                    if ui
                                                        .add_sized(
                                                            [210.0, 24.0],
                                                            egui::Button::new("Usar modelo"),
                                                        )
                                                        .clicked()
                                                    {
                                                        load_starter_id = Some(s.id.clone());
                                                    }
                                                });
                                            });
                                        if idx % 3 == 2 {
                                            ui.end_row();
                                        }
                                    }
                                });
                        });
                    }
                    TemplatesModalTab::Saved => {
                        ui.horizontal(|ui| {
                            ui.label("Buscar:");
                            ui.add(
                                egui::TextEdit::singleline(&mut self.saved_query)
                                    .hint_text("Filtrar modelos salvos...")
                                    .desired_width(240.0),
                            );
                            if ui.button("Limpar").clicked() {
                                self.saved_query.clear();
                            }
                        });
                        ui.separator();

                        let q = label_assets::icons::fold(&self.saved_query);
                        egui::ScrollArea::vertical().max_height(370.0).show(ui, |ui| {
                            for tpl in &self.state.templates {
                                if !q.is_empty()
                                    && !label_assets::icons::fold(&tpl.name).contains(&q)
                                    && !tpl
                                        .category
                                        .as_deref()
                                        .map(|c| label_assets::icons::fold(c).contains(&q))
                                        .unwrap_or(false)
                                {
                                    continue;
                                }
                                let is_active =
                                    self.state.active_template_id.as_deref() == Some(tpl.id.as_str());
                                let is_fav = tpl.favorite.unwrap_or(false);
                                let mode_tag = match tpl.mode {
                                    LabelMode::Canvas => "Canvas",
                                    LabelMode::Html => "HTML",
                                };
                                ui.horizontal(|ui| {
                                    if ui
                                        .small_button(if is_fav { "★" } else { "☆" })
                                        .on_hover_text("Favorito")
                                        .clicked()
                                    {
                                        fav_saved_id = Some(tpl.id.clone());
                                    }
                                    ui.vertical(|ui| {
                                        let title = if is_active {
                                            format!("{} (Ativo)", tpl.name)
                                        } else {
                                            tpl.name.clone()
                                        };
                                        ui.strong(title);
                                        ui.small(format!(
                                            "[{mode_tag}] · {} · Cat.: {}",
                                            tpl.label_profile,
                                            tpl.category.as_deref().unwrap_or("Outros")
                                        ));
                                    });
                                    ui.with_layout(
                                        egui::Layout::right_to_left(egui::Align::Center),
                                        |ui| {
                                            if ui.small_button("Excluir").clicked() {
                                                del_saved =
                                                    Some((tpl.id.clone(), tpl.name.clone()));
                                            }
                                            if ui.small_button("Duplicar").clicked() {
                                                dup_saved_id = Some(tpl.id.clone());
                                            }
                                            if ui
                                                .add_enabled(!is_active, egui::Button::new("Abrir"))
                                                .clicked()
                                            {
                                                open_saved_id = Some(tpl.id.clone());
                                            }
                                        },
                                    );
                                });
                                ui.separator();
                            }
                        });
                    }
                }
            });

        self.show_starters_modal = open;
        if let Some(id) = load_starter_id {
            match self.state.create_from_starter(&id) {
                Ok(_) => self.show_starters_modal = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
        if let Some(id) = open_saved_id {
            match self.state.select_template(&id) {
                Ok(_) => self.show_starters_modal = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
        if let Some(id) = dup_saved_id {
            match self.state.duplicate_template(&id) {
                Ok(_) => self.show_starters_modal = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
        if let Some(id) = fav_saved_id {
            if let Err(e) = self.state.toggle_template_favorite(&id) {
                self.state.error_message = Some(e);
            }
        }
        if let Some(target) = del_saved {
            self.delete_confirm_target = Some(target);
        }
    }

    fn draw_versions_modal(&mut self, ctx: &egui::Context) {
        if !self.show_versions_modal {
            return;
        }
        let mut open = self.show_versions_modal;
        let mut restore_id: Option<String> = None;

        let versions = self.state.versions_cache.clone();
        if self.selected_version_id.is_none() {
            self.selected_version_id = versions.first().map(|v| v.id.clone());
        }
        let selected_ver = self
            .selected_version_id
            .as_deref()
            .and_then(|id| versions.iter().find(|v| v.id == id))
            .cloned()
            .or_else(|| versions.first().cloned());

        let selected_preview = selected_ver
            .as_ref()
            .and_then(|v| self.ensure_version_preview_texture(ctx, v));

        egui::Window::new(format!(
            "Histórico de Versões — {}",
            self.state.active_template_name
        ))
        .open(&mut open)
        .default_size([680.0, 440.0])
        .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
        .collapsible(false)
        .show(ctx, |ui| {
            if versions.is_empty() {
                ui.label("Nenhuma versão salva ainda. Clique em \"Salvar\" para criar a v1.");
                return;
            }
            ui.small(
                "Versões são snapshots imutáveis. Restaurar preserva o estado atual criando um marco automático antes de voltar.",
            );
            ui.separator();

            ui.columns(2, |cols| {
                cols[0].strong("Versões salvas");
                egui::ScrollArea::vertical()
                    .id_salt("versions_list_scroll")
                    .max_height(320.0)
                    .show(&mut cols[0], |ui| {
                        for ver in &versions {
                            let selected = self.selected_version_id.as_deref() == Some(ver.id.as_str());
                            let reason_lbl = match ver.reason {
                                Some(VersionReason::Save) => "Salva",
                                Some(VersionReason::Restore) => "Restaurada",
                                Some(VersionReason::Manual) => "Manual",
                                None => "Versão",
                            };
                            let mode_lbl = match ver.mode {
                                LabelMode::Canvas => "Canvas",
                                LabelMode::Html => "HTML",
                            };
                            let title = format!(
                                "v{} · {} · [{}] — {}",
                                ver.version_number, reason_lbl, mode_lbl, ver.name
                            );
                            if ui.selectable_label(selected, title).clicked() {
                                self.selected_version_id = Some(ver.id.clone());
                                self.version_preview_texture = None;
                            }
                            ui.small(format!("  {} · {}", ver.created_at, ver.label_profile));
                        }
                    });

                cols[1].strong("Prévia do Snapshot");
                if let Some(ref ver) = selected_ver {
                    if let Some((tid, rsz)) = selected_preview {
                        let scale = (280.0 / rsz.x.max(1.0)).min(170.0 / rsz.y.max(1.0));
                        let dsz = rsz * scale;
                        let (rect, _) = cols[1].allocate_exact_size(dsz, Sense::hover());
                        cols[1]
                            .painter()
                            .rect_filled(rect, CornerRadius::same(4), Color32::WHITE);
                        cols[1].painter().image(
                            tid,
                            rect,
                            Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                            Color32::WHITE,
                        );
                    }
                    cols[1].add_space(6.0);
                    cols[1].label(format!("Versão: v{}", ver.version_number));
                    cols[1].small(format!("Nome: {}", ver.name));
                    cols[1].small(format!("Perfil: {}", ver.label_profile));
                    cols[1].small(format!(
                        "Variáveis: {}",
                        ver.variables.as_ref().map(|v| v.len()).unwrap_or(0)
                    ));
                    cols[1].add_space(8.0);
                    if cols[1].button("Restaurar esta versão").clicked() {
                        restore_id = Some(ver.id.clone());
                    }
                }
            });
        });

        self.show_versions_modal = open;
        if let Some(vid) = restore_id {
            match self.state.restore_version(&vid) {
                Ok(_) => {
                    self.show_versions_modal = false;
                    self.version_preview_texture = None;
                }
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn draw_css_profile_modal(&mut self, ctx: &egui::Context) {
        if !self.show_css_profile_modal {
            return;
        }
        let mut open = self.show_css_profile_modal;
        egui::Window::new("Perfil CSS Suportado (label-html / Blitz Offline)")
            .open(&mut open)
            .default_size([560.0, 420.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .show(ctx, |ui| {
                egui::ScrollArea::vertical().max_height(360.0).show(ui, |ui| {
                    ui.colored_label(Color32::from_rgb(52, 211, 153), "Suportado nativamente:");
                    for feat in SUPPORTED_CSS_FEATURES {
                        ui.small(format!("• {feat}"));
                    }
                    ui.add_space(6.0);
                    ui.colored_label(Color32::from_rgb(56, 189, 248), "Suporte parcial:");
                    for feat in PARTIAL_CSS_FEATURES {
                        ui.small(format!("• {feat}"));
                    }
                    ui.add_space(6.0);
                    ui.colored_label(
                        Color32::from_rgb(251, 191, 36),
                        "Fora do perfil / Bloqueado offline (avisos não bloqueantes):",
                    );
                    for feat in UNSUPPORTED_CSS_FEATURES {
                        ui.small(format!("• {feat}"));
                    }
                });
            });
        self.show_css_profile_modal = open;
    }

    fn draw_new_template_modal(&mut self, ctx: &egui::Context) {
        if !self.show_new_modal {
            return;
        }
        let mut open = self.show_new_modal;
        let mut create = false;
        egui::Window::new("Novo Modelo")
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
                ui.add_space(4.0);
                ui.horizontal(|ui| {
                    ui.label("Modo:");
                    ui.selectable_value(&mut self.new_template_mode, LabelMode::Canvas, "Canvas");
                    ui.selectable_value(&mut self.new_template_mode, LabelMode::Html, "HTML (CSS)");
                });
                ui.horizontal(|ui| {
                    ui.label("Perfil:");
                    egui::ComboBox::from_id_salt("new_template_profile")
                        .selected_text(
                            LABEL_PROFILES
                                .iter()
                                .find(|p| p.id == self.new_template_profile)
                                .map(|p| p.name)
                                .unwrap_or("50×30mm"),
                        )
                        .show_ui(ui, |ui| {
                            for p in &LABEL_PROFILES {
                                ui.selectable_value(
                                    &mut self.new_template_profile,
                                    p.id.to_string(),
                                    p.name,
                                );
                            }
                        });
                });
                ui.add_space(6.0);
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
            match self.state.create_blank_template_with_options(
                &self.new_template_name,
                self.new_template_mode,
                &self.new_template_profile,
            ) {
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
        let Some((target_id, target_name)) = self.delete_confirm_target.clone() else {
            return;
        };
        let mut open = true;
        let mut confirm = false;
        egui::Window::new("Excluir Modelo")
            .open(&mut open)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.label(format!(
                    "Deseja excluir permanentemente \"{target_name}\"?"
                ));
                ui.horizontal(|ui| {
                    if ui.button("Confirmar Exclusão").clicked() {
                        confirm = true;
                    }
                    if ui.button("Cancelar").clicked() {
                        self.delete_confirm_target = None;
                    }
                });
            });
        if !open {
            self.delete_confirm_target = None;
        }
        if confirm {
            match self.state.delete_template_by_id(&target_id) {
                Ok(_) => self.delete_confirm_target = None,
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
        self.poll_relay_background(&ctx);
        self.handle_shortcuts(&ctx);
        self.handle_dropped_files(&ctx);

        self.draw_top_bar(ui);
        self.draw_status_bar(ui);
        self.draw_tool_sidebar(ui);
        self.draw_right_sidebar(ui);
        match self.state.active_mode {
            LabelMode::Canvas => self.draw_canvas_workspace(ui),
            LabelMode::Html => self.draw_html_workspace(ui),
        }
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
