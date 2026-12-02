use crate::error::{Result, StoreError};
use rusqlite::{Connection, OpenFlags, TransactionBehavior};
use std::fs::File;
use std::io::Read;
use std::path::Path;

/// Current additive SQLite schema version stored in `PRAGMA user_version`.
pub const CURRENT_SCHEMA_VERSION: i64 = 1;

const SQLITE_MAGIC: &[u8; 16] = b"SQLite format 3\0";

fn verify_existing_sqlite_file(path: &Path) -> Result<()> {
    let meta = std::fs::metadata(path)?;
    if meta.len() == 0 {
        return Ok(());
    }

    let mut file = File::open(path)?;
    let mut header = [0u8; 16];
    let n = file.read(&mut header)?;
    if n < SQLITE_MAGIC.len() || &header != SQLITE_MAGIC {
        return Err(StoreError::CorruptedDatabase(
            "O arquivo existente não possui cabeçalho SQLite válido.".to_string(),
        ));
    }

    let ro = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )?;

    let user_version: i64 = ro
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|e| {
            StoreError::CorruptedDatabase(format!(
                "Falha ao ler PRAGMA user_version do banco existente: {e}"
            ))
        })?;

    if user_version > CURRENT_SCHEMA_VERSION {
        return Err(StoreError::FutureSchemaVersion {
            found: user_version,
            supported: CURRENT_SCHEMA_VERSION,
        });
    }

    let integrity: String = ro
        .query_row("PRAGMA quick_check(1)", [], |row| row.get(0))
        .map_err(|e| {
            StoreError::CorruptedDatabase(format!("Falha na verificação de integridade: {e}"))
        })?;

    if !integrity.eq_ignore_ascii_case("ok") {
        return Err(StoreError::CorruptedDatabase(format!(
            "Falha no quick_check do SQLite: {integrity}"
        )));
    }

    Ok(())
}

pub(crate) fn open_and_migrate(path: Option<&Path>) -> Result<Connection> {
    if let Some(p) = path {
        if p.exists() {
            verify_existing_sqlite_file(p)?;
        } else if let Some(parent) = p.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
    }

    let mut conn = match path {
        Some(p) => Connection::open_with_flags(
            p,
            OpenFlags::SQLITE_OPEN_READ_WRITE
                | OpenFlags::SQLITE_OPEN_CREATE
                | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?,
        None => Connection::open_in_memory()?,
    };

    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "busy_timeout", 5000)?;

    if path.is_some() {
        let mode: String =
            conn.query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))?;
        if !mode.eq_ignore_ascii_case("wal") {
            return Err(StoreError::CorruptedDatabase(format!(
                "Não foi possível ativar o modo WAL (modo retornado: {mode})."
            )));
        }
        conn.pragma_update(None, "synchronous", "FULL")?;
    }

    run_migrations(&mut conn)?;
    Ok(conn)
}

pub(crate) fn run_migrations(conn: &mut Connection) -> Result<()> {
    let mut version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version > CURRENT_SCHEMA_VERSION {
        return Err(StoreError::FutureSchemaVersion {
            found: version,
            supported: CURRENT_SCHEMA_VERSION,
        });
    }

    while version < CURRENT_SCHEMA_VERSION {
        match version {
            0 => {
                migrate_v0_to_v1(conn)?;
                version = 1;
            }
            other => {
                return Err(StoreError::FutureSchemaVersion {
                    found: other,
                    supported: CURRENT_SCHEMA_VERSION,
                });
            }
        }
    }

    Ok(())
}

