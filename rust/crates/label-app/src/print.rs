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
use label_core::model::{LabelDisplayOrientation, LabelMode, LabelPrintDirection};
use label_core::{get_print_preflight_warnings, PrintPreflightOptions};
use label_printer::{
    BleDevice, BleTransport, Direction, Error as PrinterError, Paper, PrintJob, SerialTransport,
    Session, Settings as PrinterSettings, Transport,
};
use label_store::{LabelStore, NewPrintJob};
use std::collections::BTreeMap;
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

/// Discovered hardware handles kept opaque until the operator explicitly clicks Print.
pub enum DiscoveredCandidates {
    Serial(Vec<PrinterCandidate>),
    Ble(Vec<(PrinterCandidate, BleDevice)>),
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
    Cancelled,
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
    pub ble_devices: Vec<BleDevice>,
    pub selected_candidate: Option<usize>,
    pub status: PrintReviewState,
    pub is_batch_mode: bool,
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
                    .render_nodes(
                        &state.nodes,
                        &profile_id,
                        orientation,
                        &state.template_variables,
                        &vars,
                    )
                    .map_err(|e| e.to_string())?,
                LabelMode::Html => state
                    .preview_engine
                    .render_html(
                        &state.active_html,
                        &profile_id,
                        orientation,
                        &state.template_variables,
                        &vars,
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
            ble_devices: Vec::new(),
            selected_candidate: None,
            status: PrintReviewState::AwaitingOperatorAction,
            is_batch_mode,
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
        self.ble_devices.clear();
        self.candidates = candidates;
        self.selected_candidate = if self.candidates.is_empty() {
            None
        } else {
            Some(0)
        };
    }

    /// Enumerates OS serial ports or scans BLE advertisements ONLY upon explicit operator button click.
    pub fn discover_devices_explicitly(
        &mut self,
        runtime: &tokio::runtime::Runtime,
    ) -> Result<usize, String> {
        if self.status != PrintReviewState::AwaitingOperatorAction {
            return Ok(self.candidates.len());
        }
        match self.transport_kind {
            PrinterTransportKind::Serial => {
                let ports = SerialTransport::list()
                    .map_err(|e| format!("Falha ao listar portas seriais: {e}"))?;
                let cands: Vec<PrinterCandidate> = ports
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
                let len = cands.len();
                self.set_candidates(cands);
                Ok(len)
            }
            PrinterTransportKind::Ble => {
                let devs = runtime
                    .block_on(BleTransport::scan(Duration::from_secs(3)))
                    .map_err(|e| format!("Falha ao escanear Bluetooth BLE: {e}"))?;
                self.candidates = devs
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
                self.ble_devices = devs;
                self.selected_candidate = if self.candidates.is_empty() {
                    None
                } else {
                    Some(0)
                };
                Ok(self.candidates.len())
            }
        }
    }

    /// Cancels this review session; zero packets are sent and no subsequent send is permitted.
    pub fn cancel(&mut self) {
        if matches!(
            self.status,
            PrintReviewState::AwaitingOperatorAction | PrintReviewState::Printing { .. }
        ) {
            self.status = PrintReviewState::Cancelled;
        }
    }

    /// Executes the approved single or batch print job **once** using a caller-supplied transport
    /// connector (`SerialTransport::open`, `BleTransport::connect`, or `MockB1Transport` in tests).
    ///
    /// Guarantees:
    /// - Rejects any call when `status != AwaitingOperatorAction` (double-click / cancelled / failed).
    /// - Calls `PrintJob::confirm()` only inside this explicit operator-authorized path.
    /// - Stops immediately on the first transport error without automatic retries.
    pub fn confirm_and_send_with_connector<T, F>(
        &mut self,
        runtime: &tokio::runtime::Runtime,
        mut open_transport: F,
        mut store: Option<&mut LabelStore>,
    ) -> Result<usize, String>
    where
        T: Transport,
        F: FnMut(&PrinterCandidate) -> std::result::Result<T, PrinterError>,
    {
        if self.status != PrintReviewState::AwaitingOperatorAction {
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

        let selected_indices: Vec<usize> = self
            .entries
            .iter()
            .enumerate()
            .filter(|(_, e)| e.selected)
            .map(|(i, _)| i)
            .collect();
        if selected_indices.is_empty() {
            return Err("Selecione ao menos uma etiqueta para imprimir.".to_string());
        }

        let total = selected_indices.len();
        self.status = PrintReviewState::Printing { current: 0, total };

        let mut printed_labels = 0usize;
        for (step, entry_idx) in selected_indices.into_iter().enumerate() {
            self.status = PrintReviewState::Printing {
                current: step + 1,
                total,
            };
            let entry = &self.entries[entry_idx];
            let settings = build_printer_settings(
                &entry.b1_bitmap,
                self.direction,
                self.density,
                self.paper,
                self.copies,
            )?;
            let job = PrintJob::prepare(entry.b1_bitmap.data.clone(), settings)
                .map_err(|e| format!("Falha ao preparar job B1: {e}"))?;

            let transport = match open_transport(&candidate) {
                Ok(t) => t,
                Err(e) => {
                    let msg = format!("Falha ao conectar em {}: {e}", candidate.label);
                    record_print_history(
                        store.as_deref_mut(),
                        &self.template_id,
                        entry,
                        &candidate.label,
                        false,
                        Some(&msg),
                    );
                    self.status = PrintReviewState::Failed(msg.clone());
                    return Err(msg);
                }
            };

            let confirmation = job.confirm();
            let send_res = runtime.block_on(async move {
                let session = Session::new(transport);
                let session = session.send(confirmation, || false).await?;
                let _ = session.close().await;
                Ok::<(), PrinterError>(())
            });

            match send_res {
                Ok(()) => {
                    printed_labels += usize::from(self.copies);
                    record_print_history(
                        store.as_deref_mut(),
                        &self.template_id,
                        entry,
                        &candidate.label,
                        true,
                        None,
                    );
                }
                Err(e) => {
                    let msg = format!("Erro de transmissão B1: {e}");
                    record_print_history(
                        store.as_deref_mut(),
                        &self.template_id,
                        entry,
                        &candidate.label,
                        false,
                        Some(&msg),
                    );
                    self.status = PrintReviewState::Failed(msg.clone());
                    return Err(msg);
                }
            }
        }

        self.status = PrintReviewState::Completed { printed_labels };
        Ok(printed_labels)
    }

    /// Executes the approved print job against the selected OS Serial/BLE device (ONLY invoked by
    /// explicit operator click in the UI).
    pub fn confirm_and_send_real(
        &mut self,
        runtime: &tokio::runtime::Runtime,
        store: Option<&mut LabelStore>,
    ) -> Result<usize, String> {
        let ble_devs = std::mem::take(&mut self.ble_devices);
        let res = match self.transport_kind {
            PrinterTransportKind::Serial => self.confirm_and_send_with_connector(
                runtime,
                |cand| runtime.block_on(SerialTransport::open(&cand.id)),
                store,
            ),
            PrinterTransportKind::Ble => self.confirm_and_send_with_connector(
                runtime,
                |cand| {
                    let dev = ble_devs
                        .iter()
                        .find(|d| d.address == cand.id)
                        .ok_or_else(|| {
                            PrinterError::Transport("Dispositivo BLE não está na lista atual.".into())
                        })?;
                    runtime.block_on(BleTransport::connect(dev))
                },
                store,
            ),
        };
        self.ble_devices = ble_devs;
        res
    }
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
