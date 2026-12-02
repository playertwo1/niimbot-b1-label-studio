use std::collections::HashMap;

use serde::{Deserialize, Serialize};

/// Job delivered to the UI review channel and to `/ws/terminal`.
///
/// The desktop app must open the review dialog. Nothing in this crate
/// sends pixels to a printer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum ReviewJob {
    /// Variable rows for a stored template (`queue:variables`).
    #[serde(rename = "queue:variables")]
    Variables(VariablesJob),
    /// Raw 1-byte-per-pixel bitmap (`queue:bitmap`).
    #[serde(rename = "queue:bitmap")]
    Bitmap(BitmapJob),
}

/// Payload of `queue:variables` (same fields as the FastAPI WebSocket).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VariablesJob {
    /// Template id in the owner's local store.
    pub template_id: String,
    /// One object of string variables per label.
    pub rows: Vec<HashMap<String, String>>,
}

/// Payload of `queue:bitmap` (same fields as the FastAPI WebSocket).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BitmapJob {
    /// Standard base64 of `width * height` bytes, row-major, `0` black / `255` white.
    pub bitmap_b64: String,
    pub width: u32,
    pub height: u32,
    pub density: i32,
}

impl ReviewJob {
    #[must_use]
    pub fn queued_count(&self) -> usize {
        match self {
            Self::Variables(v) => v.rows.len(),
            Self::Bitmap(_) => 1,
        }
    }
}

/// JSON body of `POST /api/print`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BitmapPrintRequest {
    pub bitmap_b64: String,
    pub width: u32,
    pub height: u32,
    #[serde(default = "default_density")]
    pub density: i32,
}

pub(crate) const fn default_density() -> i32 {
    3
}

/// `GET /api/status` body.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StatusResponse {
    pub terminal_connected: bool,
}

/// `202` body of every queue route.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QueuedResponse {
    pub queued: usize,
}
