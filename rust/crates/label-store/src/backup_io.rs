use crate::error::{Result, StoreError};
use crate::store::{
    gen_id, insert_template_version_auto_hash_tx, now_iso, upsert_draft_tx,
    upsert_material_config_tx, upsert_personal_icon_tx, upsert_print_job_tx, upsert_template_tx,
    LabelStore,
};
use label_core::limits::MAX_BACKUP_JSON_BYTES;
use label_core::model::backup::serialize_backup_pretty;
use label_core::model::{
    analyze_restore_conflicts, calculate_backup_summary, create_backup_package, parse_backup,
    prepare_restore_payload, serialize_backup, validate_backup_for_restore, BackupExportOptions,
    BackupPackage, BackupSummary, MaterialOrigin, MaterialTestStatus, RestoreIdRemapping,
    RestoreMode, RestoreOptions, RestorePreview,
};
use rusqlite::{params, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::Read;
use std::path::Path;

pub const RECOVERY_SNAPSHOT_SETTING_KEY: &str = "recovery_backup_snapshot";

/// Stage callbacks exposed for deterministic atomicity / crash-rollback verification.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RestoreStage {
    AfterTemplates,
    BeforeCommit,
}

/// Summary returned after an atomic restore operation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreOutcome {
    pub mode: RestoreMode,
    pub templates_restored: usize,
    pub icons_restored: usize,
    pub drafts_restored: usize,
    pub versions_restored: usize,
    pub materials_restored: usize,
    pub print_history_restored: usize,
    pub has_recovery_snapshot: bool,
    pub id_remapping: RestoreIdRemapping,
}

/// Verification report produced by [`verify_backup_import_round_trip`] and the `import-check` binary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportCheckReport {
    pub valid: bool,
    pub format: String,
    pub version: u32,
    pub exported_at: String,
    pub templates_count: usize,
    pub drafts_count: usize,
    pub personal_icons_count: usize,
    pub template_versions_count: usize,
    pub material_configs_count: usize,
    pub print_history_count: usize,
    pub round_trip_equivalent: bool,
    pub add_copies_verified: bool,
    pub exported_bytes: usize,
}

/// Reads a UTF-8 file while enforcing a strict maximum byte size (`max_bytes`).
pub fn read_bounded_utf8_file(path: &Path, max_bytes: usize) -> Result<String> {
    let meta = std::fs::metadata(path)?;
    if meta.len() > max_bytes as u64 {
        return Err(StoreError::Core(label_core::LabelError::LimitExceeded(
            format!(
                "Arquivo de backup ({} bytes) excede o limite de {} bytes.",
                meta.len(),
                max_bytes
            ),
        )));
    }
    let file = File::open(path)?;
    let mut buf = Vec::with_capacity((meta.len() as usize).min(max_bytes));
    let mut limited = file.take((max_bytes as u64).saturating_add(1));
    limited.read_to_end(&mut buf)?;
    if buf.len() > max_bytes {
        return Err(StoreError::Core(label_core::LabelError::LimitExceeded(
            format!("Arquivo de backup excede o limite de {max_bytes} bytes."),
        )));
    }
    String::from_utf8(buf).map_err(|e| {
        StoreError::Core(label_core::LabelError::InvalidBackup(format!(
            "Arquivo de backup não está em UTF-8 válido: {e}"
        )))
    })
}

impl LabelStore {
    /// Exports a full [`BackupPackage`] (schema v1) from the SQLite store.
    pub fn export_backup(&self, options: BackupExportOptions) -> Result<BackupPackage> {
        let snapshot = self.raw_snapshot()?;
        Ok(create_backup_package(&snapshot, options, now_iso()))
    }

    /// Exports and serializes the store to a validated JSON backup v1 string.
    pub fn export_backup_json(
        &self,
        options: BackupExportOptions,
        pretty: bool,
    ) -> Result<String> {
        let pkg = self.export_backup(options)?;
        let json = if pretty {
            serialize_backup_pretty(&pkg)?
        } else {
            serialize_backup(&pkg)?
        };
        if json.len() > MAX_BACKUP_JSON_BYTES {
            return Err(StoreError::Core(label_core::LabelError::LimitExceeded(
                format!(
                    "Backup exportado ({} bytes) excede o limite de {MAX_BACKUP_JSON_BYTES} bytes.",
                    json.len()
                ),
            )));
        }
        Ok(json)
    }

    /// Computes summary counts and estimated size matching `calculateBackupSummary` in `backup.ts`.
    pub fn backup_summary(&self, options: BackupExportOptions) -> Result<BackupSummary> {
        let snapshot = self.raw_snapshot()?;
        Ok(calculate_backup_summary(&snapshot, options, now_iso())?)
    }

    /// Parses, validates, and previews import counts and name/ID collisions without modifying the database.
    pub fn preview_backup_json(&self, json: &str) -> Result<RestorePreview> {
        let pkg = parse_backup(json)?;
        validate_backup_for_restore(&pkg)?;
        let snapshot = self.raw_snapshot()?;
        Ok(analyze_restore_conflicts(&pkg, &snapshot))
    }

