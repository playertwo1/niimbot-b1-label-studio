use crate::error::{Result, StoreError};
use directories::ProjectDirs;
use std::path::PathBuf;

/// Application qualifier/organization/name used for OS standard data directories (`%APPDATA%` on Windows).
pub const APP_QUALIFIER: &str = "com";
pub const APP_ORGANIZATION: &str = "niimbot";
pub const APP_NAME: &str = "niimbot-b1-label-studio";
pub const DEFAULT_DB_FILENAME: &str = "label-store.db";

/// Returns the default application data directory inside `%APPDATA%` on Windows (or XDG/Application Support elsewhere)
/// via `directories::ProjectDirs` without creating or writing anything to disk.
pub fn default_app_data_dir() -> Result<PathBuf> {
    let dirs = ProjectDirs::from(APP_QUALIFIER, APP_ORGANIZATION, APP_NAME)
        .ok_or(StoreError::AppDataDirUnavailable)?;
    Ok(dirs.data_dir().to_path_buf())
}

/// Returns the default SQLite database path inside [`default_app_data_dir`] without writing to disk.
pub fn default_db_path() -> Result<PathBuf> {
    Ok(default_app_data_dir()?.join(DEFAULT_DB_FILENAME))
}
