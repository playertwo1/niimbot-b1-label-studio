//! Offline About & Third-Party Attribution data (`rust/THIRD_PARTY_NOTICES.md` & `label-assets`).

use label_assets::fonts::{curated_fonts, FontOption};
use label_assets::icons::{categories as icon_categories, curated_icons};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const APP_DISPLAY_NAME: &str = "NIIMBOT B1 Label Studio";
pub const THIRD_PARTY_NOTICES_MD: &str = include_str!("../../../THIRD_PARTY_NOTICES.md");

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FontAttribution {
    pub family: String,
    pub license: String,
    pub copyright: String,
    pub category: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ThirdPartyCrateNotice {
    pub name: String,
    pub version: String,
    pub license: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AboutAttributionSummary {
    pub app_name: &'static str,
    pub version: &'static str,
    pub font_count: usize,
    pub icon_count: usize,
    pub icon_category_count: usize,
    pub third_party_crate_count: usize,
}

/// Returns all embedded font attributions parsed from `THIRD_PARTY_NOTICES.md` and enriched
/// with categories from `label_assets::fonts::curated_fonts()`.
pub fn bundled_fonts() -> Vec<FontAttribution> {
    let curated: &'static [FontOption] = curated_fonts();
    let mut out = Vec::new();
    let mut in_fonts_section = false;
    for raw_line in THIRD_PARTY_NOTICES_MD.lines() {
        let line = raw_line.trim();
        if line.starts_with("## Fonts") {
            in_fonts_section = true;
            continue;
        }
        if in_fonts_section && line.starts_with("## ") {
            break;
        }
        if !in_fonts_section || !line.starts_with('|') {
            continue;
        }
        if line.starts_with("| Family ") || line.starts_with("| ---") {
            continue;
        }
        let cols: Vec<&str> = line.split('|').map(str::trim).collect();
        if cols.len() >= 5 && !cols[1].is_empty() && !cols[2].is_empty() && !cols[3].is_empty() {
            let family = cols[1].to_string();
            let category = curated
                .iter()
                .find(|c| c.family.eq_ignore_ascii_case(&family) || c.name.eq_ignore_ascii_case(&family))
                .map(|c| c.category.clone())
                .unwrap_or_else(|| "embedded".to_string());
            out.push(FontAttribution {
                family,
                license: cols[2].to_string(),
                copyright: cols[3].to_string(),
                category,
            });
        }
    }
    out
}

/// Parses the Markdown table of Rust crates from `rust/THIRD_PARTY_NOTICES.md`.
pub fn parsed_third_party_crates() -> Vec<ThirdPartyCrateNotice> {
    let mut out = Vec::new();
    let mut in_crates_section = false;
    for raw_line in THIRD_PARTY_NOTICES_MD.lines() {
        let line = raw_line.trim();
        if line.starts_with("## Rust Crates") {
            in_crates_section = true;
            continue;
        }
        if !in_crates_section || !line.starts_with('|') {
            continue;
        }
        if line.starts_with("| Crate ") || line.starts_with("| ---") {
            continue;
        }
        let cols: Vec<&str> = line.split('|').map(str::trim).collect();
        // Leading/trailing `|` creates empty first & last entries: `["", crate, ver, lic, ""]`
        if cols.len() >= 5 && !cols[1].is_empty() && !cols[2].is_empty() && !cols[3].is_empty() {
            out.push(ThirdPartyCrateNotice {
                name: cols[1].to_string(),
                version: cols[2].to_string(),
                license: cols[3].to_string(),
            });
        }
    }
    out
}

pub fn about_summary() -> AboutAttributionSummary {
    let fonts = bundled_fonts();
    let icons = curated_icons();
    let cats = icon_categories();
    let crates = parsed_third_party_crates();
    AboutAttributionSummary {
        app_name: APP_DISPLAY_NAME,
        version: APP_VERSION,
        font_count: fonts.len(),
        icon_count: icons.len(),
        icon_category_count: cats.len(),
        third_party_crate_count: crates.len(),
    }
}
