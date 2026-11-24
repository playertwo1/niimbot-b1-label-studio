use r0_parity::{compare_bitmaps, load_1bit_png, save_diff_png};
use std::path::PathBuf;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 3 {
        eprintln!("Usage: r0-parity <golden.png> <candidate.png> [diff-out.png]");
        std::process::exit(2);
    }
    let golden_path = PathBuf::from(&args[1]);
    let cand_path = PathBuf::from(&args[2]);
    let (g, gw, gh) = load_1bit_png(&golden_path).expect("load golden");
    let (c, cw, ch) = load_1bit_png(&cand_path).expect("load candidate");
    if (gw, gh) != (cw, ch) {
        eprintln!("Dimension mismatch: golden={}x{}, candidate={}x{}", gw, gh, cw, ch);
        std::process::exit(1);
    }
    let metrics = compare_bitmaps(&g, &c, gw, gh);
    if let Some(diff_out) = args.get(3) {
        save_diff_png(&PathBuf::from(diff_out), &g, &c, gw, gh).expect("save diff");
    }
    println!("{}", serde_json::to_string_pretty(&metrics).unwrap());
}
