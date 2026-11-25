use crate::error::{LabelError, Result};
use crate::model::{LabelDisplayOrientation, LabelPrintDirection, LabelType};
use image::{GrayImage, Luma};
use serde::{Deserialize, Serialize};
use std::path::Path;

pub const B1_MAX_PRINT_WIDTH: u32 = 384;
pub const B1_DOTS_PER_MM: f64 = 8.0;
pub const DEFAULT_PROFILE_ID: &str = "simple-50x30";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SizeMm {
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct MarginsMm {
    pub left: f64,
    pub right: f64,
    pub top: f64,
    pub bottom: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct PrintWindowPx {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct OffsetMm {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LabelProfileCalibration {
    pub label_size_mm: SizeMm,
    pub margins_mm: MarginsMm,
    pub print_window_px: PrintWindowPx,
    pub additional_offset_mm: OffsetMm,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct CanvasSizePx {
    pub w: u32,
    pub h: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LabelProfile {
    pub id: &'static str,
    pub name: &'static str,
    #[serde(rename = "type")]
    pub kind: LabelType,
    pub canvas_size: CanvasSizePx,
    pub label_type: u8,
    pub print_direction: LabelPrintDirection,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub calibration: Option<LabelProfileCalibration>,
}

pub const LABEL_PROFILES: [LabelProfile; 3] = [
    LabelProfile {
        id: "simple-50x30",
        name: "50×30mm",
        kind: LabelType::Simple,
        canvas_size: CanvasSizePx { w: 400, h: 240 },
        label_type: 1,
        print_direction: LabelPrintDirection::Top,
        calibration: Some(LabelProfileCalibration {
            label_size_mm: SizeMm {
                width: 50.0,
                height: 30.0,
            },
            margins_mm: MarginsMm {
                left: 1.0,
                right: 1.0,
                top: 0.0,
                bottom: 0.0,
            },
            print_window_px: PrintWindowPx {
                x: 8,
                y: 0,
                width: 384,
                height: 240,
            },
            additional_offset_mm: OffsetMm { x: 0.0, y: 0.0 },
        }),
    },
    LabelProfile {
        id: "double-30x15",
        name: "2× 30×15mm",
        kind: LabelType::Double,
        canvas_size: CanvasSizePx { w: 240, h: 240 },
        label_type: 1,
        print_direction: LabelPrintDirection::Top,
        calibration: None,
    },
    LabelProfile {
        id: "cable-40x30",
        name: "Cable 40×30mm",
        kind: LabelType::Cable,
        canvas_size: CanvasSizePx { w: 640, h: 240 },
        label_type: 1,
        print_direction: LabelPrintDirection::Left,
        calibration: None,
    },
];

pub fn get_profile_by_id(id: &str) -> &'static LabelProfile {
    LABEL_PROFILES
        .iter()
        .find(|p| p.id == id)
        .unwrap_or(&LABEL_PROFILES[0])
}

pub fn get_canvas_dims(
    preset: &LabelProfile,
    display_orientation: LabelDisplayOrientation,
) -> CanvasSizePx {
    let CanvasSizePx { w, h } = preset.canvas_size;
    if display_orientation == LabelDisplayOrientation::Portrait && w != h {
        CanvasSizePx { w: h, h: w }
    } else {
        CanvasSizePx { w, h }
    }
}

pub fn get_effective_print_direction(
    preset: &LabelProfile,
    display_orientation: LabelDisplayOrientation,
) -> LabelPrintDirection {
    if display_orientation == LabelDisplayOrientation::Portrait {
        match preset.print_direction {
            LabelPrintDirection::Top => LabelPrintDirection::Left,
            LabelPrintDirection::Left => LabelPrintDirection::Top,
        }
    } else {
        preset.print_direction
    }
}

/// 1-bit row-major monochrome bitmap where `0` = black ink and `255` = white paper.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bitmap1Bit {
    pub data: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

impl Bitmap1Bit {
    pub fn new_white(width: u32, height: u32) -> Result<Self> {
        crate::limits::validate_raster_dims(width, height)?;
        let len = (width as usize)
            .checked_mul(height as usize)
            .ok_or_else(|| LabelError::InvalidBitmap("Bitmap dimensions overflow".into()))?;
        Ok(Self {
            data: vec![255u8; len],
            width,
            height,
        })
    }

    pub fn from_raw(data: Vec<u8>, width: u32, height: u32) -> Result<Self> {
        crate::limits::validate_raster_dims(width, height)?;
        let expected = (width as usize)
            .checked_mul(height as usize)
            .ok_or_else(|| LabelError::InvalidBitmap("Bitmap dimensions overflow".into()))?;
        if data.len() != expected {
            return Err(LabelError::InvalidBitmap(
                "Bitmap data length must match its dimensions".into(),
            ));
        }
        Ok(Self {
            data,
            width,
            height,
        })
    }

    pub fn black_pixel_count(&self) -> usize {
        self.data.iter().filter(|&&b| b < 128).count()
    }

    pub fn save_png(&self, path: &Path) -> Result<()> {
        let mut img = GrayImage::new(self.width, self.height);
        for (i, &v) in self.data.iter().enumerate() {
            let x = (i as u32) % self.width;
            let y = (i as u32) / self.width;
            img.put_pixel(x, y, Luma([if v < 128 { 0 } else { 255 }]));
        }
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| LabelError::Image(format!("Failed to create parent dir: {e}")))?;
        }
        img.save(path)
            .map_err(|e| LabelError::Image(format!("Failed to save {}: {e}", path.display())))
    }

    pub fn load_png(path: &Path) -> Result<Self> {
        let meta = std::fs::metadata(path)
            .map_err(|e| LabelError::Image(format!("Failed to stat {}: {e}", path.display())))?;
        if meta.len() > crate::limits::MAX_IMAGE_ENCODED_BYTES as u64 {
            return Err(LabelError::LimitExceeded(format!(
                "Arquivo de imagem {} ({} bytes) excede o limite de {} bytes.",
                path.display(),
                meta.len(),
                crate::limits::MAX_IMAGE_ENCODED_BYTES
            )));
        }
        let raw = std::fs::read(path)
            .map_err(|e| LabelError::Image(format!("Failed to read {}: {e}", path.display())))?;
        crate::limits::inspect_raster_dimensions_before_decode(&raw)?;
        let img = image::load_from_memory(&raw)
            .map_err(|e| LabelError::Image(format!("Failed to open {}: {e}", path.display())))?;
        let gray = img.to_luma8();
        let (w, h) = gray.dimensions();
        let data = gray
            .pixels()
            .map(|p| if p.0[0] < 128 { 0 } else { 255 })
            .collect();
        Self::from_raw(data, w, h)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct B1PrepareOptions {
    pub offset_transverse_dots: i32,
    pub offset_feed_dots: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PrintHalf {
    Top,
    Bottom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum DitherAlgorithm {
    #[default]
    Threshold,
    FloydSteinberg,
    Atkinson,
    Ordered,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct ImageDitherRegion {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub algorithm: DitherAlgorithm,
    pub threshold: u8,
}

const BAYER_4X4: [[u8; 4]; 4] = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
];

#[inline]
fn js_round_f32(x: f32) -> f32 {
    (x + 0.5).floor()
}

#[inline]
fn js_round_f64(x: f64) -> i64 {
    (x + 0.5).floor() as i64
}

fn apply_floyd_steinberg(
    gray: &mut [f32],
    canvas_w: usize,
    rx: usize,
    ry: usize,
    w: usize,
    h: usize,
    threshold: f32,
) {
    let mut sub = vec![0.0f32; w * h];
    for row in 0..h {
        for col in 0..w {
            sub[row * w + col] = gray[(ry + row) * canvas_w + (rx + col)];
        }
    }
    for row in 0..h {
        for col in 0..w {
            let old = sub[row * w + col];
            let neu = if old < threshold { 0.0 } else { 255.0 };
            sub[row * w + col] = neu;
            let err = old - neu;
            if col + 1 < w {
                sub[row * w + col + 1] += err * 7.0 / 16.0;
            }
            if row + 1 < h {
                if col > 0 {
                    sub[(row + 1) * w + col - 1] += err * 3.0 / 16.0;
                }
                sub[(row + 1) * w + col] += err * 5.0 / 16.0;
                if col + 1 < w {
                    sub[(row + 1) * w + col + 1] += err / 16.0;
                }
            }
        }
    }
    for row in 0..h {
        for col in 0..w {
            gray[(ry + row) * canvas_w + (rx + col)] = sub[row * w + col];
        }
    }
}

fn apply_atkinson(
    gray: &mut [f32],
    canvas_w: usize,
    rx: usize,
    ry: usize,
    w: usize,
    h: usize,
    threshold: f32,
) {
    let mut sub = vec![0.0f32; w * h];
    for row in 0..h {
        for col in 0..w {
            sub[row * w + col] = gray[(ry + row) * canvas_w + (rx + col)];
        }
    }
    for row in 0..h {
        for col in 0..w {
            let old = sub[row * w + col];
            let neu = if old < threshold { 0.0 } else { 255.0 };
            sub[row * w + col] = neu;
            let err = js_round_f32((old - neu) / 8.0);
            let mut spread = |r: isize, c: isize| {
                if r >= 0 && r < h as isize && c >= 0 && c < w as isize {
                    sub[(r as usize) * w + (c as usize)] += err;
                }
            };
            let ri = row as isize;
            let ci = col as isize;
            spread(ri, ci + 1);
            spread(ri, ci + 2);
            spread(ri + 1, ci - 1);
            spread(ri + 1, ci);
            spread(ri + 1, ci + 1);
            spread(ri + 2, ci);
        }
    }
    for row in 0..h {
        for col in 0..w {
            gray[(ry + row) * canvas_w + (rx + col)] = sub[row * w + col];
        }
    }
}

fn apply_ordered(gray: &mut [f32], canvas_w: usize, rx: usize, ry: usize, w: usize, h: usize) {
    for row in 0..h {
        for col in 0..w {
            let idx = (ry + row) * canvas_w + (rx + col);
            let bayer = BAYER_4X4[row % 4][col % 4] as f32 / 16.0;
            gray[idx] = if (gray[idx] / 255.0) > bayer {
                255.0
            } else {
                0.0
            };
        }
    }
}

/// Converts a straight RGBA buffer into a strict 1-bit `{0, 255}` bitmap using BT.601 luminance
/// composited over white and threshold 128 (`rgba_to_1bit_bitmap` contract).
pub fn rgba_to_1bit_bitmap(rgba: &[u8], width: u32, height: u32) -> Result<Bitmap1Bit> {
    canvas_rgba_to_1bit_bitmap(rgba, width, height, &[])
}

/// Converts a straight RGBA buffer into a 1-bit bitmap with optional per-image dither regions,
/// matching `canvasTo1BitBitmap` in `frontend/src/lib/label-renderer.ts`.
pub fn canvas_rgba_to_1bit_bitmap(
    rgba: &[u8],
    width: u32,
    height: u32,
    image_regions: &[ImageDitherRegion],
) -> Result<Bitmap1Bit> {
    if width == 0 || height == 0 {
        return Err(LabelError::InvalidBitmap(
            "Bitmap dimensions must be positive integers".into(),
        ));
    }
    let total = (width as usize) * (height as usize);
    if rgba.len() != total * 4 {
        return Err(LabelError::InvalidBitmap(
            "RGBA buffer length must equal width * height * 4".into(),
        ));
    }

    let mut gray = vec![0.0f32; total];
    for i in 0..total {
        let r = rgba[i * 4] as f64;
        let g = rgba[i * 4 + 1] as f64;
        let b = rgba[i * 4 + 2] as f64;
        let alpha = rgba[i * 4 + 3] as f64 / 255.0;
        let luminance = 0.299 * r + 0.587 * g + 0.114 * b;
        gray[i] = (luminance * alpha + 255.0 * (1.0 - alpha)) as f32;
    }

    let cw = width as usize;
    let ch = height as usize;

    for region in image_regions {
        let rx = js_round_f64(region.x).max(0).min(cw as i64) as usize;
        let ry = js_round_f64(region.y).max(0).min(ch as i64) as usize;
        let rw = js_round_f64(region.w).min((cw - rx) as i64);
        let rh = js_round_f64(region.h).min((ch - ry) as i64);
        if rw <= 0 || rh <= 0 {
            continue;
        }
        let rw = rw as usize;
        let rh = rh as usize;
        match region.algorithm {
            DitherAlgorithm::FloydSteinberg => {
                apply_floyd_steinberg(&mut gray, cw, rx, ry, rw, rh, region.threshold as f32)
            }
            DitherAlgorithm::Atkinson => {
                apply_atkinson(&mut gray, cw, rx, ry, rw, rh, region.threshold as f32)
            }
            DitherAlgorithm::Ordered => apply_ordered(&mut gray, cw, rx, ry, rw, rh),
            DitherAlgorithm::Threshold => {}
        }
    }

    let mut threshold_map = vec![128.0f32; total];
    for region in image_regions
        .iter()
        .filter(|r| r.algorithm == DitherAlgorithm::Threshold)
    {
        let rx = js_round_f64(region.x).max(0).min(cw as i64) as usize;
        let ry = js_round_f64(region.y).max(0).min(ch as i64) as usize;
        let rw = js_round_f64(region.w).min((cw - rx) as i64);
        let rh = js_round_f64(region.h).min((ch - ry) as i64);
        if rw <= 0 || rh <= 0 {
            continue;
        }
        for row in 0..(rh as usize) {
            for col in 0..(rw as usize) {
                threshold_map[(ry + row) * cw + (rx + col)] = region.threshold as f32;
            }
        }
    }

    let data = gray
        .iter()
        .zip(threshold_map.iter())
        .map(|(&g, &t)| if g < t { 0 } else { 255 })
        .collect();

    Bitmap1Bit::from_raw(data, width, height)
}

/// Crops the non-feed axis to the NIIMBOT B1's 384-dot printhead without scaling (`x=8..391` on 400px canvas).
pub fn prepare_bitmap_for_b1(
    bitmap: &Bitmap1Bit,
    print_direction: LabelPrintDirection,
    options: B1PrepareOptions,
) -> Result<Bitmap1Bit> {
    let w = bitmap.width as i32;
    let h = bitmap.height as i32;
    let transverse_size = match print_direction {
        LabelPrintDirection::Top => w,
        LabelPrintDirection::Left => h,
    };
    let base_crop_start = ((transverse_size - B1_MAX_PRINT_WIDTH as i32) / 2).max(0);
    let crop_start = base_crop_start + options.offset_transverse_dots;
    let crop_size = transverse_size.min(B1_MAX_PRINT_WIDTH as i32);

    let output_width = match print_direction {
        LabelPrintDirection::Top => crop_size as u32,
        LabelPrintDirection::Left => bitmap.width,
    };
    let output_height = match print_direction {
        LabelPrintDirection::Left => crop_size as u32,
        LabelPrintDirection::Top => bitmap.height,
    };

    let mut out = vec![255u8; (output_width as usize) * (output_height as usize)];
    for y in 0..output_height as i32 {
        let raw_source_y = y
            + match print_direction {
                LabelPrintDirection::Left => crop_start,
                LabelPrintDirection::Top => options.offset_feed_dots,
            };
        for x in 0..output_width as i32 {
            let raw_source_x = x
                + match print_direction {
                    LabelPrintDirection::Top => crop_start,
                    LabelPrintDirection::Left => options.offset_feed_dots,
                };
            let val = if raw_source_x < 0
                || raw_source_x >= w
                || raw_source_y < 0
                || raw_source_y >= h
            {
                255
            } else {
                let src = bitmap.data[(raw_source_y * w + raw_source_x) as usize];
                if src < 128 {
                    0
                } else {
                    255
                }
            };
            out[(y as usize) * (output_width as usize) + (x as usize)] = val;
        }
    }

    Bitmap1Bit::from_raw(out, output_width, output_height)
}

/// Selects the top/bottom half of a double 30x15mm label after the 384-dot crop.
pub fn select_bitmap_half_for_b1(
    bitmap: &Bitmap1Bit,
    print_direction: LabelPrintDirection,
    print_half: PrintHalf,
) -> Result<Bitmap1Bit> {
    let w = bitmap.width as usize;
    let h = bitmap.height as usize;
    if print_direction == LabelPrintDirection::Top {
        let half_height = bitmap.height / 2;
        if half_height == 0 {
            return Err(LabelError::InvalidBitmap(
                "Bitmap height too small to split into halves".into(),
            ));
        }
        let start_row = if print_half == PrintHalf::Bottom {
            half_height as usize
        } else {
            0
        };
        let mut out = vec![255u8; w * (half_height as usize)];
        for row in 0..half_height as usize {
            let src_start = (start_row + row) * w;
            out[row * w..(row + 1) * w].copy_from_slice(&bitmap.data[src_start..src_start + w]);
        }
        return Bitmap1Bit::from_raw(out, bitmap.width, half_height);
    }

    let half_width = bitmap.width / 2;
    if half_width == 0 {
        return Err(LabelError::InvalidBitmap(
            "Bitmap width too small to split into halves".into(),
        ));
    }
    let start_col = if print_half == PrintHalf::Bottom {
        half_width as usize
    } else {
        0
    };
    let hw = half_width as usize;
    let mut out = vec![255u8; hw * h];
    for row in 0..h {
        for col in 0..hw {
            out[row * hw + col] = bitmap.data[row * w + start_col + col];
        }
    }
    Bitmap1Bit::from_raw(out, half_width, bitmap.height)
}

pub fn rotate_bitmap_90_cw(bitmap: &Bitmap1Bit) -> Bitmap1Bit {
    let w = bitmap.width as usize;
    let h = bitmap.height as usize;
    let new_w = h;
    let new_h = w;
    let mut out = vec![255u8; new_w * new_h];
    for r in 0..new_h {
        for c in 0..new_w {
            out[r * new_w + c] = bitmap.data[(h - 1 - c) * w + r];
        }
    }
    Bitmap1Bit {
        data: out,
        width: bitmap.height,
        height: bitmap.width,
    }
}

pub fn rotate_bitmap_90_ccw(bitmap: &Bitmap1Bit) -> Bitmap1Bit {
    let w = bitmap.width as usize;
    let h = bitmap.height as usize;
    let new_w = h;
    let new_h = w;
    let mut out = vec![255u8; new_w * new_h];
    for r in 0..new_h {
        for c in 0..new_w {
            out[r * new_w + c] = bitmap.data[c * w + (w - 1 - r)];
        }
    }
    Bitmap1Bit {
        data: out,
        width: bitmap.height,
        height: bitmap.width,
    }
}
