//! Offline B1 image/icon preparation (`IconPrepareModal.tsx` & `label-assets::svg_import`).
//!
//! Preserves original PNG/SVG sources untouched while applying non-destructive `crop`,
//! `threshold`, and `thickening` (0..=2) via `label_core::icon_b1::process_icon_for_b1`,
//! and provides strict SVG/PNG personal-icon ingestion into `label-store`.

use base64::Engine as _;
use label_assets::svg_import::{import_svg_icon, SvgImportOptions};
use label_core::icon_b1::{
    process_icon_for_b1, IconB1ProcessingDiagnostics, IconB1ProcessingOptions,
    ProcessedIconB1Raster,
};
use label_core::limits::{MAX_IMAGE_DATA_URI_BYTES, MAX_SVG_SIZE_BYTES};
use label_core::model::{ImageB1Preparation, NormalizedIconCrop};
use label_store::icons::{
    validate_personal_icon_png_bytes, validate_personal_icon_svg,
};
use resvg::{tiny_skia, usvg};
use std::io::Cursor;

use crate::preview::decode_bounded_image;

pub const MAX_PERSONAL_ICON_BYTES: usize = 10 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct DecodedIconSource {
    pub rgba: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone)]
pub struct ImportedPersonalSvg {
    pub sanitized_svg: String,
    pub png_data_url: String,
    pub width: u32,
    pub height: u32,
    pub warnings: Vec<String>,
}

/// Decodes a node's `src` data URI (`data:image/png;base64,...`, `jpeg`, or `svg+xml`) to RGBA8
/// offline so `process_icon_for_b1` can preview and tune it without mutating `src`.
pub fn decode_image_src_to_rgba(src: &str) -> Result<DecodedIconSource, String> {
    let trimmed = src.trim();
    if trimmed.is_empty() {
        return Err("Origem da imagem vazia.".to_string());
    }

    if trimmed.len() > MAX_IMAGE_DATA_URI_BYTES {
        return Err("Origem da imagem excede o tamanho máximo permitido.".to_string());
    }

    if let Some((meta, data)) = trimmed.split_once(',') {
        if meta.starts_with("data:image/svg+xml") {
            let raw_svg = if meta.contains(";base64") {
                let bytes = base64::engine::general_purpose::STANDARD
                    .decode(data)
                    .map_err(|_| "SVG em base64 inválido.".to_string())?;
                String::from_utf8(bytes).map_err(|_| "SVG não é UTF-8 válido.".to_string())?
            } else {
                percent_decode_utf8(data)?
            };
            return rasterize_svg_rgba(&raw_svg);
        }

        let expected_fmt = if meta.starts_with("data:image/png") {
            Some(image::ImageFormat::Png)
        } else if meta.starts_with("data:image/jpeg") {
            Some(image::ImageFormat::Jpeg)
        } else {
            None
        };

        if let Some(fmt) = expected_fmt {
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(data)
                .map_err(|_| "Não foi possível decodificar os dados da imagem.".to_string())?;
            let img = decode_bounded_image(&bytes, Some(fmt))
                .map_err(|e| e.to_string())?
                .to_rgba8();
            let (width, height) = img.dimensions();
            return Ok(DecodedIconSource {
                rgba: img.into_raw(),
                width,
                height,
            });
        }
    }

    Err("Formato de origem não suportado para preparação B1.".to_string())
}

fn percent_decode_utf8(input: &str) -> Result<String, String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((hi << 4) | lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).map_err(|_| "Conteúdo SVG não é UTF-8 válido.".to_string())
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn rasterize_svg_rgba(raw_svg: &str) -> Result<DecodedIconSource, String> {
    let imported = import_svg_icon(raw_svg, SvgImportOptions::default()).map_err(|e| e.to_string())?;
    let tree = usvg::Tree::from_str(&imported.sanitized_svg, &usvg::Options::default())
        .map_err(|e| format!("SVG inválido: {e}"))?;
    let sz = tree.size();
    let (sw, sh) = (sz.width(), sz.height());
    if !(sw.is_finite() && sh.is_finite() && sw > 0.0 && sh > 0.0) {
        return Err("SVG sem dimensões válidas.".to_string());
    }
    // Rasterize cleanly into at most 352x208 preserving aspect ratio so crop & thicken match high-res vectors.
    let target = 256.0_f32;
    let scale = (target / sw).min(target / sh).max(1.0);
    let rw = ((sw * scale).round() as u32).clamp(1, 512);
    let rh = ((sh * scale).round() as u32).clamp(1, 512);
    let mut pixmap = tiny_skia::Pixmap::new(rw, rh)
        .ok_or_else(|| "Falha ao alocar buffer de rasterização SVG.".to_string())?;
    resvg::render(
        &tree,
        tiny_skia::Transform::from_scale(rw as f32 / sw, rh as f32 / sh),
        &mut pixmap.as_mut(),
    );
    let mut rgba = Vec::with_capacity((rw * rh * 4) as usize);
    for px in pixmap.pixels() {
        let c = px.demultiply();
        rgba.extend_from_slice(&[c.red(), c.green(), c.blue(), c.alpha()]);
    }
    Ok(DecodedIconSource {
        rgba,
        width: rw,
        height: rh,
    })
}

/// Executes `label_core::icon_b1::process_icon_for_b1` from a non-destructive `ImageB1Preparation`.
pub fn run_icon_b1_preview(
    src_rgba: &[u8],
    src_w: u32,
    src_h: u32,
    prep: &ImageB1Preparation,
    object_width: u32,
    object_height: u32,
) -> Result<ProcessedIconB1Raster, String> {
    let options = IconB1ProcessingOptions {
        crop: prep.crop.clone(),
        object_width: object_width.clamp(1, 1200),
        object_height: object_height.clamp(1, 1200),
        threshold: prep.threshold,
        thickening: prep.thickening.min(2),
    };
    process_icon_for_b1(src_rgba, src_w, src_h, &options).map_err(|e| e.to_string())
}

