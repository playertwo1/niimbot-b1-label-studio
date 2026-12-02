//! Thermal frames (`frame-templates.ts`). The TS builders take the canvas size, so the nodes are pre-expanded
//! for the profile canvases (400x240, 240x240, 640x240) and their portrait swaps.

use crate::parse_list;
use label_core::{parse_canvas_json, CanvasNode, LabelError, Result};
use serde::Deserialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Frame {
    pub id: String,
    pub name: String,
    pub category: String,
    pub description: String,
    /// `"WxH"` -> nodes in canvas JSON form. Ids are stable (no timestamp suffix): add a unique suffix when inserting.
    pub nodes: BTreeMap<String, Vec<Value>>,
}

pub fn frames() -> &'static [Frame] {
    static V: OnceLock<Vec<Frame>> = OnceLock::new();
    V.get_or_init(|| parse_list(include_str!("../data/frames.json")))
}

pub fn frame_by_id(id: &str) -> Option<&'static Frame> {
    frames().iter().find(|f| f.id == id)
}

impl Frame {
    /// Nodes for a canvas of `w`x`h` px, validated through `label-core`.
    pub fn create_nodes(&self, w: u32, h: u32) -> Result<Vec<CanvasNode>> {
        let key = format!("{w}x{h}");
        let nodes = self.nodes.get(&key).ok_or_else(|| {
            LabelError::Render(format!("moldura '{}' sem tamanho {key}", self.id))
        })?;
        let json = serde_json::json!({ "version": 1, "nodes": nodes }).to_string();
        parse_canvas_json(&json)
    }
}
