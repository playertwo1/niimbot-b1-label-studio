//! R7-M1 egui modal dialogs: Sequences, Dates, Guided QR Wizard, Quick Label, Label Settings, and Materials.

use eframe::egui;
use eframe::egui::{Color32, ColorImage, CornerRadius, Pos2, Rect, Sense, Stroke, StrokeKind, TextureHandle, TextureOptions, Vec2 as EguiVec2};
use label_core::geometry::{get_profile_by_id, LABEL_PROFILES};
use label_core::model::restore::{
    MAX_MATERIAL_NAME_LENGTH, MAX_MATERIAL_NOTES_LENGTH, MAX_OFFSET_X_DOTS, MAX_OFFSET_Y_DOTS,
    MIN_OFFSET_X_DOTS, MIN_OFFSET_Y_DOTS, SUPPORTED_BACKUP_PROFILES,
};
use label_core::model::{
    validate_material_config, CanvasNode, LabelCornerStyle, LabelDisplayOrientation,
    MaterialConfig, MaterialOrigin, MaterialTestStatus,
};
use label_core::qr::QrEcLevel;
use label_core::{format_text_fit_preview, TextFitResult};
use std::collections::BTreeMap;

use crate::dates::{
    calculate_date_fields, format_calendar_date, parse_flexible_date, today_calendar_date,
    DateFieldsOptions,
};
use crate::geometry::node_id;
use crate::preview::b1_bitmap_to_rgba;
use crate::qr_wizard::{
    analyze_qr_viability, build_qr_payload, validate_qr_state, QrContactFormat, QrPayloadMode,
    QrWifiAuth, QrWizardState,
};
use crate::quick_label::{
    load_quick_label_png_bytes, prepare_all_quick_label_options, prepare_quick_label_option,
    validate_quick_label_fields, QuickLabelFields, QuickLabelIcon, QuickLabelLayoutId,
    QuickLabelOption, QUICK_LABEL_MAX_TEXT_LEN,
};
use crate::sequences::{
    preview_sequence, validate_sequence_options, SequenceApplyMode, SequenceOptions,
    MAX_SEQUENCE_COUNT,
};
use crate::state::MaterialConfigDraft;
use crate::ui::LabelStudioApp;

#[derive(Debug, Clone)]
pub(crate) struct SequenceModalState {
    pub open: bool,
    pub is_custom_var: bool,
    pub selected_var: String,
    pub custom_var: String,
    pub prefix: String,
    pub suffix: String,
    pub start: i64,
    pub step: i64,
    pub count: i64,
    pub min_digits: i64,
    pub mode: SequenceApplyMode,
    pub confirm_replace: bool,
}

impl Default for SequenceModalState {
    fn default() -> Self {
        Self {
            open: false,
            is_custom_var: true,
            selected_var: "codigo".to_string(),
            custom_var: "codigo".to_string(),
            prefix: "CABO-".to_string(),
            suffix: String::new(),
            start: 1,
            step: 1,
            count: 50,
            min_digits: 3,
            mode: SequenceApplyMode::Replace,
            confirm_replace: false,
        }
    }
}

#[derive(Debug, Clone)]
pub(crate) struct DatesModalState {
    pub open: bool,
    pub base_date_input: String,
    pub target_base_var: String,
    pub include_expiry: bool,
    pub expiry_days: i64,
    pub target_expiry_var: String,
    pub include_review: bool,
    pub review_days: i64,
    pub target_review_var: String,
    pub apply_to_all_rows: bool,
}

impl Default for DatesModalState {
    fn default() -> Self {
        Self {
            open: false,
            base_date_input: format_calendar_date(today_calendar_date()),
            target_base_var: "fabricacao".to_string(),
            include_expiry: true,
            expiry_days: 30,
            target_expiry_var: "validade".to_string(),
            include_review: false,
            review_days: 180,
            target_review_var: "revisao".to_string(),
            apply_to_all_rows: true,
        }
    }
}

#[derive(Debug, Clone, Default)]
pub(crate) struct QrWizardModalState {
    pub open: bool,
    pub target_node_id: Option<String>,
    pub wizard: QrWizardState,
    pub show_password: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub(crate) enum QuickLabelStep {
    #[default]
    Fields,
    Options,
}

#[derive(Default)]
pub(crate) struct QuickLabelModalState {
    pub open: bool,
    pub step: QuickLabelStep,
    pub fields: QuickLabelFields,
    pub selected_layout: QuickLabelLayoutId,
    pub options: Vec<QuickLabelOption>,
    pub preview_textures: Vec<(QuickLabelLayoutId, TextureHandle)>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct MaterialModalState {
    pub open: bool,
    pub is_editing: bool,
    pub editing_id: Option<String>,
    pub draft: MaterialConfigDraft,
    pub delete_confirm_target: Option<(String, String)>,
    pub feedback: Option<String>,
    pub error: Option<String>,
}

pub(crate) fn r7_modal_frame(ctx: &egui::Context) -> egui::Frame {
    egui::Frame::window(&ctx.style_of(ctx.theme())).fill(Color32::from_rgb(28, 30, 36))
}

fn material_status_badge(status: MaterialTestStatus) -> (&'static str, Color32) {
    match status {
        MaterialTestStatus::Untested => ("Não testado", Color32::from_rgb(156, 163, 175)),
        MaterialTestStatus::TestedOk => ("✓ Aprovado em teste", Color32::from_rgb(52, 211, 153)),
        MaterialTestStatus::TestedFailed => ("✕ Falhou em teste", Color32::from_rgb(248, 113, 113)),
    }
}

fn format_signed_dots(val: f64) -> String {
    let rounded = val.round() as i32;
    if rounded > 0 {
        format!("+{rounded}")
    } else {
        format!("{rounded}")
    }
}

impl LabelStudioApp {
    pub(crate) fn open_sequence_modal(&mut self) {
        let first_var = self
            .state
            .template_variables
            .first()
            .map(|v| v.name.clone())
            .unwrap_or_else(|| "codigo".to_string());
        let has_vars = !self.state.template_variables.is_empty();
        self.seq_modal = SequenceModalState {
            open: true,
            is_custom_var: !has_vars,
            selected_var: first_var,
            custom_var: if has_vars {
                String::new()
            } else {
                "codigo".to_string()
            },
            mode: if self.state.print_rows.is_empty() {
                SequenceApplyMode::Replace
            } else {
                SequenceApplyMode::Append
            },
            confirm_replace: false,
            ..SequenceModalState::default()
        };
    }

    pub(crate) fn open_dates_modal(&mut self) {
        self.dates_modal = DatesModalState {
            open: true,
            ..DatesModalState::default()
        };
    }

    pub(crate) fn open_qr_wizard_modal(&mut self, target_node_id: Option<String>) {
        let (_, ch) = self.state.canvas_dims();
        let wizard = if let Some(ref tid) = target_node_id {
            if let Some(CanvasNode::Qr {
                content,
                width,
                error_correction_level,
                ..
            }) = self.state.nodes.iter().find(|n| node_id(n) == tid)
            {
                QrWizardState::from_initial(
                    content,
                    (*width).round().max(48.0) as u32,
                    error_correction_level.unwrap_or(QrEcLevel::M),
                    ch,
                )
            } else {
                QrWizardState::default()
            }
        } else {
            QrWizardState {
                target_size_dots: 120.min(ch.clamp(64, 240)),
                ..QrWizardState::default()
            }
        };

        self.qr_modal = QrWizardModalState {
            open: true,
            target_node_id,
            wizard,
            show_password: false,
        };
    }

