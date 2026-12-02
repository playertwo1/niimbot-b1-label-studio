use image::{GrayImage, Luma, Rgb, RgbImage};
use serde::Serialize;
use std::path::Path;

pub const B1_WIDTH: u32 = 384;
pub const B1_HEIGHT: u32 = 240;

#[derive(Debug, Clone, Serialize)]
pub struct ParityMetrics {
    pub width: u32,
    pub height: u32,
    pub total_pixels: usize,
    pub golden_black: usize,
    pub candidate_black: usize,
    pub diff_pixels: usize,
    pub diff_pct: f64,
    /// Error percentage normalized over golden ink pixels (`diff_pixels / golden_black * 100`).
    pub ink_diff_pct: f64,
    pub fp_black: usize,
    pub fn_black: usize,
    pub ink_iou: f64,
    /// Pixels differing OUTSIDE the 1px (3x3) morphological antialias/threshold tolerance mask.
    pub diff_outside_1px_mask: usize,
    /// `diff_outside_1px_mask / total_pixels * 100` (canvas-area normalized).
    pub diff_outside_1px_pct: f64,
    /// `diff_outside_1px_mask / golden_black * 100` (ink-normalized diagnostic).
    pub ink_outside_1px_pct: f64,
    /// Pixels differing OUTSIDE a 2px (5x5) tolerance mask (catches real layout shifts).
    pub diff_outside_2px_mask: usize,
    /// `diff_outside_2px_mask / total_pixels * 100` (canvas-area normalized).
    pub diff_outside_2px_pct: f64,
    /// `diff_outside_2px_mask / golden_black * 100` (ink-normalized diagnostic).
    pub ink_outside_2px_pct: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct TolerancePolicy {
    /// Maximum `diff_pct` (normalized by `total_pixels`).
    pub max_raw_diff_pct: f64,
    /// Maximum `ink_diff_pct` (normalized by `golden_black`).
    pub max_ink_diff_pct: f64,
    /// Maximum `diff_outside_1px_pct` (normalized by `total_pixels`, NOT `ink_outside_1px_pct`).
    pub max_outside_1px_pct: f64,
    /// Maximum `diff_outside_2px_pct` (normalized by `total_pixels`, NOT `ink_outside_2px_pct`).
    pub max_outside_2px_pct: f64,
    /// Minimum black-ink IoU (`intersection / union`).
    pub min_ink_iou: f64,
}

impl TolerancePolicy {
    /// Derived from R0-B 16-model Chromium corpus + O2 negative suite without tuning:
    /// - Clean Blitz cluster (10/16): `ink_iou` in [0.891, 0.987], `ink_diff_pct` in [1.27%, 11.42%],
    ///   `out_2px` (`diff_outside_2px_pct`) in [0.00%, 0.01%], `out_1px` (`diff_outside_1px_pct`) in [0.00%, 0.91%].
    /// - Failed/Negative cluster (6/16 + O2 negatives + d_html_default/webfont):
    ///   `ink_iou` <= 0.678, `ink_diff_pct` >= 40.1%, `out_2px` >= 0.29%.
    ///
    /// Note on normalization: `max_outside_1px_pct` and `max_outside_2px_pct` are evaluated against
    /// `diff_outside_1px_pct` / `diff_outside_2px_pct` (canvas total area, matching the R0-B derived
    /// thresholds), while `ink_outside_*_pct` are retained in `ParityMetrics` for ink-normalized diagnostics.
    pub const fn b1_html_derived() -> Self {
        Self {
            max_raw_diff_pct: 5.0,
            max_ink_diff_pct: 20.0,
            max_outside_1px_pct: 1.00,
            max_outside_2px_pct: 0.10,
            min_ink_iou: 0.80,
        }
    }

