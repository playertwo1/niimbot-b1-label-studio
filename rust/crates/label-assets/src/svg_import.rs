//! Strict SVG import for B1 icons: sanitize (`svg-icon.ts` rules, ported in `label-core`) -> extra hardening ->
//! rasterize with resvg at the final size -> threshold without dither -> centre in the `400x240` window with safe margins.
//! 100% offline: no fonts, no images, no external references are ever loaded.

use label_core::icon_b1::{process_icon_for_b1, IconB1ProcessingOptions};
use label_core::model::NormalizedIconCrop;
use label_core::{sanitize_svg_icon, Bitmap1Bit, LabelError, Result};
use resvg::{tiny_skia, usvg};

pub const WINDOW_W: u32 = 400;
pub const WINDOW_H: u32 = 240;
/// Safe content box, same as `icon-b1.ts`: columns 24..375, rows 16..223.
const BOX_X: u32 = 24;
const BOX_Y: u32 = 16;
const BOX_W: u32 = 352;
const BOX_H: u32 = 208;
/// `<use>` can expand exponentially (nested groups); real icons need a handful.
const MAX_USE_ELEMENTS: usize = 32;
/// Deeper nesting overflows the stack of the XML/tree builders (found by the nesting test); icons need a handful.
const MAX_DEPTH: usize = 64;
/// Strokes/gaps below this many dots tend to break or fill in on the thermal head (docs: prefer 3-4).
const MIN_STROKE_DOTS: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SvgImportOptions {
    /// Luminance cut, 0..=255 (default 128, as the app). No dithering.
    pub threshold: u8,
    /// Growth of the ink in dots (0, 1 or 2), like the app's "engrossar".
    pub thickening: u8,
}