    pub(crate) fn open_quick_label_modal(&mut self) {
        self.state.reload_personal_icons();
        self.quick_modal = QuickLabelModalState {
            open: true,
            ..QuickLabelModalState::default()
        };
    }

    pub(crate) fn open_material_modal(&mut self) {
        let _ = self.state.reload_material_configs();
        self.material_modal = MaterialModalState {
            open: true,
            draft: MaterialConfigDraft {
                profile_id: self.state.active_profile_id.clone(),
                ..MaterialConfigDraft::default()
            },
            ..MaterialModalState::default()
        };
    }

    pub(crate) fn draw_r7_modals(&mut self, ctx: &egui::Context) {
        self.draw_sequence_modal(ctx);
        self.draw_dates_modal(ctx);
        self.draw_qr_wizard_modal(ctx);
        self.draw_quick_label_modal(ctx);
        self.draw_label_settings_modal(ctx);
        self.draw_material_settings_modal(ctx);
    }

    fn draw_sequence_modal(&mut self, ctx: &egui::Context) {
        if !self.seq_modal.open {
            return;
        }
        let mut open = self.seq_modal.open;
        let existing_vars: Vec<String> = self
            .state
            .template_variables
            .iter()
            .map(|v| v.name.clone())
            .collect();
        let existing_row_count = self.state.print_rows.len();
        let mut trigger_apply: Option<(SequenceOptions, SequenceApplyMode)> = None;
        let mut close_clicked = false;

        egui::Window::new("Gerador de Numeração Sequencial")
            .open(&mut open)
            .fade_in(false)
            .frame(r7_modal_frame(ctx))
            .default_width(480.0)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.label("Variável de destino no lote:");
                if !existing_vars.is_empty() && !self.seq_modal.is_custom_var {
                    ui.horizontal(|ui| {
                        egui::ComboBox::from_id_salt("seq_var_combo")
                            .selected_text(&self.seq_modal.selected_var)
                            .width(260.0)
                            .show_ui(ui, |ui| {
                                for name in &existing_vars {
                                    ui.selectable_value(
                                        &mut self.seq_modal.selected_var,
                                        name.clone(),
                                        name,
                                    );
                                }
                            });
                        if ui.button("+ Nova").clicked() {
                            self.seq_modal.is_custom_var = true;
                        }
                    });
                } else {
                    ui.horizontal(|ui| {
                        ui.add(
                            egui::TextEdit::singleline(&mut self.seq_modal.custom_var)
                                .hint_text("Ex: codigo, serial")
                                .desired_width(260.0),
                        );
                        if !existing_vars.is_empty() && ui.button("Existentes").clicked() {
                            self.seq_modal.is_custom_var = false;
                        }
                    });
                }

                ui.add_space(6.0);
                ui.columns(2, |cols| {
                    cols[0].label("Prefixo (opcional):");
                    cols[0].add(
                        egui::TextEdit::singleline(&mut self.seq_modal.prefix)
                            .hint_text("Ex: CABO-"),
                    );
                    cols[1].label("Sufixo (opcional):");
                    cols[1].add(
                        egui::TextEdit::singleline(&mut self.seq_modal.suffix)
                            .hint_text("Ex: -A"),
                    );
                });

                ui.add_space(6.0);
                ui.columns(3, |cols| {
                    cols[0].label("Início:");
                    cols[0].add(
                        egui::DragValue::new(&mut self.seq_modal.start)
                            .range(0..=999_999_999)
                            .speed(1.0),
                    );
                    cols[1].label("Incremento (+):");
                    cols[1].add(
                        egui::DragValue::new(&mut self.seq_modal.step)
                            .range(1..=100_000)
                            .speed(1.0),
                    );
                    cols[2].label(format!("Quantidade (máx {MAX_SEQUENCE_COUNT}):"));
                    cols[2].add(
                        egui::DragValue::new(&mut self.seq_modal.count)
                            .range(1..=MAX_SEQUENCE_COUNT)
                            .speed(1.0),
                    );
                });

                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    ui.label("Mínimo de dígitos (zeros à esquerda):");
                    ui.add(
                        egui::DragValue::new(&mut self.seq_modal.min_digits)
                            .range(0..=10)
                            .speed(0.2),
                    );
                    ui.small("Ex: 3 dígitos -> 001");
                });

                let target_var = if self.seq_modal.is_custom_var {
                    self.seq_modal.custom_var.trim().to_string()
                } else {
                    self.seq_modal.selected_var.trim().to_string()
                };
                let opts = SequenceOptions {
                    target_variable: target_var,
                    prefix: self.seq_modal.prefix.clone(),
                    suffix: self.seq_modal.suffix.clone(),
                    start: self.seq_modal.start,
                    step: self.seq_modal.step,
                    count: self.seq_modal.count,
                    min_digits: self.seq_modal.min_digits,
                };
                let preview_res = preview_sequence(&opts);

