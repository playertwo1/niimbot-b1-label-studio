use image::{GrayImage, Luma, Rgb, RgbImage};
use serde::Serialize;
use std::path::Path;

pub const B1_WIDTH: u32 = 384;
pub const B1_HEIGHT: u32 = 240;

#[derive(Debug, Clone, Serialize)]
pub struct ParityMetrics {
    pub width: u32,
    pub height: u32,
    pub total_pixels: usize,
    pub golden_black: usize,
    pub candidate_black: usize,
    pub diff_pixels: usize,
    pub diff_pct: f64,
    pub fp_black: usize,
    pub fn_black: usize,
    pub ink_iou: f64,
    /// Pixels differing OUTSIDE the 1px (3x3) morphological antialias/threshold tolerance mask.
    pub diff_outside_1px_mask: usize,
    pub diff_outside_1px_pct: f64,
    /// Pixels differing OUTSIDE a 2px (5x5) tolerance mask (catches real layout shifts).
    pub diff_outside_2px_mask: usize,
    pub diff_outside_2px_pct: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct TolerancePolicy {
    pub max_raw_diff_pct: f64,
    pub max_outside_1px_pct: f64,
    pub min_ink_iou: f64,
}

impl TolerancePolicy {
    pub fn passes(&self, m: &ParityMetrics) -> bool {
        m.diff_pct <= self.max_raw_diff_pct
            && m.diff_outside_1px_pct <= self.max_outside_1px_pct
            && m.ink_iou >= self.min_ink_iou
    }
}

/// Convert RGBA buffer (row-major, 4 bytes/px) to strict 1-bit `{0, 255}` using
/// the exact same BT.601 luminance + white-alpha-compositing + threshold=128 as
/// `frontend/src/lib/label-renderer.ts`.
pub fn rgba_to_1bit_bitmap(rgba: &[u8], width: u32, height: u32) -> Vec<u8> {
    assert_eq!(rgba.len(), (width * height * 4) as usize);
    let mut out = vec![255u8; (width * height) as usize];
    for i in 0..(width * height) as usize {
        let r = rgba[i * 4] as f64;
        let g = rgba[i * 4 + 1] as f64;
        let b = rgba[i * 4 + 2] as f64;
        let alpha = rgba[i * 4 + 3] as f64 / 255.0;
        let lum = 0.299 * r + 0.587 * g + 0.114 * b;
        let gray = lum * alpha + 255.0 * (1.0 - alpha);
        out[i] = if gray < 128.0 { 0 } else { 255 };
    }
    out
}

/// Crop central 384-dot printhead window without scaling (`printDirection = 'top'`).
pub fn prepare_bitmap_for_b1_top(bitmap: &[u8], width: u32, height: u32) -> (Vec<u8>, u32, u32) {
    assert_eq!(bitmap.len(), (width * height) as usize);
    let crop_size = width.min(B1_WIDTH);
    let crop_start = (width.saturating_sub(B1_WIDTH)) / 2;
    let mut out = vec![255u8; (crop_size * height) as usize];
    for y in 0..height {
        for x in 0..crop_size {
            let v = bitmap[(y * width + crop_start + x) as usize];
            out[(y * crop_size + x) as usize] = if v < 128 { 0 } else { 255 };
        }
    }
    (out, crop_size, height)
}

pub fn load_1bit_png(path: &Path) -> Result<(Vec<u8>, u32, u32), String> {
    let img = image::open(path).map_err(|e| format!("Failed to open {}: {e}", path.display()))?;
    let gray = img.to_luma8();
    let (w, h) = gray.dimensions();
    let bytes: Vec<u8> = gray
        .pixels()
        .map(|p| if p.0[0] < 128 { 0 } else { 255 })
        .collect();
    Ok((bytes, w, h))
}

pub fn save_1bit_png(path: &Path, bitmap: &[u8], width: u32, height: u32) -> Result<(), String> {
    assert_eq!(bitmap.len(), (width * height) as usize);
    let mut img = GrayImage::new(width, height);
    for (i, &v) in bitmap.iter().enumerate() {
        let x = (i as u32) % width;
        let y = (i as u32) / width;
        img.put_pixel(x, y, Luma([if v < 128 { 0 } else { 255 }]));
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    img.save(path).map_err(|e| e.to_string())
}

fn has_black_within_radius(bitmap: &[u8], width: u32, height: u32, x: u32, y: u32, radius: i32) -> bool {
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
            if bitmap[(ny * w + nx) as usize] == 0 {
                return true;
            }
        }
    }
    false
}

