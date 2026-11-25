use crate::error::{Result, StoreError};
use label_core::model::LabelDisplayOrientation;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Maximum label quantity allowed per basket item (matching `print-basket.ts`).
pub const MAX_BASKET_QUANTITY: u32 = 1000;

/// Status of an item inside the persistent print basket.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BasketItemStatus {
    Pending,
    Sending,
    Completed,
    Failed,
    Uncertain,
}

impl BasketItemStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Sending => "sending",
            Self::Completed => "completed",
            Self::Failed => "failed",
            Self::Uncertain => "uncertain",
        }
    }

    pub fn parse(s: &str) -> Result<Self> {
        match s {
            "pending" => Ok(Self::Pending),
            "sending" => Ok(Self::Sending),
            "completed" => Ok(Self::Completed),
            "failed" => Ok(Self::Failed),
            "uncertain" => Ok(Self::Uncertain),
            other => Err(StoreError::Validation(format!(
                "Status desconhecido na cesta de impressão: \"{other}\"."
            ))),
        }
    }
}

/// Independent, persisted print-basket entry matching `BasketItem` in `types/print-basket.ts`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BasketItem {
    pub id: String,
    pub template_id: String,
    pub template_name: String,
    pub label_profile: String,
    pub display_orientation: LabelDisplayOrientation,
    pub density: u8,
    pub quantity: u32,
    pub variable_values: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub canvas_json: Option<String>,
    pub bitmap: Vec<u8>,
    pub bitmap_width: u32,
    pub bitmap_height: u32,
    pub preflight_warnings: Vec<String>,
    pub status: BasketItemStatus,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_message: Option<String>,
    pub created_at: String,
}

/// Input parameters for adding an item to the print basket.
#[derive(Debug, Clone)]
pub struct NewBasketItem {
    pub template_id: String,
    pub template_name: String,
    pub label_profile: String,
    pub display_orientation: LabelDisplayOrientation,
    pub density: u8,
    pub quantity: u32,
    pub variable_values: BTreeMap<String, String>,
    pub canvas_json: Option<String>,
    pub bitmap: Vec<u8>,
    pub bitmap_width: u32,
    pub bitmap_height: u32,
    pub preflight_warnings: Vec<String>,
}

/// Aggregate summary of the current print basket matching `BasketSummary`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BasketSummary {
    pub item_count: usize,
    pub total_labels: u64,
    pub profile_id: Option<String>,
    pub display_orientation: Option<LabelDisplayOrientation>,
    pub has_warnings: bool,
    pub all_ready: bool,
}

/// Outcome of sequential basket execution (E13: stops immediately on first failure).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BasketExecutionReport {
    pub completed_count: usize,
    pub failed_item_id: Option<String>,
    pub stopped: bool,
    pub final_items: Vec<BasketItem>,
}

fn orientation_str(o: LabelDisplayOrientation) -> &'static str {
    match o {
        LabelDisplayOrientation::Landscape => "landscape",
        LabelDisplayOrientation::Portrait => "portrait",
    }
}

/// Validates compatibility of a new item against existing basket items (same `label_profile` and `display_orientation`).
pub fn validate_basket_compatibility(
    existing_items: &[BasketItem],
    label_profile: &str,
    display_orientation: LabelDisplayOrientation,
) -> Result<()> {
    let Some(base) = existing_items.first() else {
        return Ok(());
    };

    if label_profile != base.label_profile {
        return Err(StoreError::BasketIncompatible(format!(
            "Material incompatível: a cesta contém modelos para perfil \"{}\", mas o modelo selecionado usa \"{}\". Imprima ou limpe a cesta antes de trocar de material.",
            base.label_profile, label_profile
        )));
    }

    if display_orientation != base.display_orientation {
        return Err(StoreError::BasketIncompatible(format!(
            "Orientação incompatível: a cesta contém modelos com orientação \"{}\", mas o modelo selecionado usa \"{}\".",
            orientation_str(base.display_orientation),
            orientation_str(display_orientation)
        )));
    }

    Ok(())
}

/// Validates bitmap dimensions and `{0, 255}` 1-bit pixel values for a basket entry.
pub fn validate_basket_bitmap(bitmap: &[u8], width: u32, height: u32) -> Result<()> {
    label_core::limits::validate_canvas_dims(width, height)?;
    let expected = (width as usize)
        .checked_mul(height as usize)
        .ok_or_else(|| StoreError::Validation("Overflow nas dimensões do bitmap.".to_string()))?;
    if bitmap.len() != expected {
        return Err(StoreError::Validation(format!(
            "Tamanho do bitmap ({}) não corresponde às dimensões declaradas ({width}x{height} = {expected}).",
            bitmap.len()
        )));
    }
    if let Some(&bad) = bitmap.iter().find(|&&px| px != 0 && px != 255) {
        return Err(StoreError::Validation(format!(
            "Bitmap da cesta deve ser 1-bit ({{0, 255}}); encontrado pixel {bad}."
        )));
    }
    Ok(())
}

/// Computes [`BasketSummary`] from a slice of [`BasketItem`].
pub fn summarize_basket(items: &[BasketItem]) -> BasketSummary {
    let item_count = items.len();
    let total_labels: u64 = items.iter().map(|i| u64::from(i.quantity)).sum();
    let profile_id = items.first().map(|i| i.label_profile.clone());
    let display_orientation = items.first().map(|i| i.display_orientation);
    let has_warnings = items.iter().any(|i| !i.preflight_warnings.is_empty());
    let all_ready = !items.is_empty() && items.iter().all(|i| !i.bitmap.is_empty());

    BasketSummary {
        item_count,
        total_labels,
        profile_id,
        display_orientation,
        has_warnings,
        all_ready,
    }
}

pub(crate) fn clamp_quantity(qty: u32) -> u32 {
    qty.clamp(1, MAX_BASKET_QUANTITY)
}

pub(crate) fn clamp_density(density: u8) -> u8 {
    density.clamp(1, 5)
}
