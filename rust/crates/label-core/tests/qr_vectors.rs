//! Compares `generate_qr_modules` with 1040 matrices produced by the real node-qrcode
//! (`rust-spike/oracle-gen/generate-qr-vectors.mjs`). Equality here means the QR modules match the TS oracle.
use label_core::qr::{generate_qr_modules, QrEcLevel};
use serde::Deserialize;

#[derive(Deserialize)]
struct File {
    vectors: Vec<Vector>,
}
#[derive(Deserialize)]
struct Vector {
    text: String,
    ecl: String,
    version: usize,
    rows: Vec<String>,
}

#[test]
fn qr_modules_equal_node_qrcode_for_all_vectors() {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/qr_vectors.json");
    let f: File = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    assert!(f.vectors.len() >= 1000);
    let mut bad: Vec<String> = Vec::new();
    for v in &f.vectors {
        let ec = match v.ecl.as_str() {
            "L" => QrEcLevel::L,
            "M" => QrEcLevel::M,
            "Q" => QrEcLevel::Q,
            _ => QrEcLevel::H,
        };
        let got = generate_qr_modules(&v.text, ec).unwrap_or_default();
        let want: Vec<Vec<bool>> = v.rows.iter().map(|r| r.chars().map(|c| c == '#').collect()).collect();
        if got != want {
            bad.push(format!("{:?} ecl={} v{} (got side {})", v.text, v.ecl, v.version, got.len()));
        }
    }
    assert!(bad.is_empty(), "{} of {} vectors differ, first: {:?}", bad.len(), f.vectors.len(), &bad[..bad.len().min(8)]);
}
