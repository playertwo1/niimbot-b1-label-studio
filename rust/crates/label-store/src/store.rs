use crate::basket::{
    clamp_density, clamp_quantity, summarize_basket, validate_basket_bitmap,
    validate_basket_compatibility, BasketExecutionReport, BasketItem, BasketItemStatus,
    BasketSummary, NewBasketItem,
};
use crate::error::{Result, StoreError};
use crate::icons::{
    assert_unique_personal_icon_name, normalize_personal_icon_categories,
    normalize_personal_icon_name, validate_personal_icon_png_data_uri, validate_personal_icon_svg,
    validate_processing_parameters,
};
use crate::paths::default_db_path;
use crate::schema::open_and_migrate;
use crate::versions::{
    create_version_snapshot, is_same_version_content, reconstruct_template_from_version,
    template_version_content_hash, version_content_hash,
};
use chrono::{SecondsFormat, Utc};
use label_core::model::{
    parse_canvas_json, validate_material_config, DraftRecord, IconGenerationMetadata,
    IconProcessingParameters, IconSource, IconSourceFormat, LabelCornerStyle,
    LabelDisplayOrientation, LabelMode, MaterialConfig, MaterialOrigin, MaterialTestStatus,
    PersonalIcon, PrintJobRecord, RawDbSnapshot, SettingEntry, Template, TemplateVersion, Variable,
    VersionReason, SUPPORTED_BACKUP_PROFILES,
};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::Path;

pub(crate) fn gen_id() -> String {
    let bytes = uuid::Uuid::new_v4().into_bytes();
    format!(
        "{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]
    )
}

pub(crate) fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// Input fields for creating a new [`Template`] via [`LabelStore::create_template`].
#[derive(Debug, Clone)]
pub struct NewTemplate {
    pub name: String,
    pub mode: LabelMode,
    pub canvas_json: Option<String>,
    pub html: Option<String>,
    pub variables: Vec<Variable>,
    pub label_profile: String,
    pub display_orientation: LabelDisplayOrientation,
    pub corner_style: LabelCornerStyle,
    pub density: u8,
    pub print_rows: Vec<BTreeMap<String, String>>,
    pub variable_text: Option<String>,
    pub category: Option<String>,
    pub favorite: Option<bool>,
    pub material_config_id: Option<String>,
}

/// Partial patch for updating an existing [`Template`] via [`LabelStore::update_template`].
#[derive(Debug, Clone, Default)]
pub struct TemplatePatch {
    pub name: Option<String>,
    pub mode: Option<LabelMode>,
    pub canvas_json: Option<Option<String>>,
    pub html: Option<Option<String>>,
    pub variables: Option<Vec<Variable>>,
    pub label_profile: Option<String>,
    pub display_orientation: Option<LabelDisplayOrientation>,
    pub corner_style: Option<LabelCornerStyle>,
    pub density: Option<u8>,
    pub print_rows: Option<Vec<BTreeMap<String, String>>>,
    pub variable_text: Option<Option<String>>,
    pub category: Option<Option<String>>,
    pub favorite: Option<bool>,
    pub material_config_id: Option<Option<String>>,
}

/// Input fields for creating a new [`PersonalIcon`] via [`LabelStore::create_personal_icon`].
#[derive(Debug, Clone)]
pub struct NewPersonalIcon {
    pub name: String,
    pub categories: Vec<String>,
    pub favorite: bool,
    pub original_png: String,
    pub original_svg: Option<String>,
    pub source_format: Option<IconSourceFormat>,
    pub width: u32,
    pub height: u32,
    pub source: IconSource,
    pub generation: Option<IconGenerationMetadata>,
    pub processing_parameters: IconProcessingParameters,
}

/// Partial patch for updating an existing [`PersonalIcon`] via [`LabelStore::update_personal_icon`].
#[derive(Debug, Clone, Default)]
pub struct PersonalIconPatch {
    pub name: Option<String>,
    pub categories: Option<Vec<String>>,
    pub favorite: Option<bool>,
    pub generation: Option<Option<IconGenerationMetadata>>,
    pub processing_parameters: Option<IconProcessingParameters>,
}

/// Input fields for recording a [`PrintJobRecord`] via [`LabelStore::save_print_job`].
#[derive(Debug, Clone)]
pub struct NewPrintJob {
    pub template_id: String,
    pub printed_at: Option<String>,
    pub variables_used: BTreeMap<String, String>,
    pub bitmap_png_b64: Option<String>,
    pub printer_name: String,
    pub success: bool,
    pub error: Option<String>,
}

/// Paginated print history response matching `PrintHistoryResponse` in `db.ts`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PrintHistoryPage {
    pub items: Vec<PrintJobRecord>,
    pub total: usize,
    pub page: u32,
    pub per_page: u32,
}

/// Returns the two built-in default B1 material configs matching `DEFAULT_MATERIAL_CONFIGS` in `material.ts`.
pub fn default_material_configs() -> Vec<MaterialConfig> {
    vec![
        MaterialConfig {
            id: "mat-default-thermal-50x30".to_string(),
            name: "Papel Térmico Padrão 50×30".to_string(),
            profile_id: "simple-50x30".to_string(),
            density: 3,
            offset_x_dots: 0.0,
            offset_y_dots: 0.0,
            notes: Some(
                "Configuração padrão medida na calibração física G1.3 da B1.".to_string(),
            ),
            origin: MaterialOrigin::Default,
            test_status: MaterialTestStatus::TestedOk,
            created_at: "2026-10-24T00:00:00.000Z".to_string(),
            updated_at: "2026-10-24T00:00:00.000Z".to_string(),
            extra: BTreeMap::new(),
        },
        MaterialConfig {
            id: "mat-default-cable-40x30".to_string(),
            name: "Etiqueta Tipo Cabo 40×30".to_string(),
            profile_id: "cable-40x30".to_string(),
            density: 3,
            offset_x_dots: 0.0,
            offset_y_dots: 0.0,
            notes: Some("Material para identificação de cabos e fios de rede.".to_string()),
            origin: MaterialOrigin::Default,
            test_status: MaterialTestStatus::Untested,
            created_at: "2026-10-26T00:00:00.000Z".to_string(),
            updated_at: "2026-10-26T00:00:00.000Z".to_string(),
            extra: BTreeMap::new(),
        },
    ]
}

/// Persistent SQLite storage engine for NIIMBOT B1 Label Studio.
pub struct LabelStore {
    pub(crate) conn: Connection,
}

impl LabelStore {
    /// Opens (or initializes) the SQLite store at the default `%APPDATA%` location via `directories`.
    pub fn open_default() -> Result<Self> {
        let path = default_db_path()?;
        Self::open(path)
    }

