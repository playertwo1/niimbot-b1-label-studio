use crate::error::{LabelError, Result};
use qrcode::{Color, EcLevel, QrCode};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum QrEcLevel {
    L,
    #[default]
    M,
    Q,
    H,
}

impl From<QrEcLevel> for EcLevel {
    fn from(value: QrEcLevel) -> Self {
        match value {
            QrEcLevel::L => EcLevel::L,
            QrEcLevel::M => EcLevel::M,
            QrEcLevel::Q => EcLevel::Q,
            QrEcLevel::H => EcLevel::H,
        }
    }
}

/// Generates a 2D boolean matrix (`true` = dark module) without quiet zone.
pub fn generate_qr_modules(content: &str, ec_level: QrEcLevel) -> Result<Vec<Vec<bool>>> {
    if content.len() > crate::limits::MAX_QR_CONTENT_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "Conteúdo QR de {} bytes excede o limite máximo de {} bytes.",
            content.len(),
            crate::limits::MAX_QR_CONTENT_BYTES
        )));
    }
    let code = QrCode::with_error_correction_level(content.as_bytes(), ec_level.into())
        .map_err(|e| LabelError::QrCode(e.to_string()))?;
    let side = code.width();
    let colors = code.to_colors();
    let mut rows = Vec::with_capacity(side);
    for y in 0..side {
        let mut row = Vec::with_capacity(side);
        for x in 0..side {
            row.push(colors[y * side + x] == Color::Dark);
        }
        rows.push(row);
    }
    Ok(rows)
}

/// Renders a QR code matching `frontend/src/lib/canvas-utils.ts` (`margin: 1`, `renderSize = max(size*4, 400)`).
pub fn render_qr_rgba(content: &str, size_hint: u32, ec_level: QrEcLevel) -> Result<(Vec<u8>, u32, u32)> {
    let modules = generate_qr_modules(content, ec_level)?;
    let mod_side = modules.len() as u32;
    let margin = 1u32;
    let total_modules = mod_side + margin * 2;

    // Match node-qrcode canvas renderer (`width: max(size*4, 400), margin: 1`):
    // modules fill `img_side x img_side` proportionally with `margin` quiet-zone modules.
    let img_side = (size_hint.saturating_mul(4))
        .max(400)
        .max(total_modules)
        .min(crate::limits::MAX_RASTER_DIM);
    crate::limits::validate_raster_dims(img_side, img_side)?;

    let mut rgba = vec![255u8; (img_side as usize) * (img_side as usize) * 4];
    for (my, row) in modules.iter().enumerate() {
        let y0 = (((my as u64) + (margin as u64)) * (img_side as u64) / (total_modules as u64)) as u32;
        let y1 = (((my as u64) + (margin as u64) + 1) * (img_side as u64) / (total_modules as u64)) as u32;
        for (mx, &dark) in row.iter().enumerate() {
            if !dark {
                continue;
            }
            let x0 = (((mx as u64) + (margin as u64)) * (img_side as u64) / (total_modules as u64)) as u32;
            let x1 = (((mx as u64) + (margin as u64) + 1) * (img_side as u64) / (total_modules as u64)) as u32;
            for py in y0..y1 {
                for px in x0..x1 {
                    let off = ((py as usize) * (img_side as usize) + (px as usize)) * 4;
                    rgba[off] = 0;
                    rgba[off + 1] = 0;
                    rgba[off + 2] = 0;
                    rgba[off + 3] = 255;
                }
            }
        }
    }

    Ok((rgba, img_side, img_side))
}
