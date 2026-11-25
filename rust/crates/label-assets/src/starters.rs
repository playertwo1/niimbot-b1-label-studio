//! The 24 starter templates (`starter-templates.ts`) as `label-core` templates (backup v1 shape).

use crate::parse_list;
use label_core::{LabelError, Result, Template};
use serde::Deserialize;
use serde_json::Value;
use std::sync::OnceLock;

/// Fixed timestamp so the content is deterministic; the store sets real ones when a starter is copied.
pub const STARTER_TIMESTAMP: &str = "1970-01-01T00:00:00.000Z";

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct StarterTemplate {
    pub id: String,
    pub name: String,
    pub category: String,
    pub description: String,
    /// Template fields without `id`/`created_at`/`updated_at` (same as the TS `content`).
    pub content: Value,
}

pub fn starter_templates() -> &'static [StarterTemplate] {
    static V: OnceLock<Vec<StarterTemplate>> = OnceLock::new();
    V.get_or_init(|| parse_list(include_str!("../data/starters.json")))
}

pub fn starter_by_id(id: &str) -> Option<&'static StarterTemplate> {
    starter_templates().iter().find(|s| s.id == id)
}

impl StarterTemplate {
    /// Copy as a `label-core` [`Template`] whose id is the starter id (callers re-id it when saving a copy).
    pub fn to_template(&self) -> Result<Template> {
        let mut v = self.content.clone();
        let obj = v.as_object_mut().ok_or_else(|| {
            LabelError::InvalidBackup(format!("starter '{}' sem conteúdo", self.id))
        })?;
        obj.insert("id".into(), self.id.clone().into());
        obj.insert("created_at".into(), STARTER_TIMESTAMP.into());
        obj.insert("updated_at".into(), STARTER_TIMESTAMP.into());
        Ok(serde_json::from_value(v)?)
    }
}