fn migrate_v0_to_v1(conn: &mut Connection) -> Result<()> {
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    tx.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS templates (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            mode TEXT NOT NULL CHECK(mode IN ('canvas', 'html')),
            canvas_json TEXT,
            html TEXT,
            variables_json TEXT NOT NULL DEFAULT '[]',
            label_profile TEXT NOT NULL,
            display_orientation TEXT NOT NULL DEFAULT 'landscape',
            corner_style TEXT NOT NULL DEFAULT 'rect',
            density INTEGER NOT NULL DEFAULT 3,
            print_rows_json TEXT NOT NULL DEFAULT '[]',
            variable_text TEXT,
            category TEXT,
            favorite INTEGER,
            material_config_id TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            extra_json TEXT NOT NULL DEFAULT '{}'
        );
        CREATE INDEX IF NOT EXISTS idx_templates_updated_at
            ON templates(updated_at DESC);

        CREATE TABLE IF NOT EXISTS drafts (
            id TEXT PRIMARY KEY NOT NULL,
            data_json TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            extra_json TEXT NOT NULL DEFAULT '{}'
        );

        CREATE TABLE IF NOT EXISTS template_versions (
            id TEXT PRIMARY KEY NOT NULL,
            template_id TEXT NOT NULL,
            version_number INTEGER NOT NULL,
            name TEXT NOT NULL,
            label_profile TEXT NOT NULL,
            mode TEXT NOT NULL CHECK(mode IN ('canvas', 'html')),
            display_orientation TEXT NOT NULL,
            density INTEGER NOT NULL,
            corner_style TEXT NOT NULL,
            material_config_id TEXT,
            canvas_json TEXT,
            html_content TEXT,
            variables_json TEXT,
            variable_text TEXT,
            print_rows_json TEXT,
            created_at TEXT NOT NULL,
            reason TEXT,
            content_hash TEXT NOT NULL,
            extra_json TEXT NOT NULL DEFAULT '{}',
            UNIQUE(template_id, version_number)
        );
        CREATE INDEX IF NOT EXISTS idx_template_versions_template_id
            ON template_versions(template_id, version_number DESC);
        CREATE INDEX IF NOT EXISTS idx_template_versions_created_at
            ON template_versions(created_at DESC);

        CREATE TABLE IF NOT EXISTS personal_icons (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            categories_json TEXT NOT NULL DEFAULT '[]',
            favorite INTEGER NOT NULL DEFAULT 0,
            original_png TEXT NOT NULL,
            original_svg TEXT,
            source_format TEXT,
            width INTEGER NOT NULL,
            height INTEGER NOT NULL,
            source TEXT NOT NULL,
            generation_json TEXT,
            processing_parameters_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            extra_json TEXT NOT NULL DEFAULT '{}'
        );

        CREATE TABLE IF NOT EXISTS material_configs (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            profile_id TEXT NOT NULL,
            density INTEGER NOT NULL,
            offset_x_dots REAL NOT NULL,
            offset_y_dots REAL NOT NULL,
            notes TEXT,
            origin TEXT NOT NULL,
            test_status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            extra_json TEXT NOT NULL DEFAULT '{}'
        );
        CREATE INDEX IF NOT EXISTS idx_material_configs_profile_id
            ON material_configs(profile_id);
        CREATE INDEX IF NOT EXISTS idx_material_configs_updated_at
            ON material_configs(updated_at DESC);

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS print_history (
            id TEXT PRIMARY KEY NOT NULL,
            template_id TEXT NOT NULL,
            printed_at TEXT NOT NULL,
            variables_used_json TEXT NOT NULL DEFAULT '{}',
            bitmap_png_b64 TEXT,
            printer_name TEXT NOT NULL,
            success INTEGER NOT NULL,
            error TEXT,
            extra_json TEXT NOT NULL DEFAULT '{}'
        );
        CREATE INDEX IF NOT EXISTS idx_print_history_printed_at
            ON print_history(printed_at DESC);

        CREATE TABLE IF NOT EXISTS print_basket_items (
            id TEXT PRIMARY KEY NOT NULL,
            position INTEGER NOT NULL,
            template_id TEXT NOT NULL,
            template_name TEXT NOT NULL,
            label_profile TEXT NOT NULL,
            display_orientation TEXT NOT NULL,
            density INTEGER NOT NULL,
            quantity INTEGER NOT NULL,
            variable_values_json TEXT NOT NULL DEFAULT '{}',
            canvas_json TEXT,
            bitmap BLOB NOT NULL,
            bitmap_width INTEGER NOT NULL,
            bitmap_height INTEGER NOT NULL,
            preflight_warnings_json TEXT NOT NULL DEFAULT '[]',
            status TEXT NOT NULL DEFAULT 'pending',
            error_message TEXT,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_print_basket_position
            ON print_basket_items(position ASC);

        PRAGMA user_version = 1;
        "#,
    )?;
    tx.commit()?;
    Ok(())
}
