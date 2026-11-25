use std::path::Path;

use label_printer::{Direction, Paper, PrintJob, Settings};
use serde::Deserialize;

#[derive(Deserialize)]
struct Document {
    source_lib: String,
    cases: Vec<Case>,
}

#[derive(Deserialize)]
struct Case {
    id: String,
    png_file: Option<String>,
    #[serde(default)]
    cropped_center: bool,
    width: u16,
    height: u16,
    print_direction: String,
    density: u8,
    label_type: u8,
    quantity: u16,
    pattern: Option<String>,
    packets_hex: Vec<String>,
}

#[test]
fn original_r0_packets_are_identical() {
    check(include_str!(
        "../../../../rust-spike/golden/b1_packets_golden.json"
    ));
}

#[test]
fn additional_oracle_packets_are_identical() {
    check(include_str!("b1-extra.json"));
}

fn check(json: &str) {
    let document: Document = serde_json::from_str(json).unwrap();
    assert!(document
        .source_lib
        .starts_with("@mmote/niimbluelib@0.0.1-alpha.39"));
    assert_eq!(document.cases.len(), 6);
    for case in document.cases {
        let settings = Settings {
            width: case.width,
            height: case.height,
            direction: match case.print_direction.as_str() {
                "left" => Direction::Left,
                "top" => Direction::Top,
                other => panic!("unknown direction {other}"),
            },
            density: case.density,
            paper: match case.label_type {
                1 => Paper::WithGaps,
                2 => Paper::BlackMark,
                5 => Paper::Transparent,
                other => panic!("unknown paper {other}"),
            },
            copies: case.quantity,
        };
        let (w, h) = (usize::from(case.width), usize::from(case.height));
        let bitmap = if let Some(png) = case.png_file {
            let path = Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../../rust-spike/golden")
                .join(png);
            let image = image::open(path).unwrap().to_luma8();
            let (sw, sh) = (image.width() as usize, image.height() as usize);
            if !case.cropped_center {
                assert_eq!((w, h), (sw, sh));
            }
            let (x, y) = ((sw - w) / 2, (sh - h) / 2);
            image
                .as_raw()
                .chunks_exact(sw)
                .skip(y)
                .take(h)
                .flat_map(|row| row[x..x + w].iter().map(|&v| if v < 128 { 0 } else { 255 }))
                .collect()
        } else {
            (0..w * h)
                .map(|i| {
                    let n = (i / w) * 7 + (i % w) * 11;
                    let black = match case.pattern.as_deref() {
                        Some("white") => false,
                        Some("black") => true,
                        Some("sparse") => n % 97 == 0,
                        Some("dense") => n % 17 < 9,
                        _ => panic!("invalid source pattern"),
                    };
                    if black {
                        0
                    } else {
                        255
                    }
                })
                .collect()
        };
        let job = PrintJob::prepare(bitmap, settings).unwrap();
        assert_eq!(job.packets().len(), case.packets_hex.len(), "{}", case.id);
        for (index, (actual, expected)) in job.packets().zip(case.packets_hex).enumerate() {
            assert_eq!(hex::encode(actual), expected, "{} packet {index}", case.id);
        }
    }
}
