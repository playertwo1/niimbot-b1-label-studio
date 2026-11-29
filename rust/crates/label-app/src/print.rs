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
use label_core::geometry::{get_effective_print_direction, get_profile_by_id, Bitmap1Bit};
use label_core::model::{
    LabelDisplayOrientation, LabelMode, LabelPrintDirection, MaterialTestStatus,
};
use label_core::{get_print_preflight_warnings, PrintPreflightOptions};
use label_printer::{
    BleDevice, BleTransport, Direction, Error as PrinterError, Paper, PrintJob, SerialTransport,
    Session, Settings as PrinterSettings, Transport,
};
use label_store::{LabelStore, NewPrintJob};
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
}

#[derive(Debug, Clone)]
pub enum PrintWorkerEvent {
    Progress { current: usize, total: usize },
    History(PrintHistoryEntryRecord),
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

    pub fn selected_count(&self) -> usize {
        self.entries.iter().filter(|e| e.selected).count()
    }

    pub fn total_copies_to_print(&self) -> usize {
        self.selected_count().saturating_mul(usize::from(self.copies))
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
            let settings = build_printer_settings(
                &entry.b1_bitmap,
                self.direction,
                self.density,
                self.paper,
                self.copies,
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
            let settings = build_printer_settings(
                &entry.b1_bitmap,
                self.direction,
                self.density,
                self.paper,
                self.copies,
            )?;
            let job = PrintJob::prepare(entry.b1_bitmap.data.clone(), settings)
                .map_err(|e| format!("Falha ao preparar job B1: {e}"))?;
            prepared_jobs.push((entry, job));
        }

        let total = prepared_jobs.len();
        self.status = PrintReviewState::Printing { current: 1, total };

        let template_id = self.template_id.clone();
        let copies = self.copies;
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
                for (step, (entry, job)) in prepared_jobs.into_iter().enumerate() {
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
                    });
                    notify();

                    let transport = match open_transport(&candidate) {
                        Ok(t) => t,
                        Err(e) => {
                            let msg = format!("Falha ao conectar em {}: {e}", candidate.label);
                            let _ = tx.send(PrintWorkerEvent::History(PrintHistoryEntryRecord {
                                template_id,
                                entry,
                                printer_name: candidate.label,
                                success: false,
                                error: Some(msg.clone()),
                            }));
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
                            printed_labels += usize::from(copies);
                            let _ = tx.send(PrintWorkerEvent::History(PrintHistoryEntryRecord {
                                template_id: template_id.clone(),
                                entry,
                                printer_name: candidate.label.clone(),
                                success: true,
                                error: None,
                            }));
                            notify();
                        }
                        Err(e) => {
                            if is_cancelled_error(&e) || worker_cancel.load(Ordering::Acquire) {
                                if matches!(e, PrinterError::Uncertain(_)) {
                                    let msg = format!("Impressão interrompida durante envio: {e}");
                                    let _ = tx.send(PrintWorkerEvent::History(
                                        PrintHistoryEntryRecord {
                                            template_id,
                                            entry,
                                            printer_name: candidate.label,
                                            success: false,
                                            error: Some(msg),
                                        },
                                    ));
                                }
                                let _ = tx.send(PrintWorkerEvent::Cancelled {
                                    sent_labels: printed_labels,
                                });
                                notify();
                                return;
                            }
                            let msg = format!("Erro de transmissão B1: {e}");
                            let _ = tx.send(PrintWorkerEvent::History(PrintHistoryEntryRecord {
                                template_id,
                                entry,
                                printer_name: candidate.label,
                                success: false,
                                error: Some(msg.clone()),
                            }));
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
                Ok(PrintWorkerEvent::Progress { current, total }) => {
                    self.status = PrintReviewState::Printing { current, total };
                }
                Ok(PrintWorkerEvent::History(rec)) => {
                    record_print_history(
                        store.as_deref_mut(),
                        &rec.template_id,
                        &rec.entry,
                        &rec.printer_name,
                        rec.success,
                        rec.error.as_deref(),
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
                    PrintWorkerEvent::Progress { current, total } => {
                        self.status = PrintReviewState::Printing { current, total };
                    }
                    PrintWorkerEvent::History(rec) => {
                        record_print_history(
                            store.as_deref_mut(),
                            &rec.template_id,
                            &rec.entry,
                            &rec.printer_name,
                            rec.success,
                            rec.error.as_deref(),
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
        copies: copies.clamp(1, 100),
    })
}

fn record_print_history(
    store: Option<&mut LabelStore>,
    template_id: &str,
    entry: &PrintBatchEntry,
    printer_name: &str,
    success: bool,
    error: Option<&str>,
) {
    let Some(store) = store else {
        return;
    };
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