    /// Reads a local backup JSON file (enforcing the 32 MiB limit) and previews import collisions.
    pub fn preview_backup_file(&self, path: impl AsRef<Path>) -> Result<RestorePreview> {
        let json = read_bounded_utf8_file(path.as_ref(), MAX_BACKUP_JSON_BYTES)?;
        self.preview_backup_json(&json)
    }

    /// Restores a backup JSON v1 string atomically in `AddCopies` or `Replace` mode.
    pub fn restore_backup_json(
        &mut self,
        json: &str,
        options: RestoreOptions,
    ) -> Result<RestoreOutcome> {
        self.restore_backup_json_with_hook(json, options, |_| Ok(()))
    }

    /// Reads a local backup JSON v1 file (enforcing the 32 MiB limit) and restores it atomically.
    pub fn restore_backup_file(
        &mut self,
        path: impl AsRef<Path>,
        options: RestoreOptions,
    ) -> Result<RestoreOutcome> {
        let json = read_bounded_utf8_file(path.as_ref(), MAX_BACKUP_JSON_BYTES)?;
        self.restore_backup_json(&json, options)
    }

    /// Restores a backup JSON v1 string atomically while invoking `on_mid_tx` at deterministic checkpoints
    /// (used to verify SQLite transaction rollback on mid-restore crashes).
    #[doc(hidden)]
    pub fn restore_backup_json_with_hook<F>(
        &mut self,
        json: &str,
        options: RestoreOptions,
        mut on_mid_tx: F,
    ) -> Result<RestoreOutcome>
    where
        F: FnMut(RestoreStage) -> Result<()>,
    {
        let pkg = parse_backup(json)?;
        validate_backup_for_restore(&pkg)?;
        let current_snapshot = self.raw_snapshot()?;
        let now = now_iso();
        let payload = prepare_restore_payload(&pkg, &current_snapshot, options, &now, gen_id);

        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;

        let mut has_recovery_snapshot = false;
        if payload.mode == RestoreMode::Replace {
            if let Some(ref recovery) = payload.recovery_backup {
                let recovery_json = serde_json::to_string(recovery)?;
                tx.execute(
                    "INSERT INTO settings (key, value) VALUES (?1, ?2)
                     ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    params![RECOVERY_SNAPSHOT_SETTING_KEY, recovery_json],
                )?;
                has_recovery_snapshot = true;
            }
            tx.execute("DELETE FROM templates", [])?;
            tx.execute("DELETE FROM drafts", [])?;
            tx.execute("DELETE FROM personal_icons", [])?;
            tx.execute("DELETE FROM template_versions", [])?;
            tx.execute("DELETE FROM material_configs", [])?;
            if payload.print_history.is_some() {
                tx.execute("DELETE FROM print_history", [])?;
            }
        }

        for tpl in &payload.templates {
            upsert_template_tx(&tx, tpl)?;
        }

        on_mid_tx(RestoreStage::AfterTemplates)?;

        for draft in &payload.drafts {
            upsert_draft_tx(&tx, draft)?;
        }

        for icon in &payload.personal_icons {
            upsert_personal_icon_tx(&tx, icon)?;
        }

        for vs in &payload.template_versions {
            insert_template_version_auto_hash_tx(&tx, vs)?;
        }

        for mat in &payload.material_configs {
            upsert_material_config_tx(&tx, mat)?;
        }

        let print_history_restored = if let Some(ref jobs) = payload.print_history {
            for job in jobs {
                upsert_print_job_tx(&tx, job)?;
            }
            jobs.len()
        } else {
            0
        };

        for setting in &payload.settings_to_set {
            tx.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![setting.key, setting.value],
            )?;
        }

        on_mid_tx(RestoreStage::BeforeCommit)?;
        tx.commit()?;

        Ok(RestoreOutcome {
            mode: payload.mode,
            templates_restored: payload.templates.len(),
            icons_restored: payload.personal_icons.len(),
            drafts_restored: payload.drafts.len(),
            versions_restored: payload.template_versions.len(),
            materials_restored: payload.material_configs.len(),
            print_history_restored,
            has_recovery_snapshot,
            id_remapping: payload.id_remapping,
        })
    }

    /// Reads the automatic pre-replace recovery snapshot saved under `recovery_backup_snapshot`, if any.
    pub fn get_recovery_backup_snapshot(&self) -> Result<Option<BackupPackage>> {
        let Some(raw) = self.get_setting(RECOVERY_SNAPSHOT_SETTING_KEY)? else {
            return Ok(None);
        };
        let pkg = parse_backup(&raw)?;
        Ok(Some(pkg))
    }

    /// Restores the database from the automatic `recovery_backup_snapshot` created during the last `Replace` restore.
    pub fn restore_from_recovery_snapshot(&mut self) -> Result<RestoreOutcome> {
        let Some(raw) = self.get_setting(RECOVERY_SNAPSHOT_SETTING_KEY)? else {
            return Err(StoreError::NotFound(
                "Nenhum snapshot de recuperação automático encontrado.".to_string(),
            ));
        };
        self.restore_backup_json(
            &raw,
            RestoreOptions {
                mode: RestoreMode::Replace,
                include_print_history: true,
                include_relay_url: true,
            },
        )
    }
}

