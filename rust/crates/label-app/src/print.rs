//! Safe, operator-confirmed printing workflow backed by `label-printer` and `label-core`.
//!
//! Enforces strict safety invariants:
//! - Opening the print dialog only prepares immutable B1 review snapshots offline (`PrintJob::prepare`).
//! - Device enumeration (`SerialTransport::list` / `BleTransport::scan`) only runs when explicitly
//!   requested by the operator (never on startup, never in QA/test automation).
//! - `PrintJob::confirm()` and `Session::send()` execute **only** after explicit operator approval,
//!   at most once per review (`AwaitingOperatorAction -> Printing -> Completed | Failed | Cancelled`),
//!   with zero automatic retries on transport errors.

use base64::Engine as _;
use label_core::geometry::{get_effective_print_direction, get_profile_by_id, B1PrepareOptions, Bitmap1Bit};
use label_core::model::restore::{
    MAX_OFFSET_X_DOTS, MAX_OFFSET_Y_DOTS, MIN_OFFSET_X_DOTS, MIN_OFFSET_Y_DOTS,
};
use label_core::model::{
    parse_canvas_json, LabelDisplayOrientation, LabelMode, LabelPrintDirection, MaterialTestStatus,
};
use label_core::{get_print_preflight_warnings, PrintPreflightOptions};
use label_printer::{
    BleDevice, BleTransport, Direction, Error as PrinterError, Paper, PrintJob, SerialTransport,
    Session, Settings as PrinterSettings, Transport,
};
use label_relay::ReviewJob;
use label_store::{BasketItem, BasketItemStatus, LabelStore, NewPrintJob};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, TryRecvError};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;

