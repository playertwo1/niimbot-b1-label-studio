use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use image::imageops::{self, colorops::BiLevel, FilterType};

#[cfg(test)]
use image::{DynamicImage, ImageFormat};
#[cfg(test)]
use std::io::Cursor;

use crate::error::{RelayError, Result};
use crate::messages::BitmapJob;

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
    let img = image::load_from_memory(data)
        .map_err(|e| RelayError::BadRequestOwned(format!("imagem inválida: {e}")))?;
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
    let mut dithered = luma;
    imageops::dither(&mut dithered, &BiLevel);
    let pixels: Vec<u8> = dithered.into_raw();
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

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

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
}