/// Validates a backup JSON v1 string end-to-end in an ephemeral in-memory [`LabelStore`] and
/// verifies lossless `TS -> Rust -> JSON` round-trip equivalence plus `add-copies` remapping.
pub fn verify_backup_import_round_trip(json: &str) -> Result<ImportCheckReport> {
    let incoming = parse_backup(json)?;
    validate_backup_for_restore(&incoming)?;

    let include_print_history = incoming.print_history.is_some();
    let include_relay_url = incoming
        .settings
        .backend_url
        .as_deref()
        .is_some_and(|s| !s.trim().is_empty());

    let mut store = LabelStore::open_in_memory()?;
    let preview = store.preview_backup_json(json)?;
    if !preview.valid {
        return Err(StoreError::Validation(
            preview
                .error
                .unwrap_or_else(|| "Prévia de restauração inválida.".to_string()),
        ));
    }

    let _outcome = store.restore_backup_json(
        json,
        RestoreOptions {
            mode: RestoreMode::Replace,
            include_print_history,
            include_relay_url,
        },
    )?;

    let exported = store.export_backup(BackupExportOptions {
        include_print_history,
        include_relay_url,
    })?;
    let exported_json = serialize_backup(&exported)?;

    let round_trip_equivalent = packages_equivalent(&incoming, &exported);
    if !round_trip_equivalent {
        return Err(StoreError::Validation(
            "Divergência detectada no round-trip TS -> Rust -> JSON.".to_string(),
        ));
    }

    // Verify AddCopies mode against the now-populated store (tests ID remapping & "(Cópia N)" collisions)
    let copy_outcome = store.restore_backup_json(
        json,
        RestoreOptions {
            mode: RestoreMode::AddCopies,
            include_print_history,
            include_relay_url,
        },
    )?;
    let add_copies_verified = copy_outcome.templates_restored == incoming.templates.len()
        && copy_outcome.icons_restored == incoming.personal_icons.len()
        && store.list_templates()?.len() == incoming.templates.len().saturating_mul(2)
        && store.list_personal_icons()?.len() == incoming.personal_icons.len().saturating_mul(2);

    if !add_copies_verified {
        return Err(StoreError::Validation(
            "Falha na verificação do modo add-copies durante import-check.".to_string(),
        ));
    }

    Ok(ImportCheckReport {
        valid: true,
        format: incoming.format,
        version: incoming.version,
        exported_at: incoming.exported_at,
        templates_count: incoming.templates.len(),
        drafts_count: incoming.drafts.len(),
        personal_icons_count: incoming.personal_icons.len(),
        template_versions_count: incoming.template_versions.len(),
        material_configs_count: incoming.material_configs.as_ref().map_or(0, Vec::len),
        print_history_count: incoming.print_history.as_ref().map_or(0, Vec::len),
        round_trip_equivalent,
        add_copies_verified,
        exported_bytes: exported_json.len(),
    })
}

/// Verifies round-trip equivalence between an incoming `BackupPackage` and a re-exported `BackupPackage`,
/// accounting for dynamic `exportedAt` and E15 material demotion (`ImportedPackage` + `Untested`).
pub fn packages_equivalent(incoming: &BackupPackage, exported: &BackupPackage) -> bool {
    if incoming.format != exported.format || incoming.version != exported.version {
        return false;
    }
    if incoming.templates != exported.templates {
        return false;
    }
    if incoming.drafts != exported.drafts {
        return false;
    }
    if incoming.personal_icons != exported.personal_icons {
        return false;
    }
    if incoming.template_versions != exported.template_versions {
        return false;
    }
    if incoming.print_history != exported.print_history {
        return false;
    }
    if incoming.settings.favorite_starter_keys != exported.settings.favorite_starter_keys {
        return false;
    }
    if incoming.settings.last_template_id.as_deref().map(str::trim).filter(|s| !s.is_empty())
        != exported.settings.last_template_id.as_deref().map(str::trim).filter(|s| !s.is_empty())
    {
        return false;
    }
    if incoming.settings.backend_url.as_deref().map(str::trim).filter(|s| !s.is_empty())
        != exported.settings.backend_url.as_deref().map(str::trim).filter(|s| !s.is_empty())
    {
        return false;
    }

    let in_mats = incoming.material_configs.as_deref().unwrap_or(&[]);
    let out_mats = exported.material_configs.as_deref().unwrap_or(&[]);
    if in_mats.len() != out_mats.len() {
        return false;
    }
    for (a, b) in in_mats.iter().zip(out_mats.iter()) {
        if a.id != b.id
            || a.name != b.name
            || a.profile_id != b.profile_id
            || a.density != b.density
            || a.offset_x_dots != b.offset_x_dots
            || a.offset_y_dots != b.offset_y_dots
            || a.notes != b.notes
            || a.created_at != b.created_at
            || a.extra != b.extra
            || b.origin != MaterialOrigin::ImportedPackage
            || b.test_status != MaterialTestStatus::Untested
        {
            return false;
        }
    }

    true
}
