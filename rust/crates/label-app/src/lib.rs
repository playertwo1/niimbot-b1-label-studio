//! Native desktop studio (`egui`/`eframe`) for NIIMBOT B1 Label Studio (Phase R6 — Marco 1).
//!
//! Separates UI-independent editing state ([`state`]), geometry/layer metadata ([`geometry`]),
//! and bit-for-bit 1-bit B1 preview rendering ([`preview`]) from the `eframe` window shell ([`ui`]).

#![forbid(unsafe_code)]

pub mod geometry;
pub mod i18n;
pub mod preview;
pub mod state;
pub mod ui;
