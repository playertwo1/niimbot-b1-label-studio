//! Font catalog of the editor (`font-families.ts`). The font files live in `label-core` (not duplicated here).

use crate::parse_list;
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct FontOption {
    pub name: String,
    pub family: String,
    pub category: String,
    pub description: String,
}

pub fn curated_fonts() -> &'static [FontOption] {
    static V: OnceLock<Vec<FontOption>> = OnceLock::new();
    V.get_or_init(|| parse_list(include_str!("../data/fonts.json")))
}

/// True when the font ships inside `label-core` (independent of the OS); false for Windows system fonts (Arial, Courier New).
pub fn is_embedded(name: &str) -> bool {
    label_core::find_embedded_font_meta(name).is_some()
}
