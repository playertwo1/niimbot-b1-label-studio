use crate::error::{LabelError, Result};
use crate::geometry::Bitmap1Bit;
use image::{Rgb, RgbImage};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
pub struct ParityMetrics {
    pub width: u32,
    pub height: u32,
    pub total_pixels: usize,
    pub golden_black: usize,
    pub candidate_black: usize,
    pub diff_pixels: usize,
    pub diff_pct: f64,
    /// Error percentage normalized over golden ink pixels (`diff_pixels / golden_black * 100`).
    pub ink_diff_pct: f64,
    pub fp_black: usize,
    pub fn_black: usize,
    pub ink_iou: f64,
    /// Pixels differing OUTSIDE the 1px (3x3) morphological antialias/threshold tolerance mask.
    pub diff_outside_1px_mask: usize,
    /// `diff_outside_1px_mask / total_pixels * 100` (canvas-area normalized).
    pub diff_outside_1px_pct: f64,
    /// `diff_outside_1px_mask / golden_black * 100` (ink-normalized diagnostic).
    pub ink_outside_1px_pct: f64,
    /// Pixels differing OUTSIDE a 2px (5x5) tolerance mask (catches real layout shifts).
    pub diff_outside_2px_mask: usize,
    /// `diff_outside_2px_mask / total_pixels * 100` (canvas-area normalized).
    pub diff_outside_2px_pct: f64,
    /// `diff_outside_2px_mask / golden_black * 100` (ink-normalized diagnostic).
    pub ink_outside_2px_pct: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct TolerancePolicy {
    /// Maximum `diff_pct` (normalized by `total_pixels`).
    pub max_raw_diff_pct: f64,
    /// Maximum `ink_diff_pct` (normalized by `golden_black`).
    pub max_ink_diff_pct: f64,
    /// Maximum `diff_outside_1px_pct` (normalized by `total_pixels`).
    pub max_outside_1px_pct: f64,
    /// Maximum `diff_outside_2px_pct` (normalized by `total_pixels`).
    pub max_outside_2px_pct: f64,
    /// Minimum black-ink IoU (`intersection / union`).
    pub min_ink_iou: f64,
}

impl TolerancePolicy {
    /// Policy inherited from R0-B HTML corpus (`rust-spike/RELATORIO_R0.md`).
    pub const fn b1_html_derived() -> Self {
        Self {
            max_raw_diff_pct: 5.0,
            max_ink_diff_pct: 20.0,
            max_outside_1px_pct: 1.00,
            max_outside_2px_pct: 0.10,
            min_ink_iou: 0.80,
        }
    }

    /// Strict exact pixel policy (0 diffs, IoU = 1.0) for deterministic geometry/calibration.
    pub const fn exact() -> Self {
        Self {
            max_raw_diff_pct: 0.0,
            max_ink_diff_pct: 0.0,
            max_outside_1px_pct: 0.0,
            max_outside_2px_pct: 0.0,
            min_ink_iou: 1.0,
        }
    }

    /// Tight structural policy for non-text deterministic canvas primitives (shapes, SVG, icons).
    pub const fn b1_canvas_primitives() -> Self {
        Self {
            max_raw_diff_pct: 1.0,
            max_ink_diff_pct: 5.0,
            max_outside_1px_pct: 0.15,
            max_outside_2px_pct: 0.02,
            min_ink_iou: 0.94,
        }
    }

    /// Policy for deterministic machine-readable codes (Code 128): the vector is identical to the TS oracle and
    /// only the rotated bars differ by edge resampling. Measured: raw 0.04%, ink 0.28%, IoU 0.997.
    pub const fn b1_codes() -> Self {
        Self {
            max_raw_diff_pct: 0.05,
            max_ink_diff_pct: 0.30,
            max_outside_1px_pct: 0.0,
            max_outside_2px_pct: 0.0,
            min_ink_iou: 0.995,
        }
    }

    /// Empirical policy for Konva/Canvas 2D -> 1-bit B1 labels with system font antialiasing.
    ///
    /// Compared to [`TolerancePolicy::b1_html_derived`]:
    /// - Stricter spatial layout invariants (`max_outside_2px_pct`: `0.02%` vs `0.10%`,
    ///   `max_outside_1px_pct`: `0.35%` vs `1.00%`, `max_raw_diff_pct`: `2.75%` vs `5.00%`).
    /// - Allows 1-px contour antialiasing variance on small typography. Tightened on 2026-12-02 to the
    ///   measured worst case over the 31 text goldens (raw 2.59%, ink 22.73%, out1 0.28%, IoU 0.798).
    pub const fn b1_canvas_derived() -> Self {
        Self {
            max_raw_diff_pct: 2.75,
            max_ink_diff_pct: 23.5,
            max_outside_1px_pct: 0.35,
            max_outside_2px_pct: 0.01,
            min_ink_iou: 0.79,
        }
    }

