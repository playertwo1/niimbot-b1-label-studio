//! Production SQLite storage, migrations, backup v1 export/restore, and IndexedDB import verification
//! for NIIMBOT B1 Label Studio (Phase R4).
//!
//! Reuses backup schema v1 types and validation from [`label_core::model`], persisting:
//! - Templates (`canvas` and `html` modes) and active drafts.
//! - Immutable template versions with strict content deduplication and atomic rollback.
//! - Personal icons with B1 processing parameters and SVG/PNG validation.
//! - Material calibration profiles (E15), app preferences, print history, and print basket queue.
//!
//! Derived from `albznw/niimbot-label-designer` (MIT) and the local TypeScript IndexedDB schema.

#![forbid(unsafe_code)]

pub mod backup_io;
pub mod basket;
pub mod error;
pub mod icons;
pub mod paths;
pub mod schema;
pub mod store;
pub mod versions;

pub use backup_io::{
    packages_equivalent, verify_backup_import_round_trip, ImportCheckReport, RestoreOutcome,
    RestoreStage, RECOVERY_SNAPSHOT_SETTING_KEY,
};
pub use basket::{
    summarize_basket, validate_basket_bitmap, validate_basket_compatibility, BasketExecutionReport,
    BasketItem, BasketItemStatus, BasketSummary, NewBasketItem, MAX_BASKET_QUANTITY,
};
pub use error::{Result, StoreError};
pub use icons::{
    assert_unique_personal_icon_name, normalize_personal_icon_categories,
    normalize_personal_icon_categories_csv, normalize_personal_icon_name,
    validate_personal_icon_png_bytes, validate_personal_icon_png_data_uri,
    validate_personal_icon_svg, validate_processing_parameters, MAX_PERSONAL_ICON_CATEGORIES,
    MAX_PERSONAL_ICON_CATEGORY_CHARS, MAX_PERSONAL_ICON_FILE_BYTES, MAX_PERSONAL_ICON_NAME_CHARS,
    MAX_PERSONAL_ICON_SVG_BYTES,
};
pub use paths::{default_app_data_dir, default_db_path, DEFAULT_DB_FILENAME};
pub use schema::CURRENT_SCHEMA_VERSION;
pub use store::{
    default_material_configs, LabelStore, NewPersonalIcon, NewPrintJob, NewTemplate,
    PersonalIconPatch, PrintHistoryPage, TemplatePatch,
};
pub use versions::{
    calculate_versions_storage_bytes, create_version_snapshot, is_same_version_content,
    reconstruct_template_from_version, template_version_content_hash, version_content_hash,
};