impl Default for SvgImportOptions {
    fn default() -> Self {
        Self {
            threshold: 128,
            thickening: 0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImportedSvgIcon {
    pub sanitized_svg: String,
    /// Declared size of the SVG (width/height or viewBox).
    pub source_width: u32,
    pub source_height: u32,
    /// `400x240` 0/255 bitmap, icon centred in the safe box.
    pub bitmap: Bitmap1Bit,
    /// Size of the icon inside the bitmap.
    pub icon_width: u32,
    pub icon_height: u32,
    /// Human-readable pt-BR hints (empty icon, closed voids, thin strokes).
    pub warnings: Vec<String>,
}

fn reject(msg: &str) -> LabelError {
    LabelError::InvalidSvg(msg.into())
}

/// Element nesting depth, counting open/close tags (comments, PI and `<!` skipped; self-closing `/>` not counted).
fn nesting_depth(svg: &str) -> usize {
    let b = svg.as_bytes();
    let (mut depth, mut max, mut i) = (0usize, 0usize, 0usize);
    while i < b.len() {
        if b[i] != b'<' {
            i += 1;
            continue;
        }
        if b[i..].starts_with(b"<!--") {
            i += svg[i..].find("-->").map_or(b.len(), |e| e + 3);
            continue;
        }
        let end = svg[i..].find('>').map_or(b.len(), |e| i + e);
        match b.get(i + 1) {
            Some(b'/') => depth = depth.saturating_sub(1),
            Some(b'?') | Some(b'!') => {}
            _ if end > 0 && b.get(end - 1) == Some(&b'/') => {}
            _ => {
                depth += 1;
                max = max.max(depth);
            }
        }
        i = end + 1;
    }
    max
}

/// Checks the sanitizer does not make: DTD/entities, non-local `href`, `<use>` bombs.
fn harden(svg: &str) -> Result<()> {
    let lower = svg.to_ascii_lowercase();
    if lower.contains("<!doctype") || lower.contains("<!entity") {
        return Err(reject("DOCTYPE/ENTITY não são permitidos em ícones SVG."));
    }
    if lower.matches("<use").count() > MAX_USE_ELEMENTS {
        return Err(reject("Elementos <use> demais no SVG."));
    }
    // Any href/xlink:href must be a local fragment (`#id`).
    let mut rest = lower.as_str();
    while let Some(i) = rest.find("href") {
        rest = &rest[i + 4..];
        let v = rest.trim_start();
        let Some(v) = v.strip_prefix('=') else {
            continue;
        };
        let v = v.trim_start();
        if !(v.starts_with("\"#") || v.starts_with("'#")) {
            return Err(reject(
                "Referências href só podem apontar para #id dentro do próprio SVG.",
            ));
        }
    }
    Ok(())
}

fn runs_warning(bitmap: &Bitmap1Bit, w: usize, h: usize, x0: usize, y0: usize) -> bool {
    let (mut thin, mut total) = (0usize, 0usize);
    let mut tally = |len: usize| {
        if len > 0 {
            total += 1;
            if len < MIN_STROKE_DOTS {
                thin += 1;
            }
        }
    };
    for y in 0..h {
        let mut run = 0;
        for x in 0..w {
            if bitmap.data[(y0 + y) * WINDOW_W as usize + x0 + x] == 0 {
                run += 1;
            } else {
                tally(run);
                run = 0;
            }
        }
        tally(run);
    }
    for x in 0..w {
        let mut run = 0;
        for y in 0..h {
            if bitmap.data[(y0 + y) * WINDOW_W as usize + x0 + x] == 0 {
                run += 1;
            } else {
                tally(run);
                run = 0;
            }
        }
        tally(run);
    }
    total > 0 && thin * 2 > total
}

/// Imports an SVG string as a B1 icon. Errors carry the sanitizer's pt-BR message.
pub fn import_svg_icon(svg: &str, options: SvgImportOptions) -> Result<ImportedSvgIcon> {
    if svg.len() <= label_core::MAX_SVG_SIZE_BYTES && nesting_depth(svg) > MAX_DEPTH {
        return Err(reject("SVG com aninhamento excessivo de elementos."));
    }
    let check = sanitize_svg_icon(svg);
    if !check.valid {
        return Err(LabelError::InvalidSvg(
            check.error.unwrap_or_else(|| "SVG inválido.".into()),
        ));
    }
    harden(&check.sanitized_svg)?;
    if options.thickening > 2 {
        return Err(LabelError::Image(
            "O engrossamento precisa ser 0, 1 ou 2 pontos.".into(),
        ));
    }

    // Default Options: empty font database, no resources_dir -> nothing is read from disk or network.
    let tree = usvg::Tree::from_str(&check.sanitized_svg, &usvg::Options::default())
        .map_err(|e| LabelError::InvalidSvg(e.to_string()))?;
    let size = tree.size();
    let (sw, sh) = (size.width(), size.height());
    if !(sw.is_finite() && sh.is_finite() && sw > 0.0 && sh > 0.0) {
        return Err(reject("SVG com dimensões inválidas ou nulas."));
    }

    // Fit in the safe box keeping the proportion (scales up too: vectors stay sharp).
    let scale = (BOX_W as f32 / sw).min(BOX_H as f32 / sh);
    let dw = ((sw * scale).round() as u32).clamp(1, BOX_W);
    let dh = ((sh * scale).round() as u32).clamp(1, BOX_H);
    let mut pixmap = tiny_skia::Pixmap::new(dw, dh)
        .ok_or_else(|| reject("Tamanho de rasterização inválido."))?;
    resvg::render(
        &tree,
        tiny_skia::Transform::from_scale(dw as f32 / sw, dh as f32 / sh),
        &mut pixmap.as_mut(),
    );

    let rgba: Vec<u8> = pixmap
        .pixels()
        .iter()
        .flat_map(|p| {
            let c = p.demultiply();
            [c.red(), c.green(), c.blue(), c.alpha()]
        })
        .collect();
    let processed = process_icon_for_b1(
        &rgba,
        dw,
        dh,
        &IconB1ProcessingOptions {
            crop: NormalizedIconCrop::default(),
            object_width: dw,
            object_height: dh,
            threshold: options.threshold,
            thickening: options.thickening,
        },
    )?;

    let x0 = BOX_X + (BOX_W - dw) / 2;
    let y0 = BOX_Y + (BOX_H - dh) / 2;
    let mut data = vec![255u8; (WINDOW_W * WINDOW_H) as usize];
    for y in 0..dh as usize {
        let src = &processed.bitmap.data[y * dw as usize..(y + 1) * dw as usize];
        let at = (y0 as usize + y) * WINDOW_W as usize + x0 as usize;
        data[at..at + dw as usize].copy_from_slice(src);
    }
    let bitmap = Bitmap1Bit::from_raw(data, WINDOW_W, WINDOW_H)?;

    let d = &processed.diagnostics;
    let mut warnings = Vec::new();
    if !d.has_ink {
        warnings.push("O ícone ficou sem nenhuma área preta após o limiar.".to_string());
    } else {
        if d.closed_voids > 0 {
            warnings.push(format!(
                "{} vazio(s) interno(s) fechado(s) pelo engrossamento.",
                d.closed_voids
            ));
        }
        if runs_warning(&bitmap, dw as usize, dh as usize, x0 as usize, y0 as usize) {
            warnings.push(
                "Traços finos (menos de 3 pontos): prefira 3 a 4 pontos para imprimir bem."
                    .to_string(),
            );
        }
    }

    Ok(ImportedSvgIcon {
        sanitized_svg: check.sanitized_svg,
        source_width: check.width,
        source_height: check.height,
        bitmap,
        icon_width: dw,
        icon_height: dh,
        warnings,
    })
}
