use std::io::Cursor;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use image::imageops::{self, FilterType};
use image::{DynamicImage, ImageReader, Limits};

#[cfg(test)]
use image::ImageFormat;

use crate::error::{RelayError, Result};
use crate::messages::BitmapJob;

/// Source raster cap read from the container header **before** pixel decode.
pub const MAX_SOURCE_DIM: u32 = 4096;

/// Decoder allocation budget (RGBA worst case of [`MAX_SOURCE_DIM`]²).
const MAX_DECODE_ALLOC: u64 = (MAX_SOURCE_DIM as u64) * (MAX_SOURCE_DIM as u64) * 4;

fn decode_limits() -> Limits {
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SOURCE_DIM);
    limits.max_image_height = Some(MAX_SOURCE_DIM);
    limits.max_alloc = Some(MAX_DECODE_ALLOC);
    limits
}

fn load_bounded(data: &[u8]) -> Result<DynamicImage> {
    let mut header = ImageReader::new(Cursor::new(data))
        .with_guessed_format()
        .map_err(|e| RelayError::BadRequestOwned(format!("imagem inválida: {e}")))?;
    header.limits(decode_limits());
    let (w, h) = header.into_dimensions().map_err(|e| {
        RelayError::BadRequestOwned(format!(
            "dimensões de origem excedem {MAX_SOURCE_DIM}x{MAX_SOURCE_DIM} ou o cabeçalho é inválido: {e}"
        ))
    })?;
    if w == 0 || h == 0 {
        return Err(RelayError::BadRequest("imagem sem pixels"));
    }
    if w > MAX_SOURCE_DIM || h > MAX_SOURCE_DIM {
        return Err(RelayError::BadRequestOwned(format!(
            "dimensões de origem {w}x{h} excedem o teto {MAX_SOURCE_DIM}x{MAX_SOURCE_DIM}"
        )));
    }
    let mut reader = ImageReader::new(Cursor::new(data))
        .with_guessed_format()
        .map_err(|e| RelayError::BadRequestOwned(format!("imagem inválida: {e}")))?;
    reader.limits(decode_limits());
    reader
        .decode()
        .map_err(|e| RelayError::BadRequestOwned(format!("imagem inválida: {e}")))
}

/// Pillow `ImagingConvert` → mode `"1"` with dither (`tobilevel` in Convert.c).
///
/// Floyd–Steinberg integer scan, CLIP8, threshold `l > 128`, error taps 7/3/5/1
/// encoded as the `l`/`l0`/`l1`/`d2` recurrence. Matches `Image.convert("1")`
/// on mode `L` (Pillow 13).
fn pillow_convert_1(src: &[u8], width: u32, height: u32) -> Vec<u8> {
    let w = width as usize;
    let h = height as usize;
    let mut out = vec![0u8; w.saturating_mul(h)];
    if w == 0 || h == 0 {
        return out;
    }
    let mut errors = vec![0i32; w.saturating_add(1)];
    for y in 0..h {
        let mut l = 0i32;
        let mut l0 = 0i32;
        let mut l1 = 0i32;
        let row = y * w;
        for x in 0..w {
            l = clip8(i32::from(src[row + x]) + (l + errors[x + 1]) / 16);
            let pixel: u8 = if l > 128 { 255 } else { 0 };
            out[row + x] = pixel;
            l -= i32::from(pixel);
            let l2 = l;
            let d2 = l + l;
            l += d2;
            errors[x] = l + l0;
            l += d2;
            l0 = l + l1;
            l1 = l2;
            l += d2;
        }
        errors[w] = l0;
    }
    out
}

fn clip8(v: i32) -> i32 {
    v.clamp(0, 255)
}

