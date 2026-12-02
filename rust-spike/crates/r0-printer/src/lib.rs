use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub const NIIMBOT_PACKET_HEAD: [u8; 2] = [0x55, 0x55];
pub const NIIMBOT_PACKET_TAIL: [u8; 2] = [0xaa, 0xaa];

/// BLE GATT Service UUID used by NIIMBOT printers (from `@mmote/niimbluelib`)
pub const NIIMBOT_BLE_SERVICE_UUID: &str = "e7810a71-73ae-499d-8c15-faa9aef0c3f2";
/// BLE GATT Characteristic UUID (notify + write)
pub const NIIMBOT_BLE_CHAR_UUID: &str = "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f";

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RequestCommandId {
    PrintStart = 1,
    PageStart = 3,
    SetPageSize = 19,
    PrintQuantity = 21,
    SetDensity = 33,
    SetLabelType = 35,
    PrintBitmapRowIndexed = 131,
    PrintEmptyRow = 132,
    PrintBitmapRow = 133,
    PrinterCheckLine = 134,
    PrintStatus = 163,
    Connect = 193,
    PageEnd = 227,
    PrintEnd = 243,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NiimbotPacket {
    pub command: u8,
    pub data: Vec<u8>,
}

impl NiimbotPacket {
    pub fn new(command: u8, data: Vec<u8>) -> Self {
        Self { command, data }
    }

    pub fn checksum(&self) -> u8 {
        let mut c = 0u8;
        c ^= self.command;
        c ^= self.data.len() as u8;
        for &b in &self.data {
            c ^= b;
        }
        c
    }

    /// Encode to `[0x55, 0x55, CMD, LEN, DATA..., CHECKSUM, 0xAA, 0xAA]`.
    /// For `Connect` (0xC1), prepends `0x03` exactly as `@mmote/niimbluelib` does.
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(self.data.len() + 8);
        if self.command == RequestCommandId::Connect as u8 {
            out.push(0x03);
        }
        out.extend_from_slice(&NIIMBOT_PACKET_HEAD);
        out.push(self.command);
        out.push(self.data.len() as u8);
        out.extend_from_slice(&self.data);
        out.push(self.checksum());
        out.extend_from_slice(&NIIMBOT_PACKET_TAIL);
        out
    }

    pub fn from_bytes(buf: &[u8]) -> Result<Self, String> {
        // Handle optional 0x03 Connect prefix if passed directly
        let slice = if buf.len() >= 8 && buf[0] == 0x03 && buf[1] == 0x55 && buf[2] == 0x55 {
            &buf[1..]
        } else {
            buf
        };
        let min_len = 7; // 2 head + 1 cmd + 1 len + 1 checksum + 2 tail
        if slice.len() < min_len {
            return Err(format!("Packet too small: {} < {min_len}", slice.len()));
        }
        if slice[0..2] != NIIMBOT_PACKET_HEAD {
            return Err(format!("Invalid head: {:02x?}", &slice[0..2]));
        }
        if slice[slice.len() - 2..] != NIIMBOT_PACKET_TAIL {
            return Err(format!("Invalid tail: {:02x?}", &slice[slice.len() - 2..]));
        }
        let cmd = slice[2];
        let data_len = slice[3] as usize;
        if slice.len() != min_len + data_len {
            return Err(format!(
                "Invalid length: got {}, expected {}",
                slice.len(),
                min_len + data_len
            ));
        }
        let data = slice[4..4 + data_len].to_vec();
        let checksum = slice[4 + data_len];
        let pkt = Self { command: cmd, data };
        if pkt.checksum() != checksum {
            return Err(format!(
                "Checksum mismatch: computed {:02x}, got {:02x}",
                pkt.checksum(),
                checksum
            ));
        }
        Ok(pkt)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RowKind {
    Void,
    Pixels { row_data: Vec<u8>, black_pixels_count: usize },
    Check,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EncodedRow {
    pub kind: RowKind,
    pub row_number: u16,
    pub repeat: u8,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EncodedImage {
    pub cols: u16,
    pub rows: u16,
    pub rows_data: Vec<EncodedRow>,
}

/// Counts black (set) bits in 3 chunks (`printhead_pixels / 8 / 3` bytes each) when `split` fits,
/// or `[0, lo, hi]` fallback otherwise — exact match to `Utils.countPixelsForBitmapPacket`.
pub fn count_pixels_for_bitmap_packet(buf: &[u8], printhead_pixels: usize) -> (usize, [u8; 3]) {
    let mut total = 0usize;
    let mut parts = [0u8; 3];
    let chunk_size = printhead_pixels / 8 / 3;
    let split = chunk_size > 0 && buf.len() <= chunk_size * 3;

    for (byte_n, &value) in buf.iter().enumerate() {
        let chunk_idx = if split { byte_n / chunk_size } else { 0 };
        for bit_n in 0..8 {
            if (value & (1 << bit_n)) != 0 {
                total += 1;
                if split && chunk_idx <= 2 {
                    parts[chunk_idx] = parts[chunk_idx].saturating_add(1);
                }
            }
        }
    }

    if split {
        (total, parts)
    } else {
        let [c, b] = (total as u16).to_be_bytes();
        (total, [0, b, c])
    }
}

pub fn index_pixels(data: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    for (byte_pos, &b) in data.iter().enumerate() {
        for bit_pos in 0..8 {
            if (b & (1 << (7 - bit_pos))) != 0 {
                let idx = (byte_pos * 8 + bit_pos) as u16;
                out.extend_from_slice(&idx.to_be_bytes());
            }
        }
    }
    out
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PrintDirection {
    Top,
    Left,
}

impl PrintDirection {
    pub fn from_str_name(s: &str) -> Result<Self, String> {
        match s.to_ascii_lowercase().as_str() {
            "top" => Ok(Self::Top),
            "left" => Ok(Self::Left),
            other => Err(format!("Unsupported print direction: {other}")),
        }
    }
}

pub fn crop_center_1bit(
    bitmap: &[u8],
    src_w: usize,
    src_h: usize,
    dst_w: usize,
    dst_h: usize,
) -> Vec<u8> {
    let ox = (src_w.saturating_sub(dst_w)) / 2;
    let oy = (src_h.saturating_sub(dst_h)) / 2;
    let mut out = vec![255u8; dst_w * dst_h];
    for y in 0..dst_h {
        for x in 0..dst_w {
            out[y * dst_w + x] = bitmap[(oy + y) * src_w + (ox + x)];
        }
    }
    out
}

pub fn encode_bitmap_1bit(
    bitmap: &[u8],
    width: usize,
    height: usize,
    direction: PrintDirection,
) -> Result<EncodedImage, String> {
    if bitmap.len() != width * height {
        return Err(format!(
            "Bitmap length mismatch: {} != {}x{}",
            bitmap.len(),
            width,
            height
        ));
    }

    let (cols, rows) = match direction {
        PrintDirection::Top => (width, height),
        PrintDirection::Left => (height, width),
    };
    if cols % 8 != 0 {
        return Err(format!("Column count ({cols}) must be multiple of 8"));
    }

    let mut rows_data: Vec<EncodedRow> = Vec::new();
    for row in 0..rows {
        let mut is_void = true;
        let mut black_pixels_count = 0usize;
        let mut row_data = vec![0u8; cols / 8];

        for col_oct in 0..(cols / 8) {
            let mut octet = 0u8;
            for col_bit in 0..8 {
                let x = col_oct * 8 + col_bit;
                let idx = match direction {
                    PrintDirection::Top => row * width + x,
                    PrintDirection::Left => (height - 1 - x) * width + row,
                };
                if bitmap[idx] != 255 {
                    octet |= 1 << (7 - col_bit);
                    is_void = false;
                    black_pixels_count += 1;
                }
            }
            row_data[col_oct] = octet;
        }

        let new_kind = if is_void {
            RowKind::Void
        } else {
            RowKind::Pixels {
                row_data,
                black_pixels_count,
            }
        };

        if rows_data.is_empty() {
            rows_data.push(EncodedRow {
                kind: new_kind,
                row_number: row as u16,
                repeat: 1,
            });
        } else {
            let last = rows_data.last_mut().unwrap();
            let same = match (&last.kind, &new_kind) {
                (RowKind::Void, RowKind::Void) => true,
                (
                    RowKind::Pixels { row_data: a, .. },
                    RowKind::Pixels { row_data: b, .. },
                ) => a == b,
                _ => false,
            };
            if same {
                last.repeat = last.repeat.saturating_add(1);
            } else {
                rows_data.push(EncodedRow {
                    kind: new_kind,
                    row_number: row as u16,
                    repeat: 1,
                });
            }
            if row % 200 == 199 {
                rows_data.push(EncodedRow {
                    kind: RowKind::Check,
                    row_number: row as u16,
                    repeat: 0,
                });
            }
        }
    }

    Ok(EncodedImage {
        cols: cols as u16,
        rows: rows as u16,
        rows_data,
    })
}

/// Encode a 1-bit (`0 = black`, `255 = white`) `width x height` bitmap for `printDirection = "top"`,
/// matching `ImageEncoder.encodeCanvas(..., "top")` in `@mmote/niimbluelib`.
pub fn encode_bitmap_1bit_top(
    bitmap: &[u8],
    width: usize,
    height: usize,
) -> Result<EncodedImage, String> {
    encode_bitmap_1bit(bitmap, width, height, PrintDirection::Top)
}

/// Encode a 1-bit bitmap for `printDirection = "left"` (90° clockwise rotation matching `ImageEncoder.encodeCanvas(..., "left")`).
pub fn encode_bitmap_1bit_left(
    bitmap: &[u8],
    width: usize,
    height: usize,
) -> Result<EncodedImage, String> {
    encode_bitmap_1bit(bitmap, width, height, PrintDirection::Left)
}

pub fn build_b1_print_packets(
    encoded: &EncodedImage,
    density: u8,
    label_type: u8,
    copies: u16,
    printhead_pixels: usize,
) -> Vec<NiimbotPacket> {
    let mut packets = Vec::new();
    packets.push(NiimbotPacket::new(
        RequestCommandId::Connect as u8,
        vec![0x01],
    ));
    packets.push(NiimbotPacket::new(
        RequestCommandId::SetDensity as u8,
        vec![density],
    ));
    packets.push(NiimbotPacket::new(
        RequestCommandId::SetLabelType as u8,
        vec![label_type],
    ));
    // PrintStart7b(totalPages=copies, pageColor=0) matching B1PrintTask
    let mut ps_data = Vec::with_capacity(7);
    ps_data.extend_from_slice(&copies.to_be_bytes());
    ps_data.extend_from_slice(&[0x00, 0x00, 0x00, 0x00, 0x00]);
    packets.push(NiimbotPacket::new(
        RequestCommandId::PrintStart as u8,
        ps_data,
    ));
    packets.push(NiimbotPacket::new(
        RequestCommandId::PageStart as u8,
        vec![0x01],
    ));

    // SetPageSize6b(rows, cols, copies)
    let mut sz_data = Vec::with_capacity(6);
    sz_data.extend_from_slice(&encoded.rows.to_be_bytes());
    sz_data.extend_from_slice(&encoded.cols.to_be_bytes());
    sz_data.extend_from_slice(&copies.to_be_bytes());
    packets.push(NiimbotPacket::new(
        RequestCommandId::SetPageSize as u8,
        sz_data,
    ));

    // writeImageData(..., { printheadPixels: 384 })
    for row in &encoded.rows_data {
        match &row.kind {
            RowKind::Void => {
                let mut d = Vec::with_capacity(3);
                d.extend_from_slice(&row.row_number.to_be_bytes());
                d.push(row.repeat);
                packets.push(NiimbotPacket::new(
                    RequestCommandId::PrintEmptyRow as u8,
                    d,
                ));
            }
            RowKind::Pixels {
                row_data,
                black_pixels_count,
            } => {
                let (_, parts) = count_pixels_for_bitmap_packet(row_data, printhead_pixels);
                if *black_pixels_count <= 6 {
                    let indexes = index_pixels(row_data);
                    let mut d = Vec::with_capacity(6 + indexes.len());
                    d.extend_from_slice(&row.row_number.to_be_bytes());
                    d.extend_from_slice(&parts);
                    d.push(row.repeat);
                    d.extend_from_slice(&indexes);
                    packets.push(NiimbotPacket::new(
                        RequestCommandId::PrintBitmapRowIndexed as u8,
                        d,
                    ));
                } else {
                    let mut d = Vec::with_capacity(6 + row_data.len());
                    d.extend_from_slice(&row.row_number.to_be_bytes());
                    d.extend_from_slice(&parts);
                    d.push(row.repeat);
                    d.extend_from_slice(row_data);
                    packets.push(NiimbotPacket::new(
                        RequestCommandId::PrintBitmapRow as u8,
                        d,
                    ));
                }
            }
            RowKind::Check => {
                // B1PrintTask calls writeImageData without enableCheckLine=true
            }
        }
    }

    packets.push(NiimbotPacket::new(
        RequestCommandId::PageEnd as u8,
        vec![0x01],
    ));
    packets.push(NiimbotPacket::new(
        RequestCommandId::PrintEnd as u8,
        vec![0x01],
    ));

    packets
}

pub fn stream_sha256_hex(packets: &[NiimbotPacket]) -> (usize, String) {
    let mut hasher = Sha256::new();
    let mut total = 0usize;
    for p in packets {
        let b = p.to_bytes();
        total += b.len();
        hasher.update(&b);
    }
    (total, hex::encode(hasher.finalize()))
}

#[derive(Deserialize, Serialize)]
pub struct PacketGoldenCase {
    pub id: String,
    pub png_file: String,
    #[serde(default)]
    pub cropped_center: bool,
    pub width: usize,
    pub height: usize,
    pub print_direction: String,
    pub printhead_pixels: usize,
    pub density: u8,
    pub label_type: u8,
    pub quantity: u16,
    pub rows: u16,
    pub cols: u16,
    pub rows_data_count: usize,
    pub packet_count: usize,
    pub total_wire_bytes: usize,
    pub wire_stream_sha256: String,
    pub packets_hex: Vec<String>,
}

#[derive(Deserialize, Serialize)]
pub struct PacketGoldenDoc {
    pub source_lib: String,
    pub cases: Vec<PacketGoldenCase>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use r0_parity::load_1bit_png;
    use std::path::PathBuf;

    #[test]
    fn packet_roundtrip_and_checksum() {
        let pkt = NiimbotPacket::new(RequestCommandId::SetDensity as u8, vec![3]);
        let bytes = pkt.to_bytes();
        assert_eq!(bytes, vec![0x55, 0x55, 0x21, 0x01, 0x03, 0x23, 0xaa, 0xaa]);
        let decoded = NiimbotPacket::from_bytes(&bytes).unwrap();
        assert_eq!(decoded, pkt);

        // Corrupt checksum
        let mut bad = bytes.clone();
        bad[5] ^= 0xff;
        assert!(NiimbotPacket::from_bytes(&bad).is_err());

        // Connect packet has 0x03 prefix and [0x01] payload
        let conn = NiimbotPacket::new(RequestCommandId::Connect as u8, vec![0x01]);
        let cbytes = conn.to_bytes();
        assert_eq!(cbytes, vec![0x03, 0x55, 0x55, 0xc1, 0x01, 0x01, 0xc1, 0xaa, 0xaa]);
        assert_eq!(NiimbotPacket::from_bytes(&cbytes).unwrap(), conn);
    }

    #[test]
    fn matches_niimbluelib_b1_packet_goldens_byte_for_byte() {
        let golden_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("..")
            .join("golden");
        let json_bytes = std::fs::read(golden_dir.join("b1_packets_golden.json"))
            .expect("read b1_packets_golden.json");
        let doc: PacketGoldenDoc = serde_json::from_slice(&json_bytes).unwrap();
        assert!(!doc.source_lib.contains("C:\\Users"));
        assert_eq!(doc.cases.len(), 6);

        for case in &doc.cases {
            let (raw_bm, raw_w, raw_h) = load_1bit_png(&golden_dir.join(&case.png_file)).unwrap();
            let bm = if case.cropped_center {
                crop_center_1bit(&raw_bm, raw_w as usize, raw_h as usize, case.width, case.height)
            } else {
                assert_eq!(raw_w as usize, case.width);
                assert_eq!(raw_h as usize, case.height);
                raw_bm
            };
            let dir = PrintDirection::from_str_name(&case.print_direction).unwrap();
            let encoded = encode_bitmap_1bit(&bm, case.width, case.height, dir).unwrap();
            assert_eq!(encoded.rows, case.rows, "rows mismatch for {}", case.id);
            assert_eq!(encoded.cols, case.cols, "cols mismatch for {}", case.id);
            assert_eq!(
                encoded.rows_data.len(),
                case.rows_data_count,
                "rows_data_count mismatch for {}",
                case.id
            );

            let packets = build_b1_print_packets(
                &encoded,
                case.density,
                case.label_type,
                case.quantity,
                case.printhead_pixels,
            );
            assert_eq!(
                packets.len(),
                case.packet_count,
                "packet_count mismatch for {}",
                case.id
            );
            for (i, (pkt, expected_hex)) in
                packets.iter().zip(case.packets_hex.iter()).enumerate()
            {
                let got_hex = hex::encode(pkt.to_bytes());
                assert_eq!(
                    &got_hex, expected_hex,
                    "packet #{i} byte mismatch for {}",
                    case.id
                );
            }
            let (total_bytes, sha) = stream_sha256_hex(&packets);
            assert_eq!(total_bytes, case.total_wire_bytes);
            assert_eq!(sha, case.wire_stream_sha256);
        }
    }
}
