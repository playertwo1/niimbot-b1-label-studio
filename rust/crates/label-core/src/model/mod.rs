pub mod backup;
pub mod restore;
pub mod types;

pub use backup::{
    calculate_backup_summary, create_backup_package, parse_backup, sanitize_svg_icon,
    serialize_backup, validate_backup_package, BackupExportOptions, BackupPackage,
    BackupSettings, BackupSummary, SvgSanitizeResult, BACKUP_APP_ID, BACKUP_FORMAT_ID,
    BACKUP_SCHEMA_VERSION,
};
pub use restore::{
    analyze_restore_conflicts, prepare_restore_payload, validate_backup_for_restore,
    validate_material_config, MaterialValidationResult, PreparedRestoreData,
    RestoreConflictReport, RestoreIdCollision, RestoreIdRemapping, RestoreMode, RestoreOptions,
    RestorePreview, RestoreSettingEntry, SUPPORTED_BACKUP_PROFILES,
};
pub use types::*;