    /// Opens (or initializes) the SQLite store at an explicit filesystem path using WAL mode and migrations.
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let conn = open_and_migrate(Some(path.as_ref()))?;
        Ok(Self { conn })
    }

    /// Opens an ephemeral in-memory SQLite store (ideal for tests and offline validation).
    pub fn open_in_memory() -> Result<Self> {
        let conn = open_and_migrate(None)?;
        Ok(Self { conn })
    }

    /// Returns the current SQLite `PRAGMA user_version`.
    pub fn schema_version(&self) -> Result<i64> {
        let v: i64 = self
            .conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))?;
        Ok(v)
    }

    /// Returns the active SQLite `PRAGMA journal_mode` (e.g. `"wal"` for file-backed stores).
    pub fn journal_mode(&self) -> Result<String> {
        let mode: String = self
            .conn
            .query_row("PRAGMA journal_mode", [], |row| row.get(0))?;
        Ok(mode)
    }

    // -------------------------------------------------------------------------
    // Templates
    // -------------------------------------------------------------------------

    pub fn list_templates(&self) -> Result<Vec<Template>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, mode, canvas_json, html, variables_json, label_profile,
                    display_orientation, corner_style, density, print_rows_json,
                    variable_text, category, favorite, material_config_id,
                    created_at, updated_at, extra_json
             FROM templates
             ORDER BY rowid ASC",
        )?;
        let rows = stmt.query_map([], row_to_template)?;
        let mut out = Vec::new();
        for item in rows {
            out.push(item??);
        }
        Ok(out)
    }

    pub fn get_template(&self, id: &str) -> Result<Option<Template>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, mode, canvas_json, html, variables_json, label_profile,
                    display_orientation, corner_style, density, print_rows_json,
                    variable_text, category, favorite, material_config_id,
                    created_at, updated_at, extra_json
             FROM templates WHERE id = ?1",
        )?;
        match stmt.query_row([id], row_to_template).optional()? {
            Some(res) => Ok(Some(res?)),
            None => Ok(None),
        }
    }

    pub fn create_template(&mut self, input: NewTemplate) -> Result<Template> {
        let name = input.name.trim();
        if name.is_empty() {
            return Err(StoreError::Validation(
                "O nome do modelo não pode ser vazio.".to_string(),
            ));
        }
        if !SUPPORTED_BACKUP_PROFILES.contains(&input.label_profile.as_str()) {
            return Err(StoreError::Validation(format!(
                "Perfil de etiqueta não suportado: \"{}\".",
                input.label_profile
            )));
        }
        if let Some(cj) = &input.canvas_json {
            parse_canvas_json(cj)?;
        }

        let now = now_iso();
        let category = input
            .category
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Outros")
            .to_string();

        let template = Template {
            id: gen_id(),
            name: name.to_string(),
            mode: input.mode,
            canvas_json: input.canvas_json,
            html: input.html,
            variables: input.variables,
            label_profile: input.label_profile,
            display_orientation: input.display_orientation,
            corner_style: input.corner_style,
            density: input.density.clamp(1, 5),
            print_rows: input.print_rows,
            variable_text: input.variable_text,
            category: Some(category),
            favorite: Some(input.favorite.unwrap_or(false)),
            material_config_id: input.material_config_id,
            created_at: now.clone(),
            updated_at: now,
            extra: BTreeMap::new(),
        };

        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        upsert_template_tx(&tx, &template)?;
        tx.commit()?;
        Ok(template)
    }

    pub fn update_template(&mut self, id: &str, patch: TemplatePatch) -> Result<Template> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let updated = update_template_tx(&tx, id, patch)?;
        tx.commit()?;
        Ok(updated)
    }

    /// Atomically updates a template, records an immutable version snapshot (deduplicated against
    /// the latest version), and optionally deletes its draft inside a single SQLite transaction.
    pub fn save_template_with_version(
        &mut self,
        id: &str,
        patch: TemplatePatch,
        reason: VersionReason,
        delete_draft: bool,
    ) -> Result<(Template, Option<TemplateVersion>)> {
        self.save_template_with_version_hook(id, patch, reason, delete_draft, || Ok(()))
    }

    /// Same as [`Self::save_template_with_version`], with a deterministic pre-commit hook for
    /// atomicity/rollback verification in tests.
    #[doc(hidden)]
    pub fn save_template_with_version_hook<F>(
        &mut self,
        id: &str,
        patch: TemplatePatch,
        reason: VersionReason,
        delete_draft: bool,
        mut before_commit: F,
    ) -> Result<(Template, Option<TemplateVersion>)>
    where
        F: FnMut() -> Result<()>,
    {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let updated = update_template_tx(&tx, id, patch)?;
        let version = create_template_version_tx(&tx, &updated, reason)?;
        if delete_draft {
            tx.execute("DELETE FROM drafts WHERE id = ?1", [id])?;
        }
        before_commit()?;
        tx.commit()?;
        Ok((updated, version))
    }

    pub fn delete_template(&mut self, id: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM templates WHERE id = ?1", [id])?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Drafts
    // -------------------------------------------------------------------------

    pub fn save_draft(&mut self, id: &str, patch: Value) -> Result<DraftRecord> {
        let patch_obj = match patch {
            Value::Object(map) => map,
            _ => {
                return Err(StoreError::Validation(
                    "O rascunho deve ser um objeto JSON.".to_string(),
                ))
            }
        };

        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let existing = get_draft_tx(&tx, id)?;
        let mut merged_map = match existing.as_ref().map(|d| &d.data) {
            Some(Value::Object(map)) => map.clone(),
            _ => serde_json::Map::new(),
        };
        for (k, v) in patch_obj {
            merged_map.insert(k, v);
        }
        let draft = DraftRecord {
            id: id.to_string(),
            data: Value::Object(merged_map),
            updated_at: now_iso(),
            extra: existing.map(|d| d.extra).unwrap_or_default(),
        };
        upsert_draft_tx(&tx, &draft)?;
        tx.commit()?;
        Ok(draft)
    }

    pub fn get_draft(&self, id: &str) -> Result<Option<DraftRecord>> {
        get_draft_tx(&self.conn, id)
    }

    pub fn list_drafts(&self) -> Result<Vec<DraftRecord>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, data_json, updated_at, extra_json FROM drafts ORDER BY rowid ASC")?;
        let rows = stmt.query_map([], row_to_draft)?;
        let mut out = Vec::new();
        for item in rows {
            out.push(item??);
        }
        Ok(out)
    }

    pub fn delete_draft(&mut self, id: &str) -> Result<()> {
        self.conn.execute("DELETE FROM drafts WHERE id = ?1", [id])?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Template Versions (immutable + content deduplication + atomic restore)
    // -------------------------------------------------------------------------

    pub fn list_template_versions(&self, template_id: &str) -> Result<Vec<TemplateVersion>> {
        list_template_versions_tx(&self.conn, template_id)
    }

    pub fn create_template_version(
        &mut self,
        template: &Template,
        reason: VersionReason,
    ) -> Result<Option<TemplateVersion>> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let version = create_template_version_tx(&tx, template, reason)?;
        tx.commit()?;
        Ok(version)
    }

    pub fn delete_template_version(&mut self, id: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM template_versions WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn restore_template_version(
        &mut self,
        template_id: &str,
        version_id: &str,
    ) -> Result<(Template, TemplateVersion)> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;

        let target_version = {
            let mut stmt = tx.prepare(
                "SELECT id, template_id, version_number, name, label_profile, mode,
                        display_orientation, density, corner_style, material_config_id,
                        canvas_json, html_content, variables_json, variable_text,
                        print_rows_json, created_at, reason, extra_json
                 FROM template_versions WHERE id = ?1",
            )?;
            stmt.query_row([version_id], row_to_template_version)
                .optional()?
                .transpose()?
                .ok_or_else(|| StoreError::NotFound(format!("Versão {version_id} não encontrada.")))?
        };

        if target_version.template_id != template_id {
            return Err(StoreError::Validation(format!(
                "A versão {version_id} pertence ao modelo {}, não a {template_id}.",
                target_version.template_id
            )));
        }

        let current_template = {
            let mut stmt = tx.prepare(
                "SELECT id, name, mode, canvas_json, html, variables_json, label_profile,
                        display_orientation, corner_style, density, print_rows_json,
                        variable_text, category, favorite, material_config_id,
                        created_at, updated_at, extra_json
                 FROM templates WHERE id = ?1",
            )?;
            stmt.query_row([template_id], row_to_template)
                .optional()?
                .transpose()?
        };

        let all_versions = list_template_versions_tx(&tx, template_id)?;
        let latest = all_versions.first();
        let max_num = all_versions
            .iter()
            .map(|v| v.version_number)
            .max()
            .unwrap_or(0);

        let now = now_iso();
        let mut created_recovery = false;

        if let Some(ref cur) = current_template {
            let differs = latest.is_none_or(|l| !is_same_version_content(cur, l));
            if differs {
                let recovery_num = latest.map_or(1, |l| l.version_number.saturating_add(1));
                let recovery_ver = create_version_snapshot(
                    cur,
                    recovery_num,
                    VersionReason::Manual,
                    gen_id(),
                    now.clone(),
                );
                let recovery_hash = version_content_hash(cur);
                insert_template_version_tx(&tx, &recovery_ver, &recovery_hash)?;
                created_recovery = true;
            }
        }

        let restored =
            reconstruct_template_from_version(&target_version, current_template.as_ref(), &now);
        upsert_template_tx(&tx, &restored)?;
        tx.execute("DELETE FROM drafts WHERE id = ?1", [template_id])?;

        let next_num = max_num.saturating_add(if created_recovery { 2 } else { 1 });
        let new_version =
            create_version_snapshot(&restored, next_num, VersionReason::Restore, gen_id(), now);
        let new_hash = version_content_hash(&restored);
        insert_template_version_tx(&tx, &new_version, &new_hash)?;

        tx.commit()?;
        Ok((restored, new_version))
    }

    // -------------------------------------------------------------------------
    // Personal Icons
    // -------------------------------------------------------------------------

    pub fn list_personal_icons(&self) -> Result<Vec<PersonalIcon>> {
        list_personal_icons_tx(&self.conn)
    }

    pub fn get_personal_icon(&self, id: &str) -> Result<Option<PersonalIcon>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, categories_json, favorite, original_png, original_svg,
                    source_format, width, height, source, generation_json,
                    processing_parameters_json, created_at, updated_at, extra_json
             FROM personal_icons WHERE id = ?1",
        )?;
        match stmt.query_row([id], row_to_personal_icon).optional()? {
            Some(res) => Ok(Some(res?)),
            None => Ok(None),
        }
    }

    pub fn create_personal_icon(&mut self, input: NewPersonalIcon) -> Result<PersonalIcon> {
        let name = normalize_personal_icon_name(&input.name)?;
        let categories = normalize_personal_icon_categories(&input.categories)?;
        validate_personal_icon_png_data_uri(&input.original_png)?;
        let sanitized_svg = match input.original_svg {
            Some(ref svg) => Some(validate_personal_icon_svg(svg)?.sanitized_svg),
            None => None,
        };
        validate_processing_parameters(&input.processing_parameters)?;
        if input.width > 0 || input.height > 0 {
            label_core::limits::validate_raster_dims(input.width, input.height)?;
        }

        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let existing = list_personal_icons_tx(&tx)?;
        assert_unique_personal_icon_name(&name, &existing, None)?;

        let now = now_iso();
        let icon = PersonalIcon {
            id: gen_id(),
            name,
            categories,
            favorite: input.favorite,
            original_png: input.original_png,
            original_svg: sanitized_svg,
            source_format: input.source_format,
            width: input.width,
            height: input.height,
            source: input.source,
            generation: input.generation,
            processing_parameters: input.processing_parameters,
            created_at: now.clone(),
            updated_at: now,
            extra: BTreeMap::new(),
        };
        upsert_personal_icon_tx(&tx, &icon)?;
        tx.commit()?;
        Ok(icon)
    }

    pub fn update_personal_icon(
        &mut self,
        id: &str,
        patch: PersonalIconPatch,
    ) -> Result<PersonalIcon> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let existing_all = list_personal_icons_tx(&tx)?;
        let mut current = existing_all
            .iter()
            .find(|i| i.id == id)
            .cloned()
            .ok_or_else(|| StoreError::NotFound(format!("Ícone pessoal {id} não encontrado.")))?;

        if let Some(name) = patch.name {
            let normalized = normalize_personal_icon_name(&name)?;
            assert_unique_personal_icon_name(&normalized, &existing_all, Some(id))?;
            current.name = normalized;
        }
        if let Some(categories) = patch.categories {
            current.categories = normalize_personal_icon_categories(&categories)?;
        }
        if let Some(fav) = patch.favorite {
            current.favorite = fav;
        }
        if let Some(gen) = patch.generation {
            current.generation = gen;
        }
        if let Some(params) = patch.processing_parameters {
            validate_processing_parameters(&params)?;
            current.processing_parameters = params;
        }
        current.updated_at = now_iso();

        upsert_personal_icon_tx(&tx, &current)?;
        tx.commit()?;
        Ok(current)
    }

    pub fn delete_personal_icon(&mut self, id: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM personal_icons WHERE id = ?1", [id])?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Material Configs (E15 - G10.1)
    // -------------------------------------------------------------------------

    /// Lists material configurations, seeding [`default_material_configs`] if empty (matching `db.ts`).
    pub fn list_material_configs(&mut self) -> Result<Vec<MaterialConfig>> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut items = list_material_configs_tx(&tx)?;
        if items.is_empty() {
            let defaults = default_material_configs();
            for mat in &defaults {
                upsert_material_config_tx(&tx, mat)?;
            }
            items = defaults;
        }
        tx.commit()?;
        Ok(items)
    }

    pub fn get_material_config(&self, id: &str) -> Result<Option<MaterialConfig>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, profile_id, density, offset_x_dots, offset_y_dots,
                    notes, origin, test_status, created_at, updated_at, extra_json
             FROM material_configs WHERE id = ?1",
        )?;
        match stmt.query_row([id], row_to_material_config).optional()? {
            Some(res) => Ok(Some(res?)),
            None => Ok(None),
        }
    }

    pub fn save_material_config(&mut self, config: MaterialConfig) -> Result<()> {
        let check = validate_material_config(&config, &SUPPORTED_BACKUP_PROFILES);
        if !check.valid {
            return Err(StoreError::Core(label_core::LabelError::InvalidMaterial(
                check.errors.join(" "),
            )));
        }
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        upsert_material_config_tx(&tx, &config)?;
        tx.commit()?;
        Ok(())
    }

    pub fn delete_material_config(&mut self, id: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM material_configs WHERE id = ?1", [id])?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Settings
    // -------------------------------------------------------------------------

    pub fn get_setting(&self, key: &str) -> Result<Option<String>> {
        let val = self
            .conn
            .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| {
                r.get::<_, String>(0)
            })
            .optional()?;
        Ok(val)
    }

    pub fn set_setting(&mut self, key: &str, value: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn delete_setting(&mut self, key: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM settings WHERE key = ?1", [key])?;
        Ok(())
    }

    pub fn list_settings(&self) -> Result<Vec<SettingEntry>> {
        list_settings_tx(&self.conn)
    }

    // -------------------------------------------------------------------------
    // Print History
    // -------------------------------------------------------------------------

    pub fn save_print_job(&mut self, input: NewPrintJob) -> Result<PrintJobRecord> {
        let job = PrintJobRecord {
            id: gen_id(),
            template_id: input.template_id,
            printed_at: input.printed_at.unwrap_or_else(now_iso),
            variables_used: input.variables_used,
            bitmap_png_b64: input.bitmap_png_b64,
            printer_name: input.printer_name,
            success: input.success,
            error: input.error,
            extra: BTreeMap::new(),
        };
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        upsert_print_job_tx(&tx, &job)?;
        tx.commit()?;
        Ok(job)
    }

    pub fn get_print_history(&self, page: u32, per_page: u32) -> Result<PrintHistoryPage> {
        let page = page.max(1);
        let per_page = per_page.clamp(1, 500);
        let offset = i64::from(page.saturating_sub(1)).saturating_mul(i64::from(per_page));
        let limit = i64::from(per_page);

        let total_i64: i64 =
            self.conn
                .query_row("SELECT COUNT(*) FROM print_history", [], |r| r.get(0))?;
        let total = usize::try_from(total_i64).unwrap_or(0);

        let mut stmt = self.conn.prepare(
            "SELECT id, template_id, printed_at, variables_used_json, bitmap_png_b64,
                    printer_name, success, error, extra_json
             FROM print_history
             ORDER BY printed_at DESC, rowid DESC
             LIMIT ?1 OFFSET ?2",
        )?;
        let rows = stmt.query_map(params![limit, offset], row_to_print_job)?;
        let mut items = Vec::new();
        for item in rows {
            items.push(item??);
        }

        Ok(PrintHistoryPage {
            items,
            total,
            page,
            per_page,
        })
    }

    // -------------------------------------------------------------------------
    // Print Basket
    // -------------------------------------------------------------------------

    pub fn list_basket_items(&self) -> Result<Vec<BasketItem>> {
        list_basket_items_tx(&self.conn)
    }

    pub fn get_basket_summary(&self) -> Result<BasketSummary> {
        let items = self.list_basket_items()?;
        Ok(summarize_basket(&items))
    }

    pub fn add_basket_item(&mut self, input: NewBasketItem) -> Result<BasketItem> {
        validate_basket_bitmap(&input.bitmap, input.bitmap_width, input.bitmap_height)?;

        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let existing = list_basket_items_tx(&tx)?;
        validate_basket_compatibility(&existing, &input.label_profile, input.display_orientation)?;

        let next_pos: i64 = tx.query_row(
            "SELECT COALESCE(MAX(position) + 1, 0) FROM print_basket_items",
            [],
            |r| r.get(0),
        )?;

        let item = BasketItem {
            id: format!("item-{}", gen_id()),
            template_id: input.template_id,
            template_name: input.template_name,
            label_profile: input.label_profile,
            display_orientation: input.display_orientation,
            density: clamp_density(input.density),
            quantity: clamp_quantity(input.quantity),
            variable_values: input.variable_values,
            canvas_json: input.canvas_json,
            bitmap: input.bitmap,
            bitmap_width: input.bitmap_width,
            bitmap_height: input.bitmap_height,
            preflight_warnings: input.preflight_warnings,
            status: BasketItemStatus::Pending,
            error_message: None,
            created_at: now_iso(),
        };

        let orient_json = serde_json::to_string(&item.display_orientation)?;
        let vars_json = serde_json::to_string(&item.variable_values)?;
        let warnings_json = serde_json::to_string(&item.preflight_warnings)?;

        tx.execute(
            "INSERT INTO print_basket_items (
                id, position, template_id, template_name, label_profile, display_orientation,
                density, quantity, variable_values_json, canvas_json, bitmap, bitmap_width,
                bitmap_height, preflight_warnings_json, status, error_message, created_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
            params![
                item.id,
                next_pos,
                item.template_id,
                item.template_name,
                item.label_profile,
                orient_json.trim_matches('"'),
                i64::from(item.density),
                i64::from(item.quantity),
                vars_json,
                item.canvas_json,
                item.bitmap,
                i64::from(item.bitmap_width),
                i64::from(item.bitmap_height),
                warnings_json,
                item.status.as_str(),
                item.error_message,
                item.created_at,
            ],
        )?;
        tx.commit()?;
        Ok(item)
    }

    pub fn reorder_basket_items(&mut self, from_index: usize, to_index: usize) -> Result<Vec<BasketItem>> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut items = list_basket_items_tx(&tx)?;
        if from_index < items.len() && to_index < items.len() && from_index != to_index {
            let moved = items.remove(from_index);
            items.insert(to_index, moved);
            for (idx, it) in items.iter().enumerate() {
                tx.execute(
                    "UPDATE print_basket_items SET position = ?1 WHERE id = ?2",
                    params![idx as i64, it.id],
                )?;
            }
        }
        tx.commit()?;
        Ok(items)
    }

    pub fn remove_basket_item(&mut self, id: &str) -> Result<()> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute("DELETE FROM print_basket_items WHERE id = ?1", [id])?;
        let remaining = list_basket_items_tx(&tx)?;
        for (idx, it) in remaining.iter().enumerate() {
            tx.execute(
                "UPDATE print_basket_items SET position = ?1 WHERE id = ?2",
                params![idx as i64, it.id],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn update_basket_item_quantity(&mut self, id: &str, quantity: u32) -> Result<()> {
        let valid = clamp_quantity(quantity);
        let affected = self.conn.execute(
            "UPDATE print_basket_items SET quantity = ?1 WHERE id = ?2",
            params![i64::from(valid), id],
        )?;
        if affected == 0 {
            return Err(StoreError::NotFound(format!("Item da cesta {id}")));
        }
        Ok(())
    }

    pub fn update_basket_item_density(&mut self, id: &str, density: u8) -> Result<()> {
        let valid = clamp_density(density);
        let affected = self.conn.execute(
            "UPDATE print_basket_items SET density = ?1 WHERE id = ?2",
            params![i64::from(valid), id],
        )?;
        if affected == 0 {
            return Err(StoreError::NotFound(format!("Item da cesta {id}")));
        }
        Ok(())
    }

    pub fn set_basket_item_status(
        &mut self,
        id: &str,
        status: BasketItemStatus,
        error_message: Option<&str>,
    ) -> Result<()> {
        let affected = self.conn.execute(
            "UPDATE print_basket_items SET status = ?1, error_message = ?2 WHERE id = ?3",
            params![status.as_str(), error_message, id],
        )?;
        if affected == 0 {
            return Err(StoreError::NotFound(format!("Item da cesta {id}")));
        }
        Ok(())
    }

    pub fn clear_basket(&mut self) -> Result<()> {
        self.conn.execute("DELETE FROM print_basket_items", [])?;
        Ok(())
    }

    /// Executes queued basket items sequentially via `send_fn`, persisting state transitions and
    /// stopping immediately on the first error (Rule E13: remaining items stay `pending`).
    pub fn execute_basket_print<F>(&mut self, mut send_fn: F) -> Result<BasketExecutionReport>
    where
        F: FnMut(&BasketItem) -> std::result::Result<(), String>,
    {
        let items = self.list_basket_items()?;
        let mut completed_count = 0usize;
        let mut failed_item_id = None;
        let mut stopped = false;

        for item in &items {
            if item.status == BasketItemStatus::Completed {
                completed_count += 1;
                continue;
            }

            self.set_basket_item_status(&item.id, BasketItemStatus::Sending, None)?;
            let mut sending_item = item.clone();
            sending_item.status = BasketItemStatus::Sending;

            match send_fn(&sending_item) {
                Ok(()) => {
                    self.set_basket_item_status(&item.id, BasketItemStatus::Completed, None)?;
                    completed_count += 1;
                }
                Err(err_msg) => {
                    self.set_basket_item_status(
                        &item.id,
                        BasketItemStatus::Failed,
                        Some(&err_msg),
                    )?;
                    failed_item_id = Some(item.id.clone());
                    stopped = true;
                    break;
                }
            }
        }

        let final_items = self.list_basket_items()?;
        Ok(BasketExecutionReport {
            completed_count,
            failed_item_id,
            stopped,
            final_items,
        })
    }

    // -------------------------------------------------------------------------
    // Snapshot (matches getBackupSnapshot in db.ts)
    // -------------------------------------------------------------------------

    /// Reads a raw consistent snapshot across all backup collections without mutating defaults.
    pub fn raw_snapshot(&self) -> Result<RawDbSnapshot> {
        let templates = self.list_templates()?;
        let drafts = self.list_drafts()?;
        let personal_icons = self.list_personal_icons()?;
        let mut stmt = self.conn.prepare(
            "SELECT id, template_id, version_number, name, label_profile, mode,
                    display_orientation, density, corner_style, material_config_id,
                    canvas_json, html_content, variables_json, variable_text,
                    print_rows_json, created_at, reason, extra_json
             FROM template_versions
             ORDER BY rowid ASC",
        )?;
        let ver_rows = stmt.query_map([], row_to_template_version)?;
        let mut template_versions = Vec::new();
        for item in ver_rows {
            template_versions.push(item??);
        }
        let material_configs = list_material_configs_tx(&self.conn)?;
        let settings = self.list_settings()?;
        let mut ph_stmt = self.conn.prepare(
            "SELECT id, template_id, printed_at, variables_used_json, bitmap_png_b64,
                    printer_name, success, error, extra_json
             FROM print_history
             ORDER BY rowid ASC",
        )?;
        let ph_rows = ph_stmt.query_map([], row_to_print_job)?;
        let mut print_history = Vec::new();
        for item in ph_rows {
            print_history.push(item??);
        }

        Ok(RawDbSnapshot {
            templates,
            drafts,
            personal_icons,
            template_versions,
            material_configs,
            settings,
            print_history,
        })
    }
}

// =============================================================================
// Internal transaction & SQL mapping helpers
// =============================================================================

pub(crate) fn update_template_tx(
    tx: &Connection,
    id: &str,
    patch: TemplatePatch,
) -> Result<Template> {
    let existing = {
        let mut stmt = tx.prepare(
            "SELECT id, name, mode, canvas_json, html, variables_json, label_profile,
                    display_orientation, corner_style, density, print_rows_json,
                    variable_text, category, favorite, material_config_id,
                    created_at, updated_at, extra_json
             FROM templates WHERE id = ?1",
        )?;
        stmt.query_row([id], row_to_template)
            .optional()?
            .transpose()?
            .ok_or_else(|| StoreError::NotFound(format!("Template {id}")))?
    };

    let mut updated = existing;
    if let Some(name) = patch.name {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(StoreError::Validation(
                "O nome do modelo não pode ser vazio.".to_string(),
            ));
        }
        updated.name = trimmed.to_string();
    }
    if let Some(mode) = patch.mode {
        updated.mode = mode;
    }
    if let Some(cj) = patch.canvas_json {
        if let Some(ref s) = cj {
            parse_canvas_json(s)?;
        }
        updated.canvas_json = cj;
    }
    if let Some(html) = patch.html {
        updated.html = html;
    }
    if let Some(vars) = patch.variables {
        updated.variables = vars;
    }
    if let Some(profile) = patch.label_profile {
        if !SUPPORTED_BACKUP_PROFILES.contains(&profile.as_str()) {
            return Err(StoreError::Validation(format!(
                "Perfil de etiqueta não suportado: \"{profile}\"."
            )));
        }
        updated.label_profile = profile;
    }
    if let Some(orient) = patch.display_orientation {
        updated.display_orientation = orient;
    }
    if let Some(corner) = patch.corner_style {
        updated.corner_style = corner;
    }
    if let Some(density) = patch.density {
        updated.density = density.clamp(1, 5);
    }
    if let Some(rows) = patch.print_rows {
        updated.print_rows = rows;
    }
    if let Some(vt) = patch.variable_text {
        updated.variable_text = vt;
    }
    if let Some(cat) = patch.category {
        updated.category = cat;
    }
    if let Some(fav) = patch.favorite {
        updated.favorite = Some(fav);
    }
    if let Some(mat_id) = patch.material_config_id {
        updated.material_config_id = mat_id;
    }
    updated.updated_at = now_iso();

    upsert_template_tx(tx, &updated)?;
    Ok(updated)
}

