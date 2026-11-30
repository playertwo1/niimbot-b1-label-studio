//! R7-M2 egui modal dialogs: Editable Label Composition, B1 Icon Preparation,
//! Upgraded Icons + My Icons + ChatGPT Prompt, Print Basket, Relay Settings, and About/Notices.

use base64::Engine as _;
use eframe::egui;
use eframe::egui::{
    Color32, ColorImage, CornerRadius, Pos2, Rect, Stroke, StrokeKind, TextureHandle,
    TextureOptions, Vec2 as EguiVec2,
};
use label_assets::icon_prompt::{build_icon_prompt, Simplification, Style, Variation};
use label_assets::icons::{categories as icon_categories, curated_icons, search_curated};
use label_core::model::{
    CanvasNode, IconGenerationMetadata, IconSource, ImageB1Preparation, NormalizedIconCrop,
    PersonalIcon,
};
use label_store::BasketItemStatus;
use std::collections::{BTreeSet, HashMap};

use crate::about::{about_summary, bundled_fonts, parsed_third_party_crates, THIRD_PARTY_NOTICES_MD};
use crate::compose::{
    build_label_composition_icon_prompt, build_label_composition_prompt, parse_label_composition,
    to_canvas_nodes, ComposeIconSlotInput, LabelCompositionObject,
};
use crate::icon_prepare::{
    clamp_normalized_crop, decode_image_src_to_rgba, format_b1_diagnostics, run_icon_b1_preview,
    DecodedIconSource,
};
use crate::modals_r7::r7_modal_frame;
use crate::preview::b1_bitmap_to_rgba;
use crate::print::PrintReviewSession;
use crate::quick_label::load_quick_label_png_bytes;
use crate::relay_host::{
    generate_random_relay_token, parse_ui_relay_port, RelaySettings,
};
use crate::state::PersonalIconImportRequest;
use crate::ui::LabelStudioApp;

const MASTER_100_PROMPT: &str = "Crie uma coleção de 100 ícones / pictogramas vetoriais minimalistas monocromáticos em alto contraste, organizados para impressão térmica 1-bit (preto e branco puro) em etiquetas NIIMBOT B1 (203 DPI).\n\nREGRAS TÉCNICAS OBRIGATÓRIAS:\n1. Cores estritas: Desenho 100% PRETO SÓLIDO (#000000) sobre fundo 100% BRANCO PURO (#FFFFFF).\n2. Sem cinza, sem degradê, sem sombreados, sem texturas, sem 3D e sem anti-aliasing borrado.\n3. Traço espesso e uniforme (mínimo de 3 a 4 pixels de espessura aparente) para garantir que as linhas não quebrem na cabeça térmica.\n4. NENHUM texto, letra, número ou palavra desenhada dentro ou fora dos ícones. Apenas formas geométricas e silhuetas puras.\n5. Sem logotipos de marcas comerciais, personagens protegidos por direitos autorais ou símbolos proprietários.";

#[derive(Debug, Clone, Default)]
pub(crate) struct ComposeModalState {
    pub open: bool,
    pub description: String,
    pub json: String,
    pub slots: Vec<Option<ComposeIconSlotInput>>,
    pub show_main_prompt: bool,
    pub open_slot_prompt: Option<usize>,
    pub feedback: Option<String>,
    pub error: Option<String>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) struct IconPreviewCacheKey {
    obj_w: u32,
    obj_h: u32,
    crop_x: i32,
    crop_y: i32,
    crop_w: i32,
    crop_h: i32,
    threshold: u8,
    thickening: u8,
}

#[derive(Clone)]
pub(crate) struct IconPrepareModalState {
    pub open: bool,
    pub target_node_id: Option<String>,
    pub object_width: u32,
    pub object_height: u32,
    pub crop: NormalizedIconCrop,
    pub threshold: u8,
    pub thickening: u8,
    pub zoom: u8,
    pub decoded_source: Option<DecodedIconSource>,
    pub source_tex: Option<TextureHandle>,
    pub b1_tex: Option<TextureHandle>,
    pub last_preview_key: Option<IconPreviewCacheKey>,
    pub last_diagnostics: Vec<(bool, String)>,
    pub load_error: Option<String>,
}

