use crate::error::{LabelError, Result};
use crate::model::CanvasNode;
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use image::ImageReader;
use std::io::Cursor;

/// Maximum serialized backup JSON size accepted by `parse_backup` (32 MiB).
pub const MAX_BACKUP_JSON_BYTES: usize = 32 * 1024 * 1024;
/// Maximum `canvas_json` string size accepted by `parse_canvas_json` (8 MiB).
pub const MAX_CANVAS_JSON_BYTES: usize = 8 * 1024 * 1024;
/// Maximum number of nodes allowed in a single canvas document.
pub const MAX_CANVAS_NODES: usize = 512;
/// Maximum canvas width or height in pixels (`4096x4096` cap).
pub const MAX_CANVAS_DIM: u32 = 4096;
/// Maximum total canvas pixels (`4096 * 4096`).
pub const MAX_CANVAS_PIXELS: usize = 4096 * 4096;
/// Maximum single node width, height, or radius in logical canvas pixels.
pub const MAX_NODE_DIM: f64 = 4096.0;
/// Maximum absolute coordinate (`x`, `y`, polyline vertex) in logical canvas pixels.
pub const MAX_COORD_ABS: f64 = 16_384.0;
/// Minimum allowed text font size in pixels.
pub const MIN_FONT_SIZE: f64 = 1.0;
/// Maximum allowed text font size in pixels.
pub const MAX_FONT_SIZE: f64 = 512.0;
/// Maximum stroke width in logical canvas pixels.
pub const MAX_STROKE_WIDTH: f64 = 512.0;
/// Maximum number of scalar coordinate entries in a polyline (`2048` 2D points).
pub const MAX_POLYLINE_POINTS: usize = 4096;
/// Maximum text node string length in bytes (64 KiB).
pub const MAX_TEXT_BYTES: usize = 65_536;
/// Maximum raster image width or height in pixels (`4096x4096`, checked from header before decode).
pub const MAX_RASTER_DIM: u32 = 4096;
/// Maximum decoded raster image pixel count (`16_777_216` pixels = ~64 MiB RGBA).
pub const MAX_RASTER_PIXELS: u64 = 4096 * 4096;
/// Maximum encoded `data:` image URI length in bytes (24 MiB).
pub const MAX_IMAGE_DATA_URI_BYTES: usize = 24 * 1024 * 1024;
/// Maximum decoded raster container file size in bytes (16 MiB).
pub const MAX_IMAGE_ENCODED_BYTES: usize = 16 * 1024 * 1024;
/// Maximum SVG payload size in bytes (2 MiB).
pub const MAX_SVG_SIZE_BYTES: usize = 2 * 1024 * 1024;
/// Maximum QR payload size in bytes.
pub const MAX_QR_CONTENT_BYTES: usize = 4096;
/// Maximum Code 128 barcode payload size in bytes.
pub const MAX_BARCODE_CONTENT_BYTES: usize = 256;

/// Validates that `value` is finite and within `[min, max]`.
pub fn validate_finite_range(name: &str, value: f64, min: f64, max: f64) -> Result<()> {
    if !value.is_finite() {
        return Err(LabelError::LimitExceeded(format!(
            "Valor não finito em '{name}'."
        )));
    }
    if value < min || value > max {
        return Err(LabelError::LimitExceeded(format!(
            "Valor '{name}' ({value}) fora do intervalo permitido [{min}, {max}]."
        )));
    }
    Ok(())
}

/// Validates canvas dimensions against [`MAX_CANVAS_DIM`] and [`MAX_CANVAS_PIXELS`].
pub fn validate_canvas_dims(width: u32, height: u32) -> Result<()> {
    if width == 0 || height == 0 {
        return Err(LabelError::InvalidBitmap(
            "Dimensões do canvas devem ser inteiros positivos.".into(),
        ));
    }
    if width > MAX_CANVAS_DIM || height > MAX_CANVAS_DIM {
        return Err(LabelError::LimitExceeded(format!(
            "Dimensões do canvas {width}x{height} excedem o limite máximo de {MAX_CANVAS_DIM}x{MAX_CANVAS_DIM}."
        )));
    }
    let pixels = (width as usize)
        .checked_mul(height as usize)
        .ok_or_else(|| LabelError::LimitExceeded("Overflow nas dimensões do canvas.".into()))?;
    if pixels > MAX_CANVAS_PIXELS {
        return Err(LabelError::LimitExceeded(format!(
            "Total de pixels do canvas ({pixels}) excede o limite máximo ({MAX_CANVAS_PIXELS})."
        )));
    }
    Ok(())
}

