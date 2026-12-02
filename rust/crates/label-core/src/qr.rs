use crate::error::{LabelError, Result};
use qrcode::bits::Bits;
use qrcode::canvas::{Canvas, MaskPattern};
use qrcode::ec::construct_codewords;
use qrcode::optimize::Segment;
use qrcode::types::Mode;
use qrcode::{Color, EcLevel, Version};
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

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Kind {
    Numeric,
    Alnum,
    Byte,
}

fn kind_of(c: char) -> Kind {
    match c {
        '0'..='9' => Kind::Numeric,
        'A'..='Z' | ' ' | '$' | '%' | '*' | '+' | '-' | '.' | '/' | ':' => Kind::Alnum,
        _ => Kind::Byte,
    }
}

fn qr_mode(k: Kind) -> Mode {
    match k {
        Kind::Numeric => Mode::Numeric,
        Kind::Alnum => Mode::Alphanumeric,
        Kind::Byte => Mode::Byte,
    }
}

fn char_count_bits(k: Kind, version: usize) -> usize {
    let idx = if version <= 9 { 0 } else if version <= 26 { 1 } else { 2 };
    match k {
        Kind::Numeric => [10, 12, 14][idx],
        Kind::Alnum => [9, 11, 13][idx],
        Kind::Byte => [8, 16, 16][idx],
    }
}

/// Raw runs as node-qrcode splits them: digit runs, `[A-Z $%*+-./:]` runs and everything else (bytes).
fn raw_runs(content: &str) -> Vec<(Kind, usize, usize)> {
    let mut runs: Vec<(Kind, usize, usize)> = Vec::new();
    for (i, c) in content.char_indices() {
        let k = kind_of(c);
        let end = i + c.len_utf8();
        match runs.last_mut() {
            Some(last) if last.0 == k => last.2 = end,
            _ => runs.push((k, i, end)),
        }
    }
    runs
}

/// Port of node-qrcode's segment optimizer (`lib/core/segments.js`: `buildNodes`, `buildGraph`) and of
/// dijkstrajs, including its tie-breaking, so the chosen segmentation (and therefore the matrix) is the same.
fn optimize_runs(runs: &[(Kind, usize, usize)], version: usize) -> Vec<Segment> {
    struct Node {
        kind: Kind,
        begin: usize,
        end: usize,
        length: usize,
        last: usize,
    }
    let bits_len = |len: usize, k: Kind| -> i64 {
        match k {
            Kind::Numeric => (len / 3 * 10 + if len % 3 != 0 { (len % 3) * 3 + 1 } else { 0 }) as i64,
            Kind::Alnum => (len / 2 * 11 + (len % 2) * 6) as i64,
            Kind::Byte => (len * 8) as i64,
        }
    };
    // buildNodes: each raw run may be encoded in its own mode or any wider one.
    let mut flat: Vec<Node> = vec![Node { kind: Kind::Byte, begin: 0, end: 0, length: 0, last: 0 }]; // id 0 = start
    let mut groups: Vec<Vec<usize>> = Vec::new();
    for &(k, begin, end) in runs {
        let len = end - begin;
        let kinds: &[Kind] = match k {
            Kind::Numeric => &[Kind::Numeric, Kind::Alnum, Kind::Byte],
            Kind::Alnum => &[Kind::Alnum, Kind::Byte],
            Kind::Byte => &[Kind::Byte],
        };
        let mut ids = Vec::new();
        for &nk in kinds {
            ids.push(flat.len());
            flat.push(Node { kind: nk, begin, end, length: len, last: 0 });
        }
        groups.push(ids);
    }
    let end_id = flat.len();
    let mut adj: Vec<Vec<(usize, i64)>> = vec![Vec::new(); end_id + 1];
    // buildGraph
    let mut prev_ids: Vec<usize> = vec![0];
    for ids in &groups {
        for &id in ids {
            for &prev in &prev_ids {
                let (nk, nl) = (flat[id].kind, flat[id].length);
                if prev != 0 && flat[prev].kind == nk {
                    let last = flat[prev].last;
                    let w = bits_len(last + nl, nk) - bits_len(last, nk);
                    flat[prev].last += nl;
                    adj[prev].push((id, w));
                } else {
                    if prev != 0 {
                        flat[prev].last = nl;
                    }
                    adj[prev].push((id, bits_len(nl, nk) + 4 + char_count_bits(nk, version) as i64));
                }
            }
        }
        prev_ids = ids.clone();
    }
    for &prev in &prev_ids {
        adj[prev].push((end_id, 0));
    }
    // dijkstrajs: priority queue re-sorted (stable) after every push, pop = shift.
    let mut costs: Vec<Option<i64>> = vec![None; end_id + 1];
    let mut pred: Vec<Option<usize>> = vec![None; end_id + 1];
    costs[0] = Some(0);
    let mut open: Vec<(usize, i64)> = vec![(0, 0)];
    while !open.is_empty() {
        let (u, cu) = open.remove(0);
        for &(v, w) in &adj[u] {
            let nc = cu + w;
            if costs[v].map_or(true, |c| c > nc) {
                costs[v] = Some(nc);
                open.push((v, nc));
                open.sort_by_key(|e| e.1);
                pred[v] = Some(u);
            }
        }
    }
    let mut path = Vec::new();
    let mut cur = end_id;
    while let Some(p) = pred[cur] {
        path.push(p);
        cur = p;
    }
    path.reverse(); // start .. last node (end excluded)
    let mut out: Vec<Segment> = Vec::new();
    for id in path.into_iter().filter(|&i| i != 0) {
        let n = &flat[id];
        let mode = qr_mode(n.kind);
        match out.last_mut() {
            Some(last) if last.mode == mode => last.end = n.end,
            _ => out.push(Segment { mode, begin: n.begin, end: n.end }),
        }
    }
    out
}