pub(crate) fn create_template_version_tx(
    tx: &Connection,
    template: &Template,
    reason: VersionReason,
) -> Result<Option<TemplateVersion>> {
    let existing = list_template_versions_tx(tx, &template.id)?;
    if let Some(latest) = existing.first() {
        if is_same_version_content(template, latest) {
            return Ok(None);
        }
    }
    let next_version = existing
        .first()
        .map_or(1, |v| v.version_number.saturating_add(1));
    let version = create_version_snapshot(template, next_version, reason, gen_id(), now_iso());
    let hash = version_content_hash(template);
    insert_template_version_tx(tx, &version, &hash)?;
    Ok(Some(version))
}

pub(crate) fn upsert_template_tx(conn: &Connection, tpl: &Template) -> Result<()> {
    let mode_str = match tpl.mode {
        LabelMode::Canvas => "canvas",
        LabelMode::Html => "html",
    };
    let orient_str = match tpl.display_orientation {
        LabelDisplayOrientation::Landscape => "landscape",
        LabelDisplayOrientation::Portrait => "portrait",
    };
    let corner_str = match tpl.corner_style {
        LabelCornerStyle::Rect => "rect",
        LabelCornerStyle::Rounded => "rounded",
    };
    let variables_json = serde_json::to_string(&tpl.variables)?;
    let print_rows_json = serde_json::to_string(&tpl.print_rows)?;
    let extra_json = serde_json::to_string(&tpl.extra)?;
    let favorite_int = tpl.favorite.map(i64::from);

    conn.execute(
        "INSERT INTO templates (
            id, name, mode, canvas_json, html, variables_json, label_profile,
            display_orientation, corner_style, density, print_rows_json,
            variable_text, category, favorite, material_config_id,
            created_at, updated_at, extra_json
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            mode = excluded.mode,
            canvas_json = excluded.canvas_json,
            html = excluded.html,
            variables_json = excluded.variables_json,
            label_profile = excluded.label_profile,
            display_orientation = excluded.display_orientation,
            corner_style = excluded.corner_style,
            density = excluded.density,
            print_rows_json = excluded.print_rows_json,
            variable_text = excluded.variable_text,
            category = excluded.category,
            favorite = excluded.favorite,
            material_config_id = excluded.material_config_id,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at,
            extra_json = excluded.extra_json",
        params![
            tpl.id,
            tpl.name,
            mode_str,
            tpl.canvas_json,
            tpl.html,
            variables_json,
            tpl.label_profile,
            orient_str,
            corner_str,
            i64::from(tpl.density),
            print_rows_json,
            tpl.variable_text,
            tpl.category,
            favorite_int,
            tpl.material_config_id,
            tpl.created_at,
            tpl.updated_at,
            extra_json,
        ],
    )?;
    Ok(())
}