/// Validates raster image dimensions against [`MAX_RASTER_DIM`] and [`MAX_RASTER_PIXELS`].
pub fn validate_raster_dims(width: u32, height: u32) -> Result<()> {
    if width == 0 || height == 0 {
        return Err(LabelError::Image(
            "Dimensões da imagem devem ser maiores que zero.".into(),
        ));
    }
    if width > MAX_RASTER_DIM || height > MAX_RASTER_DIM {
        return Err(LabelError::LimitExceeded(format!(
            "Dimensões da imagem {width}x{height} excedem o limite máximo de {MAX_RASTER_DIM}x{MAX_RASTER_DIM}."
        )));
    }
    let pixels = (width as u64) * (height as u64);
    if pixels > MAX_RASTER_PIXELS {
        return Err(LabelError::LimitExceeded(format!(
            "Total de pixels da imagem ({pixels}) excede o limite máximo ({MAX_RASTER_PIXELS})."
        )));
    }
    Ok(())
}

/// Validates SVG size in bytes against [`MAX_SVG_SIZE_BYTES`].
pub fn validate_svg_bytes(svg: &str) -> Result<()> {
    if svg.len() > MAX_SVG_SIZE_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "SVG de {} bytes excede o limite máximo de {MAX_SVG_SIZE_BYTES} bytes.",
            svg.len()
        )));
    }
    Ok(())
}

/// Decodes base64 respecting [`MAX_IMAGE_ENCODED_BYTES`].
pub fn decode_base64_bounded(payload: &str, max_decoded_bytes: usize) -> Result<Vec<u8>> {
    let trimmed = payload.trim();
    let max_b64_len = max_decoded_bytes
        .saturating_div(3)
        .saturating_add(1)
        .saturating_mul(4)
        .saturating_add(16);
    if trimmed.len() > max_b64_len {
        return Err(LabelError::LimitExceeded(format!(
            "Payload base64 de {} bytes excede o limite máximo permitido.",
            trimmed.len()
        )));
    }
    let raw = BASE64_STANDARD
        .decode(trimmed)
        .map_err(|e| LabelError::Image(format!("Base64 de imagem inválido: {e}")))?;
    if raw.len() > max_decoded_bytes {
        return Err(LabelError::LimitExceeded(format!(
            "Dados decodificados ({} bytes) excedem o limite de {max_decoded_bytes} bytes.",
            raw.len()
        )));
    }
    Ok(raw)
}

/// Inspects raster image header dimensions BEFORE allocating pixel buffers, enforcing [`MAX_RASTER_DIM`].
pub fn inspect_raster_dimensions_before_decode(raw: &[u8]) -> Result<(u32, u32)> {
    if raw.len() > MAX_IMAGE_ENCODED_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "Imagem codificada ({} bytes) excede o limite de {MAX_IMAGE_ENCODED_BYTES} bytes.",
            raw.len()
        )));
    }
    let reader = ImageReader::new(Cursor::new(raw))
        .with_guessed_format()
        .map_err(|e| LabelError::Image(format!("Falha ao ler cabeçalho da imagem: {e}")))?;
    let (w, h) = reader
        .into_dimensions()
        .map_err(|e| LabelError::Image(format!("Cabeçalho de imagem inválido: {e}")))?;
    validate_raster_dims(w, h)?;
    Ok((w, h))
}

