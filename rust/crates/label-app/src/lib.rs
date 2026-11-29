//! Native desktop studio (`egui`/`eframe`) for NIIMBOT B1 Label Studio (Phase R6 — Marco 3).
//!
//! Separates UI-independent editing state ([`state`]), geometry/layer metadata ([`geometry`]),
//! CSV/variable parsing ([`csv_vars`]), HTML syntax highlighting ([`html_highlight`]),
//! operator-confirmed printing ([`mod@print`]), and bit-for-bit 1-bit B1 preview rendering ([`preview`])
//! from the `eframe` window shell ([`ui`]).

#![forbid(unsafe_code)]

pub mod about;
pub mod compose;
pub mod csv_vars;
pub mod dates;
pub mod geometry;
pub mod html_highlight;
pub mod i18n;
pub mod icon_prepare;
pub(crate) mod modals_r7;
pub(crate) mod modals_r7_m2;
pub mod preview;
pub mod print;
pub mod qr_wizard;
pub mod quick_label;
pub mod relay_host;
pub mod sequences;
pub mod state;
pub mod ui;