                ui.add_space(6.0);
                egui::Frame::group(ui.style()).show(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.strong("Prévia da Sequência:");
                        if let Ok(ref prev) = preview_res {
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                ui.colored_label(
                                    Color32::from_rgb(96, 165, 250),
                                    format!("{} etiquetas", prev.count),
                                );
                            });
                        }
                    });
                    match &preview_res {
                        Ok(prev) => {
                            ui.horizontal(|ui| {
                                ui.small("Primeira:");
                                ui.colored_label(Color32::from_rgb(52, 211, 153), &prev.first);
                            });
                            if prev.count > 1 {
                                ui.horizontal(|ui| {
                                    ui.small("Última:");
                                    ui.colored_label(Color32::from_rgb(52, 211, 153), &prev.last);
                                });
                            }
                        }
                        Err(errs) => {
                            for err in errs {
                                ui.colored_label(Color32::from_rgb(248, 113, 113), format!("• {err}"));
                            }
                        }
                    }
                });

                if existing_row_count > 0 {
                    ui.add_space(6.0);
                    egui::Frame::group(ui.style()).show(ui, |ui| {
                        ui.strong(format!("O lote atual já possui {existing_row_count} linha(s):"));
                        ui.horizontal(|ui| {
                            if ui
                                .radio_value(
                                    &mut self.seq_modal.mode,
                                    SequenceApplyMode::Append,
                                    format!("Adicionar ao final (+{})", self.seq_modal.count.max(0)),
                                )
                                .changed()
                            {
                                self.seq_modal.confirm_replace = false;
                            }
                            ui.radio_value(
                                &mut self.seq_modal.mode,
                                SequenceApplyMode::Replace,
                                "Substituir linhas existentes",
                            );
                        });
                        if self.seq_modal.mode == SequenceApplyMode::Replace {
                            ui.checkbox(
                                &mut self.seq_modal.confirm_replace,
                                format!(
                                    "Confirmo substituir todas as {existing_row_count} linhas existentes."
                                ),
                            );
                        }
                    });
                }

                let valid = validate_sequence_options(&opts).is_ok();
                let can_apply = valid
                    && (existing_row_count == 0
                        || self.seq_modal.mode == SequenceApplyMode::Append
                        || self.seq_modal.confirm_replace);

                ui.separator();
                ui.horizontal(|ui| {
                    if ui.button("Cancelar").clicked() {
                        close_clicked = true;
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let btn_label = if existing_row_count > 0
                            && self.seq_modal.mode == SequenceApplyMode::Replace
                            && !self.seq_modal.confirm_replace
                        {
                            "Confirmar substituição"
                        } else {
                            "Gerar sequência"
                        };
                        if ui.add_enabled(can_apply, egui::Button::new(btn_label)).clicked() {
                            trigger_apply = Some((opts, self.seq_modal.mode));
                        }
                    });
                });
            });

        if close_clicked || !open {
            self.seq_modal.open = false;
        }
        if let Some((opts, mode)) = trigger_apply {
            match self.state.apply_sequence(&opts, mode) {
                Ok(_) => {
                    self.csv_editor_buf = self.state.export_csv_text();
                    self.seq_modal.open = false;
                }
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn draw_dates_modal(&mut self, ctx: &egui::Context) {
        if !self.dates_modal.open {
            return;
        }
        let mut open = self.dates_modal.open;
        let existing_rows_count = self.state.print_rows.len();
        let today = today_calendar_date();
        let mut trigger_apply: Option<(DateFieldsOptions, bool)> = None;
        let mut close_clicked = false;

        egui::Window::new("Assistente de Datas (Fabricação e Validade)")
            .open(&mut open)
            .fade_in(false)
            .frame(r7_modal_frame(ctx))
            .default_width(480.0)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.small(format!("Fuso local: {}", crate::dates::local_timezone_label()));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.colored_label(Color32::from_rgb(52, 211, 153), "Sem deslocamento UTC");
                    });
                });

                ui.add_space(4.0);
                egui::Frame::group(ui.style()).show(ui, |ui| {
                    ui.strong("Data-Base / Fabricação");
                    ui.columns(2, |cols| {
                        cols[0].label("Data (dd/MM/aaaa):");
                        cols[0].add(
                            egui::TextEdit::singleline(&mut self.dates_modal.base_date_input)
                                .hint_text("dd/MM/aaaa"),
                        );
                        cols[1].label("Variável de destino:");
                        cols[1].text_edit_singleline(&mut self.dates_modal.target_base_var);
                    });
                    if ui
                        .small_button(format!("Definir para hoje ({})", format_calendar_date(today)))
                        .clicked()
                    {
                        self.dates_modal.base_date_input = format_calendar_date(today);
                    }
                });

                ui.add_space(4.0);
                egui::Frame::group(ui.style()).show(ui, |ui| {
                    ui.checkbox(&mut self.dates_modal.include_expiry, "Calcular Data de Validade");
                    if self.dates_modal.include_expiry {
                        ui.columns(2, |cols| {
                            cols[0].label("Prazo (dias corridos):");
                            cols[0].add(
                                egui::DragValue::new(&mut self.dates_modal.expiry_days)
                                    .range(0..=36_500)
                                    .speed(1.0),
                            );
                            cols[1].label("Variável de destino:");
                            cols[1].text_edit_singleline(&mut self.dates_modal.target_expiry_var);
                        });
                    }
                });

                ui.add_space(4.0);
                egui::Frame::group(ui.style()).show(ui, |ui| {
                    ui.checkbox(
                        &mut self.dates_modal.include_review,
                        "Calcular Data de Revisão / Calibração",
                    );
                    if self.dates_modal.include_review {
                        ui.columns(2, |cols| {
                            cols[0].label("Prazo (dias corridos):");
                            cols[0].add(
                                egui::DragValue::new(&mut self.dates_modal.review_days)
                                    .range(0..=36_500)
                                    .speed(1.0),
                            );
                            cols[1].label("Variável de destino:");
                            cols[1].text_edit_singleline(&mut self.dates_modal.target_review_var);
                        });
                    }
                });

                let parsed_base = parse_flexible_date(&self.dates_modal.base_date_input);
                let calc_res = match parsed_base {
                    Some(base_date) => {
                        let opts = DateFieldsOptions {
                            base_date,
                            target_base_var: self.dates_modal.target_base_var.clone(),
                            include_expiry: self.dates_modal.include_expiry,
                            expiry_days: self.dates_modal.expiry_days,
                            target_expiry_var: self.dates_modal.target_expiry_var.clone(),
                            include_review: self.dates_modal.include_review,
                            review_days: self.dates_modal.review_days,
                            target_review_var: self.dates_modal.target_review_var.clone(),
                        };
                        calculate_date_fields(&opts).map(|res| (opts, res))
                    }
                    None => Err(vec![
                        "Informe a data-base no formato dd/MM/aaaa (ou yyyy-MM-dd) válida."
                            .to_string(),
                    ]),
                };

                ui.add_space(4.0);
                egui::Frame::group(ui.style()).show(ui, |ui| {
                    ui.strong("Prévia das Datas Calculadas:");
                    match &calc_res {
                        Ok((_, res)) => {
                            ui.horizontal(|ui| {
                                ui.small(format!("{}:", self.dates_modal.target_base_var.trim()));
                                ui.colored_label(
                                    Color32::from_rgb(52, 211, 153),
                                    &res.base_date_formatted,
                                );
                            });
                            if let Some(ref exp) = res.expiry_date_formatted {
                                ui.horizontal(|ui| {
                                    ui.small(format!(
                                        "{}:",
                                        self.dates_modal.target_expiry_var.trim()
                                    ));
                                    ui.colored_label(Color32::from_rgb(52, 211, 153), exp);
                                });
                            }
                            if let Some(ref rev) = res.review_date_formatted {
                                ui.horizontal(|ui| {
                                    ui.small(format!(
                                        "{}:",
                                        self.dates_modal.target_review_var.trim()
                                    ));
                                    ui.colored_label(Color32::from_rgb(52, 211, 153), rev);
                                });
                            }
                        }
                        Err(errs) => {
                            for err in errs {
                                ui.colored_label(
                                    Color32::from_rgb(248, 113, 113),
                                    format!("• {err}"),
                                );
                            }
                        }
                    }
                });

                if existing_rows_count > 1 {
                    ui.checkbox(
                        &mut self.dates_modal.apply_to_all_rows,
                        format!(
                            "Aplicar estas datas em todas as {existing_rows_count} linhas do lote"
                        ),
                    );
                }

                ui.separator();
                ui.horizontal(|ui| {
                    if ui.button("Cancelar").clicked() {
                        close_clicked = true;
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let valid = calc_res.is_ok();
                        if ui
                            .add_enabled(valid, egui::Button::new("Aplicar datas"))
                            .clicked()
                        {
                            if let Ok((opts, _)) = calc_res {
                                trigger_apply = Some((opts, self.dates_modal.apply_to_all_rows));
                            }
                        }
                    });
                });
            });

        if close_clicked || !open {
            self.dates_modal.open = false;
        }
        if let Some((opts, apply_all)) = trigger_apply {
            match self.state.apply_date_fields(&opts, apply_all) {
                Ok(_) => {
                    self.csv_editor_buf = self.state.export_csv_text();
                    self.dates_modal.open = false;
                }
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn draw_qr_wizard_modal(&mut self, ctx: &egui::Context) {
        if !self.qr_modal.open {
            return;
        }
        let mut open = self.qr_modal.open;
        let (_, max_canvas_h) = self.state.canvas_dims();
        let max_slider_h = max_canvas_h.clamp(64, 240);
        let mut trigger_apply: Option<(String, u32, QrEcLevel)> = None;
        let mut close_clicked = false;

        egui::Window::new("Assistente de QR Code Guiado (E12)")
            .open(&mut open)
            .fade_in(false)
            .frame(r7_modal_frame(ctx))
            .default_width(510.0)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    for (mode, lbl) in [
                        (QrPayloadMode::Url, "Link / URL"),
                        (QrPayloadMode::Wifi, "Rede Wi-Fi"),
                        (QrPayloadMode::Contact, "Contato (vCard / MECARD)"),
                        (QrPayloadMode::Text, "Texto"),
                    ] {
                        ui.selectable_value(&mut self.qr_modal.wizard.mode, mode, lbl);
                    }
                });
                ui.separator();

                match self.qr_modal.wizard.mode {
                    QrPayloadMode::Url => {
                        ui.label("Endereço Web (URL):");
                        ui.add(
                            egui::TextEdit::singleline(&mut self.qr_modal.wizard.url)
                                .hint_text("https://exemplo.com.br/item/123")
                                .desired_width(f32::INFINITY),
                        );
                        ui.small("URLs curtas geram QR Codes com menos módulos e maior legibilidade no papel térmico.");
                    }
                    QrPayloadMode::Wifi => {
                        ui.label("Nome da Rede (SSID):");
                        ui.add(
                            egui::TextEdit::singleline(&mut self.qr_modal.wizard.wifi_ssid)
                                .hint_text("Nome do Wi-Fi")
                                .desired_width(f32::INFINITY),
                        );
                        ui.add_space(4.0);
                        ui.columns(2, |cols| {
                            cols[0].label("Segurança:");
                            egui::ComboBox::from_id_salt("qr_wifi_auth")
                                .selected_text(self.qr_modal.wizard.wifi_auth.label())
                                .width(200.0)
                                .show_ui(&mut cols[0], |ui| {
                                    for auth in [QrWifiAuth::Wpa, QrWifiAuth::Wep, QrWifiAuth::Nopass] {
                                        ui.selectable_value(
                                            &mut self.qr_modal.wizard.wifi_auth,
                                            auth,
                                            auth.label(),
                                        );
                                    }
                                });
                            if self.qr_modal.wizard.wifi_auth != QrWifiAuth::Nopass {
                                cols[1].label("Senha:");
                                cols[1].horizontal(|ui| {
                                    ui.add(
                                        egui::TextEdit::singleline(
                                            &mut self.qr_modal.wizard.wifi_password,
                                        )
                                        .password(!self.qr_modal.show_password)
                                        .desired_width(145.0),
                                    );
                                    if ui
                                        .small_button(if self.qr_modal.show_password {
                                            "Ocultar"
                                        } else {
                                            "Exibir"
                                        })
                                        .clicked()
                                    {
                                        self.qr_modal.show_password = !self.qr_modal.show_password;
                                    }
                                });
                            }
                        });
                        ui.checkbox(
                            &mut self.qr_modal.wizard.wifi_hidden,
                            "Rede oculta (não transmite SSID publicamente)",
                        );
                        ui.colored_label(
                            Color32::from_rgb(251, 191, 36),
                            "Aviso: A senha fica codificada diretamente no QR Code e pode ser exportada nos backups.",
                        );
                    }
                    QrPayloadMode::Contact => {
                        ui.horizontal(|ui| {
                            ui.label("Formato:");
                            ui.radio_value(
                                &mut self.qr_modal.wizard.contact_format,
                                QrContactFormat::Mecard,
                                "MECARD (Compacto)",
                            );
                            ui.radio_value(
                                &mut self.qr_modal.wizard.contact_format,
                                QrContactFormat::Vcard,
                                "vCard 3.0",
                            );
                        });
                        ui.columns(2, |cols| {
                            cols[0].label("Nome completo *:");
                            cols[0].text_edit_singleline(&mut self.qr_modal.wizard.contact_name);
                            cols[1].label("Telefone:");
                            cols[1].text_edit_singleline(&mut self.qr_modal.wizard.contact_phone);
                        });
                        ui.columns(2, |cols| {
                            cols[0].label("E-mail:");
                            cols[0].text_edit_singleline(&mut self.qr_modal.wizard.contact_email);
                            cols[1].label("Empresa / Organização:");
                            cols[1].text_edit_singleline(&mut self.qr_modal.wizard.contact_org);
                        });
                        ui.label("Nota adicional:");
                        ui.add(
                            egui::TextEdit::singleline(&mut self.qr_modal.wizard.contact_note)
                                .desired_width(f32::INFINITY),
                        );
                    }
                    QrPayloadMode::Text => {
                        ui.label("Conteúdo de texto / variável ({{var}}):");
                        ui.add(
                            egui::TextEdit::multiline(&mut self.qr_modal.wizard.text)
                                .desired_rows(3)
                                .desired_width(f32::INFINITY),
                        );
                    }
                }

                ui.add_space(6.0);
                ui.columns(2, |cols| {
                    cols[0].label(format!(
                        "Tamanho no Canvas: {} px",
                        self.qr_modal.wizard.target_size_dots
                    ));
                    let mut sz = self.qr_modal.wizard.target_size_dots;
                    if cols[0]
                        .add(egui::Slider::new(&mut sz, 64..=max_slider_h).step_by(4.0))
                        .changed()
                    {
                        self.qr_modal.wizard.target_size_dots = sz;
                    }
                    cols[1].label("Correção de Erro:");
                    cols[1].horizontal(|ui| {
                        for (lvl, lbl) in [
                            (QrEcLevel::L, "L (7%)"),
                            (QrEcLevel::M, "M (15%)"),
                            (QrEcLevel::Q, "Q (25%)"),
                            (QrEcLevel::H, "H (30%)"),
                        ] {
                            ui.selectable_value(
                                &mut self.qr_modal.wizard.error_correction,
                                lvl,
                                lbl,
                            );
                        }
                    });
                });

                let payload = build_qr_payload(&self.qr_modal.wizard);
                let validation = validate_qr_state(&self.qr_modal.wizard);
                let viability = analyze_qr_viability(
                    &payload,
                    self.qr_modal.wizard.target_size_dots,
                    self.qr_modal.wizard.error_correction,
                    max_canvas_h,
                );

                ui.add_space(4.0);
                egui::Frame::group(ui.style()).show(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.strong("Análise de Leitura (§3.4):");
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if viability.is_viable {
                                ui.colored_label(
                                    Color32::from_rgb(52, 211, 153),
                                    "✓ Viável para B1",
                                );
                            } else {
                                ui.colored_label(
                                    Color32::from_rgb(248, 113, 113),
                                    "Densidade Inviável",
                                );
                            }
                        });
                    });
                    ui.columns(3, |cols| {
                        cols[0].small(format!(
                            "Matriz: {}×{} mód.",
                            viability.module_count, viability.module_count
                        ));
                        cols[1].small("Quiet Zone: +8 mód.");
                        cols[2].small(format!(
                            "Densidade: {:.1} dots/mód.",
                            viability.actual_dots_per_module
                        ));
                    });
                    for w in &viability.warnings {
                        ui.colored_label(Color32::from_rgb(251, 191, 36), format!("• {w}"));
                    }
                    ui.small("Payload bruto:");
                    let display_payload = if payload.is_empty() {
                        "(vazio)".to_string()
                    } else if payload.chars().count() > 88 {
                        let short: String = payload.chars().take(88).collect();
                        format!("{short}...")
                    } else {
                        payload.clone()
                    };
                    ui.monospace(display_payload);
                });

                if let Err(errs) = &validation {
                    for err in errs {
                        ui.colored_label(Color32::from_rgb(248, 113, 113), format!("• {err}"));
                    }
                }

                let can_insert = validation.is_ok() && viability.is_viable;
                ui.separator();
                ui.horizontal(|ui| {
                    if ui.button("Cancelar").clicked() {
                        close_clicked = true;
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let btn_text = if self.qr_modal.target_node_id.is_some() {
                            "Aplicar ao QR Code"
                        } else {
                            "Inserir QR Code"
                        };
                        if ui
                            .add_enabled(can_insert, egui::Button::new(btn_text))
                            .clicked()
                        {
                            trigger_apply = Some((
                                payload,
                                self.qr_modal.wizard.target_size_dots,
                                self.qr_modal.wizard.error_correction,
                            ));
                        }
                    });
                });
            });

        if close_clicked || !open {
            self.qr_modal.open = false;
        }
        if let Some((payload, size_dots, ec_level)) = trigger_apply {
            let target = self.qr_modal.target_node_id.clone();
            match self
                .state
                .apply_qr_wizard(target.as_deref(), payload, size_dots, ec_level)
            {
                Ok(_) => self.qr_modal.open = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
    }

    fn sync_quick_label_textures(&mut self, ctx: &egui::Context) {
        if self.quick_modal.preview_textures.len() == self.quick_modal.options.len()
            && !self.quick_modal.options.is_empty()
        {
            return;
        }
        self.quick_modal.preview_textures.clear();
        for opt in &self.quick_modal.options {
            let rgba = b1_bitmap_to_rgba(&opt.b1_bitmap);
            let img = ColorImage::from_rgba_unmultiplied(
                [opt.b1_bitmap.width as usize, opt.b1_bitmap.height as usize],
                &rgba,
            );
            let tex = ctx.load_texture(
                format!("quick_label_{:?}", opt.id),
                img,
                TextureOptions::NEAREST,
            );
            self.quick_modal.preview_textures.push((opt.id, tex));
        }
    }

    fn draw_quick_label_modal(&mut self, ctx: &egui::Context) {
        if !self.quick_modal.open {
            return;
        }
        self.sync_quick_label_textures(ctx);

        let mut open = self.quick_modal.open;
        let mut close_clicked = false;
        let mut trigger_continue = false;
        let mut trigger_apply_fit: Option<QuickLabelLayoutId> = None;
        let mut trigger_create = false;
        let personal_icons = self.state.personal_icons.clone();

        let title_str = match self.quick_modal.step {
            QuickLabelStep::Fields => "Criar etiqueta rápida (1 de 2 · Conteúdo)",
            QuickLabelStep::Options => "Criar etiqueta rápida (2 de 2 · Escolha uma composição)",
        };

        egui::Window::new(title_str)
            .open(&mut open)
            .fade_in(false)
            .frame(r7_modal_frame(ctx))
            .default_width(820.0)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.colored_label(
                    Color32::from_rgb(147, 197, 253),
                    "A etiqueta será criada como um novo modelo independente 50×30 mm. O modelo atual e seu rascunho serão preservados.",
                );
                ui.add_space(6.0);

                match self.quick_modal.step {
                    QuickLabelStep::Fields => {
                        ui.label("Título * (obrigatório):");
                        if ui
                            .add(
                                egui::TextEdit::singleline(&mut self.quick_modal.fields.title)
                                    .hint_text("Ex: CARREGADOR")
                                    .desired_width(f32::INFINITY),
                            )
                            .changed()
                        {
                            self.quick_modal.error = None;
                        }
                        ui.small(format!(
                            "{}/{} caracteres",
                            self.quick_modal.fields.title.chars().count(),
                            QUICK_LABEL_MAX_TEXT_LEN
                        ));

                        ui.add_space(4.0);
                        ui.label("Complemento (opcional):");
                        if ui
                            .add(
                                egui::TextEdit::singleline(&mut self.quick_modal.fields.complement)
                                    .hint_text("Ex: USB-C · 65 W")
                                    .desired_width(f32::INFINITY),
                            )
                            .changed()
                        {
                            self.quick_modal.error = None;
                        }
                        ui.small(format!(
                            "{}/{} caracteres",
                            self.quick_modal.fields.complement.chars().count(),
                            QUICK_LABEL_MAX_TEXT_LEN
                        ));

                        ui.add_space(6.0);
                        egui::Frame::group(ui.style()).show(ui, |ui| {
                            ui.strong("Ícone PNG local (opcional)");
                            ui.horizontal(|ui| {
                                if ui.button("Escolher PNG local...").clicked() {
                                    if let Some(path) = rfd::FileDialog::new()
                                        .set_title("Selecionar ícone PNG local")
                                        .add_filter("PNG", &["png"])
                                        .pick_file()
                                    {
                                        let fname = path
                                            .file_name()
                                            .and_then(|s| s.to_str())
                                            .unwrap_or("icone.png")
                                            .to_string();
                                        match std::fs::read(&path)
                                            .map_err(|e| e.to_string())
                                            .and_then(|b| load_quick_label_png_bytes(&b, &fname))
                                        {
                                            Ok(icon) => {
                                                self.quick_modal.fields.icon = Some(icon);
                                                self.quick_modal.error = None;
                                            }
                                            Err(e) => self.quick_modal.error = Some(e),
                                        }
                                    }
                                }
                                if self.quick_modal.fields.icon.is_some()
                                    && ui.button("Remover ícone").clicked()
                                {
                                    self.quick_modal.fields.icon = None;
                                }
                            });
                            if !personal_icons.is_empty() {
                                let selected_label = self
                                    .quick_modal
                                    .fields
                                    .icon
                                    .as_ref()
                                    .map(|i| i.name.clone())
                                    .unwrap_or_else(|| "Selecionar de Meus ícones...".to_string());
                                egui::ComboBox::from_id_salt("quick_label_personal_icon")
                                    .selected_text(selected_label)
                                    .width(260.0)
                                    .show_ui(ui, |ui| {
                                        for pi in &personal_icons {
                                            let lbl =
                                                format!("{} ({}×{} px)", pi.name, pi.width, pi.height);
                                            if ui.selectable_label(false, lbl).clicked() {
                                                self.quick_modal.fields.icon = Some(QuickLabelIcon {
                                                    src: pi.original_png.clone(),
                                                    width: pi.width,
                                                    height: pi.height,
                                                    name: pi.name.clone(),
                                                    b1_preparation: None,
                                                    icon_generation: pi.generation.clone(),
                                                });
                                                self.quick_modal.error = None;
                                            }
                                        }
                                    });
                            }
                            if let Some(ref ic) = self.quick_modal.fields.icon {
                                ui.small(format!("Selecionado: {} ({}×{} px)", ic.name, ic.width, ic.height));
                            } else {
                                ui.small("PNG local de até 10 MB; proporção preservada.");
                            }
                        });

                        if let Some(ref err) = self.quick_modal.error {
                            ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                        }

                        ui.separator();
                        ui.horizontal(|ui| {
                            if ui.button("Cancelar").clicked() {
                                close_clicked = true;
                            }
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui.button("Ver três composições").clicked() {
                                    trigger_continue = true;
                                }
                            });
                        });
                    }
                    QuickLabelStep::Options => {
                        ui.horizontal(|ui| {
                            let summary = if self.quick_modal.fields.complement.trim().is_empty() {
                                self.quick_modal.fields.title.trim().to_string()
                            } else {
                                format!(
                                    "{} / {}",
                                    self.quick_modal.fields.title.trim(),
                                    self.quick_modal.fields.complement.trim()
                                )
                            };
                            ui.strong(summary);
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui.button("Voltar aos campos").clicked() {
                                    self.quick_modal.step = QuickLabelStep::Fields;
                                    self.quick_modal.error = None;
                                }
                            });
                        });

                        ui.add_space(4.0);
                        ui.columns(3, |cols| {
                            for (idx, opt) in self.quick_modal.options.iter().enumerate() {
                                if idx >= cols.len() {
                                    break;
                                }
                                let col = &mut cols[idx];
                                let selected = self.quick_modal.selected_layout == opt.id;
                                egui::Frame::group(col.style())
                                    .stroke(Stroke::new(
                                        if selected { 2.0 } else { 1.0 },
                                        if selected {
                                            Color32::from_rgb(59, 130, 246)
                                        } else {
                                            Color32::from_rgb(63, 63, 70)
                                        },
                                    ))
                                    .show(col, |ui| {
                                        if ui
                                            .radio_value(
                                                &mut self.quick_modal.selected_layout,
                                                opt.id,
                                                opt.label,
                                            )
                                            .clicked()
                                        {
                                            self.quick_modal.error = None;
                                        }
                                        ui.small(opt.description);
                                        if let Some((_, tex)) = self
                                            .quick_modal
                                            .preview_textures
                                            .iter()
                                            .find(|(id, _)| *id == opt.id)
                                        {
                                            let sz = EguiVec2::new(216.0, 135.0);
                                            let (rect, _) =
                                                ui.allocate_exact_size(sz, Sense::hover());
                                            ui.painter().rect_filled(
                                                rect,
                                                CornerRadius::same(4),
                                                Color32::WHITE,
                                            );
                                            ui.painter().image(
                                                tex.id(),
                                                rect,
                                                Rect::from_min_max(
                                                    Pos2::ZERO,
                                                    Pos2::new(1.0, 1.0),
                                                ),
                                                Color32::WHITE,
                                            );
                                            ui.painter().rect_stroke(
                                                rect,
                                                CornerRadius::same(4),
                                                Stroke::new(1.0, Color32::from_rgb(82, 82, 91)),
                                                StrokeKind::Outside,
                                            );
                                        }
                                        if opt.text_overflow {
                                            let mut has_fit = false;
                                            for s in &opt.text_fit_suggestions {
                                                match &s.result {
                                                    TextFitResult::Fit {
                                                        font_size,
                                                        line_count,
                                                        ..
                                                    } if (*font_size as f64) < s.source_font_size => {
                                                        has_fit = true;
                                                        let who = if s.is_title {
                                                            "título"
                                                        } else {
                                                            "texto"
                                                        };
                                                        ui.colored_label(
                                                            Color32::from_rgb(251, 191, 36),
                                                            format!(
                                                                "Sugestão p/ {who}: {font_size} px ({line_count} linha(s))."
                                                            ),
                                                        );
                                                    }
                                                    TextFitResult::Impossible {
                                                        original_text,
                                                        minimum_font_size,
                                                        line_break_offsets,
                                                        ..
                                                    } => {
                                                        let preview = format_text_fit_preview(
                                                            original_text,
                                                            line_break_offsets,
                                                        );
                                                        ui.colored_label(
                                                            Color32::from_rgb(248, 113, 113),
                                                            format!(
                                                                "Não cabe (mín. {minimum_font_size} px): {preview}"
                                                            ),
                                                        );
                                                    }
                                                    _ => {}
                                                }
                                            }
                                            if has_fit
                                                && ui.small_button("Aplicar sugestão").clicked()
                                            {
                                                trigger_apply_fit = Some(opt.id);
                                            }
                                        }
                                    });
                            }
                        });

                        if let Some(ref err) = self.quick_modal.error {
                            ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                        }

                        let can_create = self
                            .quick_modal
                            .options
                            .iter()
                            .find(|o| o.id == self.quick_modal.selected_layout)
                            .is_some_and(|o| !o.text_overflow);

                        ui.separator();
                        ui.horizontal(|ui| {
                            if ui.button("Cancelar").clicked() {
                                close_clicked = true;
                            }
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui
                                    .add_enabled(
                                        can_create,
                                        egui::Button::new("Criar novo modelo 50×30"),
                                    )
                                    .clicked()
                                {
                                    trigger_create = true;
                                }
                            });
                        });
                    }
                }
            });

        if close_clicked || !open {
            self.quick_modal.open = false;
        }
        if trigger_continue {
            match validate_quick_label_fields(&self.quick_modal.fields).and_then(|()| {
                prepare_all_quick_label_options(
                    &mut self.state.preview_engine,
                    &self.quick_modal.fields,
                )
            }) {
                Ok(options) => {
                    self.quick_modal.options = options;
                    self.quick_modal.preview_textures.clear();
                    self.quick_modal.step = QuickLabelStep::Options;
                    self.quick_modal.error = None;
                }
                Err(e) => self.quick_modal.error = Some(e),
            }
        }
        if let Some(layout_id) = trigger_apply_fit {
            if let Some(opt) = self
                .quick_modal
                .options
                .iter()
                .find(|o| o.id == layout_id)
                .cloned()
            {
                let mut overrides = BTreeMap::new();
                for s in &opt.text_fit_suggestions {
                    if let TextFitResult::Fit { font_size, .. } = s.result {
                        if (font_size as f64) < s.source_font_size {
                            overrides.insert(s.node_index, font_size as f64);
                        }
                    }
                }
                if !overrides.is_empty() {
                    match prepare_quick_label_option(
                        &mut self.state.preview_engine,
                        &self.quick_modal.fields,
                        layout_id,
                        &overrides,
                    ) {
                        Ok(updated) => {
                            if let Some(slot) = self
                                .quick_modal
                                .options
                                .iter_mut()
                                .find(|o| o.id == layout_id)
                            {
                                *slot = updated;
                            }
                            self.quick_modal.preview_textures.clear();
                            self.quick_modal.selected_layout = layout_id;
                            self.quick_modal.error = None;
                        }
                        Err(e) => self.quick_modal.error = Some(e),
                    }
                }
            }
        }
        if trigger_create {
            if let Some(opt) = self
                .quick_modal
                .options
                .iter()
                .find(|o| o.id == self.quick_modal.selected_layout)
                .cloned()
            {
                if opt.text_overflow {
                    self.quick_modal.error = Some(
                        "O texto não cabe nesta composição. Aplique a sugestão ou reduza o conteúdo."
                            .to_string(),
                    );
                } else {
                    match self
                        .state
                        .create_quick_label(&self.quick_modal.fields.title, opt.nodes)
                    {
                        Ok(_) => {
                            self.csv_editor_buf = self.state.export_csv_text();
                            self.quick_modal.open = false;
                        }
                        Err(e) => self.quick_modal.error = Some(e),
                    }
                }
            }
        }
    }

    fn draw_label_settings_modal(&mut self, ctx: &egui::Context) {
        if !self.show_label_settings_modal {
            return;
        }
        let mut open = self.show_label_settings_modal;
        let mut close_clicked = false;
        let mut open_materials_clicked = false;

        let mut next_profile = self.state.active_profile_id.clone();
        let mut next_orient = self.state.active_orientation;
        let mut next_corner = self.state.active_corner_style;
        let mut next_density = self.state.active_density;
        let mut next_mat_id = self.state.active_material_config_id.clone();

        let profile_materials: Vec<MaterialConfig> = self
            .state
            .material_configs
            .iter()
            .filter(|m| m.profile_id == next_profile)
            .cloned()
            .collect();

        egui::Window::new("Configurações da Etiqueta")
            .open(&mut open)
            .fade_in(false)
            .frame(r7_modal_frame(ctx))
            .default_width(360.0)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.label("Perfil da etiqueta:");
                let cur_profile_name = get_profile_by_id(&next_profile).name;
                egui::ComboBox::from_id_salt("label_settings_profile")
                    .selected_text(cur_profile_name)
                    .width(280.0)
                    .show_ui(ui, |ui| {
                        for p in &LABEL_PROFILES {
                            ui.selectable_value(&mut next_profile, p.id.to_string(), p.name);
                        }
                    });

                ui.add_space(4.0);
                ui.label("Estilo de cantos:");
                ui.horizontal(|ui| {
                    ui.selectable_value(&mut next_corner, LabelCornerStyle::Rect, "Retos");
                    ui.selectable_value(
                        &mut next_corner,
                        LabelCornerStyle::Rounded,
                        "Arredondados",
                    );
                });

                ui.add_space(4.0);
                ui.label("Orientação de exibição:");
                ui.horizontal(|ui| {
                    ui.selectable_value(
                        &mut next_orient,
                        LabelDisplayOrientation::Landscape,
                        "Paisagem ↔",
                    );
                    ui.selectable_value(
                        &mut next_orient,
                        LabelDisplayOrientation::Portrait,
                        "Retrato ↕",
                    );
                });

                ui.add_space(4.0);
                ui.label(format!("Densidade padrão: {next_density}"));
                let mut d_i32 = next_density as i32;
                if ui.add(egui::Slider::new(&mut d_i32, 1..=5)).changed() {
                    next_density = d_i32 as u8;
                }

                ui.separator();
                ui.horizontal(|ui| {
                    ui.label("Material / Calibração:");
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.small_button("Gerenciar...").clicked() {
                            open_materials_clicked = true;
                        }
                    });
                });
                let cur_mat_label = next_mat_id
                    .as_deref()
                    .and_then(|id| profile_materials.iter().find(|m| m.id == id))
                    .map(|m| m.name.clone())
                    .unwrap_or_else(|| "Padrão (Sem calibração específica)".to_string());
                let prev_mat_id = next_mat_id.clone();
                egui::ComboBox::from_id_salt("label_settings_material")
                    .selected_text(cur_mat_label)
                    .width(280.0)
                    .show_ui(ui, |ui| {
                        ui.selectable_value(
                            &mut next_mat_id,
                            None,
                            "Padrão (Sem calibração específica)",
                        );
                        for m in &profile_materials {
                            let (badge, _) = material_status_badge(m.test_status);
                            ui.selectable_value(
                                &mut next_mat_id,
                                Some(m.id.clone()),
                                format!("{} ({badge})", m.name),
                            );
                        }
                    });
                if next_mat_id != prev_mat_id {
                    if let Some(ref chosen_id) = next_mat_id {
                        if let Some(mat) = profile_materials.iter().find(|m| &m.id == chosen_id) {
                            next_density = (mat.density as u8).clamp(1, 5);
                        }
                    }
                }

                if let Some(ref active_id) = next_mat_id {
                    if let Some(mat) = profile_materials.iter().find(|m| &m.id == active_id) {
                        let (status_txt, status_col) = material_status_badge(mat.test_status);
                        egui::Frame::group(ui.style()).show(ui, |ui| {
                            ui.colored_label(status_col, status_txt);
                            ui.small(format!(
                                "Deslocamento B1: X={} pt | Y={} pt",
                                format_signed_dots(mat.offset_x_dots),
                                format_signed_dots(mat.offset_y_dots)
                            ));
                        });
                    }
                }

                ui.separator();
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.button("Fechar").clicked() {
                        close_clicked = true;
                    }
                });
            });

        self.state.set_label_settings(
            &next_profile,
            next_orient,
            next_corner,
            next_density,
            next_mat_id,
        );
        self.show_label_settings_modal = open && !close_clicked;
        if open_materials_clicked {
            self.open_material_modal();
        }
    }

    fn draw_material_settings_modal(&mut self, ctx: &egui::Context) {
        if !self.material_modal.open {
            return;
        }
        let mut open = self.material_modal.open;
        let mut close_clicked = false;
        let materials = self.state.material_configs.clone();
        let active_mat_id = self.state.active_material_config_id.clone();

        let mut trigger_select: Option<String> = None;
        let mut trigger_duplicate: Option<String> = None;
        let mut trigger_delete: Option<String> = None;
        let mut trigger_save = false;

        egui::Window::new("Configurações de Materiais (E15)")
            .open(&mut open)
            .fade_in(false)
            .frame(r7_modal_frame(ctx))
            .default_width(620.0)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .resizable(false)
            .show(ctx, |ui| {
                ui.small("Densidade, deslocamento calibrado (janela B1 de 384 pts) e status de teste físico por material.");
                if let Some(ref fb) = self.material_modal.feedback {
                    ui.colored_label(Color32::from_rgb(52, 211, 153), fb);
                }
                if let Some(ref err) = self.material_modal.error {
                    ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                }
                ui.separator();

                if self.material_modal.is_editing {
                    let heading = if self.material_modal.editing_id.is_some() {
                        "Editar Material"
                    } else {
                        "Novo Material"
                    };
                    ui.strong(heading);
                    ui.label(format!(
                        "Nome / Referência * (máx {MAX_MATERIAL_NAME_LENGTH} chars):"
                    ));
                    ui.add(
                        egui::TextEdit::singleline(&mut self.material_modal.draft.name)
                            .hint_text("Ex: Vinil Fosco 50×30")
                            .desired_width(f32::INFINITY),
                    );

                    ui.columns(2, |cols| {
                        cols[0].label("Perfil da Etiqueta *:");
                        let prof_name = get_profile_by_id(&self.material_modal.draft.profile_id).name;
                        egui::ComboBox::from_id_salt("mat_edit_profile")
                            .selected_text(prof_name)
                            .width(240.0)
                            .show_ui(&mut cols[0], |ui| {
                                for p in &LABEL_PROFILES {
                                    ui.selectable_value(
                                        &mut self.material_modal.draft.profile_id,
                                        p.id.to_string(),
                                        p.name,
                                    );
                                }
                            });
                        cols[1].label(format!(
                            "Densidade Padrão ({}):",
                            self.material_modal.draft.density
                        ));
                        let mut dens = self.material_modal.draft.density as i32;
                        if cols[1].add(egui::Slider::new(&mut dens, 1..=5)).changed() {
                            self.material_modal.draft.density = dens as i64;
                        }
                    });

                    ui.columns(2, |cols| {
                        cols[0].label(format!(
                            "Deslocamento X ({} pts):",
                            self.material_modal.draft.offset_x_dots
                        ));
                        cols[0].add(
                            egui::DragValue::new(&mut self.material_modal.draft.offset_x_dots)
                                .range(MIN_OFFSET_X_DOTS as i32..=MAX_OFFSET_X_DOTS as i32)
                                .speed(1.0),
                        );
                        cols[0].small("Limite: ±32 pontos (~4 mm). Sem expandir 384 pts.");
                        cols[1].label(format!(
                            "Deslocamento Y ({} pts):",
                            self.material_modal.draft.offset_y_dots
                        ));
                        cols[1].add(
                            egui::DragValue::new(&mut self.material_modal.draft.offset_y_dots)
                                .range(MIN_OFFSET_Y_DOTS as i32..=MAX_OFFSET_Y_DOTS as i32)
                                .speed(1.0),
                        );
                        cols[1].small("Limite: ±64 pontos (~8 mm).");
                    });

                    ui.label("Status do Teste Físico:");
                    ui.horizontal(|ui| {
                        ui.radio_value(
                            &mut self.material_modal.draft.test_status,
                            MaterialTestStatus::Untested,
                            "Não testado",
                        );
                        ui.radio_value(
                            &mut self.material_modal.draft.test_status,
                            MaterialTestStatus::TestedOk,
                            "Aprovado em impressão real",
                        );
                        ui.radio_value(
                            &mut self.material_modal.draft.test_status,
                            MaterialTestStatus::TestedFailed,
                            "Falhou na B1",
                        );
                    });
                    ui.small("O aceite físico não é herdado automaticamente entre materiais.");

                    ui.label(format!(
                        "Observações (opcional, máx {MAX_MATERIAL_NOTES_LENGTH} chars):"
                    ));
                    ui.add(
                        egui::TextEdit::multiline(&mut self.material_modal.draft.notes)
                            .desired_rows(2)
                            .desired_width(f32::INFINITY),
                    );

                    let candidate = MaterialConfig {
                        id: "preview".to_string(),
                        name: self.material_modal.draft.name.trim().to_string(),
                        profile_id: self.material_modal.draft.profile_id.clone(),
                        density: self.material_modal.draft.density,
                        offset_x_dots: self.material_modal.draft.offset_x_dots as f64,
                        offset_y_dots: self.material_modal.draft.offset_y_dots as f64,
                        notes: if self.material_modal.draft.notes.trim().is_empty() {
                            None
                        } else {
                            Some(self.material_modal.draft.notes.trim().to_string())
                        },
                        origin: MaterialOrigin::LocalCreated,
                        test_status: self.material_modal.draft.test_status,
                        created_at: String::new(),
                        updated_at: String::new(),
                        extra: BTreeMap::new(),
                    };
                    let check = validate_material_config(&candidate, &SUPPORTED_BACKUP_PROFILES);
                    if !check.valid {
                        for err in &check.errors {
                            ui.colored_label(Color32::from_rgb(248, 113, 113), format!("• {err}"));
                        }
                    }

                    ui.separator();
                    ui.horizontal(|ui| {
                        if ui.button("Cancelar").clicked() {
                            self.material_modal.is_editing = false;
                            self.material_modal.error = None;
                        }
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui
                                .add_enabled(check.valid, egui::Button::new("Salvar Material"))
                                .clicked()
                            {
                                trigger_save = true;
                            }
                        });
                    });
                } else {
                    ui.horizontal(|ui| {
                        ui.small(format!("{} material(is) cadastrado(s)", materials.len()));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui.button("+ Novo Material").clicked() {
                                self.material_modal.editing_id = None;
                                self.material_modal.draft = MaterialConfigDraft {
                                    profile_id: self.state.active_profile_id.clone(),
                                    ..MaterialConfigDraft::default()
                                };
                                self.material_modal.is_editing = true;
                                self.material_modal.feedback = None;
                                self.material_modal.error = None;
                            }
                        });
                    });

                    egui::ScrollArea::vertical()
                        .max_height(340.0)
                        .auto_shrink([false, true])
                        .show(ui, |ui| {
                            ui.set_min_width(ui.available_width());
                            for mat in &materials {
                                let is_selected = active_mat_id.as_deref() == Some(mat.id.as_str());
                                let (badge_txt, badge_col) = material_status_badge(mat.test_status);
                                let prof_name = get_profile_by_id(&mat.profile_id).name;

                                egui::Frame::group(ui.style())
                                    .stroke(Stroke::new(
                                        if is_selected { 2.0 } else { 1.0 },
                                        if is_selected {
                                            Color32::from_rgb(59, 130, 246)
                                        } else {
                                            Color32::from_rgb(63, 63, 70)
                                        },
                                    ))
                                    .show(ui, |ui| {
                                        ui.horizontal(|ui| {
                                            ui.strong(&mat.name);
                                            if is_selected {
                                                ui.colored_label(
                                                    Color32::from_rgb(96, 165, 250),
                                                    "[Ativo]",
                                                );
                                            }
                                            ui.colored_label(badge_col, badge_txt);
                                            ui.with_layout(
                                                egui::Layout::right_to_left(egui::Align::Center),
                                                |ui| {
                                                    if mat.origin != MaterialOrigin::Default
                                                        && ui.small_button("Excluir").clicked()
                                                    {
                                                        self.material_modal.delete_confirm_target =
                                                            Some((mat.id.clone(), mat.name.clone()));
                                                    }
                                                    if ui.small_button("Duplicar").clicked() {
                                                        trigger_duplicate = Some(mat.id.clone());
                                                    }
                                                    if ui.small_button("Editar").clicked() {
                                                        self.material_modal.editing_id =
                                                            Some(mat.id.clone());
                                                        self.material_modal.draft =
                                                            MaterialConfigDraft {
                                                                name: mat.name.clone(),
                                                                profile_id: mat.profile_id.clone(),
                                                                density: mat.density,
                                                                offset_x_dots: mat
                                                                    .offset_x_dots
                                                                    .round()
                                                                    as i32,
                                                                offset_y_dots: mat
                                                                    .offset_y_dots
                                                                    .round()
                                                                    as i32,
                                                                notes: mat
                                                                    .notes
                                                                    .clone()
                                                                    .unwrap_or_default(),
                                                                test_status: mat.test_status,
                                                            };
                                                        self.material_modal.is_editing = true;
                                                        self.material_modal.feedback = None;
                                                        self.material_modal.error = None;
                                                    }
                                                    if ui
                                                        .small_button(if is_selected {
                                                            "Selecionado"
                                                        } else {
                                                            "Selecionar"
                                                        })
                                                        .clicked()
                                                    {
                                                        trigger_select = Some(mat.id.clone());
                                                    }
                                                },
                                            );
                                        });
                                        ui.small(format!(
                                            "Perfil: {prof_name} · Densidade: {} · Offset: X={} pt, Y={} pt",
                                            mat.density,
                                            format_signed_dots(mat.offset_x_dots),
                                            format_signed_dots(mat.offset_y_dots)
                                        ));
                                        if let Some(ref notes) = mat.notes {
                                            ui.small(format!("\"{notes}\""));
                                        }
                                    });
                            }
                        });

                    if let Some((del_id, del_name)) = self.material_modal.delete_confirm_target.clone() {
                        ui.separator();
                        ui.horizontal(|ui| {
                            ui.colored_label(
                                Color32::from_rgb(248, 113, 113),
                                format!("Excluir \"{del_name}\"?"),
                            );
                            if ui.small_button("Confirmar exclusão").clicked() {
                                trigger_delete = Some(del_id);
                            }
                            if ui.small_button("Cancelar").clicked() {
                                self.material_modal.delete_confirm_target = None;
                            }
                        });
                    }

                    ui.separator();
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.button("Fechar").clicked() {
                            close_clicked = true;
                        }
                    });
                }
            });

        self.material_modal.open = open && !close_clicked;

        if trigger_save {
            let editing_id = self.material_modal.editing_id.clone();
            let draft = self.material_modal.draft.clone();
            match self
                .state
                .save_material_config(draft, editing_id.as_deref())
            {
                Ok(saved) => {
                    self.material_modal.is_editing = false;
                    self.material_modal.error = None;
                    self.material_modal.feedback =
                        Some(format!("Material \"{}\" salvo com sucesso.", saved.name));
                }
                Err(e) => self.material_modal.error = Some(e),
            }
        }
        if let Some(id) = trigger_select {
            match self.state.select_material_config(Some(&id)) {
                Ok(()) => self.material_modal.open = false,
                Err(e) => self.material_modal.error = Some(e),
            }
        }
        if let Some(id) = trigger_duplicate {
            match self.state.duplicate_material_config(&id) {
                Ok(copy) => {
                    self.material_modal.error = None;
                    self.material_modal.feedback =
                        Some(format!("Material duplicado como \"{}\".", copy.name));
                }
                Err(e) => self.material_modal.error = Some(e),
            }
        }
        if let Some(id) = trigger_delete {
            match self.state.delete_material_config(&id) {
                Ok(()) => {
                    self.material_modal.delete_confirm_target = None;
                    self.material_modal.error = None;
                    self.material_modal.feedback = Some("Material excluído.".to_string());
                }
                Err(e) => {
                    self.material_modal.delete_confirm_target = None;
                    self.material_modal.error = Some(e);
                }
            }
        }
    }
}