pub(crate) fn upsert_draft_tx(conn: &Connection, draft: &DraftRecord) -> Result<()> {
    let data_json = serde_json::to_string(&draft.data)?;
    let extra_json = serde_json::to_string(&draft.extra)?;
    conn.execute(
        "INSERT INTO drafts (id, data_json, updated_at, extra_json)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(id) DO UPDATE SET
            data_json = excluded.data_json,
            updated_at = excluded.updated_at,
            extra_json = excluded.extra_json",
        params![draft.id, data_json, draft.updated_at, extra_json],
    )?;
    Ok(())
}

fn get_draft_tx(conn: &Connection, id: &str) -> Result<Option<DraftRecord>> {
    let mut stmt =
        conn.prepare("SELECT id, data_json, updated_at, extra_json FROM drafts WHERE id = ?1")?;
    match stmt.query_row([id], row_to_draft).optional()? {
        Some(res) => Ok(Some(res?)),
        None => Ok(None),
    }
}

pub(crate) fn insert_template_version_tx(
    conn: &Connection,
    ver: &TemplateVersion,
    content_hash: &str,
) -> Result<()> {
    let mode_str = match ver.mode {
        LabelMode::Canvas => "canvas",
        LabelMode::Html => "html",
    };
    let orient_str = match ver.display_orientation {
        LabelDisplayOrientation::Landscape => "landscape",
        LabelDisplayOrientation::Portrait => "portrait",
    };
    let corner_str = match ver.corner_style {
        LabelCornerStyle::Rect => "rect",
        LabelCornerStyle::Rounded => "rounded",
    };
    let variables_json = ver
        .variables
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;
    let print_rows_json = ver
        .print_rows
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;
    let reason_str = ver.reason.map(|r| match r {
        VersionReason::Save => "save",
        VersionReason::Restore => "restore",
        VersionReason::Manual => "manual",
    });
    let extra_json = serde_json::to_string(&ver.extra)?;

    conn.execute(
        "INSERT INTO template_versions (
            id, template_id, version_number, name, label_profile, mode,
            display_orientation, density, corner_style, material_config_id,
            canvas_json, html_content, variables_json, variable_text,
            print_rows_json, created_at, reason, content_hash, extra_json
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)
         ON CONFLICT(id) DO UPDATE SET
            template_id = excluded.template_id,
            version_number = excluded.version_number,
            name = excluded.name,
            label_profile = excluded.label_profile,
            mode = excluded.mode,
            display_orientation = excluded.display_orientation,
            density = excluded.density,
            corner_style = excluded.corner_style,
            material_config_id = excluded.material_config_id,
            canvas_json = excluded.canvas_json,
            html_content = excluded.html_content,
            variables_json = excluded.variables_json,
            variable_text = excluded.variable_text,
            print_rows_json = excluded.print_rows_json,
            created_at = excluded.created_at,
            reason = excluded.reason,
            content_hash = excluded.content_hash,
            extra_json = excluded.extra_json",
        params![
            ver.id,
            ver.template_id,
            i64::from(ver.version_number),
            ver.name,
            ver.label_profile,
            mode_str,
            orient_str,
            i64::from(ver.density),
            corner_str,
            ver.material_config_id,
            ver.canvas_json,
            ver.html_content,
            variables_json,
            ver.variable_text,
            print_rows_json,
            ver.created_at,
            reason_str,
            content_hash,
            extra_json,
        ],
    )?;
    Ok(())
}