/// Decode an uploaded image, optional LANCZOS resize, then emit the FastAPI
/// bitmap contract: 1 byte per pixel, row-major, `0` black / `255` white.
pub fn image_bytes_to_bitmap(
    data: &[u8],
    width: Option<u32>,
    height: Option<u32>,
    density: i32,
    max_width: u32,
    max_height: u32,
) -> Result<BitmapJob> {
    if data.is_empty() {
        return Err(RelayError::BadRequest("arquivo de imagem vazio"));
    }
    let img = load_bounded(data)?;
    let mut luma = img.to_luma8();
    if width.is_some() || height.is_some() {
        let src_w = luma.width();
        let src_h = luma.height();
        if src_w == 0 || src_h == 0 {
            return Err(RelayError::BadRequest("imagem sem pixels"));
        }
        let w = match (width, height) {
            (Some(0), _) => {
                return Err(RelayError::BadRequest("width deve ser > 0"));
            }
            (Some(w), Some(_)) => w,
            (Some(w), None) => w,
            (None, Some(h)) => {
                if h == 0 {
                    return Err(RelayError::BadRequest("height deve ser > 0"));
                }
                ((u64::from(src_w) * u64::from(h)) / u64::from(src_h)) as u32
            }
            (None, None) => src_w,
        };
        let h = match (width, height) {
            (_, Some(0)) => {
                return Err(RelayError::BadRequest("height deve ser > 0"));
            }
            (Some(_), Some(h)) => h,
            (None, Some(h)) => h,
            (Some(w), None) => ((u64::from(src_h) * u64::from(w)) / u64::from(src_w)) as u32,
            (None, None) => src_h,
        };
        if w == 0 || h == 0 {
            return Err(RelayError::BadRequest("redimensionamento resultou em 0"));
        }
        luma = imageops::resize(&luma, w, h, FilterType::Lanczos3);
    }
    let w = luma.width();
    let h = luma.height();
    validate_dims(w, h, max_width, max_height)?;
    let pixels = pillow_convert_1(luma.as_raw(), w, h);
    if pixels.len() != (w as usize) * (h as usize) {
        return Err(RelayError::BadRequest(
            "bitmap inconsistente após conversão",
        ));
    }
    Ok(BitmapJob {
        bitmap_b64: BASE64.encode(pixels),
        width: w,
        height: h,
        density,
    })
}

pub fn validate_dims(width: u32, height: u32, max_width: u32, max_height: u32) -> Result<()> {
    if width == 0 || height == 0 {
        return Err(RelayError::BadRequest("width e height devem ser > 0"));
    }
    if width > max_width {
        return Err(RelayError::BadRequestOwned(format!(
            "width {width} excede o máximo {max_width} (cabeça B1 ≤ 384)"
        )));
    }
    if height > max_height {
        return Err(RelayError::BadRequestOwned(format!(
            "height {height} excede o máximo {max_height}"
        )));
    }
    Ok(())
}

pub fn decode_bitmap_b64(
    b64: &str,
    width: u32,
    height: u32,
    max_width: u32,
    max_height: u32,
) -> Result<Vec<u8>> {
    validate_dims(width, height, max_width, max_height)?;
    let bytes = BASE64
        .decode(b64.as_bytes())
        .map_err(|_| RelayError::BadRequest("bitmap_b64 inválido"))?;
    let expected = (width as usize)
        .checked_mul(height as usize)
        .ok_or(RelayError::BadRequest("width*height overflow"))?;
    if bytes.len() != expected {
        return Err(RelayError::BadRequestOwned(format!(
            "bitmap tem {} bytes, esperado {expected} (1 byte por pixel)",
            bytes.len()
        )));
    }
    if !bytes.iter().all(|b| *b == 0 || *b == 255) {
        return Err(RelayError::BadRequest(
            "bitmap deve conter só 0 (preto) ou 255 (branco)",
        ));
    }
    Ok(bytes)
}

/// Encode a gray image as PNG (tests and fixtures).
#[cfg(test)]
pub fn gray_png(width: u32, height: u32, pixels: &[u8]) -> Result<Vec<u8>> {
    if pixels.len() != (width as usize) * (height as usize) {
        return Err(RelayError::BadRequest("pixels != width*height"));
    }
    let img = image::GrayImage::from_raw(width, height, pixels.to_vec())
        .ok_or(RelayError::BadRequest("GrayImage inválida"))?;
    let mut buf = Cursor::new(Vec::new());
    DynamicImage::ImageLuma8(img)
        .write_to(&mut buf, ImageFormat::Png)
        .map_err(|e| RelayError::BadRequestOwned(e.to_string()))?;
    Ok(buf.into_inner())
}