fn fits(version: usize, ec: EcLevel, content: &str, segs: &[Segment]) -> bool {
    let mut bits = Bits::new(Version::Normal(version as i16));
    bits.push_segments(content.as_bytes(), segs.iter().copied()).is_ok() && bits.push_terminator(ec).is_ok()
}

/// node-qrcode flow: estimate the version from the raw runs, segment for that version, then take the
/// smallest version that holds the optimized segments.
fn node_segments(content: &str, ec: EcLevel) -> Result<(Version, Vec<Segment>)> {
    let runs = raw_runs(content);
    let raw: Vec<Segment> =
        runs.iter().map(|r| Segment { mode: qr_mode(r.0), begin: r.1, end: r.2 }).collect();
    let estimated = (1..=40usize)
        .find(|&v| fits(v, ec, content, &raw))
        .ok_or_else(|| LabelError::QrCode("Conteúdo grande demais para um QR code.".into()))?;
    let segs = optimize_runs(&runs, estimated);
    let version = (1..=40usize)
        .find(|&v| fits(v, ec, content, &segs))
        .ok_or_else(|| LabelError::QrCode("Conteúdo grande demais para um QR code.".into()))?;
    Ok((Version::Normal(version as i16), segs))
}

/// Penalty score as computed by node-qrcode (`lib/core/mask-pattern.js`, N1 = N2 = 3, N3 = 40, N4 = 10).
fn node_penalty(m: &[bool], size: usize) -> u32 {
    let at = |r: usize, c: usize| m[r * size + c];
    let mut n1 = 0u32;
    for row in 0..size {
        let (mut same_col, mut same_row) = (0u32, 0u32);
        let (mut last_col, mut last_row): (Option<bool>, Option<bool>) = (None, None);
        for col in 0..size {
            let a = at(row, col);
            if Some(a) == last_col {
                same_col += 1;
            } else {
                if same_col >= 5 {
                    n1 += 3 + (same_col - 5);
                }
                last_col = Some(a);
                same_col = 1;
            }
            let b = at(col, row);
            if Some(b) == last_row {
                same_row += 1;
            } else {
                if same_row >= 5 {
                    n1 += 3 + (same_row - 5);
                }
                last_row = Some(b);
                same_row = 1;
            }
        }
        if same_col >= 5 {
            n1 += 3 + (same_col - 5);
        }
        if same_row >= 5 {
            n1 += 3 + (same_row - 5);
        }
    }
    let mut n2 = 0u32;
    for row in 0..size.saturating_sub(1) {
        for col in 0..size.saturating_sub(1) {
            let s = at(row, col) as u8 + at(row, col + 1) as u8 + at(row + 1, col) as u8 + at(row + 1, col + 1) as u8;
            if s == 0 || s == 4 {
                n2 += 1;
            }
        }
    }
    let mut n3 = 0u32;
    for row in 0..size {
        let (mut bits_col, mut bits_row) = (0u32, 0u32);
        for col in 0..size {
            bits_col = ((bits_col << 1) & 0x7FF) | at(row, col) as u32;
            if col >= 10 && (bits_col == 0x5D0 || bits_col == 0x05D) {
                n3 += 1;
            }
            bits_row = ((bits_row << 1) & 0x7FF) | at(col, row) as u32;
            if col >= 10 && (bits_row == 0x5D0 || bits_row == 0x05D) {
                n3 += 1;
            }
        }
    }
    let dark = m.iter().filter(|&&d| d).count() as f64;
    let k = ((dark * 100.0 / m.len() as f64) / 5.0).ceil() as i64 - 10;
    n2 * 3 + n3 * 40 + k.unsigned_abs() as u32 * 10 + n1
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
    let ec: EcLevel = ec_level.into();
    let (version, segments) = node_segments(content, ec)?;
    let mut bits = Bits::new(version);
    bits.push_segments(content.as_bytes(), segments.into_iter())
        .map_err(|e| LabelError::QrCode(e.to_string()))?;
    bits.push_terminator(ec).map_err(|e| LabelError::QrCode(e.to_string()))?;
    let (data, ecc) = construct_codewords(&bits.into_bytes(), version, ec)
        .map_err(|e| LabelError::QrCode(e.to_string()))?;
    let mut base = Canvas::new(version, ec);
    base.draw_all_functional_patterns();
    base.draw_data(&data, &ecc);
    let side = version.width() as usize;
    let mut best: Option<(u32, Vec<bool>)> = None;
    for pattern in [
        MaskPattern::Checkerboard,
        MaskPattern::HorizontalLines,
        MaskPattern::VerticalLines,
        MaskPattern::DiagonalLines,
        MaskPattern::LargeCheckerboard,
        MaskPattern::Fields,
        MaskPattern::Diamonds,
        MaskPattern::Meadow,
    ] {
        let mut c = base.clone();
        c.apply_mask(pattern);
        let flat: Vec<bool> = c.into_colors().into_iter().map(|m| m == Color::Dark).collect();
        let score = node_penalty(&flat, side);
        // node-qrcode keeps the first pattern with the strictly lowest penalty.
        if best.as_ref().map_or(true, |(b, _)| score < *b) {
            best = Some((score, flat));
        }
    }
    let flat = best.map(|(_, f)| f).unwrap_or_default();
    let mut rows = Vec::with_capacity(side);
    for y in 0..side {
        rows.push(flat[y * side..(y + 1) * side].to_vec());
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

    // node-qrcode canvas renderer: fractional scale = width / (modules + 2 * margin); symbol size is
    // floor(total * scale); each pixel maps to module floor((px - margin * scale) / scale).
    let scale = img_side as f64 / total_modules as f64;
    let symbol = ((total_modules as f64) * scale).floor() as u32;
    let scaled_margin = margin as f64 * scale;
    let side_px = symbol.max(1);
    crate::limits::validate_raster_dims(side_px, side_px)?;
    let mut rgba = vec![255u8; (side_px as usize) * (side_px as usize) * 4];
    for py in 0..side_px {
        let fy = py as f64;
        if fy < scaled_margin || fy >= side_px as f64 - scaled_margin {
            continue;
        }
        let my = ((fy - scaled_margin) / scale).floor() as usize;
        let Some(row) = modules.get(my) else { continue };
        for px in 0..side_px {
            let fx = px as f64;
            if fx < scaled_margin || fx >= side_px as f64 - scaled_margin {
                continue;
            }
            let mx = ((fx - scaled_margin) / scale).floor() as usize;
            if row.get(mx).copied().unwrap_or(false) {
                let off = ((py as usize) * (side_px as usize) + (px as usize)) * 4;
                rgba[off] = 0;
                rgba[off + 1] = 0;
                rgba[off + 2] = 0;
                rgba[off + 3] = 255;
            }
        }
    }

    Ok((rgba, side_px, side_px))
}