impl Default for IconPrepareModalState {
    fn default() -> Self {
        Self {
            open: false,
            target_node_id: None,
            object_width: 64,
            object_height: 64,
            crop: NormalizedIconCrop::default(),
            threshold: 128,
            thickening: 0,
            zoom: 2,
            decoded_source: None,
            source_tex: None,
            b1_tex: None,
            last_preview_key: None,
            last_diagnostics: Vec::new(),
            load_error: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub(crate) enum IconsModalTab {
    #[default]
    Curated,
    Mine,
    ChatGpt,
}

#[derive(Clone)]
pub(crate) struct PersonalIconsUiState {
    pub tab: IconsModalTab,
    pub search: String,
    pub category_filter: String,
    pub favorites_only: bool,
    pub import_name: String,
    pub import_categories: String,
    pub selected_file_path: Option<String>,
    pub selected_file_bytes: Option<Vec<u8>>,
    pub selected_is_svg: bool,
    pub svg_threshold: u8,
    pub svg_thickening: u8,
    pub editing_id: Option<String>,
    pub edit_name: String,
    pub edit_categories: String,
    pub pending_generation: Option<IconGenerationMetadata>,
    pub chatgpt_desc: String,
    pub chatgpt_style: Style,
    pub chatgpt_simp: Simplification,
    pub chatgpt_var: Variation,
    pub copy_feedback: Option<String>,
    pub status: Option<String>,
    pub error: Option<String>,
    pub textures: HashMap<String, TextureHandle>,
}

impl Default for PersonalIconsUiState {
    fn default() -> Self {
        Self {
            tab: IconsModalTab::Curated,
            search: String::new(),
            category_filter: "Todas".to_string(),
            favorites_only: false,
            import_name: String::new(),
            import_categories: "Pessoal".to_string(),
            selected_file_path: None,
            selected_file_bytes: None,
            selected_is_svg: false,
            svg_threshold: 128,
            svg_thickening: 0,
            editing_id: None,
            edit_name: String::new(),
            edit_categories: String::new(),
            pending_generation: None,
            chatgpt_desc: String::new(),
            chatgpt_style: Style::Silhueta,
            chatgpt_simp: Simplification::Alta,
            chatgpt_var: Variation::V1,
            copy_feedback: None,
            status: None,
            error: None,
            textures: HashMap::new(),
        }
    }
}

#[derive(Clone, Default)]
pub(crate) struct BasketModalState {
    pub open: bool,
    pub confirm_clear: bool,
    pub error: Option<String>,
    pub thumbs: HashMap<String, TextureHandle>,
}

#[derive(Clone)]
pub(crate) struct RelaySettingsModalState {
    pub open: bool,
    pub enabled: bool,
    pub port_input: String,
    pub token_input: String,
    pub backend_url_input: String,
    pub feedback: Option<String>,
    pub error: Option<String>,
}

impl Default for RelaySettingsModalState {
    fn default() -> Self {
        Self {
            open: false,
            enabled: false,
            port_input: "8000".to_string(),
            token_input: String::new(),
            backend_url_input: String::new(),
            feedback: None,
            error: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub(crate) enum AboutModalTab {
    #[default]
    SummaryFonts,
    Icons,
    CratesAndMpl,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct AboutModalState {
    pub open: bool,
    pub tab: AboutModalTab,
    pub crate_filter: String,
    pub show_raw_notices: bool,
}

fn ensure_png_data_url_texture(
    ctx: &egui::Context,
    cache: &mut HashMap<String, TextureHandle>,
    id: &str,
    data_url: &str,
) -> Option<TextureHandle> {
    if let Some(tex) = cache.get(id) {
        return Some(tex.clone());
    }
    let b64 = data_url.split_once(',')?.1;
    if b64.len() > label_core::limits::MAX_IMAGE_DATA_URI_BYTES {
        return None;
    }
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).ok()?;
    let img = crate::preview::decode_bounded_image(&bytes, None)
        .ok()?
        .to_rgba8();
    let (w, h) = img.dimensions();
    let color = ColorImage::from_rgba_unmultiplied([w as usize, h as usize], &img.into_raw());
    let tex = ctx.load_texture(format!("r7_thumb_{id}"), color, TextureOptions::NEAREST);
    cache.insert(id.to_string(), tex.clone());
    Some(tex)
}

fn ensure_basket_bitmap_texture(
    ctx: &egui::Context,
    cache: &mut HashMap<String, TextureHandle>,
    id: &str,
    bitmap: &[u8],
    width: u32,
    height: u32,
) -> Option<TextureHandle> {
    if let Some(tex) = cache.get(id) {
        return Some(tex.clone());
    }
    if width == 0 || height == 0 || bitmap.len() != (width as usize).saturating_mul(height as usize) {
        return None;
    }
    let mut rgba = Vec::with_capacity(bitmap.len() * 4);
    for &px in bitmap {
        let c = if px < 128 { 0 } else { 255 };
        rgba.extend_from_slice(&[c, c, c, 255]);
    }
    let img = ColorImage::from_rgba_unmultiplied([width as usize, height as usize], &rgba);
    let tex = ctx.load_texture(format!("basket_thumb_{id}"), img, TextureOptions::NEAREST);
    cache.insert(id.to_string(), tex.clone());
    Some(tex)
}

impl LabelStudioApp {
    pub(crate) fn open_compose_modal(&mut self) {
        self.state.reload_personal_icons();
        self.compose_modal.open = true;
        self.compose_modal.feedback = None;
        self.compose_modal.error = None;
    }

    pub(crate) fn open_icon_prepare_modal(&mut self, node_id: &str) {
        let Some(CanvasNode::Image {
            width,
            height,
            src,
            b1_preparation,
            ..
        }) = self.state.nodes.iter().find(|n| crate::geometry::node_id(n) == node_id).cloned()
        else {
            self.state.error_message = Some("Selecione uma imagem ou ícone antes de preparar para B1.".to_string());
            return;
        };

        let mut st = IconPrepareModalState {
            open: true,
            target_node_id: Some(node_id.to_string()),
            object_width: (width.round() as u32).clamp(1, 1200),
            object_height: (height.round() as u32).clamp(1, 1200),
            crop: b1_preparation
                .as_ref()
                .map(|p| clamp_normalized_crop(p.crop.clone()))
                .unwrap_or_default(),
            threshold: b1_preparation.as_ref().map_or(128, |p| p.threshold),
            thickening: b1_preparation.as_ref().map_or(0, |p| p.thickening.min(2)),
            zoom: 2,
            ..IconPrepareModalState::default()
        };

        match decode_image_src_to_rgba(&src) {
            Ok(decoded) => st.decoded_source = Some(decoded),
            Err(e) => st.load_error = Some(e),
        }
        self.icon_prepare_modal = st;
    }

    pub(crate) fn open_basket_modal(&mut self) {
        self.state.reload_basket_items();
        self.basket_modal.open = true;
        self.basket_modal.confirm_clear = false;
        self.basket_modal.error = None;
    }

    pub(crate) fn open_relay_settings_modal(&mut self) {
        self.state.reload_relay_settings();
        self.relay_modal = RelaySettingsModalState {
            open: true,
            enabled: self.state.relay_settings.enabled,
            port_input: self.state.relay_settings.port.to_string(),
            token_input: self.state.relay_settings.token.clone().unwrap_or_default(),
            backend_url_input: self.state.relay_settings.backend_url.clone(),
            feedback: None,
            error: None,
        };
    }

    pub(crate) fn open_about_modal(&mut self) {
        self.about_modal.open = true;
    }

    pub(crate) fn draw_r7_m2_modals(&mut self, ctx: &egui::Context) {
        self.draw_compose_modal(ctx);
        self.draw_icon_prepare_modal(ctx);
        self.draw_icons_modal_upgraded(ctx);
        self.draw_basket_modal(ctx);
        self.draw_relay_settings_modal(ctx);
        self.draw_about_modal(ctx);
    }

    // -------------------------------------------------------------------------
    // 1. Composição editável com ChatGPT manual (LabelComposeModal.tsx)
    // -------------------------------------------------------------------------
    fn draw_compose_modal(&mut self, ctx: &egui::Context) {
        if !self.compose_modal.open {
            return;
        }
        let (cw, ch) = self.state.canvas_dims();
        let profile_name = self.state.active_profile_id.clone();
        let personal_icons = self.state.personal_icons.clone();

        let prompt_res = build_label_composition_prompt(
            &self.compose_modal.description,
            &profile_name,
            cw,
            ch,
        );
        let parsed = if self.compose_modal.json.trim().is_empty() {
            None
        } else {
            Some(parse_label_composition(&self.compose_modal.json, cw, ch))
        };

        let icon_slots_meta: Vec<(String, u32, u32)> = match &parsed {
            Some(Ok(comp)) => comp
                .objects
                .iter()
                .filter_map(|o| match o {
                    LabelCompositionObject::Icon {
                        description,
                        width,
                        height,
                        ..
                    } => Some((description.clone(), *width, *height)),
                    LabelCompositionObject::Text { .. } => None,
                })
                .collect(),
            _ => Vec::new(),
        };
        if self.compose_modal.slots.len() != icon_slots_meta.len() {
            self.compose_modal.slots.resize(icon_slots_meta.len(), None);
        }

        let mut open = self.compose_modal.open;
        let mut close_clicked = false;
        let mut insert_clicked = false;
        let mut copy_main_prompt = false;
        let mut copy_slot_prompt: Option<(usize, String)> = None;
        let mut pick_png_for_slot: Option<usize> = None;

        egui::Window::new("Compor etiqueta com ChatGPT")
            .open(&mut open)
            .default_size([700.0, 620.0])
            .max_height(740.0)
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .frame(r7_modal_frame(ctx))
            .fade_in(false)
            .show(ctx, |ui| {
                egui::ScrollArea::vertical()
                    .id_salt("compose_modal_scroll")
                    .max_height(550.0)
                    .show(ui, |ui| {
                        ui.small(format!(
                            "Perfil ativo: {profile_name} · canvas {cw} × {ch} px · Fluxo 100% manual/offline"
                        ));
                        ui.label(
                            "1) Descreva a etiqueta (várias faixas/tiras ou objetos), copie o prompt e cole no ChatGPT externo. 2) Cole o JSON puro retornado abaixo e associe os PNGs dos ícones.",
                        );

                        ui.add_space(6.0);
                        ui.label("Descrição da etiqueta (máx. 500 chars):");
                        ui.add(
                            egui::TextEdit::multiline(&mut self.compose_modal.description)
                                .desired_rows(2)
                                .desired_width(f32::INFINITY)
                                .hint_text("Ex.: etiqueta para carregador USB-C com raio e texto CARREGADOR"),
                        );
                        ui.horizontal(|ui| {
                            if ui
                                .add_enabled(
                                    prompt_res.is_ok(),
                                    egui::Button::new("Copiar prompt completo"),
                                )
                                .clicked()
                            {
                                copy_main_prompt = true;
                            }
                            if ui
                                .add_enabled(
                                    prompt_res.is_ok(),
                                    egui::Button::new(if self.compose_modal.show_main_prompt {
                                        "Ocultar prompt"
                                    } else {
                                        "Ver prompt"
                                    }),
                                )
                                .clicked()
                            {
                                self.compose_modal.show_main_prompt =
                                    !self.compose_modal.show_main_prompt;
                            }
                            ui.small(format!(
                                "{}/500",
                                self.compose_modal.description.chars().count()
                            ));
                        });
                        if let Some(ref fb) = self.compose_modal.feedback {
                            ui.colored_label(Color32::from_rgb(52, 211, 153), fb);
                        }
                        if self.compose_modal.show_main_prompt {
                            if let Ok(ref ptxt) = prompt_res {
                                let mut ro = ptxt.clone();
                                ui.add(
                                    egui::TextEdit::multiline(&mut ro)
                                        .desired_rows(5)
                                        .desired_width(f32::INFINITY)
                                        .font(egui::TextStyle::Monospace),
                                );
                            }
                        }

                        ui.separator();
                        ui.label("JSON puro da composição (sem cercas ```json):");
                        let json_resp = ui.add(
                            egui::TextEdit::multiline(&mut self.compose_modal.json)
                                .desired_rows(7)
                                .desired_width(f32::INFINITY)
                                .font(egui::TextStyle::Monospace)
                                .hint_text("Cole aqui o JSON v1 retornado pelo ChatGPT"),
                        );
                        if json_resp.changed() {
                            self.compose_modal.slots.clear();
                            self.compose_modal.open_slot_prompt = None;
                            self.compose_modal.error = None;
                        }

                        match &parsed {
                            Some(Ok(comp)) => {
                                ui.colored_label(
                                    Color32::from_rgb(52, 211, 153),
                                    format!(
                                        "JSON validado: {} objeto(s) e {} slot(s) de PNG.",
                                        comp.objects.len(),
                                        icon_slots_meta.len()
                                    ),
                                );
                            }
                            Some(Err(err)) => {
                                ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                            }
                            None => {}
                        }

                        for (idx, (desc, sw, sh)) in icon_slots_meta.iter().enumerate() {
                            ui.add_space(4.0);
                            egui::Frame::group(ui.style()).show(ui, |ui| {
                                ui.strong(format!("Slot de PNG {}: {}", idx + 1, desc));
                                ui.small(format!("Área no layout: {sw} × {sh} px"));
                                ui.horizontal_wrapped(|ui| {
                                    if let Ok(iprompt) =
                                        build_label_composition_icon_prompt(desc, *sw, *sh)
                                    {
                                        if ui.button("Copiar prompt alternativo do PNG").clicked()
                                        {
                                            copy_slot_prompt = Some((idx, iprompt.clone()));
                                        }
                                        if ui.button("Ver/ocultar prompt PNG").clicked() {
                                            self.compose_modal.open_slot_prompt =
                                                if self.compose_modal.open_slot_prompt == Some(idx) {
                                                    None
                                                } else {
                                                    Some(idx)
                                                };
                                        }
                                    }
                                    if ui.button("Importar PNG local...").clicked() {
                                        pick_png_for_slot = Some(idx);
                                    }
                                    if !personal_icons.is_empty() {
                                        let cur_name = self.compose_modal.slots[idx]
                                            .as_ref()
                                            .map(|s| s.name.as_str())
                                            .unwrap_or("Escolher de Meus ícones...");
                                        egui::ComboBox::from_id_salt(("compose_personal_slot", idx))
                                            .selected_text(cur_name)
                                            .width(200.0)
                                            .show_ui(ui, |ui| {
                                                for pi in &personal_icons {
                                                    if ui
                                                        .selectable_label(
                                                            false,
                                                            format!("{} ({}×{})", pi.name, pi.width, pi.height),
                                                        )
                                                        .clicked()
                                                    {
                                                        self.compose_modal.slots[idx] =
                                                            Some(ComposeIconSlotInput {
                                                                name: pi.name.clone(),
                                                                data_url: pi.original_png.clone(),
                                                                b1_preparation: Some(ImageB1Preparation {
                                                                    crop: pi
                                                                        .processing_parameters
                                                                        .crop
                                                                        .clone()
                                                                        .unwrap_or_default(),
                                                                    threshold: pi
                                                                        .processing_parameters
                                                                        .threshold,
                                                                    thickening: pi
                                                                        .processing_parameters
                                                                        .thickening
                                                                        .min(2),
                                                                }),
                                                                icon_generation: pi.generation.clone(),
                                                            });
                                                    }
                                                }
                                            });
                                    }
                                });

                                if self.compose_modal.open_slot_prompt == Some(idx) {
                                    if let Ok(iprompt) =
                                        build_label_composition_icon_prompt(desc, *sw, *sh)
                                    {
                                        let mut ro = iprompt;
                                        ui.add(
                                            egui::TextEdit::multiline(&mut ro)
                                                .desired_rows(4)
                                                .desired_width(f32::INFINITY)
                                                .font(egui::TextStyle::Monospace),
                                        );
                                    }
                                }

                                if let Some(ref sel) = self.compose_modal.slots[idx] {
                                    ui.colored_label(
                                        Color32::from_rgb(52, 211, 153),
                                        format!("Selecionado: {}", sel.name),
                                    );
                                } else {
                                    ui.small("Aguardando PNG local ou ícone de Meus ícones.");
                                }
                            });
                        }

                        if let Some(ref err) = self.compose_modal.error {
                            ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                        }
                    });

                let all_slots_ready = !icon_slots_meta.is_empty()
                    && self.compose_modal.slots.iter().all(Option::is_some)
                    || icon_slots_meta.is_empty();
                let can_insert = matches!(&parsed, Some(Ok(_))) && all_slots_ready;

                ui.separator();
                ui.horizontal(|ui| {
                    if ui.button("Cancelar").clicked() {
                        close_clicked = true;
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui
                            .add_enabled(can_insert, egui::Button::new("Inserir objetos no canvas"))
                            .clicked()
                        {
                            insert_clicked = true;
                        }
                    });
                });
            });

        self.compose_modal.open = open && !close_clicked;

        if copy_main_prompt {
            if let Ok(txt) = prompt_res {
                ctx.copy_text(txt);
                self.compose_modal.feedback =
                    Some("Prompt copiado. Use-o manualmente no ChatGPT fora do app.".to_string());
            }
        }
        if let Some((idx, txt)) = copy_slot_prompt {
            ctx.copy_text(txt);
            self.compose_modal.feedback = Some(format!(
                "Prompt do PNG do slot {} copiado para a área de transferência.",
                idx + 1
            ));
        }
        if let Some(slot_idx) = pick_png_for_slot {
            if let Some(path) = rfd::FileDialog::new()
                .set_title("Selecionar PNG do slot")
                .add_filter("PNG", &["png"])
                .pick_file()
            {
                let fname = path
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("icone.png")
                    .to_string();
                match std::fs::read(&path).and_then(|b| {
                    load_quick_label_png_bytes(&b, &fname)
                        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))
                }) {
                    Ok(icon) => {
                        self.compose_modal.slots[slot_idx] = Some(ComposeIconSlotInput {
                            name: fname,
                            data_url: icon.src,
                            b1_preparation: None,
                            icon_generation: None,
                        });
                        self.compose_modal.error = None;
                    }
                    Err(e) => self.compose_modal.error = Some(e.to_string()),
                }
            }
        }
        if insert_clicked {
            if let Some(Ok(comp)) = parsed {
                let inputs: Vec<ComposeIconSlotInput> =
                    self.compose_modal.slots.iter().flatten().cloned().collect();
                match to_canvas_nodes(&comp, &inputs)
                    .and_then(|nodes| self.state.insert_composed_nodes(nodes))
                {
                    Ok(_) => self.compose_modal.open = false,
                    Err(e) => self.compose_modal.error = Some(e),
                }
            }
        }
    }

    // -------------------------------------------------------------------------
    // 2. Preparar imagem / ícone para B1 (IconPrepareModal.tsx)
    // -------------------------------------------------------------------------
    fn draw_icon_prepare_modal(&mut self, ctx: &egui::Context) {
        if !self.icon_prepare_modal.open {
            return;
        }
        let mut open = self.icon_prepare_modal.open;
        let mut close_clicked = false;
        let mut apply_clicked = false;
        let mut reset_clicked = false;

        if self.icon_prepare_modal.source_tex.is_none() {
            if let Some(ref src) = self.icon_prepare_modal.decoded_source {
                let img = ColorImage::from_rgba_unmultiplied(
                    [src.width as usize, src.height as usize],
                    &src.rgba,
                );
                self.icon_prepare_modal.source_tex =
                    Some(ctx.load_texture("icon_prep_source", img, TextureOptions::NEAREST));
            }
        }

        let key = IconPreviewCacheKey {
            obj_w: self.icon_prepare_modal.object_width,
            obj_h: self.icon_prepare_modal.object_height,
            crop_x: (self.icon_prepare_modal.crop.x * 100.0).round() as i32,
            crop_y: (self.icon_prepare_modal.crop.y * 100.0).round() as i32,
            crop_w: (self.icon_prepare_modal.crop.width * 100.0).round() as i32,
            crop_h: (self.icon_prepare_modal.crop.height * 100.0).round() as i32,
            threshold: self.icon_prepare_modal.threshold,
            thickening: self.icon_prepare_modal.thickening,
        };
        if self.icon_prepare_modal.last_preview_key != Some(key) {
            if let Some(ref src) = self.icon_prepare_modal.decoded_source {
                let prep = ImageB1Preparation {
                    crop: self.icon_prepare_modal.crop.clone(),
                    threshold: self.icon_prepare_modal.threshold,
                    thickening: self.icon_prepare_modal.thickening,
                };
                match run_icon_b1_preview(
                    &src.rgba,
                    src.width,
                    src.height,
                    &prep,
                    self.icon_prepare_modal.object_width,
                    self.icon_prepare_modal.object_height,
                ) {
                    Ok(processed) => {
                        let rgba = b1_bitmap_to_rgba(&processed.bitmap);
                        let img = ColorImage::from_rgba_unmultiplied(
                            [
                                processed.bitmap.width as usize,
                                processed.bitmap.height as usize,
                            ],
                            &rgba,
                        );
                        self.icon_prepare_modal.b1_tex = Some(ctx.load_texture(
                            "icon_prep_b1_out",
                            img,
                            TextureOptions::NEAREST,
                        ));
                        self.icon_prepare_modal.last_diagnostics =
                            format_b1_diagnostics(&processed.diagnostics);
                        self.icon_prepare_modal.last_preview_key = Some(key);
                        self.icon_prepare_modal.load_error = None;
                    }
                    Err(e) => self.icon_prepare_modal.load_error = Some(e),
                }
            }
        }

        egui::Window::new("Preparar imagem para B1")
            .open(&mut open)
            .default_size([780.0, 620.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .frame(r7_modal_frame(ctx))
            .fade_in(false)
            .show(ctx, |ui| {
                ui.small("O original será preservado. O preview usa processamento 1-bit sem dithering.");
                ui.separator();

                if let Some(ref err) = self.icon_prepare_modal.load_error {
                    ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                }

                egui::ScrollArea::vertical()
                    .id_salt("icon_prepare_scroll")
                    .max_height(500.0)
                    .show(ui, |ui| {
                        ui.columns(2, |cols| {
                            cols[0].strong("Original e recorte");
                            if let Some(ref tex) = self.icon_prepare_modal.source_tex {
                                let desired = EguiVec2::new(260.0, 180.0);
                                let (rect, _) =
                                    cols[0].allocate_exact_size(desired, egui::Sense::hover());
                                let p = cols[0].painter();
                                p.rect_filled(rect, CornerRadius::same(4), Color32::from_rgb(245, 245, 245));
                                let raw = tex.size_vec2();
                                let sc = (desired.x / raw.x.max(1.0)).min(desired.y / raw.y.max(1.0));
                                let draw_sz = raw * sc;
                                let img_rect = Rect::from_center_size(rect.center(), draw_sz);
                                p.image(
                                    tex.id(),
                                    img_rect,
                                    Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                                    Color32::WHITE,
                                );
                                let c = &self.icon_prepare_modal.crop;
                                let crop_rect = Rect::from_min_size(
                                    Pos2::new(
                                        img_rect.min.x + (c.x as f32) * img_rect.width(),
                                        img_rect.min.y + (c.y as f32) * img_rect.height(),
                                    ),
                                    EguiVec2::new(
                                        (c.width as f32) * img_rect.width(),
                                        (c.height as f32) * img_rect.height(),
                                    ),
                                );
                                p.rect_stroke(
                                    crop_rect,
                                    CornerRadius::ZERO,
                                    Stroke::new(2.0, Color32::from_rgb(96, 165, 250)),
                                    StrokeKind::Inside,
                                );
                            }

                            cols[1].horizontal(|ui| {
                                ui.strong(format!(
                                    "Resultado B1 ({}×{} px)",
                                    self.icon_prepare_modal.object_width,
                                    self.icon_prepare_modal.object_height
                                ));
                                for z in [1u8, 2, 4] {
                                    if ui
                                        .selectable_label(
                                            self.icon_prepare_modal.zoom == z,
                                            format!("{z}×"),
                                        )
                                        .clicked()
                                    {
                                        self.icon_prepare_modal.zoom = z;
                                    }
                                }
                            });
                            if let Some(ref tex) = self.icon_prepare_modal.b1_tex {
                                let z = f32::from(self.icon_prepare_modal.zoom);
                                let raw = tex.size_vec2();
                                let target_sz = raw * z;
                                let (box_rect, _) = cols[1].allocate_exact_size(
                                    EguiVec2::new(target_sz.x.min(340.0), target_sz.y.min(200.0)),
                                    egui::Sense::hover(),
                                );
                                let img_rect = Rect::from_center_size(
                                    box_rect.center(),
                                    EguiVec2::new(
                                        target_sz.x.min(box_rect.width()),
                                        target_sz.y.min(box_rect.height()),
                                    ),
                                );
                                let p = cols[1].painter();
                                p.rect_filled(box_rect, CornerRadius::same(4), Color32::from_rgb(245, 245, 245));
                                p.image(
                                    tex.id(),
                                    img_rect,
                                    Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                                    Color32::WHITE,
                                );
                                p.rect_stroke(
                                    img_rect,
                                    CornerRadius::ZERO,
                                    Stroke::new(1.5, Color32::from_rgb(37, 99, 235)),
                                    StrokeKind::Inside,
                                );
                                let inset = (16.0 * (img_rect.width() / raw.x.max(1.0)))
                                    .min((img_rect.width() - 2.0) * 0.45)
                                    .min((img_rect.height() - 2.0) * 0.45)
                                    .max(0.0);
                                if inset > 1.0 {
                                    p.rect_stroke(
                                        img_rect.shrink(inset),
                                        CornerRadius::ZERO,
                                        Stroke::new(1.0, Color32::from_rgb(239, 68, 68)),
                                        StrokeKind::Inside,
                                    );
                                }
                            }
                            cols[1].small("Guia azul: objeto | Guia vermelha: margem segura de 16 px (2 mm)");
                        });

                        ui.add_space(6.0);
                        ui.group(|ui| {
                            ui.strong("Ajustes do recorte");
                            let mut left = (self.icon_prepare_modal.crop.x * 100.0).round() as i32;
                            let mut top = (self.icon_prepare_modal.crop.y * 100.0).round() as i32;
                            let mut cw_pct = (self.icon_prepare_modal.crop.width * 100.0).round() as i32;
                            let mut ch_pct = (self.icon_prepare_modal.crop.height * 100.0).round() as i32;

                            ui.columns(2, |cols| {
                                if cols[0]
                                    .add(
                                        egui::Slider::new(&mut left, 0..=(100 - cw_pct).max(0))
                                            .text("Esquerda (%)"),
                                    )
                                    .changed()
                                {
                                    self.icon_prepare_modal.crop.x = f64::from(left) / 100.0;
                                    self.icon_prepare_modal.crop =
                                        clamp_normalized_crop(self.icon_prepare_modal.crop.clone());
                                }
                                if cols[1]
                                    .add(
                                        egui::Slider::new(&mut top, 0..=(100 - ch_pct).max(0))
                                            .text("Topo (%)"),
                                    )
                                    .changed()
                                {
                                    self.icon_prepare_modal.crop.y = f64::from(top) / 100.0;
                                    self.icon_prepare_modal.crop =
                                        clamp_normalized_crop(self.icon_prepare_modal.crop.clone());
                                }
                            });
                            ui.columns(2, |cols| {
                                if cols[0]
                                    .add(
                                        egui::Slider::new(&mut cw_pct, 2..=(100 - left).max(2))
                                            .text("Largura (%)"),
                                    )
                                    .changed()
                                {
                                    self.icon_prepare_modal.crop.width = f64::from(cw_pct) / 100.0;
                                    self.icon_prepare_modal.crop =
                                        clamp_normalized_crop(self.icon_prepare_modal.crop.clone());
                                }
                                if cols[1]
                                    .add(
                                        egui::Slider::new(&mut ch_pct, 2..=(100 - top).max(2))
                                            .text("Altura (%)"),
                                    )
                                    .changed()
                                {
                                    self.icon_prepare_modal.crop.height = f64::from(ch_pct) / 100.0;
                                    self.icon_prepare_modal.crop =
                                        clamp_normalized_crop(self.icon_prepare_modal.crop.clone());
                                }
                            });
                        });

                        ui.columns(2, |cols| {
                            let mut thr = self.icon_prepare_modal.threshold as i32;
                            if cols[0]
                                .add(egui::Slider::new(&mut thr, 0..=255).text("Limiar B1"))
                                .changed()
                            {
                                self.icon_prepare_modal.threshold = thr as u8;
                            }
                            cols[1].horizontal(|ui| {
                                ui.label("Engrossamento:");
                                for (val, lbl) in [(0u8, "0 pt"), (1, "1 pt"), (2, "2 pt")] {
                                    ui.radio_value(
                                        &mut self.icon_prepare_modal.thickening,
                                        val,
                                        lbl,
                                    );
                                }
                            });
                        });

                        ui.add_space(4.0);
                        ui.strong("Diagnósticos do processamento:");
                        for (is_warn, msg) in &self.icon_prepare_modal.last_diagnostics {
                            let color = if *is_warn {
                                Color32::from_rgb(251, 191, 36)
                            } else {
                                Color32::from_rgb(52, 211, 153)
                            };
                            ui.colored_label(color, msg);
                        }
                    });

                ui.separator();
                ui.horizontal(|ui| {
                    if ui.button("Restaurar padrão").clicked() {
                        reset_clicked = true;
                    }
                    if ui.button("Cancelar").clicked() {
                        close_clicked = true;
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui
                            .add_enabled(
                                self.icon_prepare_modal.decoded_source.is_some(),
                                egui::Button::new("Aplicar preparação"),
                            )
                            .clicked()
                        {
                            apply_clicked = true;
                        }
                    });
                });
            });

        self.icon_prepare_modal.open = open && !close_clicked;

        if reset_clicked {
            self.icon_prepare_modal.crop = NormalizedIconCrop::default();
            self.icon_prepare_modal.threshold = 128;
            self.icon_prepare_modal.thickening = 0;
            self.icon_prepare_modal.last_preview_key = None;
        }
        if apply_clicked {
            if let Some(tid) = self.icon_prepare_modal.target_node_id.clone() {
                let prep = ImageB1Preparation {
                    crop: clamp_normalized_crop(self.icon_prepare_modal.crop.clone()),
                    threshold: self.icon_prepare_modal.threshold,
                    thickening: self.icon_prepare_modal.thickening.min(2),
                };
                match self.state.apply_image_b1_preparation(&tid, prep) {
                    Ok(()) => self.icon_prepare_modal.open = false,
                    Err(e) => self.icon_prepare_modal.load_error = Some(e),
                }
            }
        }
    }

    // -------------------------------------------------------------------------
    // 2B. Biblioteca de Ícones + Meus Ícones (SVG estrito/PNG) + ChatGPT manual
    // -------------------------------------------------------------------------
    fn draw_icons_modal_upgraded(&mut self, ctx: &egui::Context) {
        if !self.show_icons_modal {
            return;
        }
        let mut open = self.show_icons_modal;
        let mut insert_curated_id: Option<String> = None;
        let mut insert_personal_id: Option<String> = None;
        let mut pick_personal_file = false;
        let mut save_personal_clicked = false;
        let mut toggle_fav_id: Option<String> = None;
        let mut save_rename_id: Option<String> = None;
        let mut delete_personal_id: Option<String> = None;
        let mut copy_prompt_text: Option<String> = None;

        egui::Window::new("Ícones & Biblioteca Pessoal")
            .open(&mut open)
            .default_size([720.0, 560.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .frame(r7_modal_frame(ctx))
            .fade_in(false)
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.selectable_value(
                        &mut self.personal_icons_ui.tab,
                        IconsModalTab::Curated,
                        format!("Catálogo Curado ({})", curated_icons().len()),
                    );
                    ui.selectable_value(
                        &mut self.personal_icons_ui.tab,
                        IconsModalTab::Mine,
                        format!("Meus ícones ({})", self.state.personal_icons.len()),
                    );
                    ui.selectable_value(
                        &mut self.personal_icons_ui.tab,
                        IconsModalTab::ChatGpt,
                        "Criar ícone com ChatGPT",
                    );
                });
                ui.separator();

                match self.personal_icons_ui.tab {
                    IconsModalTab::Curated => {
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

                        egui::ScrollArea::vertical()
                            .id_salt("curated_icons_scroll")
                            .max_height(380.0)
                            .show(ui, |ui| {
                                egui::Grid::new("curated_icons_grid")
                                    .num_columns(5)
                                    .spacing([8.0, 8.0])
                                    .show(ui, |ui| {
                                        for (idx, icon) in results.iter().take(100).enumerate() {
                                            let tex = self.ensure_icon_texture(
                                                ctx, &icon.id, &icon.svg,
                                            );
                                            ui.vertical(|ui| {
                                                ui.set_width(116.0);
                                                let resp = if let Some(tex) = tex {
                                                    ui.add(
                                                        egui::Button::image(
                                                            egui::load::SizedTexture::new(
                                                                tex.id(),
                                                                EguiVec2::splat(48.0),
                                                            ),
                                                        )
                                                        .corner_radius(CornerRadius::same(6)),
                                                    )
                                                } else {
                                                    ui.button(&icon.name)
                                                };
                                                if resp.on_hover_text(&icon.category).clicked() {
                                                    insert_curated_id = Some(icon.id.clone());
                                                }
                                                ui.small(&icon.name);
                                            });
                                            if idx % 5 == 4 {
                                                ui.end_row();
                                            }
                                        }
                                    });
                            });
                    }
                    IconsModalTab::Mine => {
                        if self.personal_icons_ui.pending_generation.is_some() {
                            egui::Frame::group(ui.style()).show(ui, |ui| {
                                ui.horizontal(|ui| {
                                    ui.colored_label(
                                        Color32::from_rgb(96, 165, 250),
                                        "Metadados do ChatGPT prontos: serão salvos com o próximo PNG/SVG importado.",
                                    );
                                    if ui.small_button("Cancelar vínculo").clicked() {
                                        self.personal_icons_ui.pending_generation = None;
                                    }
                                });
                            });
                        }

                        egui::Frame::group(ui.style()).show(ui, |ui| {
                            ui.strong("Importar ícone local (SVG estrito ou PNG até 10 MB)");
                            ui.horizontal_wrapped(|ui| {
                                if ui.button("Selecionar SVG ou PNG...").clicked() {
                                    pick_personal_file = true;
                                }
                                if let Some(ref p) = self.personal_icons_ui.selected_file_path {
                                    ui.small(p);
                                }
                            });
                            ui.columns(2, |cols| {
                                cols[0].label("Nome do ícone:");
                                cols[0].text_edit_singleline(
                                    &mut self.personal_icons_ui.import_name,
                                );
                                cols[1].label("Categorias (separadas por vírgula):");
                                cols[1].text_edit_singleline(
                                    &mut self.personal_icons_ui.import_categories,
                                );
                            });
                            if self.personal_icons_ui.selected_is_svg {
                                ui.horizontal(|ui| {
                                    let mut thr = self.personal_icons_ui.svg_threshold as i32;
                                    if ui
                                        .add(egui::Slider::new(&mut thr, 0..=255).text("Limiar SVG"))
                                        .changed()
                                    {
                                        self.personal_icons_ui.svg_threshold = thr as u8;
                                    }
                                    ui.label("Engrossar:");
                                    for t in [0u8, 1, 2] {
                                        ui.radio_value(
                                            &mut self.personal_icons_ui.svg_thickening,
                                            t,
                                            format!("{t}pt"),
                                        );
                                    }
                                });
                            }
                            if ui
                                .add_enabled(
                                    self.personal_icons_ui.selected_file_bytes.is_some(),
                                    egui::Button::new("Salvar ícone em Meus ícones"),
                                )
                                .clicked()
                            {
                                save_personal_clicked = true;
                            }
                        });

                        if let Some(ref st) = self.personal_icons_ui.status {
                            ui.colored_label(Color32::from_rgb(52, 211, 153), st);
                        }
                        if let Some(ref err) = self.personal_icons_ui.error {
                            ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                        }

                        ui.separator();
                        let icons = self.state.personal_icons.clone();
                        let cats: BTreeSet<String> = icons
                            .iter()
                            .flat_map(|i| i.categories.iter().cloned())
                            .collect();
                        ui.horizontal(|ui| {
                            ui.label("Buscar:");
                            ui.add(
                                egui::TextEdit::singleline(&mut self.personal_icons_ui.search)
                                    .desired_width(170.0),
                            );
                            egui::ComboBox::from_id_salt("personal_icon_cat")
                                .selected_text(&self.personal_icons_ui.category_filter)
                                .show_ui(ui, |ui| {
                                    ui.selectable_value(
                                        &mut self.personal_icons_ui.category_filter,
                                        "Todas".to_string(),
                                        "Todas",
                                    );
                                    for c in &cats {
                                        ui.selectable_value(
                                            &mut self.personal_icons_ui.category_filter,
                                            c.clone(),
                                            c,
                                        );
                                    }
                                });
                            ui.checkbox(
                                &mut self.personal_icons_ui.favorites_only,
                                "Só favoritos",
                            );
                        });

                        let q = self.personal_icons_ui.search.trim().to_lowercase();
                        let cat_f = self.personal_icons_ui.category_filter.clone();
                        let fav_only = self.personal_icons_ui.favorites_only;
                        let visible: Vec<&PersonalIcon> = icons
                            .iter()
                            .filter(|i| !fav_only || i.favorite)
                            .filter(|i| cat_f == "Todas" || i.categories.contains(&cat_f))
                            .filter(|i| {
                                q.is_empty()
                                    || i.name.to_lowercase().contains(&q)
                                    || i.categories
                                        .iter()
                                        .any(|c| c.to_lowercase().contains(&q))
                            })
                            .collect();

                        egui::ScrollArea::vertical()
                            .id_salt("my_icons_list_scroll")
                            .max_height(250.0)
                            .show(ui, |ui| {
                                if visible.is_empty() {
                                    ui.small("Nenhum ícone pessoal encontrado.");
                                }
                                for icon in visible {
                                    let thumb = ensure_png_data_url_texture(
                                        ctx,
                                        &mut self.personal_icons_ui.textures,
                                        &icon.id,
                                        &icon.original_png,
                                    );
                                    egui::Frame::group(ui.style()).show(ui, |ui| {
                                        ui.horizontal(|ui| {
                                            if let Some(tex) = thumb {
                                                ui.add(egui::Image::new(
                                                    egui::load::SizedTexture::new(
                                                        tex.id(),
                                                        EguiVec2::splat(36.0),
                                                    ),
                                                ));
                                            }
                                            ui.vertical(|ui| {
                                                ui.strong(&icon.name);
                                                ui.small(format!(
                                                    "{}×{} px · {}",
                                                    icon.width,
                                                    icon.height,
                                                    icon.categories.join(", ")
                                                ));
                                            });
                                            ui.with_layout(
                                                egui::Layout::right_to_left(egui::Align::Center),
                                                |ui| {
                                                    if ui.small_button("Excluir").clicked() {
                                                        delete_personal_id = Some(icon.id.clone());
                                                    }
                                                    if ui.small_button("Renomear").clicked() {
                                                        self.personal_icons_ui.editing_id =
                                                            Some(icon.id.clone());
                                                        self.personal_icons_ui.edit_name =
                                                            icon.name.clone();
                                                        self.personal_icons_ui.edit_categories =
                                                            icon.categories.join(", ");
                                                    }
                                                    if ui
                                                        .small_button(if icon.favorite {
                                                            "★"
                                                        } else {
                                                            "☆"
                                                        })
                                                        .clicked()
                                                    {
                                                        toggle_fav_id = Some(icon.id.clone());
                                                    }
                                                    if ui.button("Usar no canvas").clicked() {
                                                        insert_personal_id = Some(icon.id.clone());
                                                    }
                                                },
                                            );
                                        });
                                        if self.personal_icons_ui.editing_id.as_deref()
                                            == Some(icon.id.as_str())
                                        {
                                            ui.horizontal(|ui| {
                                                ui.text_edit_singleline(
                                                    &mut self.personal_icons_ui.edit_name,
                                                );
                                                ui.text_edit_singleline(
                                                    &mut self.personal_icons_ui.edit_categories,
                                                );
                                                if ui.small_button("Salvar").clicked() {
                                                    save_rename_id = Some(icon.id.clone());
                                                }
                                                if ui.small_button("Cancelar").clicked() {
                                                    self.personal_icons_ui.editing_id = None;
                                                }
                                            });
                                        }
                                    });
                                }
                            });
                    }
                    IconsModalTab::ChatGpt => {
                        ui.small("Fluxo manual offline: copie o prompt abaixo, gere a imagem no ChatGPT fora do app e importe o PNG em Meus ícones.");
                        ui.label("Descrição do ícone (ex.: gato sentado, tomada elétrica, chave):");
                        ui.text_edit_singleline(&mut self.personal_icons_ui.chatgpt_desc);
                        ui.columns(3, |cols| {
                            cols[0].label("Estilo:");
                            cols[0].radio_value(
                                &mut self.personal_icons_ui.chatgpt_style,
                                Style::Silhueta,
                                "Silhueta",
                            );
                            cols[0].radio_value(
                                &mut self.personal_icons_ui.chatgpt_style,
                                Style::ContornoGrosso,
                                "Contorno grosso",
                            );
                            cols[0].radio_value(
                                &mut self.personal_icons_ui.chatgpt_style,
                                Style::Pictograma,
                                "Pictograma",
                            );

                            cols[1].label("Simplificação:");
                            cols[1].radio_value(
                                &mut self.personal_icons_ui.chatgpt_simp,
                                Simplification::Maxima,
                                "Máxima",
                            );
                            cols[1].radio_value(
                                &mut self.personal_icons_ui.chatgpt_simp,
                                Simplification::Alta,
                                "Alta",
                            );
                            cols[1].radio_value(
                                &mut self.personal_icons_ui.chatgpt_simp,
                                Simplification::Moderada,
                                "Moderada",
                            );

                            cols[2].label("Variação:");
                            cols[2].radio_value(
                                &mut self.personal_icons_ui.chatgpt_var,
                                Variation::V1,
                                "V1 (frente)",
                            );
                            cols[2].radio_value(
                                &mut self.personal_icons_ui.chatgpt_var,
                                Variation::V2,
                                "V2 (perfil)",
                            );
                            cols[2].radio_value(
                                &mut self.personal_icons_ui.chatgpt_var,
                                Variation::V3,
                                "V3 (diagonal)",
                            );
                        });

                        let prompt_res = build_icon_prompt(
                            &self.personal_icons_ui.chatgpt_desc,
                            self.personal_icons_ui.chatgpt_style,
                            self.personal_icons_ui.chatgpt_simp,
                            self.personal_icons_ui.chatgpt_var,
                        );
                        ui.horizontal(|ui| {
                            if let Ok(ref ptxt) = prompt_res {
                                if ui.button("Copiar prompt do ícone").clicked() {
                                    copy_prompt_text = Some(ptxt.clone());
                                }
                                if ui.button("Importar PNG em Meus ícones ->").clicked() {
                                    self.personal_icons_ui.pending_generation =
                                        Some(IconGenerationMetadata {
                                            description: Some(
                                                self.personal_icons_ui.chatgpt_desc.trim().to_string(),
                                            ),
                                            style: Some(format!("{:?}", self.personal_icons_ui.chatgpt_style)),
                                            simplification: Some(format!(
                                                "{:?}",
                                                self.personal_icons_ui.chatgpt_simp
                                            )),
                                            variation: Some(self.personal_icons_ui.chatgpt_var as u8),
                                            prompt: Some(ptxt.clone()),
                                            ..Default::default()
                                        });
                                    self.personal_icons_ui.tab = IconsModalTab::Mine;
                                }
                            }
                            if ui.button("Copiar prompt mestre (100 ícones)").clicked() {
                                copy_prompt_text = Some(MASTER_100_PROMPT.to_string());
                            }
                        });
                        if let Some(ref fb) = self.personal_icons_ui.copy_feedback {
                            ui.colored_label(Color32::from_rgb(52, 211, 153), fb);
                        }
                        if let Ok(ref ptxt) = prompt_res {
                            let mut ro = ptxt.clone();
                            ui.add(
                                egui::TextEdit::multiline(&mut ro)
                                    .desired_rows(6)
                                    .desired_width(f32::INFINITY)
                                    .font(egui::TextStyle::Monospace),
                            );
                        } else if let Err(e) = prompt_res {
                            ui.small(e.to_string());
                        }
                    }
                }
            });

        self.show_icons_modal = open;

        if let Some(txt) = copy_prompt_text {
            ctx.copy_text(txt);
            self.personal_icons_ui.copy_feedback =
                Some("Prompt copiado para a área de transferência.".to_string());
        }
        if pick_personal_file {
            if let Some(path) = rfd::FileDialog::new()
                .set_title("Selecionar ícone SVG ou PNG")
                .add_filter("Ícones SVG / PNG", &["svg", "png"])
                .pick_file()
            {
                let fname = path
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("icone.svg")
                    .to_string();
                let is_svg = fname.to_ascii_lowercase().ends_with(".svg");
                match std::fs::read(&path) {
                    Ok(bytes) => {
                        if self.personal_icons_ui.import_name.trim().is_empty() {
                            let stem = path
                                .file_stem()
                                .and_then(|s| s.to_str())
                                .unwrap_or("icone");
                            self.personal_icons_ui.import_name = stem.to_string();
                        }
                        self.personal_icons_ui.selected_file_path = Some(fname);
                        self.personal_icons_ui.selected_file_bytes = Some(bytes);
                        self.personal_icons_ui.selected_is_svg = is_svg;
                        self.personal_icons_ui.error = None;
                    }
                    Err(e) => self.personal_icons_ui.error = Some(e.to_string()),
                }
            }
        }
        if save_personal_clicked {
            if let Some(bytes) = self.personal_icons_ui.selected_file_bytes.take() {
                let name = self.personal_icons_ui.import_name.clone();
                let cats = self.personal_icons_ui.import_categories.clone();
                let gen_meta = self.personal_icons_ui.pending_generation.clone();
                let src_kind = if gen_meta.is_some() {
                    IconSource::ChatgptManual
                } else {
                    IconSource::Local
                };
                let is_svg = self.personal_icons_ui.selected_is_svg;
                let req = PersonalIconImportRequest {
                    name: &name,
                    categories_csv: &cats,
                    bytes: &bytes,
                    is_svg,
                    threshold: if is_svg {
                        self.personal_icons_ui.svg_threshold
                    } else {
                        128
                    },
                    thickening: if is_svg {
                        self.personal_icons_ui.svg_thickening
                    } else {
                        0
                    },
                    source: src_kind,
                    generation: gen_meta,
                };
                match self.state.save_personal_icon_bytes(req) {
                    Ok((created, warnings)) => {
                        let warn_suffix = if warnings.is_empty() {
                            String::new()
                        } else {
                            format!(" (Avisos: {})", warnings.join("; "))
                        };
                        self.personal_icons_ui.status = Some(format!(
                            "Ícone \"{}\" salvo em Meus ícones{}.",
                            created.name, warn_suffix
                        ));
                        self.personal_icons_ui.import_name.clear();
                        self.personal_icons_ui.selected_file_path = None;
                        self.personal_icons_ui.pending_generation = None;
                        self.personal_icons_ui.error = None;
                    }
                    Err(e) => {
                        self.personal_icons_ui.selected_file_bytes = Some(bytes);
                        self.personal_icons_ui.error = Some(e);
                    }
                }
            }
        }
        if let Some(id) = toggle_fav_id {
            if let Err(e) = self.state.toggle_personal_icon_favorite(&id) {
                self.personal_icons_ui.error = Some(e);
            }
        }
        if let Some(id) = save_rename_id {
            let n = self.personal_icons_ui.edit_name.clone();
            let c = self.personal_icons_ui.edit_categories.clone();
            match self.state.rename_personal_icon(&id, &n, &c) {
                Ok(()) => {
                    self.personal_icons_ui.editing_id = None;
                    self.personal_icons_ui.error = None;
                }
                Err(e) => self.personal_icons_ui.error = Some(e),
            }
        }
        if let Some(id) = delete_personal_id {
            match self.state.delete_personal_icon(&id) {
                Ok(()) => self.personal_icons_ui.error = None,
                Err(e) => self.personal_icons_ui.error = Some(e),
            }
        }
        if let Some(id) = insert_curated_id {
            match self.state.insert_curated_icon(&id) {
                Ok(_) => self.show_icons_modal = false,
                Err(e) => self.state.error_message = Some(e),
            }
        }
        if let Some(id) = insert_personal_id {
            match self.state.insert_personal_icon(&id) {
                Ok(_) => self.show_icons_modal = false,
                Err(e) => self.personal_icons_ui.error = Some(e),
            }
        }
    }

    // -------------------------------------------------------------------------
    // 3. Cesta de impressão com vários modelos (PrintBasketModal.tsx)
    // -------------------------------------------------------------------------
    fn draw_basket_modal(&mut self, ctx: &egui::Context) {
        if !self.basket_modal.open {
            return;
        }
        let mut open = self.basket_modal.open;
        let mut close_clicked = false;
        let mut trigger_review = false;
        let mut trigger_clear = false;
        let mut move_pair: Option<(usize, usize)> = None;
        let mut remove_id: Option<String> = None;
        let mut update_qty: Option<(String, u32)> = None;
        let mut update_density: Option<(String, u8)> = None;

        let items = self.state.basket_items.clone();
        let summary = self.state.basket_summary();

        egui::Window::new("Cesta de Impressão (E13)")
            .open(&mut open)
            .default_size([740.0, 560.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .frame(r7_modal_frame(ctx))
            .fade_in(false)
            .show(ctx, |ui| {
                ui.small(
                    "Agrupe diferentes etiquetas do mesmo rolo/perfil e inicie a impressão somente após revisão e confirmação explícita do operador.",
                );
                if let Some(ref pid) = summary.profile_id {
                    ui.colored_label(
                        Color32::from_rgb(96, 165, 250),
                        format!(
                            "Resumo: {} modelo(s) · {} etiqueta(s) · Perfil travado: {pid}",
                            summary.item_count, summary.total_labels
                        ),
                    );
                }
                ui.separator();

                if let Some(ref err) = self.basket_modal.error {
                    ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                }

                if items.is_empty() {
                    ui.add_space(24.0);
                    ui.vertical_centered(|ui| {
                        ui.strong("A cesta de impressão está vazia.");
                        ui.small(
                            "Abra qualquer etiqueta no editor e clique em \"+ Cesta\" na barra superior.",
                        );
                    });
                    ui.add_space(24.0);
                } else {
                    egui::ScrollArea::vertical()
                        .id_salt("basket_items_scroll")
                        .max_height(380.0)
                        .show(ui, |ui| {
                            for (idx, item) in items.iter().enumerate() {
                                let tex = ensure_basket_bitmap_texture(
                                    ctx,
                                    &mut self.basket_modal.thumbs,
                                    &item.id,
                                    &item.bitmap,
                                    item.bitmap_width,
                                    item.bitmap_height,
                                );
                                let locked = item.status == BasketItemStatus::Completed;
                                egui::Frame::group(ui.style()).show(ui, |ui| {
                                    ui.horizontal(|ui| {
                                        if let Some(t) = tex {
                                            ui.add(egui::Image::new(
                                                egui::load::SizedTexture::new(
                                                    t.id(),
                                                    EguiVec2::new(72.0, 44.0),
                                                ),
                                            ));
                                        }
                                        ui.vertical(|ui| {
                                            ui.horizontal(|ui| {
                                                ui.strong(&item.template_name);
                                                ui.small(format!("[{}]", item.label_profile));
                                                let (st_txt, st_col) = match item.status {
                                                    BasketItemStatus::Pending => (
                                                        "Pendente",
                                                        Color32::from_rgb(156, 163, 175),
                                                    ),
                                                    BasketItemStatus::Sending => (
                                                        "Enviando...",
                                                        Color32::from_rgb(56, 189, 248),
                                                    ),
                                                    BasketItemStatus::Completed => (
                                                        "✓ Impresso",
                                                        Color32::from_rgb(52, 211, 153),
                                                    ),
                                                    BasketItemStatus::Failed => (
                                                        "✕ Falhou",
                                                        Color32::from_rgb(248, 113, 113),
                                                    ),
                                                    BasketItemStatus::Uncertain => (
                                                        "⚠ Incerto",
                                                        Color32::from_rgb(251, 191, 36),
                                                    ),
                                                };
                                                ui.colored_label(st_col, st_txt);
                                            });
                                            if !item.variable_values.is_empty() {
                                                let vars: Vec<String> = item
                                                    .variable_values
                                                    .iter()
                                                    .map(|(k, v)| format!("{k}: \"{v}\""))
                                                    .collect();
                                                ui.small(vars.join(" · "));
                                            }
                                            if let Some(ref emsg) = item.error_message {
                                                ui.colored_label(
                                                    Color32::from_rgb(248, 113, 113),
                                                    emsg,
                                                );
                                            }
                                            if !item.preflight_warnings.is_empty() {
                                                ui.colored_label(
                                                    Color32::from_rgb(251, 191, 36),
                                                    item.preflight_warnings.join(" · "),
                                                );
                                            }
                                        });
                                    });

                                    ui.horizontal(|ui| {
                                        ui.label("Densidade:");
                                        let mut dens = item.density;
                                        egui::ComboBox::from_id_salt(("basket_dens", &item.id))
                                            .selected_text(format!("{dens}"))
                                            .width(48.0)
                                            .show_ui(ui, |ui| {
                                                for d in 1u8..=5 {
                                                    if ui
                                                        .add_enabled(
                                                            !locked,
                                                            egui::Button::selectable(
                                                                dens == d,
                                                                format!("{d}"),
                                                            ),
                                                        )
                                                        .clicked()
                                                    {
                                                        dens = d;
                                                        update_density =
                                                            Some((item.id.clone(), d));
                                                    }
                                                }
                                            });
                                        ui.label("Qtd:");
                                        let mut qty = item.quantity;
                                        if ui
                                            .add_enabled(
                                                !locked,
                                                egui::DragValue::new(&mut qty).range(1..=1000),
                                            )
                                            .changed()
                                        {
                                            update_qty = Some((item.id.clone(), qty));
                                        }

                                        ui.with_layout(
                                            egui::Layout::right_to_left(egui::Align::Center),
                                            |ui| {
                                                if ui.small_button("Remover").clicked() {
                                                    remove_id = Some(item.id.clone());
                                                }
                                                if ui
                                                    .add_enabled(
                                                        idx + 1 < items.len(),
                                                        egui::Button::new("▼").small(),
                                                    )
                                                    .clicked()
                                                {
                                                    move_pair = Some((idx, idx + 1));
                                                }
                                                if ui
                                                    .add_enabled(
                                                        idx > 0,
                                                        egui::Button::new("▲").small(),
                                                    )
                                                    .clicked()
                                                {
                                                    move_pair = Some((idx, idx - 1));
                                                }
                                            },
                                        );
                                    });
                                });
                            }
                        });
                }

                if self.basket_modal.confirm_clear {
                    ui.horizontal(|ui| {
                        ui.colored_label(
                            Color32::from_rgb(248, 113, 113),
                            "Limpar todos os itens da cesta?",
                        );
                        if ui.small_button("Confirmar limpeza").clicked() {
                            trigger_clear = true;
                        }
                        if ui.small_button("Cancelar").clicked() {
                            self.basket_modal.confirm_clear = false;
                        }
                    });
                }

                let has_printable = items
                    .iter()
                    .any(|it| it.status != BasketItemStatus::Completed);
                ui.separator();
                ui.horizontal(|ui| {
                    if ui
                        .add_enabled(!items.is_empty(), egui::Button::new("Limpar cesta"))
                        .clicked()
                    {
                        self.basket_modal.confirm_clear = true;
                    }
                    if ui.button("Fechar").clicked() {
                        close_clicked = true;
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui
                            .add_enabled(
                                has_printable,
                                egui::Button::new("Revisar e Imprimir Cesta..."),
                            )
                            .clicked()
                        {
                            trigger_review = true;
                        }
                    });
                });
            });

        self.basket_modal.open = open && !close_clicked;

        if let Some((from, to)) = move_pair {
            if let Err(e) = self.state.reorder_basket_items(from, to) {
                self.basket_modal.error = Some(e);
            }
        }
        if let Some(id) = remove_id {
            if let Err(e) = self.state.remove_basket_item(&id) {
                self.basket_modal.error = Some(e);
            }
        }
        if let Some((id, q)) = update_qty {
            if let Err(e) = self.state.update_basket_item_quantity(&id, q) {
                self.basket_modal.error = Some(e);
            }
        }
        if let Some((id, d)) = update_density {
            if let Err(e) = self.state.update_basket_item_density(&id, d) {
                self.basket_modal.error = Some(e);
            }
        }
        if trigger_clear {
            self.basket_modal.confirm_clear = false;
            if let Err(e) = self.state.clear_basket() {
                self.basket_modal.error = Some(e);
            }
        }
        if trigger_review {
            match PrintReviewSession::prepare_from_basket(&self.state.basket_items) {
                Ok(session) => {
                    self.print_preview_texture = None;
                    self.active_print_task = None;
                    self.active_discover_task = None;
                    self.print_session = Some(session);
                    self.basket_modal.open = false;
                }
                Err(e) => self.basket_modal.error = Some(e),
            }
        }
    }

    // -------------------------------------------------------------------------
    // 4. Configurações do Relay local (E1: sempre inicia desligado, ação explícita por sessão)
    // -------------------------------------------------------------------------
    fn draw_relay_settings_modal(&mut self, ctx: &egui::Context) {
        if !self.relay_modal.open {
            return;
        }
        let mut open = self.relay_modal.open;
        let mut close_clicked = false;
        let mut save_prefs_clicked = false;
        let mut toggle_relay_clicked = false;
        let mut generate_token_clicked = false;
        let mut clear_token_clicked = false;
        let mut open_next_relay_job = false;

        let is_running = self.relay_runtime.is_running();
        let bound_str = self
            .relay_runtime
            .bound_addr()
            .map(|a| a.to_string())
            .unwrap_or_else(|| "Desligado".to_string());
        let pending_count = self.relay_runtime.queued_len();
        let token_len = self.relay_modal.token_input.trim().chars().count();
        let display_port = {
            let trimmed = self.relay_modal.port_input.trim();
            if trimmed.is_empty() {
                "8000".to_string()
            } else {
                trimmed.to_string()
            }
        };

        egui::Window::new("Configurações do Relay & Backend")
            .open(&mut open)
            .default_size([560.0, 460.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .frame(r7_modal_frame(ctx))
            .fade_in(false)
            .show(ctx, |ui| {
                ui.colored_label(
                    Color32::from_rgb(96, 165, 250),
                    "O relay aceita apenas fila de revisão em loopback (127.0.0.1) e NUNCA imprime sem confirmação explícita.",
                );
                ui.colored_label(
                    Color32::from_rgb(251, 191, 36),
                    format!(
                        "O relay sempre inicia desligado ao abrir o app. Clicar em \"Ligar relay\" abre 127.0.0.1:{display_port} apenas nesta sessão."
                    ),
                );
                ui.separator();

                ui.horizontal(|ui| {
                    ui.label("Porta loopback (127.0.0.1):");
                    ui.add_enabled(
                        !is_running,
                        egui::TextEdit::singleline(&mut self.relay_modal.port_input)
                            .desired_width(90.0),
                    );
                    if is_running {
                        ui.colored_label(
                            Color32::from_rgb(52, 211, 153),
                            format!("Ativo nesta sessão em {bound_str}"),
                        );
                    } else {
                        ui.small("Status: Desligado");
                    }
                });

                ui.add_space(4.0);
                ui.label("Token compartilhado (X-Relay-Token / Bearer — sempre mascarado):");
                ui.horizontal(|ui| {
                    // Token is ALWAYS masked (.password(true)); never show plaintext on screen or in screenshots.
                    ui.add_enabled(
                        !is_running,
                        egui::TextEdit::singleline(&mut self.relay_modal.token_input)
                            .password(true)
                            .desired_width(240.0)
                            .hint_text("Opcional na loopback (127.0.0.1)"),
                    );
                    if ui
                        .add_enabled(!is_running, egui::Button::new("Gerar token oculto"))
                        .clicked()
                    {
                        generate_token_clicked = true;
                    }
                    if ui
                        .add_enabled(!is_running, egui::Button::new("Limpar"))
                        .clicked()
                    {
                        clear_token_clicked = true;
                    }
                });
                if token_len > 0 {
                    ui.small(format!(
                        "Token configurado ({token_len} caracteres — mantido em sigilo fora da tela e dos logs)."
                    ));
                } else {
                    ui.small("Sem token configurado (ligação restrita ao loopback local 127.0.0.1).");
                }

                ui.add_space(6.0);
                ui.separator();
                ui.label("URL do Backend externo (opcional — preservada no Backup v1):");
                ui.add(
                    egui::TextEdit::singleline(&mut self.relay_modal.backend_url_input)
                        .desired_width(f32::INFINITY)
                        .hint_text("Ex.: http://127.0.0.1:8000 (deixe vazio para operar independente)"),
                );

                ui.separator();
                ui.horizontal(|ui| {
                    ui.small(format!("Jobs pendentes na fila de revisão: {pending_count}"));
                    if pending_count > 0 && ui.button("Abrir próximo p/ revisão").clicked() {
                        open_next_relay_job = true;
                    }
                });

                if let Some(ref fb) = self.relay_modal.feedback {
                    ui.colored_label(Color32::from_rgb(52, 211, 153), fb);
                }
                if let Some(ref err) = self.relay_modal.error {
                    ui.colored_label(Color32::from_rgb(248, 113, 113), err);
                }

                ui.separator();
                ui.horizontal(|ui| {
                    if ui.button("Fechar").clicked() {
                        close_clicked = true;
                    }
                    if ui.button("Salvar preferências").clicked() {
                        save_prefs_clicked = true;
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let btn_label = if is_running {
                            "Desligar relay"
                        } else {
                            "Ligar relay"
                        };
                        if ui.button(btn_label).clicked() {
                            toggle_relay_clicked = true;
                        }
                    });
                });
            });

        self.relay_modal.open = open && !close_clicked;

        if generate_token_clicked {
            self.relay_modal.token_input = generate_random_relay_token();
            self.relay_modal.feedback =
                Some("Novo token oculto gerado (salve as preferências ou ligue o relay).".to_string());
        }
        if clear_token_clicked {
            self.relay_modal.token_input.clear();
            self.relay_modal.feedback =
                Some("Token removido das preferências.".to_string());
        }
        if save_prefs_clicked {
            match parse_ui_relay_port(&self.relay_modal.port_input) {
                Ok(port) => {
                    let prefs = RelaySettings {
                        enabled: is_running,
                        port,
                        token: {
                            let t = self.relay_modal.token_input.trim();
                            if t.is_empty() {
                                None
                            } else {
                                Some(t.to_string())
                            }
                        },
                        backend_url: self.relay_modal.backend_url_input.trim().to_string(),
                    };
                    match self.state.save_relay_settings(prefs) {
                        Ok(()) => {
                            self.relay_modal.error = None;
                            self.relay_modal.feedback = Some(
                                "Preferências salvas (o relay permanece desligado ao abrir o app)."
                                    .to_string(),
                            );
                        }
                        Err(e) => self.relay_modal.error = Some(e),
                    }
                }
                Err(e) => self.relay_modal.error = Some(e),
            }
        }
        if toggle_relay_clicked {
            if is_running {
                let handle_opt = self.ensure_tokio_runtime().ok().map(|rt| rt.handle().clone());
                self.relay_runtime.stop(handle_opt.as_ref());
                self.state.relay_settings.enabled = false;
                self.relay_modal.enabled = false;
                self.relay_modal.error = None;
                self.relay_modal.feedback = Some("Relay desligado nesta sessão.".to_string());
            } else {
                match parse_ui_relay_port(&self.relay_modal.port_input) {
                    Ok(port) => {
                        let settings = RelaySettings {
                            enabled: true,
                            port,
                            token: {
                                let t = self.relay_modal.token_input.trim();
                                if t.is_empty() {
                                    None
                                } else {
                                    Some(t.to_string())
                                }
                            },
                            backend_url: self.relay_modal.backend_url_input.trim().to_string(),
                        };
                        match self.ensure_tokio_runtime().map(|rt| rt.handle().clone()) {
                            Ok(handle) => match self.relay_runtime.sync_with_settings(&handle, &settings) {
                                Ok(()) => {
                                    if let Err(e) = self.state.save_relay_settings(settings) {
                                        self.relay_modal.error = Some(e);
                                    } else {
                                        self.relay_modal.enabled = true;
                                        self.relay_modal.error = None;
                                        self.relay_modal.feedback = Some(format!(
                                            "Relay ligado nesta sessão em 127.0.0.1:{} (somente revisão).",
                                            port
                                        ));
                                    }
                                }
                                Err(e) => self.relay_modal.error = Some(e),
                            },
                            Err(e) => self.relay_modal.error = Some(e),
                        }
                    }
                    Err(e) => self.relay_modal.error = Some(e),
                }
            }
        }
        if open_next_relay_job {
            if let Some(job) = self.relay_runtime.pop_next_job() {
                match PrintReviewSession::prepare_from_relay_job(&mut self.state, &job) {
                    Ok(session) => {
                        self.print_preview_texture = None;
                        self.active_print_task = None;
                        self.active_discover_task = None;
                        self.print_session = Some(session);
                        self.relay_modal.open = false;
                    }
                    Err(e) => self.relay_modal.error = Some(e),
                }
            }
        }
    }

    // -------------------------------------------------------------------------
    // 5. Tela Sobre / Atribuições (THIRD_PARTY_NOTICES.md + label-assets + versão)
    // -------------------------------------------------------------------------
    fn draw_about_modal(&mut self, ctx: &egui::Context) {
        if !self.about_modal.open {
            return;
        }
        let mut open = self.about_modal.open;
        let mut close_clicked = false;
        let sum = about_summary();
        let fonts = bundled_fonts();
        let crates = parsed_third_party_crates();

        egui::Window::new("Sobre e Atribuições")
            .open(&mut open)
            .default_size([720.0, 560.0])
            .anchor(egui::Align2::CENTER_CENTER, EguiVec2::ZERO)
            .collapsible(false)
            .frame(r7_modal_frame(ctx))
            .fade_in(false)
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.strong(format!("{} — v{}", sum.app_name, sum.version));
                    ui.small("Licença MIT · Stack nativo Rust (offline)");
                });
                ui.small(
                    "Código de origem: niimbot-label-designer (MIT, Albin Winkelmann) · protocolo derivado de niimbluelib (MIT, MultiMote).",
                );
                ui.separator();

                ui.horizontal(|ui| {
                    ui.selectable_value(
                        &mut self.about_modal.tab,
                        AboutModalTab::SummaryFonts,
                        format!("Fontes ({})", sum.font_count),
                    );
                    ui.selectable_value(
                        &mut self.about_modal.tab,
                        AboutModalTab::Icons,
                        format!("Ícones ({})", sum.icon_count),
                    );
                    ui.selectable_value(
                        &mut self.about_modal.tab,
                        AboutModalTab::CratesAndMpl,
                        format!("Crates & Avisos ({})", sum.third_party_crate_count),
                    );
                });
                ui.separator();

                match self.about_modal.tab {
                    AboutModalTab::SummaryFonts => {
                        ui.small(
                            "Fontes embarcadas em label-core (SIL Open Font License 1.1 / Apache-2.0 para Special Elite):",
                        );
                        egui::ScrollArea::vertical()
                            .id_salt("about_fonts_scroll")
                            .max_height(380.0)
                            .show(ui, |ui| {
                                for f in &fonts {
                                    egui::Frame::group(ui.style()).show(ui, |ui| {
                                        ui.horizontal(|ui| {
                                            ui.strong(&f.family);
                                            ui.small(format!("[{}] · {}", f.license, f.category));
                                        });
                                        ui.small(&f.copyright);
                                    });
                                }
                            });
                    }
                    AboutModalTab::Icons => {
                        ui.strong("Conjuntos de ícones embarcados em label-assets:");
                        egui::Frame::group(ui.style()).show(ui, |ui| {
                            ui.strong("Lucide / Lucide-adaptado");
                            ui.small("Licença ISC (partes derivadas de Feather: MIT, Cole Bemis). Texto integral em crates/label-assets/licenses/lucide-LICENSE.txt.");
                        });
                        egui::Frame::group(ui.style()).show(ui, |ui| {
                            ui.strong("Material Design Icons (@mdi/js 7.4.47)");
                            ui.small("Pictogrammers Free License / Apache-2.0. Texto em crates/label-assets/licenses/mdi-LICENSE.txt e APACHE-2.0.txt.");
                        });
                        egui::Frame::group(ui.style()).show(ui, |ui| {
                            ui.strong("Observação de redistribuição");
                            ui.small("Os PNGs originais de frontend/public/icons não possuem licença conhecida e NÃO são redistribuídos pelas crates Rust.");
                        });
                    }
                    AboutModalTab::CratesAndMpl => {
                        ui.horizontal(|ui| {
                            ui.label("Filtrar crate/licença:");
                            ui.add(
                                egui::TextEdit::singleline(&mut self.about_modal.crate_filter)
                                    .desired_width(220.0),
                            );
                            ui.checkbox(
                                &mut self.about_modal.show_raw_notices,
                                "Mostrar THIRD_PARTY_NOTICES.md completo",
                            );
                        });
                        ui.small(
                            "Inclui Blitz/Stylo & serialport (MPL-2.0 §§ 3.1-3.2), SQLite bundled (Public Domain) e rusqlite (MIT).",
                        );
                        ui.separator();

                        egui::ScrollArea::vertical()
                            .id_salt("about_crates_scroll")
                            .max_height(330.0)
                            .show(ui, |ui| {
                                if self.about_modal.show_raw_notices {
                                    let mut raw = THIRD_PARTY_NOTICES_MD.to_string();
                                    ui.add(
                                        egui::TextEdit::multiline(&mut raw)
                                            .desired_rows(18)
                                            .desired_width(f32::INFINITY)
                                            .font(egui::TextStyle::Monospace),
                                    );
                                } else {
                                    let q = self.about_modal.crate_filter.trim().to_lowercase();
                                    let filtered: Vec<_> = crates
                                        .iter()
                                        .filter(|c| {
                                            q.is_empty()
                                                || c.name.to_lowercase().contains(&q)
                                                || c.license.to_lowercase().contains(&q)
                                        })
                                        .collect();
                                    ui.small(format!("Exibindo {} de {} crates listadas", filtered.len(), crates.len()));
                                    for c in filtered.iter().take(150) {
                                        ui.horizontal(|ui| {
                                            ui.strong(&c.name);
                                            ui.small(format!("v{} — {}", c.version, c.license));
                                        });
                                    }
                                    if filtered.len() > 150 {
                                        ui.small(
                                            "Use o filtro acima ou ative \"Mostrar THIRD_PARTY_NOTICES.md completo\" para ver todas.",
                                        );
                                    }
                                }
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

        self.about_modal.open = open && !close_clicked;
    }
}
