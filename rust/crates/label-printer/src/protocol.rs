// Derived from rust-spike/crates/r0-printer and MultiMote's MIT-licensed niimbluelib.
use crate::{Direction, Error, Settings, WireFrame};

pub(crate) const CONNECT: u8 = 0xc1;
pub(crate) const MODEL: u8 = 0x40;
pub(crate) const DEVICE_STATUS: u8 = 0xa5;
pub(crate) const DENSITY: u8 = 0x21;
pub(crate) const LABEL_TYPE: u8 = 0x23;
pub(crate) const PRINT_START: u8 = 0x01;
pub(crate) const PAGE_START: u8 = 0x03;
pub(crate) const PAGE_SIZE: u8 = 0x13;
pub(crate) const ROW_INDEXED: u8 = 0x83;
pub(crate) const ROW_EMPTY: u8 = 0x84;
pub(crate) const ROW_BITMAP: u8 = 0x85;
pub(crate) const PAGE_END: u8 = 0xe3;
pub(crate) const PRINT_END: u8 = 0xf3;
pub(crate) const PRINT_STATUS: u8 = 0xa3;

pub(crate) fn packet(command: u8, data: &[u8]) -> WireFrame {
    let length = u8::try_from(data.len()).expect("internal B1 packet exceeds one byte of length");
    let mut wire = Vec::with_capacity(data.len() + 8);
    if command == CONNECT {
        wire.push(0x03);
    }
    wire.extend([0x55, 0x55, command, length]);
    wire.extend_from_slice(data);
    wire.push(checksum(command, length, data));
    wire.extend([0xaa, 0xaa]);
    WireFrame(wire)
}

fn checksum(command: u8, length: u8, data: &[u8]) -> u8 {
    data.iter().fold(command ^ length, |acc, byte| acc ^ byte)
}

pub(crate) fn take_response(buffer: &mut Vec<u8>) -> Result<Option<(u8, Vec<u8>)>, Error> {
    if buffer.len() < 4 {
        return Ok(None);
    }
    if buffer[..2] != [0x55, 0x55] {
        return Err(Error::InvalidFrame);
    }
    let command = buffer[2];
    let length = buffer[3];
    let end = 4 + usize::from(length);
    if buffer.len() < end + 3 {
        return Ok(None);
    }
    let data = &buffer[4..end];
    if buffer[end] != checksum(command, length, data) || buffer[end + 1..end + 3] != [0xaa, 0xaa] {
        return Err(Error::InvalidFrame);
    }
    let result = (command, data.to_vec());
    buffer.drain(..end + 3);
    Ok(Some(result))
}

pub(crate) fn build(bitmap: &[u8], settings: Settings) -> Result<Vec<WireFrame>, Error> {
    let Settings {
        width,
        height,
        direction,
        density,
        paper,
        copies,
    } = settings;
    let (cols, rows) = match direction {
        Direction::Top => (width, height),
        Direction::Left => (height, width),
    };
    if cols == 0 || cols > 384 || cols % 8 != 0 || rows == 0 {
        return Err(Error::InvalidJob("dimensions after rotation"));
    }
    if !(1..=5).contains(&density) || !(1..=i16::MAX as u16).contains(&copies) {
        return Err(Error::InvalidJob("density or copy count"));
    }
    let (w, h) = (usize::from(width), usize::from(height));
    if bitmap.len() != w * h || !bitmap.iter().all(|&v| v == 0 || v == 255) {
        return Err(Error::InvalidJob("expected one byte (0 or 255) per pixel"));
    }

    let [copies_hi, copies_lo] = copies.to_be_bytes();
    let [rows_hi, rows_lo] = rows.to_be_bytes();
    let [cols_hi, cols_lo] = cols.to_be_bytes();
    let mut packets = vec![
        packet(CONNECT, &[1]),
        packet(DENSITY, &[density]),
        packet(LABEL_TYPE, &[paper as u8]),
        packet(PRINT_START, &[copies_hi, copies_lo, 0, 0, 0, 0, 0]),
        packet(PAGE_START, &[1]),
        packet(
            PAGE_SIZE,
            &[rows_hi, rows_lo, cols_hi, cols_lo, copies_hi, copies_lo],
        ),
    ];

    let mut previous = [0; 48];
    let mut first = 0;
    for row in 0..usize::from(rows) {
        let mut bits = [0; 48];
        for col in 0..usize::from(cols) {
            let pixel = match direction {
                Direction::Top => row * w + col,
                Direction::Left => (h - 1 - col) * w + row,
            };
            if bitmap[pixel] == 0 {
                bits[col / 8] |= 0x80 >> (col % 8);
            }
        }

        if row != first && (bits != previous || row % 200 == 0) {
            packets.push(row_packet(
                &previous[..usize::from(cols) / 8],
                first,
                row - first,
            ));
            first = row;
        }
        previous = bits;
    }
    packets.push(row_packet(
        &previous[..usize::from(cols) / 8],
        first,
        usize::from(rows) - first,
    ));
    packets.extend([packet(PAGE_END, &[1]), packet(PRINT_END, &[1])]);
    Ok(packets)
}

fn row_packet(bits: &[u8], row: usize, repeat: usize) -> WireFrame {
    let [hi, lo] = (row as u16).to_be_bytes();
    let mut counts = [0u8; 3];
    for (offset, byte) in bits.iter().enumerate() {
        counts[offset / 16] += byte.count_ones() as u8;
    }
    let total: u16 = counts.iter().map(|&count| u16::from(count)).sum();
    let repeat = repeat as u8; // The oracle splits runs at every 200th row.
    if total == 0 {
        return packet(ROW_EMPTY, &[hi, lo, repeat]);
    }

    let mut data = vec![hi, lo, counts[0], counts[1], counts[2], repeat];
    if total <= 6 {
        for (offset, byte) in bits.iter().enumerate() {
            for bit in 0..8 {
                if byte & (0x80 >> bit) != 0 {
                    data.extend(((offset * 8 + bit) as u16).to_be_bytes());
                }
            }
        }
        packet(ROW_INDEXED, &data)
    } else {
        data.extend_from_slice(bits);
        packet(ROW_BITMAP, &data)
    }
}