fn percent_decode_bounded(input: &str, max_bytes: usize) -> Result<String> {
    let bytes = input.as_bytes();
    if bytes.len() > max_bytes.saturating_mul(3) {
        return Err(LabelError::LimitExceeded(format!(
            "Data URI de {} bytes excede o limite permitido.",
            bytes.len()
        )));
    }
    let mut out = Vec::with_capacity(bytes.len().min(max_bytes));
    let mut i = 0usize;
    while i < bytes.len() {
        if out.len() >= max_bytes {
            return Err(LabelError::LimitExceeded(format!(
                "Conteúdo decodificado excede o limite de {max_bytes} bytes."
            )));
        }
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3])
                .map_err(|e| LabelError::Image(format!("Codificação percent inválida: {e}")))?;
            if let Ok(val) = u8::from_str_radix(hex, 16) {
                out.push(val);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).map_err(|e| LabelError::Image(format!("UTF-8 inválido no data URI: {e}")))
}

/// Validates an image source (`<svg...>` or `data:image/...`) at parse time without allocating full raster buffers.
pub fn validate_image_source_bounds(src: &str) -> Result<()> {
    let trimmed = src.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    if trimmed.len() > MAX_IMAGE_DATA_URI_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "Fonte de imagem ({} bytes) excede o limite de {MAX_IMAGE_DATA_URI_BYTES} bytes.",
            trimmed.len()
        )));
    }
    if trimmed.starts_with('<') {
        return validate_svg_bytes(trimmed);
    }
    if let Some(rest) = trimmed.strip_prefix("data:") {
        let Some((header, payload)) = rest.split_once(',') else {
            return Err(LabelError::Image("Data URI inválido sem vírgula.".into()));
        };
        let header_lower = header.to_ascii_lowercase();
        let is_base64 = header_lower.contains(";base64");
        if header_lower.starts_with("image/svg+xml") {
            let svg = if is_base64 {
                let raw = decode_base64_bounded(payload, MAX_SVG_SIZE_BYTES)?;
                String::from_utf8(raw)
                    .map_err(|e| LabelError::InvalidSvg(format!("SVG UTF-8 inválido: {e}")))?
            } else {
                percent_decode_bounded(payload, MAX_SVG_SIZE_BYTES)?
            };
            validate_svg_bytes(&svg)?;
        } else if header_lower.starts_with("image/") && is_base64 {
            let raw = decode_base64_bounded(payload, MAX_IMAGE_ENCODED_BYTES)?;
            inspect_raster_dimensions_before_decode(&raw)?;
        }
    }
    Ok(())
}