pub(crate) fn insert_template_version_auto_hash_tx(
    conn: &Connection,
    ver: &TemplateVersion,
) -> Result<()> {
    let hash = template_version_content_hash(ver);
    insert_template_version_tx(conn, ver, &hash)
}

fn list_template_versions_tx(conn: &Connection, template_id: &str) -> Result<Vec<TemplateVersion>> {
    let mut stmt = conn.prepare(
        "SELECT id, template_id, version_number, name, label_profile, mode,
                display_orientation, density, corner_style, material_config_id,
                canvas_json, html_content, variables_json, variable_text,
                print_rows_json, created_at, reason, extra_json
         FROM template_versions
         WHERE template_id = ?1
         ORDER BY version_number DESC, rowid DESC",
    )?;
    let rows = stmt.query_map([template_id], row_to_template_version)?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item??);
    }
    Ok(out)
}

pub(crate) fn upsert_personal_icon_tx(conn: &Connection, icon: &PersonalIcon) -> Result<()> {
    let categories_json = serde_json::to_string(&icon.categories)?;
    let source_format_str = icon
        .source_format
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?
        .map(|s| s.trim_matches('"').to_string());
    let source_json = serde_json::to_string(&icon.source)?;
    let source_str = source_json.trim_matches('"').to_string();
    let generation_json = icon
        .generation
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;
    let processing_parameters_json = serde_json::to_string(&icon.processing_parameters)?;
    let extra_json = serde_json::to_string(&icon.extra)?;

    conn.execute(
        "INSERT INTO personal_icons (
            id, name, categories_json, favorite, original_png, original_svg,
            source_format, width, height, source, generation_json,
            processing_parameters_json, created_at, updated_at, extra_json
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            categories_json = excluded.categories_json,
            favorite = excluded.favorite,
            original_png = excluded.original_png,
            original_svg = excluded.original_svg,
            source_format = excluded.source_format,
            width = excluded.width,
            height = excluded.height,
            source = excluded.source,
            generation_json = excluded.generation_json,
            processing_parameters_json = excluded.processing_parameters_json,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at,
            extra_json = excluded.extra_json",
        params![
            icon.id,
            icon.name,
            categories_json,
            i64::from(icon.favorite),
            icon.original_png,
            icon.original_svg,
            source_format_str,
            i64::from(icon.width),
            i64::from(icon.height),
            source_str,
            generation_json,
            processing_parameters_json,
            icon.created_at,
            icon.updated_at,
            extra_json,
        ],
    )?;
    Ok(())
}

