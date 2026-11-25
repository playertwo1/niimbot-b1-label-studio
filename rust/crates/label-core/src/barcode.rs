use crate::error::{LabelError, Result};

/// Official Code 128 bar patterns (107 entries: values 0..=105 are 11 modules, 106 STOP is 13 modules).
#[rustfmt::skip]
const CODE128_BARS: [&str; 107] = [
    "11011001100", "11001101100", "11001100110", "10010011000", "10010001100",
    "10001001100", "10011001000", "10011000100", "10001100100", "11001001000",
    "11001000100", "11000100100", "10110011100", "10011011100", "10011001110",
    "10111001100", "10011101100", "10011100110", "11001110010", "11001011100",
    "11001001110", "11011100100", "11001110100", "11101101110", "11101001100",
    "11100101100", "11100100110", "11101100100", "11100110100", "11100110010",
    "11011011000", "11011000110", "11000110110", "10100011000", "10001011000",
    "10001000110", "10110001000", "10001101000", "10001100010", "11010001000",
    "11000101000", "11000100010", "10110111000", "10110001110", "10001101110",
    "10111011000", "10111000110", "10001110110", "11101110110", "11010001110",
    "11000101110", "11011101000", "11011100010", "11011101110", "11101011000",
    "11101000110", "11100010110", "11101101000", "11101100010", "11100011010",
    "11101111010", "11001000010", "11110001010", "10100110000", "10100001100",
    "10010110000", "10010000110", "10000101100", "10000100110", "10110010000",
    "10110000100", "10011010000", "10011000010", "10000110100", "10000110010",
    "11000010010", "11001010000", "11110111010", "11000010100", "10001111010",
    "10100111100", "10010111100", "10010011110", "10111100100", "10011110100",
    "10011110010", "11110100100", "11110010100", "11110010010", "11011011110",
    "11011110110", "11110110110", "10101111000", "10100011110", "10001011110",
    "10111101000", "10111100010", "11110101000", "11110100010", "10111011110",
    "10111101110", "11101011110", "11110101110", "11010000100", "11010010000",
    "11010011100", "1100011101011",
];

const SET_BY_CODE: [usize; 3] = [103, 104, 105];
const SWAP_CODE_SHIFT: usize = 98;
const CODE_C: usize = 99;
const CODE_B: usize = 100;
const CODE_A: usize = 101;
const STOP_INDEX: usize = 106;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CodeSet {
    A,
    B,
    C,
}

fn is_valid_code128_ascii(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b <= 127)
}

fn starts_with_digits(bytes: &[u8], min_pairs: usize) -> usize {
    let mut digits = 0usize;
    while digits < bytes.len() && bytes[digits].is_ascii_digit() {
        digits += 1;
    }
    let pairs = digits / 2;
    if pairs >= min_pairs {
        pairs * 2
    } else {
        0
    }
}

fn should_choose_set_a(bytes: &[u8]) -> bool {
    // Same heuristic as JsBarcode CODE128_AUTO: use Set A if a control char (0..=31) appears before any lowercase/96..=127.
    for &b in bytes {
        if b < 32 {
            return true;
        }
        if b >= 96 {
            return false;
        }
    }
    false
}

