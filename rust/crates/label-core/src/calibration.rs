use crate::error::{LabelError, Result};
use crate::geometry::{prepare_bitmap_for_b1, B1PrepareOptions, Bitmap1Bit};
use crate::model::LabelPrintDirection;

const WIDTH: usize = 400;
const HEIGHT: usize = 240;
const WIN_LEFT: isize = 8;
const WIN_RIGHT: isize = 391; // inclusive
const QR_MAX_SIZE: usize = 143;

fn glyph_rows(ch: char) -> Option<[&'static str; 7]> {
    Some(match ch {
        '0' => ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
        '1' => ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
        '2' => ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
        '3' => ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
        '4' => ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
        '5' => ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
        '6' => ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
        '7' => ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
        '8' => ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
        '9' => ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
        'B' => ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
        'M' => ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
        ' ' => ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
        _ => return None,
    })
}

fn fill_rect(bitmap: &mut [u8], x: isize, y: isize, w: isize, h: isize, value: u8) {
    let x0 = x.max(WIN_LEFT);
    let x1 = (x + w).min(WIN_RIGHT + 1);
    if x1 <= x0 {
        return;
    }
    let y0 = y.max(0);
    let y1 = (y + h).min(HEIGHT as isize);
    for py in y0..y1 {
        let row_start = (py as usize) * WIDTH;
        bitmap[row_start + (x0 as usize)..row_start + (x1 as usize)].fill(value);
    }
}

fn draw_text(bitmap: &mut [u8], text: &str, x: isize, y: isize, scale: isize) -> Result<()> {
    for (i, ch) in text.chars().enumerate() {
        let rows = glyph_rows(ch).ok_or_else(|| {
            LabelError::Calibration(format!("Unsupported calibration glyph: {ch:?}"))
        })?;
        for (gy, row) in rows.iter().enumerate() {
            for (gx, byte) in row.bytes().enumerate() {
                if byte == b'1' {
                    fill_rect(
                        bitmap,
                        x + ((i as isize) * 6 + (gx as isize)) * scale,
                        y + (gy as isize) * scale,
                        scale,
                        scale,
                        0,
                    );
                }
            }
        }
    }
    Ok(())
}

/// Generates the full `400x240` NIIMBOT B1 calibration bitmap matching `frontend/src/lib/b1-calibration.ts`.
pub fn render_b1_calibration_full(qr_modules: Option<&[Vec<bool>]>) -> Result<Bitmap1Bit> {
    let mut bitmap = vec![255u8; WIDTH * HEIGHT];
    let window_width = WIN_RIGHT - WIN_LEFT + 1;

    // Window frame
    fill_rect(&mut bitmap, WIN_LEFT, 0, 1, HEIGHT as isize, 0);
    fill_rect(&mut bitmap, WIN_RIGHT, 0, 1, HEIGHT as isize, 0);
    fill_rect(&mut bitmap, WIN_LEFT, 0, window_width, 1, 0);
    fill_rect(
        &mut bitmap,
        WIN_LEFT,
        (HEIGHT as isize) - 1,
        window_width,
        1,
        0,
    );

    // Millimeter ruler at 8 px/mm
    for k in 0..48 {
        fill_rect(
            &mut bitmap,
            WIN_LEFT + 8 * k,
            1,
            1,
            if k % 5 == 0 { 8 } else { 4 },
            0,
        );
    }

    // Centre cross on (199.5, 119.5), 40 px arms
    fill_rect(&mut bitmap, 199, 80, 2, 80, 0);
    fill_rect(&mut bitmap, 160, 119, 80, 2, 0);

    // Stroke samples: 1, 2, 3, and 4 px bars
    let mut y = 86isize;
    for thickness in [1isize, 2, 3, 4] {
        fill_rect(&mut bitmap, 20, y, 96, thickness, 0);
        y += thickness + 5;
    }

    // Negative sample: 1 px white cross inside 64x32 black box
    fill_rect(&mut bitmap, 20, 122, 64, 32, 0);
    fill_rect(&mut bitmap, 22, 137, 60, 1, 255);
    fill_rect(&mut bitmap, 51, 124, 1, 28, 255);

    // Letter sizes at scale 2, 3, 4
    draw_text(&mut bitmap, "B1 384", 16, 16, 2)?;
    draw_text(&mut bitmap, "384MM", 16, 36, 3)?;
    draw_text(&mut bitmap, "48", 296, 36, 4)?;

    if let Some(modules) = qr_modules {
        let mod_len = modules.len();
        let span = mod_len + 8;
        let scale = if span * 3 <= QR_MAX_SIZE { 3 } else { 2 };
        let size = span * scale;
        if size > QR_MAX_SIZE {
            return Err(LabelError::Calibration(
                "QR code does not fit the calibration corner".into(),
            ));
        }
        let x0 = 387isize - (size as isize);
        let y0 = 235isize - (size as isize);
        fill_rect(&mut bitmap, x0, y0, size as isize, size as isize, 255);
        for (my, row) in modules.iter().enumerate() {
            for (mx, &dark) in row.iter().enumerate() {
                if dark {
                    fill_rect(
                        &mut bitmap,
                        x0 + ((mx + 4) * scale) as isize,
                        y0 + ((my + 4) * scale) as isize,
                        scale as isize,
                        scale as isize,
                        0,
                    );
                }
            }
        }
    }

    Bitmap1Bit::from_raw(bitmap, WIDTH as u32, HEIGHT as u32)
}

/// Generates the NIIMBOT B1 calibration label already cropped to the `384x240` printhead window.
pub fn render_b1_calibration_384(qr_modules: Option<&[Vec<bool>]>) -> Result<Bitmap1Bit> {
    let full = render_b1_calibration_full(qr_modules)?;
    prepare_bitmap_for_b1(&full, LabelPrintDirection::Top, B1PrepareOptions::default())
}
