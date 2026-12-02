//! Production core crate for NIIMBOT B1 Label Studio (Phase R2).
//!
//! Provides:
//! - Backup JSON schema v1 serialization, parsing, validation, and restore planning ([`model`]).
//! - Label geometry, profiles (`50x30`, `2x30x15`, `cable-40x30`), 1-bit dithering, and `384x240` B1 window cropping ([`geometry`]).
//! - B1 calibration pattern renderer ([`calibration`]), print preflight ([`preflight`]), and text-fit solver ([`text_fit`]).
//! - Vector/bitmap canvas renderer ([`render`]) producing 1-bit thermal bitmaps without external network or UI dependencies.

#![forbid(unsafe_code)]

pub mod barcode;
pub mod calibration;
pub mod error;
pub mod fonts;
pub mod geometry;
pub mod icon_b1;
pub mod limits;
pub mod model;
pub mod parity;
pub mod preflight;
pub mod qr;
pub mod render;
pub mod text_fit;

pub use calibration::{render_b1_calibration_384, render_b1_calibration_full};
pub use error::{LabelError, Result};
pub use fonts::{
    find_embedded_font_meta, resolve_family_name, EmbeddedFontLicense, EmbeddedFontMeta,
    FontResolutionReport, FontSourceKind, FontStore, MissingFontBehavior, EMBEDDED_CURATED_FONTS,
    SYSTEM_PROPRIETARY_FAMILIES,
};
pub use geometry::{
    canvas_rgba_to_1bit_bitmap, get_canvas_dims, get_effective_print_direction, get_profile_by_id,
    prepare_bitmap_for_b1, rgba_to_1bit_bitmap, rotate_bitmap_90_ccw, rotate_bitmap_90_cw,
    select_bitmap_half_for_b1, B1PrepareOptions, Bitmap1Bit, DitherAlgorithm, ImageDitherRegion,
    LabelProfile, PrintHalf, B1_DOTS_PER_MM, B1_MAX_PRINT_WIDTH, LABEL_PROFILES,
};
pub use limits::{
    MAX_BACKUP_JSON_BYTES, MAX_BARCODE_CONTENT_BYTES, MAX_CANVAS_DIM, MAX_CANVAS_JSON_BYTES,
    MAX_CANVAS_NODES, MAX_CANVAS_PIXELS, MAX_COORD_ABS, MAX_FONT_SIZE, MAX_IMAGE_DATA_URI_BYTES,
    MAX_IMAGE_ENCODED_BYTES, MAX_NODE_DIM, MAX_POLYLINE_POINTS, MAX_QR_CONTENT_BYTES,
    MAX_RASTER_DIM, MAX_RASTER_PIXELS, MAX_STROKE_WIDTH, MAX_SVG_SIZE_BYTES, MAX_TEXT_BYTES,
    MIN_FONT_SIZE,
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
    apply_variables, render_label, CanvasRenderer, HtmlRenderer, RenderOptions, RenderReport,
    UnimplementedHtmlRenderer,
};
pub use text_fit::{
    format_text_fit_preview, layout_text_at_size, suggest_text_fit, CosmicTextMeasurer,
    TextFitLayout, TextFitRegion, TextFitResult, TextFitTypography, TextMeasure,
    MAX_TEXT_FIT_BYTES, MAX_TEXT_FIT_MEASURE_CALLS, MAX_TEXT_FIT_REGION_DIM,
    TEXT_FIT_MAX_FONT_SIZE, TEXT_FIT_MIN_FONT_SIZE,
};
