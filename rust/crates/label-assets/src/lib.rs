//! Offline, deterministic app content as Rust data (Phase R5).
//!
//! The JSON under `data/` is generated from the TypeScript oracle by `scripts/gen-data.mjs`
//! (`--check` verifies it is still in sync). Nothing here touches the network.

#![forbid(unsafe_code)]

pub mod fonts;
pub mod frames;
pub mod i18n;
pub mod icon_prompt;
pub mod icons;
pub mod starters;
pub mod svg_import;

pub use label_core::{LabelError, Result};

/// Embedded JSON is a compile-time constant; on a (test-caught) corruption return an empty catalog instead of panicking.
pub(crate) fn parse_list<T: serde::de::DeserializeOwned>(json: &str) -> Vec<T> {
    serde_json::from_str(json).unwrap_or_default()
}