fn list_personal_icons_tx(conn: &Connection) -> Result<Vec<PersonalIcon>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, categories_json, favorite, original_png, original_svg,
                source_format, width, height, source, generation_json,
                processing_parameters_json, created_at, updated_at, extra_json
         FROM personal_icons
         ORDER BY rowid ASC",
    )?;
    let rows = stmt.query_map([], row_to_personal_icon)?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item??);
    }
    Ok(out)
}

pub(crate) fn upsert_material_config_tx(conn: &Connection, mat: &MaterialConfig) -> Result<()> {
    let origin_str = match mat.origin {
        MaterialOrigin::LocalCreated => "local_created",
        MaterialOrigin::ImportedPackage => "imported_package",
        MaterialOrigin::Default => "default",
    };
    let status_str = match mat.test_status {
        MaterialTestStatus::Untested => "untested",
        MaterialTestStatus::TestedOk => "tested_ok",
        MaterialTestStatus::TestedFailed => "tested_failed",
    };
    let extra_json = serde_json::to_string(&mat.extra)?;

    conn.execute(
        "INSERT INTO material_configs (
            id, name, profile_id, density, offset_x_dots, offset_y_dots,
            notes, origin, test_status, created_at, updated_at, extra_json
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            profile_id = excluded.profile_id,
            density = excluded.density,
            offset_x_dots = excluded.offset_x_dots,
            offset_y_dots = excluded.offset_y_dots,
            notes = excluded.notes,
            origin = excluded.origin,
            test_status = excluded.test_status,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at,
            extra_json = excluded.extra_json",
        params![
            mat.id,
            mat.name,
            mat.profile_id,
            mat.density,
            mat.offset_x_dots,
            mat.offset_y_dots,
            mat.notes,
            origin_str,
            status_str,
            mat.created_at,
            mat.updated_at,
            extra_json,
        ],
    )?;
    Ok(())
}