/// Minimal PNG whose IHDR claims `width`×`height` (no pixel payload).
#[cfg(test)]
pub fn png_ihdr_only(width: u32, height: u32) -> Vec<u8> {
    fn crc32(data: &[u8]) -> u32 {
        let mut crc = 0xFFFF_FFFFu32;
        for &b in data {
            crc ^= u32::from(b);
            for _ in 0..8 {
                let mask = if crc & 1 == 0 { 0 } else { 0xEDB8_8320 };
                crc = (crc >> 1) ^ mask;
            }
        }
        !crc
    }
    fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut body = Vec::with_capacity(4 + data.len());
        body.extend_from_slice(kind);
        body.extend_from_slice(data);
        let crc = crc32(&body);
        let mut out = Vec::with_capacity(12 + data.len());
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        out.extend_from_slice(&body);
        out.extend_from_slice(&crc.to_be_bytes());
        out
    }
    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&width.to_be_bytes());
    ihdr.extend_from_slice(&height.to_be_bytes());
    ihdr.extend_from_slice(&[8, 0, 0, 0, 0]);
    let mut png = vec![137, 80, 78, 71, 13, 10, 26, 10];
    png.extend(chunk(b"IHDR", &ihdr));
    png.extend(chunk(b"IEND", &[]));
    png
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn python_fixture_is_one_byte_per_pixel_row_major() {
        let png = gray_png(3, 2, &[0, 255, 0, 255, 255, 0]).expect("png");
        let job = image_bytes_to_bitmap(&png, None, None, 3, 384, 4096).expect("job");
        assert_eq!(job.width, 3);
        assert_eq!(job.height, 2);
        let payload = BASE64.decode(job.bitmap_b64.as_bytes()).expect("b64");
        assert_eq!(payload, vec![0, 255, 0, 255, 255, 0]);
    }

    #[test]
    fn width_over_384_is_rejected() {
        let png = gray_png(385, 1, &vec![255; 385]).expect("png");
        let err = image_bytes_to_bitmap(&png, None, None, 3, 384, 4096).unwrap_err();
        assert!(matches!(err, RelayError::BadRequestOwned(_)));
    }

    /// Pillow 13 `Image.convert("1")` of a 16×16 L ramp `(x*16+y)%256`.
    #[test]
    fn pillow_convert_1_matches_16x16_ramp() {
        let mut pixels = vec![0u8; 256];
        for y in 0..16u32 {
            for x in 0..16u32 {
                pixels[(y * 16 + x) as usize] = ((x * 16 + y) % 256) as u8;
            }
        }
        let png = gray_png(16, 16, &pixels).expect("png");
        let job = image_bytes_to_bitmap(&png, None, None, 3, 384, 4096).expect("job");
        let payload = BASE64.decode(job.bitmap_b64.as_bytes()).expect("b64");
        const PILLOW: [u8; 256] = [
            0, 0, 0, 0, 0, 0, 255, 0, 255, 0, 255, 255, 255, 255, 255, 255, 0, 0, 0, 0, 255, 0, 0,
            255, 0, 255, 0, 255, 0, 255, 255, 255, 0, 0, 0, 0, 0, 255, 0, 255, 0, 255, 255, 255,
            255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 255, 0, 255, 0, 255, 0, 255, 0, 255, 255, 0, 0,
            0, 0, 255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0, 0, 255, 0, 255,
            0, 255, 255, 0, 255, 255, 255, 255, 0, 0, 255, 0, 0, 0, 255, 0, 255, 0, 255, 255, 255,
            0, 255, 255, 0, 0, 0, 0, 255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 255, 255, 0, 0, 0,
            0, 0, 255, 0, 255, 0, 255, 255, 0, 255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 255, 0, 255,
            0, 255, 255, 255, 0, 255, 255, 0, 0, 0, 0, 255, 0, 255, 0, 255, 255, 0, 255, 255, 255,
            255, 255, 0, 0, 255, 0, 0, 0, 255, 0, 0, 255, 255, 0, 255, 255, 255, 255, 0, 0, 0, 0,
            255, 0, 0, 255, 255, 0, 255, 255, 255, 0, 255, 255, 0, 0, 0, 0, 0, 255, 0, 255, 0, 255,
            0, 255, 255, 255, 255, 255, 0, 0, 255, 0, 255, 0, 255, 0, 255, 255, 255, 0, 255, 255,
            255, 255, 0, 0, 0, 0, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255,
        ];
        assert_eq!(payload, PILLOW.as_slice());
    }

    #[test]
    fn header_20000x20000_is_rejected_in_milliseconds() {
        let png = png_ihdr_only(20_000, 20_000);
        assert!(png.len() < 128, "header-only PNG must not carry pixels");
        let start = Instant::now();
        let err = image_bytes_to_bitmap(&png, None, None, 3, 384, 4096).unwrap_err();
        let elapsed = start.elapsed();
        assert!(
            elapsed.as_millis() < 250,
            "header reject took {elapsed:?}, expected milliseconds"
        );
        let msg = err.to_string();
        assert!(
            msg.contains("4096") || msg.contains("dimens"),
            "erro claro, got {msg}"
        );
    }
}