/// Encodes `content` using `JsBarcode`'s exact `CODE128` auto-selection rules and returns
/// the sequence of `'0'`/`'1'` module bits.
pub fn encode_code128_auto(content: &str) -> Result<String> {
    if content.len() > crate::limits::MAX_BARCODE_CONTENT_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "Conteúdo de código de barras de {} bytes excede o limite máximo de {} bytes.",
            content.len(),
            crate::limits::MAX_BARCODE_CONTENT_BYTES
        )));
    }
    if !is_valid_code128_ascii(content) {
        return Err(LabelError::Barcode(format!(
            "Código de barras CODE128 requer texto ASCII não vazio (recebido: {:?}).",
            content
        )));
    }
    let bytes = content.as_bytes();
    let mut pos = 0usize;
    let mut values: Vec<usize> = Vec::with_capacity(bytes.len() + 4);

    let mut set = if starts_with_digits(bytes, 1) >= 2 && (bytes.len() == 2 || starts_with_digits(bytes, 2) >= 4) {
        CodeSet::C
    } else if should_choose_set_a(bytes) {
        CodeSet::A
    } else {
        CodeSet::B
    };

    // Note: in JsBarcode `auto.js`, `^[0-9]{2,}` at start picks CODE128C even for 2 digits + text or 4+ digits:
    // Let's match JsBarcode auto.js literally:
    // if (data.match(/^[\xC8-\xCF]*[0-9]{2,}/)) -> CODE128C
    if bytes.len() >= 2 && bytes[0].is_ascii_digit() && bytes[1].is_ascii_digit() {
        set = CodeSet::C;
    }

    let start_idx = match set {
        CodeSet::A => SET_BY_CODE[0],
        CodeSet::B => SET_BY_CODE[1],
        CodeSet::C => SET_BY_CODE[2],
    };
    values.push(start_idx);

    while pos < bytes.len() {
        match set {
            CodeSet::C => {
                if pos + 1 < bytes.len() && bytes[pos].is_ascii_digit() && bytes[pos + 1].is_ascii_digit() {
                    let v = ((bytes[pos] - b'0') * 10 + (bytes[pos + 1] - b'0')) as usize;
                    values.push(v);
                    pos += 2;
                } else if should_choose_set_a(&bytes[pos..]) {
                    values.push(CODE_A);
                    set = CodeSet::A;
                } else {
                    values.push(CODE_B);
                    set = CodeSet::B;
                }
            }
            CodeSet::A => {
                let digit_run = starts_with_digits(&bytes[pos..], 2);
                if digit_run >= 4 || (bytes.len() - pos == 2 && starts_with_digits(&bytes[pos..], 1) == 2) {
                    values.push(CODE_C);
                    set = CodeSet::C;
                    continue;
                }
                let b = bytes[pos];
                if b >= 96 {
                    // Needs Set B
                    if bytes[pos + 1..].iter().any(|&next| next < 32)
                        && bytes[pos + 1..]
                            .iter()
                            .position(|&next| next < 32)
                            .unwrap_or(usize::MAX)
                            < bytes[pos + 1..]
                                .iter()
                                .position(|&next| next >= 96)
                                .unwrap_or(usize::MAX)
                    {
                        values.push(SWAP_CODE_SHIFT);
                        values.push((b - 32) as usize);
                        pos += 1;
                    } else {
                        values.push(CODE_B);
                        set = CodeSet::B;
                    }
                } else {
                    let v = if b < 32 { b + 64 } else { b - 32 };
                    values.push(v as usize);
                    pos += 1;
                }
            }
            CodeSet::B => {
                let digit_run = starts_with_digits(&bytes[pos..], 2);
                if digit_run >= 4 || (bytes.len() - pos == 2 && starts_with_digits(&bytes[pos..], 1) == 2) {
                    values.push(CODE_C);
                    set = CodeSet::C;
                    continue;
                }
                let b = bytes[pos];
                if b < 32 {
                    // Needs Set A
                    if bytes[pos + 1..].iter().any(|&next| next >= 96)
                        && bytes[pos + 1..]
                            .iter()
                            .position(|&next| next >= 96)
                            .unwrap_or(usize::MAX)
                            < bytes[pos + 1..]
                                .iter()
                                .position(|&next| next < 32)
                                .unwrap_or(usize::MAX)
                    {
                        values.push(SWAP_CODE_SHIFT);
                        values.push((b + 64) as usize);
                        pos += 1;
                    } else {
                        values.push(CODE_A);
                        set = CodeSet::A;
                    }
                } else {
                    values.push((b - 32) as usize);
                    pos += 1;
                }
            }
        }
    }

    // Modulo-103 checksum
    let mut sum = values[0];
    for (i, &val) in values.iter().enumerate().skip(1) {
        sum += val * i;
    }
    let checksum = sum % 103;
    values.push(checksum);
    values.push(STOP_INDEX);

    let mut bits = String::with_capacity(values.len() * 11 + 2);
    for val in values {
        bits.push_str(CODE128_BARS[val]);
    }
    Ok(bits)
}

/// Renders a Code 128 barcode as crisp RGBA pixels with `width: 2`, `margin: 10`, matching `JsBarcode`.
pub fn render_code128_rgba(content: &str, bar_height: u32) -> Result<(Vec<u8>, u32, u32)> {
    let bits = encode_code128_auto(content)?;
    let module_w = 2u32;
    let margin = 10u32;
    let h_bars = bar_height.max(1);
    let svg_w = (bits.len() as u32)
        .saturating_mul(module_w)
        .saturating_add(margin * 2);
    let svg_h = h_bars.saturating_add(margin * 2);
    crate::limits::validate_raster_dims(svg_w, svg_h)?;

    let mut rgba = vec![255u8; (svg_w as usize) * (svg_h as usize) * 4];
    for (idx, byte) in bits.bytes().enumerate() {
        if byte == b'1' {
            let x0 = margin + (idx as u32) * module_w;
            for y in margin..(margin + h_bars) {
                for dx in 0..module_w {
                    let off = ((y as usize) * (svg_w as usize) + ((x0 + dx) as usize)) * 4;
                    rgba[off] = 0;
                    rgba[off + 1] = 0;
                    rgba[off + 2] = 0;
                    rgba[off + 3] = 255;
                }
            }
        }
    }

    Ok((rgba, svg_w, svg_h))
}

/// Renders an SVG string matching `JsBarcode` SVG renderer (`width: 2`, `margin: 10`, `displayValue: false`).
pub fn render_code128_svg(content: &str, bar_height: u32) -> Result<String> {
    let bits = encode_code128_auto(content)?;
    let module_w = 2u32;
    let margin = 10u32;
    let h_bars = bar_height.max(1);
    let svg_w = (bits.len() as u32) * module_w + margin * 2;
    let svg_h = h_bars + margin * 2;

    let mut rects = String::new();
    let bytes = bits.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'1' {
            let start = i;
            while i < bytes.len() && bytes[i] == b'1' {
                i += 1;
            }
            let x = start * (module_w as usize);
            let w = (i - start) * (module_w as usize);
            rects.push_str(&format!(
                r#"<rect x="{x}" y="0" width="{w}" height="{h_bars}"/>"#
            ));
        } else {
            i += 1;
        }
    }

    Ok(format!(
        r##"<svg width="{svg_w}px" height="{svg_h}px" x="0px" y="0px" viewBox="0 0 {svg_w} {svg_h}" xmlns="http://www.w3.org/2000/svg" version="1.1" shape-rendering="crispEdges"><rect x="0" y="0" width="{svg_w}" height="{svg_h}" style="fill:#ffffff;"/><g transform="translate({margin}, {margin})" style="fill:#000000;">{rects}</g></svg>"##
    ))
}
