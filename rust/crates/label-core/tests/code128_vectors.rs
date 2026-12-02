//! Compares `encode_code128_auto` with 400 encodings produced by the real JsBarcode
//! (`rust-spike/oracle-gen/generate-code128-vectors.mjs`).
use label_core::barcode::encode_code128_auto;
use serde::Deserialize;

#[derive(Deserialize)]
struct File {
    vectors: Vec<Vector>,
}
#[derive(Deserialize)]
struct Vector {
    text: String,
    bits: String,
}

#[test]
fn code128_bits_equal_jsbarcode_for_all_vectors() {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/code128_vectors.json");
    let f: File = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    assert!(f.vectors.len() >= 300);
    let bad: Vec<&str> = f
        .vectors
        .iter()
        .filter(|v| encode_code128_auto(&v.text).map(|b| b != v.bits).unwrap_or(true))
        .map(|v| v.text.as_str())
        .collect();
    assert!(bad.is_empty(), "{} of {} differ, first: {:?}", bad.len(), f.vectors.len(), &bad[..bad.len().min(10)]);
}
