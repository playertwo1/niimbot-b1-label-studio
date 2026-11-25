use crate::error::{LabelError, Result};
use crate::geometry::Bitmap1Bit;
use crate::model::NormalizedIconCrop;
use std::collections::VecDeque;

const B1_W: usize = 400;
const B1_H: usize = 240;
const BOX_X: usize = 24;
const BOX_Y: usize = 16;
const BOX_W: usize = 352;
const BOX_H: usize = 208;

#[inline]
fn source_range(i: usize, src: usize, dst: usize) -> (usize, usize) {
    let start = (i * src) / dst;
    let end = ((i + 1) * src) / dst;
    (start, end.max(start + 1))
}

#[inline]
fn js_round_usize(v: f64) -> usize {
    (v + 0.5).floor().max(0.0) as usize
}

/// Fits an RGBA icon into the B1 content box inside `400x240` and thresholds it cleanly (`no dither`).
pub fn icon_to_b1_bitmap(src: &[u8], src_w: u32, src_h: u32) -> Result<Bitmap1Bit> {
    crate::limits::validate_raster_dims(src_w, src_h)?;
    let expected = (src_w as usize)
        .checked_mul(src_h as usize)
        .and_then(|p| p.checked_mul(4))
        .ok_or_else(|| LabelError::LimitExceeded("Overflow nas dimensões do ícone.".into()))?;
    if src.len() < expected {
        return Err(LabelError::Image(
            "icon source must be at least 1x1 RGBA pixels".into(),
        ));
    }
    let sw = src_w as usize;
    let sh = src_h as usize;
    let mut value = vec![0.0f64; sw * sh];
    for i in 0..value.len() {
        let r = src[i * 4] as f64;
        let g = src[i * 4 + 1] as f64;
        let b = src[i * 4 + 2] as f64;
        let a = src[i * 4 + 3] as f64 / 255.0;
        let luma = 0.299 * r + 0.587 * g + 0.114 * b;
        value[i] = luma * a + 255.0 * (1.0 - a);
    }

    let scale = (BOX_W as f64 / sw as f64).min(BOX_H as f64 / sh as f64);
    let dw = BOX_W.min(js_round_usize(sw as f64 * scale).max(1));
    let dh = BOX_H.min(js_round_usize(sh as f64 * scale).max(1));
    let x0 = BOX_X + (BOX_W - dw) / 2;
    let y0 = BOX_Y + (BOX_H - dh) / 2;

    let mut bitmap = vec![255u8; B1_W * B1_H];
    for j in 0..dh {
        let (sy0, sy1) = source_range(j, sh, dh);
        for i in 0..dw {
            let (sx0, sx1) = source_range(i, sw, dw);
            let mut sum = 0.0f64;
            for sy in sy0..sy1 {
                for sx in sx0..sx1 {
                    sum += value[sy * sw + sx];
                }
            }
            let mean = sum / (((sy1 - sy0) * (sx1 - sx0)) as f64);
            bitmap[(y0 + j) * B1_W + x0 + i] = if mean < 128.0 { 0 } else { 255 };
        }
    }

    Bitmap1Bit::from_raw(bitmap, B1_W as u32, B1_H as u32)
}