fn list_material_configs_tx(conn: &Connection) -> Result<Vec<MaterialConfig>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, profile_id, density, offset_x_dots, offset_y_dots,
                notes, origin, test_status, created_at, updated_at, extra_json
         FROM material_configs
         ORDER BY rowid ASC",
    )?;
    let rows = stmt.query_map([], row_to_material_config)?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item??);
    }
    Ok(out)
}

pub(crate) fn upsert_print_job_tx(conn: &Connection, job: &PrintJobRecord) -> Result<()> {
    let vars_json = serde_json::to_string(&job.variables_used)?;
    let extra_json = serde_json::to_string(&job.extra)?;
    conn.execute(
        "INSERT INTO print_history (
            id, template_id, printed_at, variables_used_json, bitmap_png_b64,
            printer_name, success, error, extra_json
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET
            template_id = excluded.template_id,
            printed_at = excluded.printed_at,
            variables_used_json = excluded.variables_used_json,
            bitmap_png_b64 = excluded.bitmap_png_b64,
            printer_name = excluded.printer_name,
            success = excluded.success,
            error = excluded.error,
            extra_json = excluded.extra_json",
        params![
            job.id,
            job.template_id,
            job.printed_at,
            vars_json,
            job.bitmap_png_b64,
            job.printer_name,
            i64::from(job.success),
            job.error,
            extra_json,
        ],
    )?;
    Ok(())
}

fn list_settings_tx(conn: &Connection) -> Result<Vec<SettingEntry>> {
    let mut stmt = conn.prepare("SELECT key, value FROM settings ORDER BY rowid ASC")?;
    let rows = stmt.query_map([], |row| {
        Ok(SettingEntry {
            key: row.get(0)?,
            value: row.get(1)?,
        })
    })?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item?);
    }
    Ok(out)
}

fn list_basket_items_tx(conn: &Connection) -> Result<Vec<BasketItem>> {
    let mut stmt = conn.prepare(
        "SELECT id, template_id, template_name, label_profile, display_orientation,
                density, quantity, variable_values_json, canvas_json, bitmap,
                bitmap_width, bitmap_height, preflight_warnings_json, status,
                error_message, created_at
         FROM print_basket_items
         ORDER BY position ASC, rowid ASC",
    )?;
    let rows = stmt.query_map([], row_to_basket_item)?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item??);
    }
    Ok(out)
}

fn parse_mode(s: &str) -> Result<LabelMode> {
    match s {
        "canvas" => Ok(LabelMode::Canvas),
        "html" => Ok(LabelMode::Html),
        other => Err(StoreError::CorruptedDatabase(format!(
            "Modo de template inválido no banco: \"{other}\"."
        ))),
    }
}

fn parse_orientation(s: &str) -> Result<LabelDisplayOrientation> {
    match s {
        "landscape" => Ok(LabelDisplayOrientation::Landscape),
        "portrait" => Ok(LabelDisplayOrientation::Portrait),
        other => Err(StoreError::CorruptedDatabase(format!(
            "Orientação inválida no banco: \"{other}\"."
        ))),
    }
}

fn parse_corner_style(s: &str) -> Result<LabelCornerStyle> {
    match s {
        "rect" => Ok(LabelCornerStyle::Rect),
        "rounded" => Ok(LabelCornerStyle::Rounded),
        other => Err(StoreError::CorruptedDatabase(format!(
            "Estilo de canto inválido no banco: \"{other}\"."
        ))),
    }
}

fn row_to_template(row: &rusqlite::Row<'_>) -> rusqlite::Result<Result<Template>> {
    let id: String = row.get(0)?;
    let name: String = row.get(1)?;
    let mode_s: String = row.get(2)?;
    let canvas_json: Option<String> = row.get(3)?;
    let html: Option<String> = row.get(4)?;
    let variables_json: String = row.get(5)?;
    let label_profile: String = row.get(6)?;
    let orient_s: String = row.get(7)?;
    let corner_s: String = row.get(8)?;
    let density_i64: i64 = row.get(9)?;
    let print_rows_json: String = row.get(10)?;
    let variable_text: Option<String> = row.get(11)?;
    let category: Option<String> = row.get(12)?;
    let favorite_int: Option<i64> = row.get(13)?;
    let material_config_id: Option<String> = row.get(14)?;
    let created_at: String = row.get(15)?;
    let updated_at: String = row.get(16)?;
    let extra_json: String = row.get(17)?;

    Ok((|| {
        let mode = parse_mode(&mode_s)?;
        let display_orientation = parse_orientation(&orient_s)?;
        let corner_style = parse_corner_style(&corner_s)?;
        let density = u8::try_from(density_i64.clamp(0, 255)).unwrap_or(3);
        let variables: Vec<Variable> = serde_json::from_str(&variables_json)?;
        let print_rows: Vec<BTreeMap<String, String>> = serde_json::from_str(&print_rows_json)?;
        let extra: BTreeMap<String, Value> = serde_json::from_str(&extra_json)?;
        Ok(Template {
            id,
            name,
            mode,
            canvas_json,
            html,
            variables,
            label_profile,
            display_orientation,
            corner_style,
            density,
            print_rows,
            variable_text,
            category,
            favorite: favorite_int.map(|v| v != 0),
            material_config_id,
            created_at,
            updated_at,
            extra,
        })
    })())
}

fn row_to_draft(row: &rusqlite::Row<'_>) -> rusqlite::Result<Result<DraftRecord>> {
    let id: String = row.get(0)?;
    let data_json: String = row.get(1)?;
    let updated_at: String = row.get(2)?;
    let extra_json: String = row.get(3)?;
    Ok((|| {
        let data: Value = serde_json::from_str(&data_json)?;
        let extra: BTreeMap<String, Value> = serde_json::from_str(&extra_json)?;
        Ok(DraftRecord {
            id,
            data,
            updated_at,
            extra,
        })
    })())
}

fn row_to_template_version(row: &rusqlite::Row<'_>) -> rusqlite::Result<Result<TemplateVersion>> {
    let id: String = row.get(0)?;
    let template_id: String = row.get(1)?;
    let version_number_i64: i64 = row.get(2)?;
    let name: String = row.get(3)?;
    let label_profile: String = row.get(4)?;
    let mode_s: String = row.get(5)?;
    let orient_s: String = row.get(6)?;
    let density_i64: i64 = row.get(7)?;
    let corner_s: String = row.get(8)?;
    let material_config_id: Option<String> = row.get(9)?;
    let canvas_json: Option<String> = row.get(10)?;
    let html_content: Option<String> = row.get(11)?;
    let variables_json: Option<String> = row.get(12)?;
    let variable_text: Option<String> = row.get(13)?;
    let print_rows_json: Option<String> = row.get(14)?;
    let created_at: String = row.get(15)?;
    let reason_s: Option<String> = row.get(16)?;
    let extra_json: String = row.get(17)?;

    Ok((|| {
        let mode = parse_mode(&mode_s)?;
        let display_orientation = parse_orientation(&orient_s)?;
        let corner_style = parse_corner_style(&corner_s)?;
        let version_number = u32::try_from(version_number_i64.max(0)).unwrap_or(0);
        let density = u8::try_from(density_i64.clamp(0, 255)).unwrap_or(3);
        let variables = variables_json
            .as_deref()
            .map(serde_json::from_str::<Vec<Variable>>)
            .transpose()?;
        let print_rows = print_rows_json
            .as_deref()
            .map(serde_json::from_str::<Vec<BTreeMap<String, String>>>)
            .transpose()?;
        let reason = match reason_s.as_deref() {
            Some("save") => Some(VersionReason::Save),
            Some("restore") => Some(VersionReason::Restore),
            Some("manual") => Some(VersionReason::Manual),
            Some(other) => {
                return Err(StoreError::CorruptedDatabase(format!(
                    "Motivo de versão inválido no banco: \"{other}\"."
                )))
            }
            None => None,
        };
        let extra: BTreeMap<String, Value> = serde_json::from_str(&extra_json)?;

        Ok(TemplateVersion {
            id,
            template_id,
            version_number,
            name,
            label_profile,
            mode,
            display_orientation,
            density,
            corner_style,
            material_config_id,
            canvas_json,
            html_content,
            variables,
            variable_text,
            print_rows,
            created_at,
            reason,
            extra,
        })
    })())
}