    pub fn passes(&self, m: &ParityMetrics) -> bool {
        m.diff_pct <= self.max_raw_diff_pct
            && m.ink_diff_pct <= self.max_ink_diff_pct
            && m.diff_outside_1px_pct <= self.max_outside_1px_pct
            && m.diff_outside_2px_pct <= self.max_outside_2px_pct
            && m.ink_iou >= self.min_ink_iou
    }
}

fn has_black_within_radius(
    bitmap: &[u8],
    width: u32,
    height: u32,
    x: u32,
    y: u32,
    radius: i32,
) -> bool {
    let xi = x as i32;
    let yi = y as i32;
    let w = width as i32;
    let h = height as i32;
    for dy in -radius..=radius {
        let ny = yi + dy;
        if ny < 0 || ny >= h {
            continue;
        }
        for dx in -radius..=radius {
            let nx = xi + dx;
            if nx < 0 || nx >= w {
                continue;
            }
            if bitmap[(ny * w + nx) as usize] < 128 {
                return true;
            }
        }
    }
    false
}

/// Computes full parity metrics between two same-dimension `Bitmap1Bit` buffers.
pub fn compare_bitmaps(golden: &Bitmap1Bit, candidate: &Bitmap1Bit) -> Result<ParityMetrics> {
    if golden.width != candidate.width || golden.height != candidate.height {
        return Err(LabelError::InvalidBitmap(format!(
            "Dimension mismatch: golden is {}x{}, candidate is {}x{}",
            golden.width, golden.height, candidate.width, candidate.height
        )));
    }
    let width = golden.width;
    let height = golden.height;
    let total = (width as usize) * (height as usize);

    let mut golden_black = 0usize;
    let mut candidate_black = 0usize;
    let mut intersection = 0usize;
    let mut diff_pixels = 0usize;
    let mut fp_black = 0usize;
    let mut fn_black = 0usize;
    let mut diff_outside_1px_mask = 0usize;
    let mut diff_outside_2px_mask = 0usize;

    for y in 0..height {
        for x in 0..width {
            let idx = (y * width + x) as usize;
            let gb = golden.data[idx] < 128;
            let cb = candidate.data[idx] < 128;
            if gb {
                golden_black += 1;
            }
            if cb {
                candidate_black += 1;
            }
            if gb && cb {
                intersection += 1;
            }
            if gb != cb {
                diff_pixels += 1;
                if cb {
                    fp_black += 1;
                    if !has_black_within_radius(&golden.data, width, height, x, y, 1) {
                        diff_outside_1px_mask += 1;
                    }
                    if !has_black_within_radius(&golden.data, width, height, x, y, 2) {
                        diff_outside_2px_mask += 1;
                    }
                } else {
                    fn_black += 1;
                    if !has_black_within_radius(&candidate.data, width, height, x, y, 1) {
                        diff_outside_1px_mask += 1;
                    }
                    if !has_black_within_radius(&candidate.data, width, height, x, y, 2) {
                        diff_outside_2px_mask += 1;
                    }
                }
            }
        }
    }

    let union = golden_black + candidate_black - intersection;
    let ink_iou = if union == 0 {
        1.0
    } else {
        intersection as f64 / union as f64
    };
    let tf = total as f64;
    let ink_denom = golden_black.max(1) as f64;
    let ink_diff_pct = if golden_black == 0 && diff_pixels == 0 {
        0.0
    } else {
        (diff_pixels as f64 / ink_denom) * 100.0
    };
    let ink_outside_1px_pct = if golden_black == 0 && diff_outside_1px_mask == 0 {
        0.0
    } else {
        (diff_outside_1px_mask as f64 / ink_denom) * 100.0
    };
    let ink_outside_2px_pct = if golden_black == 0 && diff_outside_2px_mask == 0 {
        0.0
    } else {
        (diff_outside_2px_mask as f64 / ink_denom) * 100.0
    };

    Ok(ParityMetrics {
        width,
        height,
        total_pixels: total,
        golden_black,
        candidate_black,
        diff_pixels,
        diff_pct: (diff_pixels as f64 / tf) * 100.0,
        ink_diff_pct,
        fp_black,
        fn_black,
        ink_iou,
        diff_outside_1px_mask,
        diff_outside_1px_pct: (diff_outside_1px_mask as f64 / tf) * 100.0,
        ink_outside_1px_pct,
        diff_outside_2px_mask,
        diff_outside_2px_pct: (diff_outside_2px_mask as f64 / tf) * 100.0,
        ink_outside_2px_pct,
    })
}

pub fn save_diff_png(path: &Path, golden: &Bitmap1Bit, candidate: &Bitmap1Bit) -> Result<()> {
    if golden.width != candidate.width || golden.height != candidate.height {
        return Err(LabelError::InvalidBitmap("Dimension mismatch".into()));
    }
    let width = golden.width;
    let height = golden.height;
    let mut img = RgbImage::new(width, height);
    for y in 0..height {
        for x in 0..width {
            let idx = (y * width + x) as usize;
            let gb = golden.data[idx] < 128;
            let cb = candidate.data[idx] < 128;
            let px = match (gb, cb) {
                (true, true) => Rgb([30, 30, 30]),
                (false, false) => Rgb([255, 255, 255]),
                (false, true) => {
                    if has_black_within_radius(&golden.data, width, height, x, y, 1) {
                        Rgb([245, 180, 0])
                    } else {
                        Rgb([220, 38, 38])
                    }
                }
                (true, false) => {
                    if has_black_within_radius(&candidate.data, width, height, x, y, 1) {
                        Rgb([245, 180, 0])
                    } else {
                        Rgb([37, 99, 235])
                    }
                }
            };
            img.put_pixel(x, y, px);
        }
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| LabelError::Image(format!("Failed to create diff dir: {e}")))?;
    }
    img.save(path)
        .map_err(|e| LabelError::Image(format!("Failed to save diff {}: {e}", path.display())))
}