#[derive(Debug, Clone, PartialEq)]
pub struct IconB1ProcessingOptions {
    pub crop: NormalizedIconCrop,
    pub object_width: u32,
    pub object_height: u32,
    pub threshold: u8,
    pub thickening: u8,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IconB1ProcessingDiagnostics {
    pub has_ink: bool,
    pub ink_touches_crop_edge: bool,
    pub ink_touches_output_edge: bool,
    pub enclosed_voids_before: usize,
    pub enclosed_voids_after: usize,
    pub enclosed_void_pixels_before: usize,
    pub enclosed_void_pixels_after: usize,
    pub reduced_void_pixels: usize,
    pub closed_voids: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcessedIconB1Raster {
    pub rgba: Vec<u8>,
    pub bitmap: Bitmap1Bit,
    pub diagnostics: IconB1ProcessingDiagnostics,
}

fn bitmap_from_rgba(rgba: &[u8]) -> Vec<u8> {
    rgba.as_chunks::<4>()
        .0
        .iter()
        .map(|px| if px[3] > 0 && px[0] == 0 { 0 } else { 255 })
        .collect()
}

fn thicken_icon(rgba: &[u8], width: usize, height: usize, radius: u8) -> Vec<u8> {
    if radius == 0 {
        return rgba.to_vec();
    }
    let mut result = rgba.to_vec();
    let source_bitmap = bitmap_from_rgba(rgba);
    let r = radius as isize;
    for y in 0..height as isize {
        for x in 0..width as isize {
            if source_bitmap[(y as usize) * width + (x as usize)] != 0 {
                continue;
            }
            for dy in -r..=r {
                let ty = y + dy;
                if ty < 0 || ty >= height as isize {
                    continue;
                }
                for dx in -r..=r {
                    let tx = x + dx;
                    if tx < 0 || tx >= width as isize {
                        continue;
                    }
                    let off = ((ty as usize) * width + (tx as usize)) * 4;
                    result[off] = 0;
                    result[off + 1] = 0;
                    result[off + 2] = 0;
                    result[off + 3] = 255;
                }
            }
        }
    }
    result
}

fn measure_enclosed_white(bitmap: &[u8], width: usize, height: usize) -> (usize, usize) {
    let mut visited = vec![false; bitmap.len()];
    let mut queue = VecDeque::new();

    let enqueue = |index: usize, visited: &mut [bool], queue: &mut VecDeque<usize>| {
        if bitmap[index] == 255 && !visited[index] {
            visited[index] = true;
            queue.push_back(index);
        }
    };

    for x in 0..width {
        enqueue(x, &mut visited, &mut queue);
        enqueue((height - 1) * width + x, &mut visited, &mut queue);
    }
    for y in 0..height {
        enqueue(y * width, &mut visited, &mut queue);
        enqueue(y * width + width - 1, &mut visited, &mut queue);
    }

    while let Some(idx) = queue.pop_front() {
        let x = idx % width;
        let y = idx / width;
        if x > 0 {
            enqueue(idx - 1, &mut visited, &mut queue);
        }
        if x + 1 < width {
            enqueue(idx + 1, &mut visited, &mut queue);
        }
        if y > 0 {
            enqueue(idx - width, &mut visited, &mut queue);
        }
        if y + 1 < height {
            enqueue(idx + width, &mut visited, &mut queue);
        }
    }

    let mut count = 0usize;
    let mut pixels = 0usize;
    for i in 0..bitmap.len() {
        if bitmap[i] != 255 || visited[i] {
            continue;
        }
        count += 1;
        visited[i] = true;
        queue.push_back(i);
        while let Some(idx) = queue.pop_front() {
            pixels += 1;
            let x = idx % width;
            let y = idx / width;
            if x > 0 {
                enqueue(idx - 1, &mut visited, &mut queue);
            }
            if x + 1 < width {
                enqueue(idx + 1, &mut visited, &mut queue);
            }
            if y > 0 {
                enqueue(idx - width, &mut visited, &mut queue);
            }
            if y + 1 < height {
                enqueue(idx + width, &mut visited, &mut queue);
            }
        }
    }

    (count, pixels)
}

fn touches_output_edge(bitmap: &[u8], width: usize, height: usize) -> bool {
    for x in 0..width {
        if bitmap[x] == 0 || bitmap[(height - 1) * width + x] == 0 {
            return true;
        }
    }
    for y in 0..height {
        if bitmap[y * width] == 0 || bitmap[y * width + width - 1] == 0 {
            return true;
        }
    }
    false
}

/// Processes an RGBA source into a 1-bit B1 icon with crop, box-filter resampling, threshold,
/// thickening dilation (`0 | 1 | 2`), and void diagnostics — matching `frontend/src/lib/icon-b1.ts`.
pub fn process_icon_for_b1(
    src: &[u8],
    src_w: u32,
    src_h: u32,
    options: &IconB1ProcessingOptions,
) -> Result<ProcessedIconB1Raster> {
    crate::limits::validate_raster_dims(src_w, src_h)?;
    crate::limits::validate_raster_dims(options.object_width, options.object_height)?;
    let expected = (src_w as usize)
        .checked_mul(src_h as usize)
        .and_then(|p| p.checked_mul(4))
        .ok_or_else(|| LabelError::LimitExceeded("Overflow nas dimensões do ícone.".into()))?;
    if src.len() < expected {
        return Err(LabelError::Image(
            "O PNG original precisa ter dimensões RGBA válidas.".into(),
        ));
    }
    let crop = &options.crop;
    if ![crop.x, crop.y, crop.width, crop.height]
        .iter()
        .all(|v| v.is_finite())
        || crop.x < 0.0
        || crop.y < 0.0
        || crop.width <= 0.0
        || crop.height <= 0.0
        || crop.x + crop.width > 1.0
        || crop.y + crop.height > 1.0
    {
        return Err(LabelError::Image(
            "O recorte precisa estar normalizado entre 0 e 1 e dentro do PNG.".into(),
        ));
    }
    if options.thickening > 2 {
        return Err(LabelError::Image(
            "O engrossamento precisa ser 0, 1 ou 2 pontos.".into(),
        ));
    }

    let sw = src_w as usize;
    let sh = src_h as usize;
    let width = options.object_width as usize;
    let height = options.object_height as usize;

    let crop_x0 = (sw - 1).min((crop.x * sw as f64).floor() as usize);
    let crop_y0 = (sh - 1).min((crop.y * sh as f64).floor() as usize);
    let crop_x1 = (crop_x0 + 1).max(sw.min(((crop.x + crop.width) * sw as f64).ceil() as usize));
    let crop_y1 = (crop_y0 + 1).max(sh.min(((crop.y + crop.height) * sh as f64).ceil() as usize));
    let crop_w = crop_x1 - crop_x0;
    let crop_h = crop_y1 - crop_y0;

    let scale = (width as f64 / crop_w as f64).min(height as f64 / crop_h as f64);
    let draw_w = width.min(js_round_usize(crop_w as f64 * scale).max(1));
    let draw_h = height.min(js_round_usize(crop_h as f64 * scale).max(1));
    let draw_x = (width - draw_w) / 2;
    let draw_y = (height - draw_h) / 2;

    let source_has_alpha = (3..sw * sh * 4).step_by(4).any(|i| src[i] < 255);
    let bg_alpha = if source_has_alpha { 0u8 } else { 255u8 };

    let mut base = vec![255u8; width * height * 4];
    for i in 0..width * height {
        base[i * 4 + 3] = bg_alpha;
    }

    let threshold = options.threshold as f64;
    for y in 0..draw_h {
        let (sy0, sy1) = source_range(y, crop_h, draw_h);
        for x in 0..draw_w {
            let (sx0, sx1) = source_range(x, crop_w, draw_w);
            let mut luminance = 0.0f64;
            let mut alpha = 0.0f64;
            let mut samples = 0.0f64;
            for sy in sy0..sy1 {
                for sx in sx0..sx1 {
                    let off = ((crop_y0 + sy) * sw + (crop_x0 + sx)) * 4;
                    let a = src[off + 3] as f64 / 255.0;
                    let luma = 0.299 * src[off] as f64
                        + 0.587 * src[off + 1] as f64
                        + 0.114 * src[off + 2] as f64;
                    luminance += luma * a + 255.0 * (1.0 - a);
                    alpha += src[off + 3] as f64;
                    samples += 1.0;
                }
            }
            let target = ((draw_y + y) * width + (draw_x + x)) * 4;
            let has_pixel = !source_has_alpha || (alpha / samples) >= 128.0;
            if has_pixel {
                let value = if (luminance / samples) < threshold - 1e-9 {
                    0u8
                } else {
                    255u8
                };
                base[target] = value;
                base[target + 1] = value;
                base[target + 2] = value;
                base[target + 3] = 255;
            } else {
                base[target] = 255;
                base[target + 1] = 255;
                base[target + 2] = 255;
                base[target + 3] = 0;
            }
        }
    }

    let before_bitmap = bitmap_from_rgba(&base);
    let (voids_before_count, voids_before_px) =
        measure_enclosed_white(&before_bitmap, width, height);

    let mut has_ink = false;
    let mut ink_touches_crop_edge = false;
    for y in 0..draw_h {
        for x in 0..draw_w {
            if before_bitmap[(draw_y + y) * width + (draw_x + x)] != 0 {
                continue;
            }
            has_ink = true;
            if x == 0 || y == 0 || x == draw_w - 1 || y == draw_h - 1 {
                ink_touches_crop_edge = true;
            }
        }
    }

    let rgba = thicken_icon(&base, width, height, options.thickening);
    let after_raw = bitmap_from_rgba(&rgba);
    let (voids_after_count, voids_after_px) = measure_enclosed_white(&after_raw, width, height);
    let ink_touches_output_edge = touches_output_edge(&after_raw, width, height);
    let bitmap = Bitmap1Bit::from_raw(after_raw, options.object_width, options.object_height)?;

    Ok(ProcessedIconB1Raster {
        rgba,
        bitmap,
        diagnostics: IconB1ProcessingDiagnostics {
            has_ink,
            ink_touches_crop_edge,
            ink_touches_output_edge,
            enclosed_voids_before: voids_before_count,
            enclosed_voids_after: voids_after_count,
            enclosed_void_pixels_before: voids_before_px,
            enclosed_void_pixels_after: voids_after_px,
            reduced_void_pixels: voids_before_px.saturating_sub(voids_after_px),
            closed_voids: voids_before_count.saturating_sub(voids_after_count),
        },
    })
}
