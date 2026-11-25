//! 307 curated vector icons (Lucide/Material) + the 1483-entry PNG library index, and keyword search.

use crate::parse_list;
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct CuratedIcon {
    pub id: String,
    pub name: String,
    pub category: String,
    pub keywords: Vec<String>,
    /// `Lucide` or `Material` (the TS type also allows `Tabler`, currently unused).
    pub source: String,
    pub svg: String,
}

/// Entry of the bundled PNG library (`frontend/public/icons`). Only the index is embedded: the PNGs have no known license.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct PngIconEntry {
    pub filename: String,
    pub category: String,
    pub name: String,
}

pub fn curated_icons() -> &'static [CuratedIcon] {
    static V: OnceLock<Vec<CuratedIcon>> = OnceLock::new();
    V.get_or_init(|| parse_list(include_str!("../data/curated_icons.json")))
}

pub fn png_icon_index() -> &'static [PngIconEntry] {
    static V: OnceLock<Vec<PngIconEntry>> = OnceLock::new();
    V.get_or_init(|| parse_list(include_str!("../data/png_icon_index.json")))
}

pub fn icon_by_id(id: &str) -> Option<&'static CuratedIcon> {
    curated_icons().iter().find(|i| i.id == id)
}

/// Categories with counts, in first-seen order (as the TS modal lists them).
pub fn categories() -> Vec<(&'static str, usize)> {
    let mut out: Vec<(&str, usize)> = Vec::new();
    for icon in curated_icons() {
        match out.iter_mut().find(|(c, _)| *c == icon.category) {
            Some((_, n)) => *n += 1,
            None => out.push((&icon.category, 1)),
        }
    }
    out
}

/// Lowercase and strip Latin diacritics (`Café` -> `cafe`). Covers Latin-1/Latin Extended-A letters and combining marks.
pub fn fold(s: &str) -> String {
    s.chars()
        .filter(|c| !('\u{300}'..='\u{36f}').contains(c))
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => 'a',
            'ç' | 'ć' | 'č' => 'c',
            'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ę' | 'ě' => 'e',
            'ì' | 'í' | 'î' | 'ï' | 'ī' => 'i',
            'ñ' | 'ń' | 'ň' => 'n',
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' => 'o',
            'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' => 'u',
            'ý' | 'ÿ' => 'y',
            other => other,
        })
        .collect()
}

fn lower(s: &str) -> String {
    s.to_lowercase()
}

fn filter(
    query: &str,
    category: Option<&str>,
    norm: fn(&str) -> String,
) -> Vec<&'static CuratedIcon> {
    let q = norm(query.trim());
    curated_icons()
        .iter()
        .filter(|i| category.is_none_or(|c| i.category == c))
        .filter(|i| {
            q.is_empty()
                || norm(&i.name).contains(&q)
                || norm(&i.category).contains(&q)
                || i.keywords.iter().any(|k| norm(k).contains(&q))
        })
        .collect()
}

/// Search as in the app (`IconModal.tsx`): case-insensitive substring over name, category and keywords,
/// optional exact category, catalog order kept (the TS app has no ranking). Unlike TS it also ignores accents,
/// so it returns a superset of [`search_curated_legacy`].
pub fn search_curated(query: &str, category: Option<&str>) -> Vec<&'static CuratedIcon> {
    filter(query, category, fold)
}

/// Exact TS semantics (`toLowerCase().includes`, accents significant); kept to prove parity with the oracle.
pub fn search_curated_legacy(query: &str, category: Option<&str>) -> Vec<&'static CuratedIcon> {
    filter(query, category, lower)
}

/// Search over the PNG library by name, as the TS modal does (substring, order kept; here accent-insensitive).
pub fn search_png_icons(query: &str) -> Vec<&'static PngIconEntry> {
    let q = fold(query.trim());
    png_icon_index()
        .iter()
        .filter(|i| q.is_empty() || fold(&i.name).contains(&q))
        .collect()
}

/// `data:image/svg+xml;utf8,<encodeURIComponent(svg)>`, the source string the TS app gives the canvas.
pub fn icon_data_url(icon: &CuratedIcon) -> String {
    let mut out = String::from("data:image/svg+xml;utf8,");
    for b in icon.svg.bytes() {
        // encodeURIComponent keeps A-Z a-z 0-9 - _ . ! ~ * ' ( )
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}