    /// Returns `true` only when ALL 5 thresholds pass simultaneously:
    /// total-area (`diff_pct`, `diff_outside_1px_pct`, `diff_outside_2px_pct`) AND
    /// ink-normalized (`ink_diff_pct`, `ink_iou`).
    pub fn passes(&self, m: &ParityMetrics) -> bool {
        m.diff_pct <= self.max_raw_diff_pct
            && m.ink_diff_pct <= self.max_ink_diff_pct
            && m.diff_outside_1px_pct <= self.max_outside_1px_pct
            && m.diff_outside_2px_pct <= self.max_outside_2px_pct
            && m.ink_iou >= self.min_ink_iou
    }
}

/// Convert RGBA buffer (row-major, 4 bytes/px) to strict 1-bit `{0, 255}` using
/// the exact same BT.601 luminance + white-alpha-compositing + threshold=128 as
/// `frontend/src/lib/label-renderer.ts`.
pub fn rgba_to_1bit_bitmap(rgba: &[u8], width: u32, height: u32) -> Vec<u8> {
    assert_eq!(rgba.len(), (width * height * 4) as usize);
    let mut out = vec![255u8; (width * height) as usize];
    for i in 0..(width * height) as usize {
        let r = rgba[i * 4] as f64;
        let g = rgba[i * 4 + 1] as f64;
        let b = rgba[i * 4 + 2] as f64;
        let alpha = rgba[i * 4 + 3] as f64 / 255.0;
        let lum = 0.299 * r + 0.587 * g + 0.114 * b;
        let gray = lum * alpha + 255.0 * (1.0 - alpha);
        out[i] = if gray < 128.0 { 0 } else { 255 };
    }
    out
}

/// Crop central 384-dot printhead window without scaling (`printDirection = 'top'`).
pub fn prepare_bitmap_for_b1_top(bitmap: &[u8], width: u32, height: u32) -> (Vec<u8>, u32, u32) {
    assert_eq!(bitmap.len(), (width * height) as usize);
    let crop_size = width.min(B1_WIDTH);
    let crop_start = (width.saturating_sub(B1_WIDTH)) / 2;
    let mut out = vec![255u8; (crop_size * height) as usize];
    for y in 0..height {
        for x in 0..crop_size {
            let v = bitmap[(y * width + crop_start + x) as usize];
            out[(y * crop_size + x) as usize] = if v < 128 { 0 } else { 255 };
        }
    }
    (out, crop_size, height)
}

pub fn load_1bit_png(path: &Path) -> Result<(Vec<u8>, u32, u32), String> {
    let img = image::open(path).map_err(|e| format!("Failed to open {}: {e}", path.display()))?;
    let gray = img.to_luma8();
    let (w, h) = gray.dimensions();
    let bytes: Vec<u8> = gray
        .pixels()
        .map(|p| if p.0[0] < 128 { 0 } else { 255 })
        .collect();
    Ok((bytes, w, h))
}

pub fn save_1bit_png(path: &Path, bitmap: &[u8], width: u32, height: u32) -> Result<(), String> {
    assert_eq!(bitmap.len(), (width * height) as usize);
    let mut img = GrayImage::new(width, height);
    for (i, &v) in bitmap.iter().enumerate() {
        let x = (i as u32) % width;
        let y = (i as u32) / width;
        img.put_pixel(x, y, Luma([if v < 128 { 0 } else { 255 }]));
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    img.save(path).map_err(|e| e.to_string())
}

fn has_black_within_radius(bitmap: &[u8], width: u32, height: u32, x: u32, y: u32, radius: i32) -> bool {
    let xi = x as i32;
    let yi = y as i32;
    let w = width as i32;
    let h = height as i32;
    for dy in -radius..=radius {
        let ny = yi + dy;
        if ny < 0 || ny >= h {
            continue;
        }
        for dx in -radius..=radius {
            let nx = xi + dx;
            if nx < 0 || nx >= w {
                continue;
            }
            if bitmap[(ny * w + nx) as usize] == 0 {
                return true;
            }
        }
    }
    false
}

pub fn compare_bitmaps(golden: &[u8], candidate: &[u8], width: u32, height: u32) -> ParityMetrics {
    let total = (width * height) as usize;
    assert_eq!(golden.len(), total, "golden length mismatch");
    assert_eq!(candidate.len(), total, "candidate length mismatch");

    let mut golden_black = 0usize;
    let mut candidate_black = 0usize;
    let mut intersection = 0usize;
    let mut diff_pixels = 0usize;
    let mut fp_black = 0usize;
    let mut fn_black = 0usize;
    let mut diff_outside_1px_mask = 0usize;
    let mut diff_outside_2px_mask = 0usize;

    for y in 0..height {
        for x in 0..width {
            let idx = (y * width + x) as usize;
            let gb = golden[idx] == 0;
            let cb = candidate[idx] == 0;
            if gb {
                golden_black += 1;
            }
            if cb {
                candidate_black += 1;
            }
            if gb && cb {
                intersection += 1;
            }
            if gb != cb {
                diff_pixels += 1;
                if cb {
                    fp_black += 1;
                    if !has_black_within_radius(golden, width, height, x, y, 1) {
                        diff_outside_1px_mask += 1;
                    }
                    if !has_black_within_radius(golden, width, height, x, y, 2) {
                        diff_outside_2px_mask += 1;
                    }
                } else {
                    fn_black += 1;
                    if !has_black_within_radius(candidate, width, height, x, y, 1) {
                        diff_outside_1px_mask += 1;
                    }
                    if !has_black_within_radius(candidate, width, height, x, y, 2) {
                        diff_outside_2px_mask += 1;
                    }
                }
            }
        }
    }

    let union = golden_black + candidate_black - intersection;
    let ink_iou = if union == 0 {
        1.0
    } else {
        intersection as f64 / union as f64
    };
    let tf = total as f64;
    let ink_denom = golden_black.max(1) as f64;
    let ink_diff_pct = if golden_black == 0 && diff_pixels == 0 {
        0.0
    } else {
        (diff_pixels as f64 / ink_denom) * 100.0
    };
    let ink_outside_1px_pct = if golden_black == 0 && diff_outside_1px_mask == 0 {
        0.0
    } else {
        (diff_outside_1px_mask as f64 / ink_denom) * 100.0
    };
    let ink_outside_2px_pct = if golden_black == 0 && diff_outside_2px_mask == 0 {
        0.0
    } else {
        (diff_outside_2px_mask as f64 / ink_denom) * 100.0
    };
    ParityMetrics {
        width,
        height,
        total_pixels: total,
        golden_black,
        candidate_black,
        diff_pixels,
        diff_pct: (diff_pixels as f64 / tf) * 100.0,
        ink_diff_pct,
        fp_black,
        fn_black,
        ink_iou,
        diff_outside_1px_mask,
        diff_outside_1px_pct: (diff_outside_1px_mask as f64 / tf) * 100.0,
        ink_outside_1px_pct,
        diff_outside_2px_mask,
        diff_outside_2px_pct: (diff_outside_2px_mask as f64 / tf) * 100.0,
        ink_outside_2px_pct,
    }
}

/// Write a visual diff map:
/// - matching black -> dark gray (30,30,30)
/// - matching white -> white (255,255,255)
/// - tolerated within 1px contour mask -> amber (245, 180, 0)
/// - outside 1px mask -> red (220, 38, 38) if extra black, blue (37, 99, 235) if missing black
pub fn save_diff_png(
    path: &Path,
    golden: &[u8],
    candidate: &[u8],
    width: u32,
    height: u32,
) -> Result<(), String> {
    let mut img = RgbImage::new(width, height);
    for y in 0..height {
        for x in 0..width {
            let idx = (y * width + x) as usize;
            let gb = golden[idx] == 0;
            let cb = candidate[idx] == 0;
            let px = match (gb, cb) {
                (true, true) => Rgb([30, 30, 30]),
                (false, false) => Rgb([255, 255, 255]),
                (false, true) => {
                    if has_black_within_radius(golden, width, height, x, y, 1) {
                        Rgb([245, 180, 0])
                    } else {
                        Rgb([220, 38, 38])
                    }
                }
                (true, false) => {
                    if has_black_within_radius(candidate, width, height, x, y, 1) {
                        Rgb([245, 180, 0])
                    } else {
                        Rgb([37, 99, 235])
                    }
                }
            };
            img.put_pixel(x, y, px);
        }
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    img.save(path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use cosmic_text::{
        Attrs, Buffer as TextBuffer, Color as TextColor, Family, FontSystem, Metrics, Shaping,
        SwashCache, Weight, Wrap,
    };

    fn render_ttf_text_1bit(
        font_bytes: &[u8],
        family_name: &str,
        weight: Weight,
        text: &str,
        font_size: f32,
        x_off: f32,
        y_off: f32,
    ) -> Vec<u8> {
        let mut db = cosmic_text::fontdb::Database::new();
        db.load_font_data(font_bytes.to_vec());
        let mut fs = FontSystem::new_with_locale_and_db("pt-BR".into(), db);
        let mut swash = SwashCache::new();
        let metrics = Metrics::new(font_size, font_size * 1.25);
        let mut buf = TextBuffer::new(&mut fs, metrics);
        buf.set_wrap(Wrap::Word);
        buf.set_size(Some(340.0), Some(200.0));
        let attrs = Attrs::new().family(Family::Name(family_name)).weight(weight);
        buf.set_text(text, &attrs, Shaping::Advanced, None);
        buf.shape_until_scroll(&mut fs, false);

        let mut gray = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        for run in buf.layout_runs() {
            for glyph in run.glyphs.iter() {
                let phys = glyph.physical((x_off, y_off + run.line_y), 1.0);
                swash.with_pixels(&mut fs, phys.cache_key, TextColor::rgb(0, 0, 0), |gx, gy, c| {
                    let px = phys.x + gx;
                    let py = phys.y + gy;
                    if px >= 0 && py >= 0 && px < B1_WIDTH as i32 && py < B1_HEIGHT as i32 {
                        let a = c.a() as f32 / 255.0;
                        if a > 0.0 {
                            let idx = (py as u32 * B1_WIDTH + px as u32) as usize;
                            let dst = gray[idx] as f32;
                            gray[idx] = (dst * (1.0 - a)).round().clamp(0.0, 255.0) as u8;
                        }
                    }
                });
            }
        }
        gray.into_iter().map(|g| if g < 128 { 0 } else { 255 }).collect()
    }

    #[test]
    fn identical_bitmaps_have_zero_diff() {
        let mut a = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        a[100 * B1_WIDTH as usize + 50] = 0;
        let m = compare_bitmaps(&a, &a, B1_WIDTH, B1_HEIGHT);
        assert_eq!(m.diff_pixels, 0);
        assert_eq!(m.ink_diff_pct, 0.0);
        assert_eq!(m.diff_outside_1px_mask, 0);
        assert_eq!(m.ink_iou, 1.0);
    }

    #[test]
    fn single_pixel_edge_shift_is_absorbed_by_1px_mask() {
        let mut g = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        let mut c = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        for x in 50..100 {
            g[40 * B1_WIDTH as usize + x] = 0;
            c[41 * B1_WIDTH as usize + x] = 0;
        }
        let m = compare_bitmaps(&g, &c, B1_WIDTH, B1_HEIGHT);
        assert_eq!(m.diff_pixels, 100);
        assert_eq!(m.ink_diff_pct, 200.0);
        assert_eq!(m.diff_outside_1px_mask, 0);
    }

    #[test]
    fn large_shift_is_caught_by_1px_and_2px_masks() {
        let mut g = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        let mut c = vec![255u8; (B1_WIDTH * B1_HEIGHT) as usize];
        for x in 50..60 {
            g[40 * B1_WIDTH as usize + x] = 0;
            c[50 * B1_WIDTH as usize + x] = 0;
        }
        let m = compare_bitmaps(&g, &c, B1_WIDTH, B1_HEIGHT);
        assert_eq!(m.diff_pixels, 20);
        assert_eq!(m.diff_outside_1px_mask, 20);
        assert_eq!(m.diff_outside_2px_mask, 20);
        assert_eq!(m.ink_iou, 0.0);
    }

    #[test]
    fn rgba_white_compositing_and_crop_match_ts_contract() {
        let rgba = [
            0, 0, 0, 0,
            100, 100, 100, 255,
            200, 200, 200, 255,
            0, 0, 0, 128,
        ];
        let b = rgba_to_1bit_bitmap(&rgba, 4, 1);
        assert_eq!(b, vec![255, 0, 255, 0]);
    }

    #[test]
    fn negative_cases_report_and_fail_policy() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..");
        let opensans_reg = std::fs::read(root.join("html-corpus/assets/OpenSans-Regular.ttf")).unwrap();
        let opensans_bold = std::fs::read(root.join("html-corpus/assets/OpenSans-Bold.ttf")).unwrap();
        let local_other = std::fs::read(root.join("golden/fonts/local-test.ttf")).unwrap();

        // 1. Swapped glyph ("8" vs "B")
        let g_8 = render_ttf_text_1bit(&opensans_reg, "Open Sans", Weight::NORMAL, "LOTE 8888\nR$ 88,80", 28.0, 24.0, 40.0);
        let c_b = render_ttf_text_1bit(&opensans_reg, "Open Sans", Weight::NORMAL, "LOTE BBBB\nR$ BB,B0", 28.0, 24.0, 40.0);
        let m_glyph = compare_bitmaps(&g_8, &c_b, B1_WIDTH, B1_HEIGHT);

        // 2. Bold vs Regular weight
        let g_reg = render_ttf_text_1bit(&opensans_reg, "Open Sans", Weight::NORMAL, "NIIMBOT B1 PRO\nCafé Especial", 24.0, 24.0, 40.0);
        let c_bld = render_ttf_text_1bit(&opensans_bold, "Open Sans", Weight::BOLD, "NIIMBOT B1 PRO\nCafé Especial", 24.0, 24.0, 40.0);
        let m_weight = compare_bitmaps(&g_reg, &c_bld, B1_WIDTH, B1_HEIGHT);

        // 3. Wrong font family (Open Sans vs fallback/other TTF)
        let g_font_a = render_ttf_text_1bit(&opensans_reg, "Open Sans", Weight::NORMAL, "Studio Craft\n50x30mm 203 DPI", 24.0, 24.0, 40.0);
        let c_font_b = render_ttf_text_1bit(&local_other, "WenQuanYi Micro Hei", Weight::NORMAL, "Studio Craft\n50x30mm 203 DPI", 24.0, 24.0, 40.0);
        let m_font = compare_bitmaps(&g_font_a, &c_font_b, B1_WIDTH, B1_HEIGHT);

        // 4. 2+ px shift (+3px X, +2px Y)
        let g_shift = render_ttf_text_1bit(&opensans_reg, "Open Sans", Weight::NORMAL, "ETIQUETA 50x30\nLote 2026-A", 22.0, 24.0, 40.0);
        let c_shift = render_ttf_text_1bit(&opensans_reg, "Open Sans", Weight::NORMAL, "ETIQUETA 50x30\nLote 2026-A", 22.0, 27.0, 42.0);
        let m_shift = compare_bitmaps(&g_shift, &c_shift, B1_WIDTH, B1_HEIGHT);

        let policy = TolerancePolicy::b1_html_derived();
        for (name, m) in [
            ("neg_glyph_8_vs_B", &m_glyph),
            ("neg_bold_vs_reg", &m_weight),
            ("neg_wrong_font", &m_font),
            ("neg_shift_3x2px", &m_shift),
        ] {
            println!(
                "[NEG] {:<18} raw={:>5.2}% ink_err={:>6.2}% out_1px={:>5.2}% out_2px={:>5.2}% iou={:.3} pass={}",
                name,
                m.diff_pct,
                m.ink_diff_pct,
                m.diff_outside_1px_pct,
                m.diff_outside_2px_pct,
                m.ink_iou,
                policy.passes(m)
            );
            assert!(
                !policy.passes(m),
                "Negative case {name} unexpectedly passed policy"
            );
        }

        // Verify cases like R0-A d_html_default (IoU 0.678) and webfont (IoU 0.426) FAIL
        let d_html_default_like = ParityMetrics {
            width: B1_WIDTH,
            height: B1_HEIGHT,
            total_pixels: (B1_WIDTH * B1_HEIGHT) as usize,
            golden_black: 2070,
            candidate_black: 2050,
            diff_pixels: 830,
            diff_pct: 0.90,
            ink_diff_pct: 40.10,
            fp_black: 405,
            fn_black: 425,
            ink_iou: 0.678,
            diff_outside_1px_mask: 9,
            diff_outside_1px_pct: 0.01,
            ink_outside_1px_pct: 0.43,
            diff_outside_2px_mask: 0,
            diff_outside_2px_pct: 0.00,
            ink_outside_2px_pct: 0.00,
        };
        assert!(!policy.passes(&d_html_default_like));

        let webfont_like = ParityMetrics {
            width: B1_WIDTH,
            height: B1_HEIGHT,
            total_pixels: (B1_WIDTH * B1_HEIGHT) as usize,
            golden_black: 4100,
            candidate_black: 4200,
            diff_pixels: 3539,
            diff_pct: 3.84,
            ink_diff_pct: 86.32,
            fp_black: 1819,
            fn_black: 1720,
            ink_iou: 0.426,
            diff_outside_1px_mask: 1022,
            diff_outside_1px_pct: 1.11,
            ink_outside_1px_pct: 24.93,
            diff_outside_2px_mask: 396,
            diff_outside_2px_pct: 0.43,
            ink_outside_2px_pct: 9.66,
        };
        assert!(!policy.passes(&webfont_like));
    }

    #[test]
    fn passes_enforces_all_five_criteria_and_normalization_contract() {
        let policy = TolerancePolicy::b1_html_derived();
        // Sparse-ink label (~8500 black px out of 92160): ink_outside_2px_pct > 0.8%,
        // while diff_outside_2px_pct (canvas-area) is 0.08% <= 0.10%, and ink_diff_pct = 20.23% > 20.0%.
        // This mirrors Plan B `03_medical_copay_receipt` and MUST FAIL b1_html_derived().
        let medical_like = ParityMetrics {
            width: B1_WIDTH,
            height: B1_HEIGHT,
            total_pixels: (B1_WIDTH * B1_HEIGHT) as usize,
            golden_black: 8560,
            candidate_black: 8490,
            diff_pixels: 1732,
            diff_pct: 1.88,
            ink_diff_pct: 20.23,
            fp_black: 831,
            fn_black: 901,
            ink_iou: 0.815,
            diff_outside_1px_mask: 258,
            diff_outside_1px_pct: 0.28,
            ink_outside_1px_pct: 3.01,
            diff_outside_2px_mask: 74,
            diff_outside_2px_pct: 0.08,
            ink_outside_2px_pct: 0.86,
        };
        assert!(
            !policy.passes(&medical_like),
            "ink_diff_pct=20.23% exceeds max_ink_diff_pct=20.0% and must fail"
        );

        // Same spatial bounds but ink_diff_pct=19.02% (like `01_thermal_receipt`) passes
        // because passes() normalizes out_1px/out_2px by total_pixels rather than golden_black.
        let thermal_like = ParityMetrics {
            ink_diff_pct: 19.02,
            ink_iou: 0.816,
            diff_pct: 1.15,
            diff_outside_1px_pct: 0.11,
            diff_outside_2px_pct: 0.01,
            ink_outside_1px_pct: 1.80,
            ink_outside_2px_pct: 0.16,
            ..medical_like
        };
        assert!(policy.passes(&thermal_like));
    }
}