use crate::state::StudioState;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrinterTransportKind {
    Serial,
    Ble,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrintPaperKind {
    WithGaps,
    BlackMark,
    Transparent,
}

impl PrintPaperKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::WithGaps => "Com espaçamento (Gaps)",
            Self::BlackMark => "Marca preta",
            Self::Transparent => "Transparente",
        }
    }

    pub fn to_printer_paper(self) -> Paper {
        match self {
            Self::WithGaps => Paper::WithGaps,
            Self::BlackMark => Paper::BlackMark,
            Self::Transparent => Paper::Transparent,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PrinterCandidate {
    pub kind: PrinterTransportKind,
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone)]
pub struct PrintHistoryEntryRecord {
    pub template_id: String,
    pub entry: PrintBatchEntry,
    pub printer_name: String,
    pub success: bool,
    pub error: Option<String>,
    pub basket_status: Option<BasketItemStatus>,
}

#[derive(Debug, Clone)]
pub enum PrintWorkerEvent {
    Progress {
        current: usize,
        total: usize,
        basket_item_id: Option<String>,
    },
    History(Box<PrintHistoryEntryRecord>),
    Completed { printed_labels: usize },
    Cancelled { sent_labels: usize },
    Failed(String),
}

/// Handle to a non-blocking background print job that observes `cancel_flag`.
pub struct ActivePrintTask {
    pub receiver: Receiver<PrintWorkerEvent>,
    pub cancel_flag: Arc<AtomicBool>,
    pub cancel_requested: bool,
    finished: bool,
    join_handle: Option<JoinHandle<()>>,
}

impl ActivePrintTask {
    /// Signals cooperative cancellation to both batch iteration and `Session::send`.
    pub fn request_cancel(&mut self) {
        self.cancel_requested = true;
        self.cancel_flag.store(true, Ordering::Release);
    }

    pub fn is_finished(&self) -> bool {
        self.finished
    }

    /// Waits for the background worker thread to exit cleanly (useful in tests).
    pub fn join(mut self) {
        if let Some(h) = self.join_handle.take() {
            let _ = h.join();
        }
    }
}

impl Drop for ActivePrintTask {
    fn drop(&mut self) {
        if !self.finished {
            self.cancel_flag.store(true, Ordering::Release);
        }
    }
}

pub type DiscoverResult = Result<(Vec<PrinterCandidate>, Vec<BleDevice>), String>;

/// Handle to a background device enumeration / BLE scan so the UI thread stays responsive.
pub struct DiscoverTask {
    pub kind: PrinterTransportKind,
    pub receiver: Receiver<DiscoverResult>,
    _join_handle: Option<JoinHandle<()>>,
}

#[derive(Debug, Clone)]
pub struct PrintBatchEntry {
    pub row_index: usize,
    pub row_label: String,
    pub variables: BTreeMap<String, String>,
    pub b1_bitmap: Bitmap1Bit,
    pub warnings: Vec<String>,
    pub packet_count: usize,
    pub selected: bool,
    pub entry_template_id: Option<String>,
    pub entry_density: Option<u8>,
    pub entry_copies: Option<u16>,
    pub basket_item_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PrintReviewState {
    AwaitingOperatorAction,
    Cancelled { sent_labels: usize },
    Printing { current: usize, total: usize },
    Completed { printed_labels: usize },
    Failed(String),
}

pub struct PrintReviewSession {
    pub template_id: String,
    pub template_name: String,
    pub profile_id: String,
    pub orientation: LabelDisplayOrientation,
    pub direction: Direction,
    pub density: u8,
    pub copies: u16,
    pub paper: PrintPaperKind,
    pub entries: Vec<PrintBatchEntry>,
    pub carousel_index: usize,
    pub transport_kind: PrinterTransportKind,
    pub candidates: Vec<PrinterCandidate>,
    pub ble_devices: Arc<Vec<BleDevice>>,
    pub selected_candidate: Option<usize>,
    pub status: PrintReviewState,
    pub cancel_flag: Arc<AtomicBool>,
    pub is_batch_mode: bool,
    pub material_name: Option<String>,
    pub material_test_status: Option<MaterialTestStatus>,
    pub offset_x_dots: i32,
    pub offset_y_dots: i32,
}

impl PrintReviewSession {
    /// Prepares an immutable B1 print review snapshot from the current [`StudioState`] without
    /// enumerating ports, scanning BLE, or opening any printer connection.
    pub fn prepare_from_state(state: &mut StudioState) -> Result<Self, String> {
        let template_id = state
            .active_template_id
            .clone()
            .unwrap_or_else(|| "unsaved".to_string());
        let template_name = state.active_template_name.clone();
        let profile_id = state.active_profile_id.clone();
        let orientation = state.active_orientation;
        let profile = get_profile_by_id(&profile_id);
        let core_dir = get_effective_print_direction(profile, orientation);
        let direction = match core_dir {
            LabelPrintDirection::Top => Direction::Top,
            LabelPrintDirection::Left => Direction::Left,
        };
        let density = state.active_density.clamp(1, 5);
        let copies = 1u16;
        let paper = PrintPaperKind::WithGaps;
        let b1_prepare = state.active_b1_prepare_options();
        let (material_name, material_test_status, offset_x_dots, offset_y_dots) =
            match state.active_material() {
                Some(mat) => (
                    Some(mat.name.clone()),
                    Some(mat.test_status),
                    b1_prepare.offset_transverse_dots,
                    b1_prepare.offset_feed_dots,
                ),
                None => (None, None, 0, 0),
            };

        let canvas_json_owned = if state.active_mode == LabelMode::Canvas {
            Some(state.serialize_canvas_json())
        } else {
            None
        };

        let is_batch_mode = !state.print_rows.is_empty();
        let row_sources: Vec<(usize, String, BTreeMap<String, String>)> = if is_batch_mode {
            state
                .print_rows
                .iter()
                .enumerate()
                .map(|(idx, row)| {
                    let preview_val = state
                        .template_variables
                        .first()
                        .and_then(|v| row.get(&v.name))
                        .map(String::as_str)
                        .unwrap_or("");
                    let lbl = if preview_val.is_empty() {
                        format!("Linha {}", idx + 1)
                    } else {
                        format!("Linha {}: {preview_val}", idx + 1)
                    };
                    (idx, lbl, row.clone())
                })
                .collect()
        } else {
            vec![(0, "Etiqueta atual".to_string(), state.variable_values.clone())]
        };

        let mut entries = Vec::with_capacity(row_sources.len());
        for (row_index, row_label, vars) in row_sources {
            let snap = match state.active_mode {
                LabelMode::Canvas => state
                    .preview_engine
                    .render_nodes_with_b1_options(
                        &state.nodes,
                        &profile_id,
                        orientation,
                        &state.template_variables,
                        &vars,
                        b1_prepare,
                    )
                    .map_err(|e| e.to_string())?,
                LabelMode::Html => state
                    .preview_engine
                    .render_html_with_b1_options(
                        &state.active_html,
                        &profile_id,
                        orientation,
                        &state.template_variables,
                        &vars,
                        b1_prepare,
                    )
                    .map_err(|e| e.to_string())?,
            };

            let mut warnings = snap.warnings.clone();
            let preflight = get_print_preflight_warnings(&PrintPreflightOptions {
                canvas_json: canvas_json_owned.as_deref(),
                bitmap: Some(&snap.b1_bitmap),
                print_direction: core_dir,
                profile_id: &profile_id,
            });
            for w in preflight {
                if !warnings.iter().any(|existing| existing == w) {
                    warnings.push(w.to_string());
                }
            }

            let settings = build_printer_settings(&snap.b1_bitmap, direction, density, paper, copies)?;
            let job = PrintJob::prepare(snap.b1_bitmap.data.clone(), settings)
                .map_err(|e| format!("Falha ao preparar pacotes B1: {e}"))?;
            let packet_count = job.packets().len();

            entries.push(PrintBatchEntry {
                row_index,
                row_label,
                variables: vars,
                b1_bitmap: snap.b1_bitmap,
                warnings,
                packet_count,
                selected: true,
                entry_template_id: None,
                entry_density: None,
                entry_copies: None,
                basket_item_id: None,
            });
        }

        let initial_carousel = if is_batch_mode {
            state.active_row_index.min(entries.len().saturating_sub(1))
        } else {
            0
        };

        Ok(Self {
            template_id,
            template_name,
            profile_id,
            orientation,
            direction,
            density,
            copies,
            paper,
            entries,
            carousel_index: initial_carousel,
            transport_kind: PrinterTransportKind::Serial,
            candidates: Vec::new(),
            ble_devices: Arc::new(Vec::new()),
            selected_candidate: None,
            status: PrintReviewState::AwaitingOperatorAction,
            cancel_flag: Arc::new(AtomicBool::new(false)),
            is_batch_mode,
            material_name,
            material_test_status,
            offset_x_dots,
            offset_y_dots,
        })
    }

    /// Prepares an immutable B1 print review snapshot from non-completed items of the Print Basket (E13),
    /// preserving each item's snapshot bitmap, density, and quantity without any printer I/O.
    pub fn prepare_from_basket(items: &[BasketItem]) -> Result<Self, String> {
        let pending: Vec<&BasketItem> = items
            .iter()
            .filter(|it| it.status != BasketItemStatus::Completed)
            .collect();
        if items.is_empty() {
            return Err("A cesta de impressão está vazia.".to_string());
        }
        if pending.is_empty() {
            return Err(
                "Todos os itens da cesta já foram impressos. Limpe ou adicione novos modelos."
                    .to_string(),
            );
        }

        let first = pending[0];
        let profile = get_profile_by_id(&first.label_profile);
        let core_dir = get_effective_print_direction(profile, first.display_orientation);
        let direction = match core_dir {
            LabelPrintDirection::Top => Direction::Top,
            LabelPrintDirection::Left => Direction::Left,
        };
        let paper = PrintPaperKind::WithGaps;
        let mut entries = Vec::with_capacity(pending.len());

        for (idx, item) in pending.iter().enumerate() {
            let bmp = Bitmap1Bit::from_raw(
                item.bitmap.clone(),
                item.bitmap_width,
                item.bitmap_height,
            )
            .map_err(|e| format!("Bitmap inválido no item \"{}\": {e}", item.template_name))?;
            let density = item.density.clamp(1, 5);
            let copies = u16::try_from(item.quantity.clamp(1, 1000)).unwrap_or(1000);
            let settings = build_printer_settings(&bmp, direction, density, paper, copies)?;
            let job = PrintJob::prepare(bmp.data.clone(), settings)
                .map_err(|e| format!("Falha ao preparar pacotes B1: {e}"))?;
            let packet_count = job.packets().len();

            entries.push(PrintBatchEntry {
                row_index: idx,
                row_label: format!(
                    "{} ({}×, dens. {})",
                    item.template_name, copies, density
                ),
                variables: item.variable_values.clone(),
                b1_bitmap: bmp,
                warnings: item.preflight_warnings.clone(),
                packet_count,
                selected: true,
                entry_template_id: Some(item.template_id.clone()),
                entry_density: Some(density),
                entry_copies: Some(copies),
                basket_item_id: Some(item.id.clone()),
            });
        }

        Ok(Self {
            template_id: "print-basket".to_string(),
            template_name: format!("Cesta de Impressão ({} modelo(s))", entries.len()),
            profile_id: first.label_profile.clone(),
            orientation: first.display_orientation,
            direction,
            density: first.density.clamp(1, 5),
            copies: 1,
            paper,
            entries,
            carousel_index: 0,
            transport_kind: PrinterTransportKind::Serial,
            candidates: Vec::new(),
            ble_devices: Arc::new(Vec::new()),
            selected_candidate: None,
            status: PrintReviewState::AwaitingOperatorAction,
            cancel_flag: Arc::new(AtomicBool::new(false)),
            is_batch_mode: true,
            material_name: None,
            material_test_status: None,
            offset_x_dots: 0,
            offset_y_dots: 0,
        })
    }

    /// Prepares an immutable B1 print review snapshot from an incoming `label-relay` job.
    /// NEVER starts printing or connects to hardware: always lands in `AwaitingOperatorAction`.
    pub fn prepare_from_relay_job(state: &mut StudioState, job: &ReviewJob) -> Result<Self, String> {
        match job {
            ReviewJob::Variables(vjob) => {
                let tpl = state
                    .store
                    .get_template(&vjob.template_id)
                    .map_err(|e| format!("Erro ao buscar modelo \"{}\": {e}", vjob.template_id))?
                    .ok_or_else(|| {
                        format!(
                            "Modelo \"{}\" recebido pelo relay não foi encontrado.",
                            vjob.template_id
                        )
                    })?;

                let profile = get_profile_by_id(&tpl.label_profile);
                let core_dir = get_effective_print_direction(profile, tpl.display_orientation);
                let direction = match core_dir {
                    LabelPrintDirection::Top => Direction::Top,
                    LabelPrintDirection::Left => Direction::Left,
                };
                let mat = tpl
                    .material_config_id
                    .as_deref()
                    .and_then(|id| state.material_configs.iter().find(|m| m.id == id));
                let b1_prepare = mat.map_or_else(B1PrepareOptions::default, |m| B1PrepareOptions {
                    offset_transverse_dots: m
                        .offset_x_dots
                        .round()
                        .clamp(MIN_OFFSET_X_DOTS, MAX_OFFSET_X_DOTS)
                        as i32,
                    offset_feed_dots: m
                        .offset_y_dots
                        .round()
                        .clamp(MIN_OFFSET_Y_DOTS, MAX_OFFSET_Y_DOTS)
                        as i32,
                });
                let (material_name, material_test_status) = match mat {
                    Some(m) => (Some(m.name.clone()), Some(m.test_status)),
                    None => (None, None),
                };

                let rows: Vec<BTreeMap<String, String>> = if vjob.rows.is_empty() {
                    vec![BTreeMap::new()]
                } else {
                    vjob.rows
                        .iter()
                        .map(|hm| hm.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
                        .collect()
                };

                let nodes_opt = if tpl.mode == LabelMode::Canvas {
                    let cj = tpl.canvas_json.as_deref().unwrap_or("[]");
                    Some(parse_canvas_json(cj).map_err(|e| e.to_string())?)
                } else {
                    None
                };

                let density = tpl.density.clamp(1, 5);
                let paper = PrintPaperKind::WithGaps;
                let copies = 1u16;
                let mut entries = Vec::with_capacity(rows.len());

                for (idx, vars) in rows.into_iter().enumerate() {
                    let snap = match (&nodes_opt, tpl.mode) {
                        (Some(nodes), LabelMode::Canvas) => state
                            .preview_engine
                            .render_nodes_with_b1_options(
                                nodes,
                                &tpl.label_profile,
                                tpl.display_orientation,
                                &tpl.variables,
                                &vars,
                                b1_prepare,
                            )
                            .map_err(|e| e.to_string())?,
                        _ => state
                            .preview_engine
                            .render_html_with_b1_options(
                                tpl.html.as_deref().unwrap_or(""),
                                &tpl.label_profile,
                                tpl.display_orientation,
                                &tpl.variables,
                                &vars,
                                b1_prepare,
                            )
                            .map_err(|e| e.to_string())?,
                    };

                    let mut warnings = snap.warnings.clone();
                    let preflight = get_print_preflight_warnings(&PrintPreflightOptions {
                        canvas_json: tpl.canvas_json.as_deref(),
                        bitmap: Some(&snap.b1_bitmap),
                        print_direction: core_dir,
                        profile_id: &tpl.label_profile,
                    });
                    for w in preflight {
                        if !warnings.iter().any(|existing| existing == w) {
                            warnings.push(w.to_string());
                        }
                    }

                    let settings =
                        build_printer_settings(&snap.b1_bitmap, direction, density, paper, copies)?;
                    let job = PrintJob::prepare(snap.b1_bitmap.data.clone(), settings)
                        .map_err(|e| format!("Falha ao preparar pacotes B1 do relay: {e}"))?;
                    let packet_count = job.packets().len();

                    entries.push(PrintBatchEntry {
                        row_index: idx,
                        row_label: format!("Relay #{}", idx + 1),
                        variables: vars,
                        b1_bitmap: snap.b1_bitmap,
                        warnings,
                        packet_count,
                        selected: true,
                        entry_template_id: Some(tpl.id.clone()),
                        entry_density: Some(density),
                        entry_copies: Some(copies),
                        basket_item_id: None,
                    });
                }

                Ok(Self {
                    template_id: tpl.id,
                    template_name: format!("{} [Relay]", tpl.name),
                    profile_id: tpl.label_profile,
                    orientation: tpl.display_orientation,
                    direction,
                    density,
                    copies,
                    paper,
                    is_batch_mode: entries.len() > 1,
                    entries,
                    carousel_index: 0,
                    transport_kind: PrinterTransportKind::Serial,
                    candidates: Vec::new(),
                    ble_devices: Arc::new(Vec::new()),
                    selected_candidate: None,
                    status: PrintReviewState::AwaitingOperatorAction,
                    cancel_flag: Arc::new(AtomicBool::new(false)),
                    material_name,
                    material_test_status,
                    offset_x_dots: b1_prepare.offset_transverse_dots,
                    offset_y_dots: b1_prepare.offset_feed_dots,
                })
            }
            ReviewJob::Bitmap(bjob) => {
                if bjob.width == 0 || bjob.width > 384 || bjob.height == 0 || bjob.height > 4096 {
                    return Err("Dimensões do bitmap do relay fora do limite B1.".to_string());
                }
                let max_b64 = ((bjob.width as usize * bjob.height as usize) * 4) / 3 + 16;
                if bjob.bitmap_b64.len() > max_b64.max(2 * 1024 * 1024) {
                    return Err("Payload base64 do bitmap do relay excede o tamanho esperado.".to_string());
                }
                let raw = base64::engine::general_purpose::STANDARD
                    .decode(&bjob.bitmap_b64)
                    .map_err(|_| "Bitmap do relay com base64 inválido.".to_string())?;
                let expected = (bjob.width as usize)
                    .checked_mul(bjob.height as usize)
                    .ok_or_else(|| "Overflow nas dimensões do bitmap do relay.".to_string())?;
                if raw.len() != expected || raw.iter().any(|&p| p != 0 && p != 255) {
                    return Err("Bitmap do relay inválido (esperado 1-bit 0/255).".to_string());
                }

                // Pad columns to multiple of 8 for NIIMBOT wire packing if caller sent arbitrary width <= 384.
                let padded_w = (bjob.width.div_ceil(8) * 8).min(384);
                let bmp_data = if padded_w == bjob.width {
                    raw
                } else {
                    let mut out = vec![255u8; (padded_w as usize) * (bjob.height as usize)];
                    let x_off = ((padded_w - bjob.width) / 2) as usize;
                    for y in 0..bjob.height as usize {
                        let src_row = &raw[y * (bjob.width as usize)..(y + 1) * (bjob.width as usize)];
                        let dst_row = &mut out[y * (padded_w as usize) + x_off
                            ..y * (padded_w as usize) + x_off + (bjob.width as usize)];
                        dst_row.copy_from_slice(src_row);
                    }
                    out
                };

                let bmp = Bitmap1Bit::from_raw(bmp_data, padded_w, bjob.height)
                    .map_err(|e| format!("Falha ao construir bitmap B1 do relay: {e}"))?;
                let density = (bjob.density.clamp(1, 5)) as u8;
                let paper = PrintPaperKind::WithGaps;
                let direction = Direction::Top;
                let copies = 1u16;
                let settings = build_printer_settings(&bmp, direction, density, paper, copies)?;
                let job = PrintJob::prepare(bmp.data.clone(), settings)
                    .map_err(|e| format!("Falha ao preparar pacotes B1 do relay: {e}"))?;
                let packet_count = job.packets().len();

                Ok(Self {
                    template_id: "relay-bitmap".to_string(),
                    template_name: format!("Bitmap Externo [Relay {}×{}]", bjob.width, bjob.height),
                    profile_id: "simple-50x30".to_string(),
                    orientation: LabelDisplayOrientation::Landscape,
                    direction,
                    density,
                    copies,
                    paper,
                    entries: vec![PrintBatchEntry {
                        row_index: 0,
                        row_label: format!("Bitmap {}×{}", bjob.width, bjob.height),
                        variables: BTreeMap::new(),
                        b1_bitmap: bmp,
                        warnings: Vec::new(),
                        packet_count,
                        selected: true,
                        entry_template_id: Some("relay-bitmap".to_string()),
                        entry_density: Some(density),
                        entry_copies: Some(copies),
                        basket_item_id: None,
                    }],
                    carousel_index: 0,
                    transport_kind: PrinterTransportKind::Serial,
                    candidates: Vec::new(),
                    ble_devices: Arc::new(Vec::new()),
                    selected_candidate: None,
                    status: PrintReviewState::AwaitingOperatorAction,
                    cancel_flag: Arc::new(AtomicBool::new(false)),
                    is_batch_mode: false,
                    material_name: None,
                    material_test_status: None,
                    offset_x_dots: 0,
                    offset_y_dots: 0,
                })
            }
        }
    }

    pub fn selected_count(&self) -> usize {
        self.entries.iter().filter(|e| e.selected).count()
    }

    pub fn total_copies_to_print(&self) -> usize {
        self.entries
            .iter()
            .filter(|e| e.selected)
            .map(|e| usize::from(e.entry_copies.unwrap_or(self.copies)))
            .sum()
    }

    pub fn current_entry(&self) -> Option<&PrintBatchEntry> {
        self.entries.get(self.carousel_index)
    }

    pub fn select_all_entries(&mut self, selected: bool) {
        if self.status != PrintReviewState::AwaitingOperatorAction {
            return;
        }
        for e in &mut self.entries {
            e.selected = selected;
        }
    }

    /// Recomputes offline wire packet counts when density, copies, or paper changes.
    pub fn recompute_offline_jobs(&mut self) -> Result<(), String> {
        if self.status != PrintReviewState::AwaitingOperatorAction {
            return Ok(());
        }
        self.density = self.density.clamp(1, 5);
        self.copies = self.copies.clamp(1, 100);
        for entry in &mut self.entries {
            let density = entry.entry_density.unwrap_or(self.density).clamp(1, 5);
            let copies = entry.entry_copies.unwrap_or(self.copies).clamp(1, 1000);
            let settings = build_printer_settings(
                &entry.b1_bitmap,
                self.direction,
                density,
                self.paper,
                copies,
            )?;
            let job = PrintJob::prepare(entry.b1_bitmap.data.clone(), settings)
                .map_err(|e| format!("Falha ao preparar pacotes B1: {e}"))?;
            entry.packet_count = job.packets().len();
        }
        Ok(())
    }

    /// Explicitly sets pre-listed candidates (for tests or after explicit operator discovery).
    pub fn set_candidates(&mut self, candidates: Vec<PrinterCandidate>) {
        self.ble_devices = Arc::new(Vec::new());
        self.candidates = candidates;
        self.selected_candidate = if self.candidates.is_empty() {
            None
        } else {
            Some(0)
        };
    }

    /// Starts OS serial port listing or BLE scanning in a background thread ONLY upon explicit
    /// operator button click so the UI never freezes during BLE discovery.
    pub fn start_discover_explicitly(
        &self,
        rt_handle: tokio::runtime::Handle,
        on_complete: Option<Arc<dyn Fn() + Send + Sync>>,
    ) -> Result<DiscoverTask, String> {
        if self.status != PrintReviewState::AwaitingOperatorAction {
            return Err("A revisão atual não está aguardando descoberta de dispositivos.".into());
        }
        let kind = self.transport_kind;
        let (tx, rx) = mpsc::channel();
        let join_handle = std::thread::Builder::new()
            .name("label-app-discover".to_string())
            .spawn(move || {
                let res = match kind {
                    PrinterTransportKind::Serial => SerialTransport::list()
                        .map_err(|e| format!("Falha ao listar portas seriais: {e}"))
                        .map(|ports| {
                            let cands = ports
                                .into_iter()
                                .map(|p| PrinterCandidate {
                                    kind: PrinterTransportKind::Serial,
                                    label: if p.friendly_name == p.port_name {
                                        p.port_name.clone()
                                    } else {
                                        format!("{} ({})", p.friendly_name, p.port_name)
                                    },
                                    id: p.port_name,
                                })
                                .collect();
                            (cands, Vec::new())
                        }),
                    PrinterTransportKind::Ble => rt_handle
                        .block_on(BleTransport::scan(Duration::from_secs(3)))
                        .map_err(|e| format!("Falha ao escanear Bluetooth BLE: {e}"))
                        .map(|devs| {
                            let cands = devs
                                .iter()
                                .map(|d| PrinterCandidate {
                                    kind: PrinterTransportKind::Ble,
                                    id: d.address.clone(),
                                    label: if d.name.trim().is_empty() {
                                        format!("NIIMBOT BLE ({})", d.address)
                                    } else {
                                        format!("{} ({})", d.name, d.address)
                                    },
                                })
                                .collect();
                            (cands, devs)
                        }),
                };
                let _ = tx.send(res);
                if let Some(cb) = on_complete {
                    cb();
                }
            })
            .map_err(|e| format!("Falha ao iniciar busca em segundo plano: {e}"))?;

        Ok(DiscoverTask {
            kind,
            receiver: rx,
            _join_handle: Some(join_handle),
        })
    }

    /// Applies discovered candidates once `DiscoverTask` finishes.
    pub fn apply_discovered_devices(
        &mut self,
        cands: Vec<PrinterCandidate>,
        ble_devs: Vec<BleDevice>,
    ) -> usize {
        self.candidates = cands;
        self.ble_devices = Arc::new(ble_devs);
        self.selected_candidate = if self.candidates.is_empty() {
            None
        } else {
            Some(0)
        };
        self.candidates.len()
    }

    /// Cancels this review session; zero remaining packets are sent and no subsequent send is permitted.
    pub fn cancel(&mut self) {
        self.cancel_flag.store(true, Ordering::Release);
        match self.status {
            PrintReviewState::AwaitingOperatorAction => {
                self.status = PrintReviewState::Cancelled { sent_labels: 0 };
            }
            PrintReviewState::Printing { .. } => {
                // Cooperative cancel: background worker checks `cancel_flag` between labels and
                // inside `Session::send`, then emits `PrintWorkerEvent::Cancelled { sent_labels }`.
            }
            PrintReviewState::Cancelled { .. }
            | PrintReviewState::Completed { .. }
            | PrintReviewState::Failed(_) => {}
        }
    }

    /// Starts the approved single or batch print job in a background thread **once** using a
    /// caller-supplied transport connector (`SerialTransport::open`, `BleTransport::connect`, or
    /// `MockB1Transport` in tests), keeping the UI responsive with cooperative cancellation.
    ///
    /// Guarantees:
    /// - Rejects any call when `status != AwaitingOperatorAction` (double-click / cancelled / failed).
    /// - Calls `PrintJob::confirm()` only inside this explicit operator-authorized path.
    /// - Observes `cancel_flag` both between batch entries and inside `Session::send`.
    /// - Stops immediately on the first transport error without automatic retries.
    pub fn start_send_with_connector<T, F>(
        &mut self,
        rt_handle: tokio::runtime::Handle,
        mut open_transport: F,
        on_event: Option<Arc<dyn Fn() + Send + Sync>>,
    ) -> Result<ActivePrintTask, String>
    where
        T: Transport + 'static,
        F: FnMut(&PrinterCandidate) -> std::result::Result<T, PrinterError> + Send + 'static,
    {
        if self.status != PrintReviewState::AwaitingOperatorAction
            || self.cancel_flag.load(Ordering::Acquire)
        {
            return Err(
                "Esta revisão de impressão já foi finalizada ou cancelada. Reabra a revisão para imprimir novamente."
                    .to_string(),
            );
        }

        let Some(cand_idx) = self.selected_candidate else {
            return Err("Selecione uma impressora antes de confirmar a impressão.".to_string());
        };
        let Some(candidate) = self.candidates.get(cand_idx).cloned() else {
            return Err("Impressora selecionada não encontrada.".to_string());
        };

        let selected_entries: Vec<PrintBatchEntry> = self
            .entries
            .iter()
            .filter(|e| e.selected)
            .cloned()
            .collect();
        if selected_entries.is_empty() {
            return Err("Selecione ao menos uma etiqueta para imprimir.".to_string());
        }

        let mut prepared_jobs = Vec::with_capacity(selected_entries.len());
        for entry in selected_entries {
            let density = entry.entry_density.unwrap_or(self.density).clamp(1, 5);
            let entry_copies = entry.entry_copies.unwrap_or(self.copies).clamp(1, 1000);
            let settings = build_printer_settings(
                &entry.b1_bitmap,
                self.direction,
                density,
                self.paper,
                entry_copies,
            )?;
            let job = PrintJob::prepare(entry.b1_bitmap.data.clone(), settings)
                .map_err(|e| format!("Falha ao preparar job B1: {e}"))?;
            prepared_jobs.push((entry, job, entry_copies));
        }

        let total = prepared_jobs.len();
        self.status = PrintReviewState::Printing { current: 1, total };

        let default_template_id = self.template_id.clone();
        let cancel_flag = Arc::clone(&self.cancel_flag);
        let worker_cancel = Arc::clone(&cancel_flag);
        let (tx, rx) = mpsc::channel();

        let notify = move || {
            if let Some(ref cb) = on_event {
                cb();
            }
        };

        let join_handle = std::thread::Builder::new()
            .name("label-app-print-worker".to_string())
            .spawn(move || {
                let mut printed_labels = 0usize;
                for (step, (entry, job, entry_copies)) in prepared_jobs.into_iter().enumerate() {
                    if worker_cancel.load(Ordering::Acquire) {
                        let _ = tx.send(PrintWorkerEvent::Cancelled {
                            sent_labels: printed_labels,
                        });
                        notify();
                        return;
                    }

                    let _ = tx.send(PrintWorkerEvent::Progress {
                        current: step + 1,
                        total,
                        basket_item_id: entry.basket_item_id.clone(),
                    });
                    notify();

                    let entry_tpl_id = entry
                        .entry_template_id
                        .clone()
                        .unwrap_or_else(|| default_template_id.clone());

                    let transport = match open_transport(&candidate) {
                        Ok(t) => t,
                        Err(e) => {
                            let msg = format!("Falha ao conectar em {}: {e}", candidate.label);
                            let basket_status = entry
                                .basket_item_id
                                .as_ref()
                                .map(|_| BasketItemStatus::Failed);
                            let _ = tx.send(PrintWorkerEvent::History(Box::new(PrintHistoryEntryRecord {
                                template_id: entry_tpl_id,
                                entry,
                                printer_name: candidate.label,
                                success: false,
                                error: Some(msg.clone()),
                                basket_status,
                            })));
                            let _ = tx.send(PrintWorkerEvent::Failed(msg));
                            notify();
                            return;
                        }
                    };

                    if worker_cancel.load(Ordering::Acquire) {
                        rt_handle.block_on(async move {
                            let mut t = transport;
                            let _ = t.close().await;
                        });
                        let _ = tx.send(PrintWorkerEvent::Cancelled {
                            sent_labels: printed_labels,
                        });
                        notify();
                        return;
                    }

                    let confirmation = job.confirm();
                    let send_cancel = Arc::clone(&worker_cancel);
                    let send_res = rt_handle.block_on(async move {
                        let session = Session::new(transport);
                        let session = session
                            .send(confirmation, move || send_cancel.load(Ordering::Acquire))
                            .await?;
                        let _ = session.close().await;
                        Ok::<(), PrinterError>(())
                    });

                    match send_res {
                        Ok(()) => {
                            printed_labels += usize::from(entry_copies);
                            let basket_status = entry
                                .basket_item_id
                                .as_ref()
                                .map(|_| BasketItemStatus::Completed);
                            let _ = tx.send(PrintWorkerEvent::History(Box::new(PrintHistoryEntryRecord {
                                template_id: entry_tpl_id,
                                entry,
                                printer_name: candidate.label.clone(),
                                success: true,
                                error: None,
                                basket_status,
                            })));
                            notify();
                        }
                        Err(e) => {
                            if is_cancelled_error(&e) || worker_cancel.load(Ordering::Acquire) {
                                if matches!(e, PrinterError::Uncertain(_)) {
                                    let msg = format!("Impressão interrompida durante envio: {e}");
                                    let basket_status = entry
                                        .basket_item_id
                                        .as_ref()
                                        .map(|_| BasketItemStatus::Uncertain);
                                    let _ = tx.send(PrintWorkerEvent::History(Box::new(
                                        PrintHistoryEntryRecord {
                                            template_id: entry_tpl_id,
                                            entry,
                                            printer_name: candidate.label,
                                            success: false,
                                            error: Some(msg),
                                            basket_status,
                                        },
                                    )));
                                }
                                let _ = tx.send(PrintWorkerEvent::Cancelled {
                                    sent_labels: printed_labels,
                                });
                                notify();
                                return;
                            }
                            let msg = format!("Erro de transmissão B1: {e}");
                            let basket_status = entry
                                .basket_item_id
                                .as_ref()
                                .map(|_| BasketItemStatus::Failed);
                            let _ = tx.send(PrintWorkerEvent::History(Box::new(PrintHistoryEntryRecord {
                                template_id: entry_tpl_id,
                                entry,
                                printer_name: candidate.label,
                                success: false,
                                error: Some(msg.clone()),
                                basket_status,
                            })));
                            let _ = tx.send(PrintWorkerEvent::Failed(msg));
                            notify();
                            return;
                        }
                    }
                }

                if worker_cancel.load(Ordering::Acquire) {
                    let _ = tx.send(PrintWorkerEvent::Cancelled {
                        sent_labels: printed_labels,
                    });
                } else {
                    let _ = tx.send(PrintWorkerEvent::Completed { printed_labels });
                }
                notify();
            })
            .map_err(|e| format!("Falha ao iniciar tarefa de impressão em segundo plano: {e}"))?;

        Ok(ActivePrintTask {
            receiver: rx,
            cancel_flag,
            cancel_requested: false,
            finished: false,
            join_handle: Some(join_handle),
        })
    }

    /// Drains non-blocking worker events onto `self.status` and records completed entries into `store`.
    /// Returns `true` when the background task reaches a terminal state (`Completed`, `Cancelled`, or `Failed`).
    pub fn apply_worker_events(
        &mut self,
        task: &mut ActivePrintTask,
        mut store: Option<&mut LabelStore>,
    ) -> bool {
        loop {
            match task.receiver.try_recv() {
                Ok(PrintWorkerEvent::Progress {
                    current,
                    total,
                    basket_item_id,
                }) => {
                    self.status = PrintReviewState::Printing { current, total };
                    if let (Some(st), Some(bid)) = (store.as_deref_mut(), basket_item_id) {
                        let _ = st.set_basket_item_status(&bid, BasketItemStatus::Sending, None);
                    }
                }
                Ok(PrintWorkerEvent::History(rec)) => {
                    record_print_history(
                        store.as_deref_mut(),
                        &rec.template_id,
                        &rec.entry,
                        &rec.printer_name,
                        rec.success,
                        rec.error.as_deref(),
                        rec.basket_status,
                    );
                }
                Ok(PrintWorkerEvent::Completed { printed_labels }) => {
                    self.status = PrintReviewState::Completed { printed_labels };
                    task.finished = true;
                    return true;
                }
                Ok(PrintWorkerEvent::Cancelled { sent_labels }) => {
                    self.status = PrintReviewState::Cancelled { sent_labels };
                    task.finished = true;
                    return true;
                }
                Ok(PrintWorkerEvent::Failed(msg)) => {
                    self.status = PrintReviewState::Failed(msg);
                    task.finished = true;
                    return true;
                }
                Err(TryRecvError::Empty) => return false,
                Err(TryRecvError::Disconnected) => {
                    if !task.finished {
                        let msg = "Tarefa de impressão encerrada inesperadamente.".to_string();
                        self.status = PrintReviewState::Failed(msg);
                        task.finished = true;
                    }
                    return true;
                }
            }
        }
    }

    /// Convenience helper for headless/integration tests: starts the background worker and waits
    /// until it finishes while applying every worker event onto `self` and `store`.
    pub fn confirm_and_send_with_connector<T, F>(
        &mut self,
        runtime: &tokio::runtime::Runtime,
        open_transport: F,
        mut store: Option<&mut LabelStore>,
    ) -> Result<usize, String>
    where
        T: Transport + 'static,
        F: FnMut(&PrinterCandidate) -> std::result::Result<T, PrinterError> + Send + 'static,
    {
        let mut task =
            self.start_send_with_connector(runtime.handle().clone(), open_transport, None)?;
        loop {
            match task.receiver.recv() {
                Ok(ev) => match ev {
                    PrintWorkerEvent::Progress {
                        current,
                        total,
                        basket_item_id,
                    } => {
                        self.status = PrintReviewState::Printing { current, total };
                        if let (Some(st), Some(bid)) = (store.as_deref_mut(), basket_item_id) {
                            let _ =
                                st.set_basket_item_status(&bid, BasketItemStatus::Sending, None);
                        }
                    }
                    PrintWorkerEvent::History(rec) => {
                        record_print_history(
                            store.as_deref_mut(),
                            &rec.template_id,
                            &rec.entry,
                            &rec.printer_name,
                            rec.success,
                            rec.error.as_deref(),
                            rec.basket_status,
                        );
                    }
                    PrintWorkerEvent::Completed { printed_labels } => {
                        self.status = PrintReviewState::Completed { printed_labels };
                        task.finished = true;
                        task.join();
                        return Ok(printed_labels);
                    }
                    PrintWorkerEvent::Cancelled { sent_labels } => {
                        self.status = PrintReviewState::Cancelled { sent_labels };
                        task.finished = true;
                        task.join();
                        return Err(format!(
                            "Impressão cancelada pelo operador após enviar {sent_labels} etiqueta(s)."
                        ));
                    }
                    PrintWorkerEvent::Failed(msg) => {
                        self.status = PrintReviewState::Failed(msg.clone());
                        task.finished = true;
                        task.join();
                        return Err(msg);
                    }
                },
                Err(_) => {
                    task.finished = true;
                    task.join();
                    return Err("Tarefa de impressão encerrada inesperadamente.".to_string());
                }
            }
        }
    }

    /// Starts the approved print job in a background thread against the selected OS Serial/BLE device
    /// (ONLY invoked by explicit operator click in the UI).
    pub fn start_send_real(
        &mut self,
        rt_handle: tokio::runtime::Handle,
        on_event: Option<Arc<dyn Fn() + Send + Sync>>,
    ) -> Result<ActivePrintTask, String> {
        let conn_rt = rt_handle.clone();
        match self.transport_kind {
            PrinterTransportKind::Serial => self.start_send_with_connector(
                rt_handle,
                move |cand| conn_rt.block_on(SerialTransport::open(&cand.id)),
                on_event,
            ),
            PrinterTransportKind::Ble => {
                let ble_devs = Arc::clone(&self.ble_devices);
                self.start_send_with_connector(
                    rt_handle,
                    move |cand| {
                        let dev = ble_devs
                            .iter()
                            .find(|d| d.address == cand.id)
                            .ok_or_else(|| {
                                PrinterError::Transport(
                                    "Dispositivo BLE não está na lista atual.".into(),
                                )
                            })?;
                        conn_rt.block_on(BleTransport::connect(dev))
                    },
                    on_event,
                )
            }
        }
    }
}

fn is_cancelled_error(err: &PrinterError) -> bool {
    matches!(err, PrinterError::Cancelled)
        || matches!(err, PrinterError::Uncertain(inner) if matches!(**inner, PrinterError::Cancelled))
}

fn build_printer_settings(
    bitmap: &Bitmap1Bit,
    direction: Direction,
    density: u8,
    paper: PrintPaperKind,
    copies: u16,
) -> Result<PrinterSettings, String> {
    let width = u16::try_from(bitmap.width)
        .map_err(|_| format!("Largura de bitmap inválida: {}", bitmap.width))?;
    let height = u16::try_from(bitmap.height)
        .map_err(|_| format!("Altura de bitmap inválida: {}", bitmap.height))?;
    Ok(PrinterSettings {
        width,
        height,
        direction,
        density: density.clamp(1, 5),
        paper: paper.to_printer_paper(),
        copies: copies.clamp(1, 1000),
    })
}

fn record_print_history(
    store: Option<&mut LabelStore>,
    template_id: &str,
    entry: &PrintBatchEntry,
    printer_name: &str,
    success: bool,
    error: Option<&str>,
    basket_status: Option<BasketItemStatus>,
) {
    let Some(store) = store else {
        return;
    };
    if let (Some(bid), Some(status)) = (entry.basket_item_id.as_deref(), basket_status) {
        let _ = store.set_basket_item_status(bid, status, error);
    }
    let png_b64 = encode_bitmap_png_b64(&entry.b1_bitmap);
    let _ = store.save_print_job(NewPrintJob {
        template_id: template_id.to_string(),
        printed_at: None,
        variables_used: entry.variables.clone(),
        bitmap_png_b64: png_b64,
        printer_name: printer_name.to_string(),
        success,
        error: error.map(str::to_string),
    });
}

fn encode_bitmap_png_b64(bmp: &Bitmap1Bit) -> Option<String> {
    let mut png_bytes = Vec::new();
    let encoder = image::codecs::png::PngEncoder::new(&mut png_bytes);
    use image::ImageEncoder as _;
    encoder
        .write_image(
            &bmp.data,
            bmp.width,
            bmp.height,
            image::ExtendedColorType::L8,
        )
        .ok()?;
    Some(base64::engine::general_purpose::STANDARD.encode(&png_bytes))
}
