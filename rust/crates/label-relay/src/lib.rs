//! Embedded print-**review** relay (phase R9).
//!
//! Drop-in replacement for `backend/app/main.py` (FastAPI) as an `axum`
//! library the desktop app embeds. HTTP clients enqueue jobs; the UI opens
//! the review dialog. **This crate never talks to a printer.**
//!
//! # Safety defaults
//!
//! - Off until [`RelayConfig::enabled`] is `true`.
//! - Listens on loopback (`127.0.0.1`) unless [`RelayConfig::allow_lan`] is
//!   set **and** a token is configured.
//! - Body size, B1 width (`≤ 384`), source raster cap (header, `4096×4096`),
//!   decode semaphore, queue length and a per-IP rate limit.
//! - Token via `X-Relay-Token` / `Authorization: Bearer`. `?token=` only when
//!   [`RelayConfig::allow_token_query`] is set.
//! - CORS is an explicit localhost allow-list, never `*`.
//!
//! # Routes (same as FastAPI)
//!
//! - `GET /api/status` → `{ "terminal_connected": bool }`
//! - `POST /api/{template_id}/print` JSON rows → `202 {"queued": n}`
//! - `GET /api/{template_id}/print?...` → `202 {"queued": 1}`
//! - `POST /api/print/image` multipart `file` → `202 {"queued": 1}`
//! - `POST /api/print` JSON bitmap → `202 {"queued": 1}`
//! - `GET /ws/terminal` WebSocket (`queue:variables` / `queue:bitmap`)
//!
//! A job is accepted only when a consumer exists: a `/ws/terminal` client
//! (browser) or a [`RelayHandle::subscribe`] receiver (native UI).

#![forbid(unsafe_code)]
#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

mod config;
mod error;
mod image_job;
mod messages;
mod queue;
mod security;
mod server;

pub use config::{
    RelayConfig, DEFAULT_BIND, DEFAULT_DECODE_IN_FLIGHT, DEFAULT_MAX_BODY_BYTES,
    DEFAULT_MAX_HEIGHT, DEFAULT_MAX_QUEUE, DEFAULT_RATE_LIMIT, MAX_PRINT_WIDTH,
};
pub use error::{RelayError, Result};
pub use image_job::MAX_SOURCE_DIM;
pub use messages::{
    BitmapJob, BitmapPrintRequest, QueuedResponse, ReviewJob, StatusResponse, VariablesJob,
};
pub use server::{start, RelayHandle};

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn start_refuses_when_disabled() {
        let err = start(RelayConfig::default()).await;
        assert!(matches!(err, Err(RelayError::Disabled)));
    }
}