fn row_to_personal_icon(row: &rusqlite::Row<'_>) -> rusqlite::Result<Result<PersonalIcon>> {
    let id: String = row.get(0)?;
    let name: String = row.get(1)?;
    let categories_json: String = row.get(2)?;
    let favorite_i64: i64 = row.get(3)?;
    let original_png: String = row.get(4)?;
    let original_svg: Option<String> = row.get(5)?;
    let source_format_s: Option<String> = row.get(6)?;
    let width_i64: i64 = row.get(7)?;
    let height_i64: i64 = row.get(8)?;
    let source_s: String = row.get(9)?;
    let generation_json: Option<String> = row.get(10)?;
    let processing_json: String = row.get(11)?;
    let created_at: String = row.get(12)?;
    let updated_at: String = row.get(13)?;
    let extra_json: String = row.get(14)?;

    Ok((|| {
        let categories: Vec<String> = serde_json::from_str(&categories_json)?;
        let source_format = source_format_s
            .map(|s| serde_json::from_value::<IconSourceFormat>(Value::String(s)))
            .transpose()?;
        let source: IconSource = serde_json::from_value(Value::String(source_s))?;
        let generation = generation_json
            .as_deref()
            .map(serde_json::from_str::<IconGenerationMetadata>)
            .transpose()?;
        let processing_parameters: IconProcessingParameters = serde_json::from_str(&processing_json)?;
        let extra: BTreeMap<String, Value> = serde_json::from_str(&extra_json)?;

        Ok(PersonalIcon {
            id,
            name,
            categories,
            favorite: favorite_i64 != 0,
            original_png,
            original_svg,
            source_format,
            width: u32::try_from(width_i64.max(0)).unwrap_or(0),
            height: u32::try_from(height_i64.max(0)).unwrap_or(0),
            source,
            generation,
            processing_parameters,
            created_at,
            updated_at,
            extra,
        })
    })())
}

fn row_to_material_config(row: &rusqlite::Row<'_>) -> rusqlite::Result<Result<MaterialConfig>> {
    let id: String = row.get(0)?;
    let name: String = row.get(1)?;
    let profile_id: String = row.get(2)?;
    let density: i64 = row.get(3)?;
    let offset_x_dots: f64 = row.get(4)?;
    let offset_y_dots: f64 = row.get(5)?;
    let notes: Option<String> = row.get(6)?;
    let origin_s: String = row.get(7)?;
    let status_s: String = row.get(8)?;
    let created_at: String = row.get(9)?;
    let updated_at: String = row.get(10)?;
    let extra_json: String = row.get(11)?;

    Ok((|| {
        let origin = match origin_s.as_str() {
            "local_created" => MaterialOrigin::LocalCreated,
            "imported_package" => MaterialOrigin::ImportedPackage,
            "default" => MaterialOrigin::Default,
            other => {
                return Err(StoreError::CorruptedDatabase(format!(
                    "Origem de material inválida no banco: \"{other}\"."
                )))
            }
        };
        let test_status = match status_s.as_str() {
            "untested" => MaterialTestStatus::Untested,
            "tested_ok" => MaterialTestStatus::TestedOk,
            "tested_failed" => MaterialTestStatus::TestedFailed,
            other => {
                return Err(StoreError::CorruptedDatabase(format!(
                    "Status de material inválido no banco: \"{other}\"."
                )))
            }
        };
        let extra: BTreeMap<String, Value> = serde_json::from_str(&extra_json)?;

        Ok(MaterialConfig {
            id,
            name,
            profile_id,
            density,
            offset_x_dots,
            offset_y_dots,
            notes,
            origin,
            test_status,
            created_at,
            updated_at,
            extra,
        })
    })())
}

fn row_to_print_job(row: &rusqlite::Row<'_>) -> rusqlite::Result<Result<PrintJobRecord>> {
    let id: String = row.get(0)?;
    let template_id: String = row.get(1)?;
    let printed_at: String = row.get(2)?;
    let variables_used_json: String = row.get(3)?;
    let bitmap_png_b64: Option<String> = row.get(4)?;
    let printer_name: String = row.get(5)?;
    let success_i64: i64 = row.get(6)?;
    let error: Option<String> = row.get(7)?;
    let extra_json: String = row.get(8)?;

    Ok((|| {
        let variables_used: BTreeMap<String, String> = serde_json::from_str(&variables_used_json)?;
        let extra: BTreeMap<String, Value> = serde_json::from_str(&extra_json)?;
        Ok(PrintJobRecord {
            id,
            template_id,
            printed_at,
            variables_used,
            bitmap_png_b64,
            printer_name,
            success: success_i64 != 0,
            error,
            extra,
        })
    })())
}

fn row_to_basket_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<Result<BasketItem>> {
    let id: String = row.get(0)?;
    let template_id: String = row.get(1)?;
    let template_name: String = row.get(2)?;
    let label_profile: String = row.get(3)?;
    let orient_s: String = row.get(4)?;
    let density_i64: i64 = row.get(5)?;
    let quantity_i64: i64 = row.get(6)?;
    let vars_json: String = row.get(7)?;
    let canvas_json: Option<String> = row.get(8)?;
    let bitmap: Vec<u8> = row.get(9)?;
    let width_i64: i64 = row.get(10)?;
    let height_i64: i64 = row.get(11)?;
    let warnings_json: String = row.get(12)?;
    let status_s: String = row.get(13)?;
    let error_message: Option<String> = row.get(14)?;
    let created_at: String = row.get(15)?;

    Ok((|| {
        let display_orientation = parse_orientation(&orient_s)?;
        let variable_values: BTreeMap<String, String> = serde_json::from_str(&vars_json)?;
        let preflight_warnings: Vec<String> = serde_json::from_str(&warnings_json)?;
        let status = BasketItemStatus::parse(&status_s)?;
        Ok(BasketItem {
            id,
            template_id,
            template_name,
            label_profile,
            display_orientation,
            density: clamp_density(u8::try_from(density_i64.clamp(1, 5)).unwrap_or(3)),
            quantity: clamp_quantity(u32::try_from(quantity_i64.clamp(1, 1000)).unwrap_or(1)),
            variable_values,
            canvas_json,
            bitmap,
            bitmap_width: u32::try_from(width_i64.max(0)).unwrap_or(0),
            bitmap_height: u32::try_from(height_i64.max(0)).unwrap_or(0),
            preflight_warnings,
            status,
            error_message,
            created_at,
        })
    })())
}