/// Validates structural and safety bounds of a single [`CanvasNode`] (enforced at both parse and render).
pub fn validate_canvas_node(node: &CanvasNode) -> Result<()> {
    match node {
        CanvasNode::Text {
            x,
            y,
            width,
            rotation,
            text,
            font_size,
            height,
            ..
        } => {
            validate_finite_range("text.x", *x, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("text.y", *y, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("text.width", *width, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("text.rotation", *rotation, -36_000.0, 36_000.0)?;
            validate_finite_range("text.fontSize", *font_size, MIN_FONT_SIZE, MAX_FONT_SIZE)?;
            if let Some(h) = height {
                validate_finite_range("text.height", *h, 0.0, MAX_NODE_DIM)?;
            }
            if text.len() > MAX_TEXT_BYTES {
                return Err(LabelError::LimitExceeded(format!(
                    "Texto de {} bytes excede o limite de {MAX_TEXT_BYTES} bytes.",
                    text.len()
                )));
            }
        }
        CanvasNode::Rect {
            x,
            y,
            width,
            height,
            rotation,
            stroke_width,
            ..
        } => {
            validate_finite_range("rect.x", *x, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("rect.y", *y, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("rect.width", *width, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("rect.height", *height, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("rect.rotation", *rotation, -36_000.0, 36_000.0)?;
            validate_finite_range("rect.strokeWidth", *stroke_width, 0.0, MAX_STROKE_WIDTH)?;
        }
        CanvasNode::Circle {
            x,
            y,
            radius_x,
            radius_y,
            stroke_width,
            rotation,
            ..
        } => {
            validate_finite_range("circle.x", *x, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("circle.y", *y, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("circle.radiusX", *radius_x, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("circle.radiusY", *radius_y, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("circle.strokeWidth", *stroke_width, 0.0, MAX_STROKE_WIDTH)?;
            validate_finite_range("circle.rotation", *rotation, -36_000.0, 36_000.0)?;
        }
        CanvasNode::Line {
            x,
            y,
            points,
            stroke_width,
            rotation,
            ..
        } => {
            validate_finite_range("line.x", *x, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("line.y", *y, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("line.strokeWidth", *stroke_width, 0.0, MAX_STROKE_WIDTH)?;
            validate_finite_range("line.rotation", *rotation, -36_000.0, 36_000.0)?;
            if points.len() > MAX_POLYLINE_POINTS {
                return Err(LabelError::LimitExceeded(format!(
                    "Linha com {} coordenadas excede o limite de {MAX_POLYLINE_POINTS}.",
                    points.len()
                )));
            }
            for (idx, &pt) in points.iter().enumerate() {
                if !pt.is_finite() || pt.abs() > MAX_COORD_ABS {
                    return Err(LabelError::LimitExceeded(format!(
                        "Coordenada line.points[{idx}] ({pt}) inválida ou fora de [-{MAX_COORD_ABS}, {MAX_COORD_ABS}]."
                    )));
                }
            }
        }
        CanvasNode::Image {
            x,
            y,
            width,
            height,
            rotation,
            src,
            b1_preparation,
            ..
        } => {
            validate_finite_range("image.x", *x, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("image.y", *y, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("image.width", *width, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("image.height", *height, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("image.rotation", *rotation, -36_000.0, 36_000.0)?;
            if let Some(prep) = b1_preparation {
                validate_finite_range("b1Preparation.crop.x", prep.crop.x, 0.0, 1.0)?;
                validate_finite_range("b1Preparation.crop.y", prep.crop.y, 0.0, 1.0)?;
                validate_finite_range("b1Preparation.crop.width", prep.crop.width, 0.0, 1.0)?;
                validate_finite_range("b1Preparation.crop.height", prep.crop.height, 0.0, 1.0)?;
                if prep.thickening > 2 {
                    return Err(LabelError::LimitExceeded(
                        "b1Preparation.thickening deve estar entre 0 e 2.".into(),
                    ));
                }
            }
            validate_image_source_bounds(src)?;
        }
        CanvasNode::Qr {
            x,
            y,
            width,
            height,
            rotation,
            content,
            src,
            ..
        } => {
            validate_finite_range("qr.x", *x, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("qr.y", *y, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("qr.width", *width, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("qr.height", *height, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("qr.rotation", *rotation, -36_000.0, 36_000.0)?;
            if content.len() > MAX_QR_CONTENT_BYTES {
                return Err(LabelError::LimitExceeded(format!(
                    "Conteúdo QR de {} bytes excede o limite de {MAX_QR_CONTENT_BYTES} bytes.",
                    content.len()
                )));
            }
            if content.trim().is_empty() {
                validate_image_source_bounds(src)?;
            }
        }
        CanvasNode::Barcode {
            x,
            y,
            width,
            height,
            rotation,
            content,
            src,
            ..
        } => {
            validate_finite_range("barcode.x", *x, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("barcode.y", *y, -MAX_COORD_ABS, MAX_COORD_ABS)?;
            validate_finite_range("barcode.width", *width, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("barcode.height", *height, 0.0, MAX_NODE_DIM)?;
            validate_finite_range("barcode.rotation", *rotation, -36_000.0, 36_000.0)?;
            if content.len() > MAX_BARCODE_CONTENT_BYTES {
                return Err(LabelError::LimitExceeded(format!(
                    "Conteúdo de código de barras de {} bytes excede o limite de {MAX_BARCODE_CONTENT_BYTES} bytes.",
                    content.len()
                )));
            }
            if content.trim().is_empty() {
                validate_image_source_bounds(src)?;
            }
        }
    }
    Ok(())
}

/// Validates a slice of [`CanvasNode`] items against [`MAX_CANVAS_NODES`] and per-node bounds.
pub fn validate_canvas_nodes(nodes: &[CanvasNode]) -> Result<()> {
    if nodes.len() > MAX_CANVAS_NODES {
        return Err(LabelError::LimitExceeded(format!(
            "Quantidade de nós ({}) excede o limite máximo de {MAX_CANVAS_NODES}.",
            nodes.len()
        )));
    }
    for node in nodes {
        validate_canvas_node(node)?;
    }
    Ok(())
}