pub fn compare_bitmaps(golden: &[u8], candidate: &[u8], width: u32, height: u32) -> ParityMetrics {
    let total = (width * height) as usize;
    assert_eq!(golden.len(), total, "golden length mismatch");
    assert_eq!(candidate.len(), total, "candidate length mismatch");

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
            let gb = golden[idx] == 0;
            let cb = candidate[idx] == 0;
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
                    if !has_black_within_radius(golden, width, height, x, y, 1) {
                        diff_outside_1px_mask += 1;
                    }
                    if !has_black_within_radius(golden, width, height, x, y, 2) {
                        diff_outside_2px_mask += 1;
                    }
                } else {
                    fn_black += 1;
                    if !has_black_within_radius(candidate, width, height, x, y, 1) {
                        diff_outside_1px_mask += 1;
                    }
                    if !has_black_within_radius(candidate, width, height, x, y, 2) {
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
    ParityMetrics {
        width,
        height,
        total_pixels: total,
        golden_black,
        candidate_black,
        diff_pixels,
        diff_pct: (diff_pixels as f64 / tf) * 100.0,
        fp_black,
        fn_black,
        ink_iou,
        diff_outside_1px_mask,
        diff_outside_1px_pct: (diff_outside_1px_mask as f64 / tf) * 100.0,
        diff_outside_2px_mask,
        diff_outside_2px_pct: (diff_outside_2px_mask as f64 / tf) * 100.0,
    }
}

/// Write a visual diff map:
/// - matching black -> dark gray (30,30,30)
/// - matching white -> white (255,255,255)
/// - tolerated within 1px contour mask -> amber (245, 180, 0)
/// - outside 1px mask -> red (220, 38, 38) if extra black, blue (37, 99, 235) if missing black
pub fn save_diff_png(
    path: &Path,
    golden: &[u8],
    candidate: &[u8],
    width: u32,
    height: u32,
) -> Result<(), String> {
    let mut img = RgbImage::new(width, height);
    for y in 0..height {
        for x in 0..width {
            let idx = (y * width + x) as usize;
            let gb = golden[idx] == 0;
            let cb = candidate[idx] == 0;
            let px = match (gb, cb) {
                (true, true) => Rgb([30, 30, 30]),
                (false, false) => Rgb([255, 255, 255]),
                (false, true) => {
                    if has_black_within_radius(golden, width, height, x, y, 1) {
                        Rgb([245, 180, 0])
                    } else {
                        Rgb([220, 38, 38])
                    }
                }
                (true, false) => {
                    if has_black_within_radius(candidate, width, height, x, y, 1) {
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
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    img.save(path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identical_bitmaps_have_zero_diff() {
        let mut a = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        a[100 * B1_WIDTH as usize + 50] = 0;
        let m = compare_bitmaps(&a, &a, B1_WIDTH, B1_HEIGHT);
        assert_eq!(m.diff_pixels, 0);
        assert_eq!(m.diff_outside_1px_mask, 0);
        assert_eq!(m.ink_iou, 1.0);
    }

    #[test]
    fn single_pixel_edge_shift_is_absorbed_by_1px_mask() {
        let mut g = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        let mut c = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        for x in 50..100 {
            g[40 * B1_WIDTH as usize + x] = 0;
            c[41 * B1_WIDTH as usize + x] = 0;
        }
        let m = compare_bitmaps(&g, &c, B1_WIDTH, B1_HEIGHT);
        assert_eq!(m.diff_pixels, 100);
        assert_eq!(m.diff_outside_1px_mask, 0);
    }

    #[test]
    fn large_shift_is_caught_by_1px_and_2px_masks() {
        let mut g = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        let mut c = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        for x in 50..60 {
            g[40 * B1_WIDTH as usize + x] = 0;
            c[50 * B1_WIDTH as usize + x] = 0;
        }
        let m = compare_bitmaps(&g, &c, B1_WIDTH, B1_HEIGHT);
        assert_eq!(m.diff_pixels, 20);
        assert_eq!(m.diff_outside_1px_mask, 20);
        assert_eq!(m.diff_outside_2px_mask, 20);
        assert_eq!(m.ink_iou, 0.0);
    }

    #[test]
    fn rgba_white_compositing_and_crop_match_ts_contract() {
        // Transparent pixel should composite to white (255), half-black opaque -> 0
        let rgba = [
            0, 0, 0, 0,       // transparent -> 255
            100, 100, 100, 255, // <128 -> 0
            200, 200, 200, 255, // >=128 -> 255
            0, 0, 0, 128,     // ~50% alpha black on white -> ~127.5 -> 0
        ];
        let b = rgba_to_1bit_bitmap(&rgba, 4, 1);
        assert_eq!(b, vec![255, 0, 255, 0]);
    }
}