/// Converts `IconB1ProcessingDiagnostics` into pt-BR operator diagnostics (`(is_warning, text)`).
pub fn format_b1_diagnostics(d: &IconB1ProcessingDiagnostics) -> Vec<(bool, String)> {
    let mut msgs = Vec::new();
    if !d.has_ink {
        msgs.push((
            true,
            "O resultado não contém pixels pretos. Ajuste o limiar ou o recorte.".to_string(),
        ));
    }
    if d.ink_touches_crop_edge {
        msgs.push((
            true,
            "O desenho encosta na borda do recorte; pode estar cortado.".to_string(),
        ));
    }
    if d.ink_touches_output_edge {
        msgs.push((
            true,
            "O desenho encosta na borda do tamanho final do objeto.".to_string(),
        ));
    }
    if d.closed_voids > 0 {
        msgs.push((
            true,
            format!("O engrossamento fechou {} vazio(s) interno(s).", d.closed_voids),
        ));
    }
    if d.reduced_void_pixels > 0 {
        msgs.push((
            true,
            format!(
                "O engrossamento reduziu {} pixels de espaços internos.",
                d.reduced_void_pixels
            ),
        ));
    }
    if msgs.is_empty() {
        msgs.push((
            false,
            "Sem alertas de tinta, recorte ou espaços internos; revise a prévia em pontos ampliados."
                .to_string(),
        ));
    }
    msgs
}

/// Updates normalized crop `(x, y, width, height)` preserving invariants `[0..1]`, min `0.02`, `x+w <= 1`, `y+h <= 1`.
pub fn clamp_normalized_crop(mut crop: NormalizedIconCrop) -> NormalizedIconCrop {
    let min_size = 0.02;
    crop.x = if crop.x.is_finite() {
        crop.x.clamp(0.0, 1.0 - min_size)
    } else {
        0.0
    };
    crop.y = if crop.y.is_finite() {
        crop.y.clamp(0.0, 1.0 - min_size)
    } else {
        0.0
    };
    crop.width = if crop.width.is_finite() {
        crop.width.clamp(min_size, 1.0 - crop.x)
    } else {
        1.0 - crop.x
    };
    crop.height = if crop.height.is_finite() {
        crop.height.clamp(min_size, 1.0 - crop.y)
    } else {
        1.0 - crop.y
    };
    crop
}

/// Strictly validates, hardens, and rasterizes an imported `.svg` icon via `label-assets` + `label-store`
/// and produces an offline B1 1-bit PNG `data:` URI for personal library persistence.
pub fn import_personal_svg_bytes(
    bytes: &[u8],
    threshold: u8,
    thickening: u8,
) -> Result<ImportedPersonalSvg, String> {
    if bytes.is_empty() {
        return Err("Arquivo SVG vazio.".to_string());
    }
    if bytes.len() > MAX_SVG_SIZE_BYTES {
        return Err(format!(
            "Arquivo SVG excede o limite máximo de {} KB.",
            MAX_SVG_SIZE_BYTES / 1024
        ));
    }
    let svg_text = std::str::from_utf8(bytes)
        .map_err(|_| "O arquivo SVG precisa estar codificado em UTF-8.".to_string())?;
    validate_personal_icon_svg(svg_text).map_err(|e| e.to_string())?;

    let imported = import_svg_icon(
        svg_text,
        SvgImportOptions {
            threshold,
            thickening: thickening.min(2),
        },
    )
    .map_err(|e| e.to_string())?;

    let mut rgba_img = image::RgbaImage::new(imported.bitmap.width, imported.bitmap.height);
    for (i, px) in imported.bitmap.data.iter().enumerate() {
        let x = (i as u32) % imported.bitmap.width;
        let y = (i as u32) / imported.bitmap.width;
        if *px < 128 {
            rgba_img.put_pixel(x, y, image::Rgba([0, 0, 0, 255]));
        } else {
            rgba_img.put_pixel(x, y, image::Rgba([255, 255, 255, 0]));
        }
    }
    let mut encoded = Vec::new();
    rgba_img
        .write_to(&mut Cursor::new(&mut encoded), image::ImageFormat::Png)
        .map_err(|e| format!("Falha ao gerar PNG do SVG sanitizado: {e}"))?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&encoded);
    let png_data_url = format!("data:image/png;base64,{b64}");

    Ok(ImportedPersonalSvg {
        sanitized_svg: imported.sanitized_svg,
        png_data_url,
        width: imported.bitmap.width,
        height: imported.bitmap.height,
        warnings: imported.warnings,
    })
}

/// Strictly validates a local PNG icon (`<= 10 MiB`, PNG magic bytes, decodable dimensions) and encodes to `data:image/png;base64,...`.
pub fn import_personal_png_bytes(bytes: &[u8]) -> Result<(String, u32, u32), String> {
    if bytes.is_empty() {
        return Err("Arquivo PNG vazio.".to_string());
    }
    if bytes.len() > MAX_PERSONAL_ICON_BYTES {
        return Err("O arquivo PNG excede o limite de 10 MB.".to_string());
    }
    validate_personal_icon_png_bytes(bytes).map_err(|e| e.to_string())?;
    let img = decode_bounded_image(bytes, Some(image::ImageFormat::Png))
        .map_err(|e| e.to_string())?;
    let w = img.width();
    let h = img.height();
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok((format!("data:image/png;base64,{b64}"), w, h))
}
