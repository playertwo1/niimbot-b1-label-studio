//! Production core crate for NIIMBOT B1 Label Studio (Phase R2).
//!
//! Provides:
//! - Backup JSON schema v1 serialization, parsing, validation, and restore planning ([`model`]).
//! - Label geometry, profiles (`50x30`, `2x30x15`, `cable-40x30`), 1-bit dithering, and `384x240` B1 window cropping ([`geometry`]).
//! - B1 calibration pattern renderer ([`calibration`]), print preflight ([`preflight`]), and text-fit solver ([`text_fit`]).
//! - Vector/bitmap canvas renderer ([`render`]) producing 1-bit thermal bitmaps without external network or UI dependencies.

pub mod barcode;
pub mod calibration;
pub mod error;
pub mod geometry;
pub mod icon_b1;
pub mod model;
pub mod parity;
pub mod preflight;
pub mod qr;
pub mod render;
pub mod text_fit;

pub use calibration::{render_b1_calibration_384, render_b1_calibration_full};
pub use error::{LabelError, Result};
pub use geometry::{
    canvas_rgba_to_1bit_bitmap, get_canvas_dims, get_effective_print_direction, get_profile_by_id,
    prepare_bitmap_for_b1, rgba_to_1bit_bitmap, rotate_bitmap_90_ccw, rotate_bitmap_90_cw,
    select_bitmap_half_for_b1, B1PrepareOptions, Bitmap1Bit, DitherAlgorithm, ImageDitherRegion,
    LabelProfile, PrintHalf, B1_DOTS_PER_MM, B1_MAX_PRINT_WIDTH, LABEL_PROFILES,
};
pub use model::{
    analyze_restore_conflicts, parse_backup, parse_canvas_json, prepare_restore_payload,
    sanitize_svg_icon, serialize_backup, validate_backup_for_restore, validate_backup_package,
    validate_material_config, BackupPackage, CanvasNode, LabelMode, LabelPrintDirection,
    MaterialConfig, PersonalIcon, PreparedRestoreData, RestoreMode, RestoreOptions,
    RestorePreview, Template, Variable, BACKUP_FORMAT_ID, BACKUP_SCHEMA_VERSION,
};
pub use parity::{compare_bitmaps, save_diff_png, ParityMetrics, TolerancePolicy};
pub use preflight::{get_print_preflight_warnings, PrintPreflightOptions};
pub use render::{
    apply_variables, render_label, CanvasRenderer, FontStore, HtmlRenderer, RenderOptions,
    UnimplementedHtmlRenderer,
};
pub use text_fit::{
    format_text_fit_preview, layout_text_at_size, suggest_text_fit, CosmicTextMeasurer,
    TextFitLayout, TextFitRegion, TextFitResult, TextFitTypography, TextMeasure,
    TEXT_FIT_MIN_FONT_SIZE,
};
