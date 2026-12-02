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

const STOP_INDEX: usize = 106;
const MODULO: usize = 103;

fn is_valid_code128_ascii(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b <= 127)
}

// --- Port of JsBarcode `barcodes/CODE128/auto.js` (ASCII input only). Switch symbols are bytes >= 200. ---
const SW_C: u8 = 204; // 99 + 105
const SW_B: u8 = 205; // 100 + 105
const SW_A: u8 = 206; // 101 + 105
const SHIFT_SYM: u8 = 203; // 98 + 105

fn in_a(b: u8) -> bool {
    b <= 0x5F
}

fn in_b(b: u8) -> bool {
    (0x20..=0x7F).contains(&b)
}

fn prefix_len(s: &[u8], f: impl Fn(u8) -> bool) -> usize {
    s.iter().take_while(|&&b| f(b)).count()
}

/// `^(Ï*[0-9]{2}Ï*)*` for input without FNC1: the longest prefix made of whole digit pairs.
fn match_set_c(s: &[u8]) -> usize {
    prefix_len(s, |b| b.is_ascii_digit()) / 2 * 2
}

fn auto_from_c(s: &[u8], out: &mut Vec<u8>) {
    let c = match_set_c(s);
    out.extend_from_slice(&s[..c]);
    if c == s.len() {
        return;
    }
    let rest = &s[c..];
    let is_a = prefix_len(rest, in_a) >= prefix_len(rest, in_b);
    out.push(if is_a { SW_A } else { SW_B });
    auto_from_ab(rest, is_a, out);
}

fn auto_from_ab(s: &[u8], is_a: bool, out: &mut Vec<u8>) {
    let in_range = |b: u8| if is_a { in_a(b) } else { in_b(b) };
    // `^(RANGE+?)(([0-9]{2}){2,})([^0-9]|$)`: lazy prefix, then an even run of >= 4 digits that ends the digit run.
    let mut p = 1;
    while p <= s.len() && in_range(s[p - 1]) {
        let digits = prefix_len(&s[p..], |b| b.is_ascii_digit());
        if digits >= 4 && digits % 2 == 0 {
            out.extend_from_slice(&s[..p]);
            out.push(SW_C);
            auto_from_c(&s[p..], out);
            return;
        }
        p += 1;
    }
    let chars = prefix_len(s, in_range);
    out.extend_from_slice(&s[..chars]);
    if chars == s.len() {
        return;
    }
    out.push(if is_a { SW_B } else { SW_A });
    auto_from_ab(&s[chars..], !is_a, out);
}

fn auto_select_modes(s: &[u8]) -> Vec<u8> {
    let mut out: Vec<u8> = Vec::with_capacity(s.len() + 8);
    if match_set_c(s) >= 2 {
        out.push(210);
        auto_from_c(s, &mut out);
    } else {
        let is_a = prefix_len(s, in_a) > prefix_len(s, in_b);
        out.push(if is_a { 208 } else { 209 });
        auto_from_ab(s, is_a, &mut out);
    }
    // First occurrence of [SW_B|SW_A] <any> [SW_B|SW_A] becomes SHIFT <any>.
    let is_sw = |b: u8| b == SW_B || b == SW_A;
    if let Some(i) = (0..out.len().saturating_sub(2)).find(|&i| is_sw(out[i]) && is_sw(out[i + 2])) {
        let ch = out[i + 1];
        out.splice(i..i + 3, [SHIFT_SYM, ch]);
    }
    out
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
    // Port of JsBarcode `CODE128.encode` / `CODE128.next` on the string produced by `auto_select_modes`.
    let mut bytes: std::collections::VecDeque<u8> = auto_select_modes(content.as_bytes()).into();
    let start_index = bytes.pop_front().map(|b| b as usize - 105).unwrap_or(104);
    let mut set = match start_index {
        103 => 0u8, // A
        105 => 2,   // C
        _ => 1,     // B
    };
    let mut indices: Vec<usize> = Vec::with_capacity(bytes.len() + 3);
    let mut checksum = 0usize;
    let mut pos = 1usize;
    while let Some(b) = bytes.pop_front() {
        let index = if b >= 200 {
            let idx = b as usize - 105;
            match idx {
                99 => set = 2,
                100 => set = 1,
                101 => set = 0,
                98 if set != 2 => {
                    if let Some(next) = bytes.front_mut() {
                        *next = if set == 0 {
                            if *next > 95 { *next - 96 } else { *next }
                        } else if *next < 32 {
                            *next + 96
                        } else {
                            *next
                        };
                    }
                }
                _ => {}
            }
            idx
        } else {
            match set {
                0 => if b < 32 { b as usize + 64 } else { b as usize - 32 },
                1 => b as usize - 32,
                _ => {
                    let lo = bytes.pop_front().unwrap_or(b'0');
                    (b - 48) as usize * 10 + (lo - 48) as usize
                }
            }
        };
        checksum += index * pos;
        pos += 1;
        indices.push(index);
    }
    let check = (checksum + start_index) % MODULO;
    let mut bits = String::with_capacity((indices.len() + 3) * 11 + 2);
    bits.push_str(CODE128_BARS[start_index]);
    for i in indices {
        bits.push_str(CODE128_BARS[i]);
    }
    bits.push_str(CODE128_BARS[check]);
    bits.push_str(CODE128_BARS[STOP_INDEX]);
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
