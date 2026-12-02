use crate::error::{LabelError, Result};
use crate::model::backup::{
    is_valid_backup_svg_quick, validate_backup_package, BackupPackage, BackupSettings,
    BACKUP_APP_ID, BACKUP_FORMAT_ID, BACKUP_SCHEMA_VERSION,
};
use crate::model::types::{
    DraftRecord, MaterialConfig, MaterialOrigin, MaterialTestStatus, PersonalIcon, PrintJobRecord,
    RawDbSnapshot, Template, TemplateVersion,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

pub const SUPPORTED_BACKUP_PROFILES: [&str; 3] = ["simple-50x30", "double-30x15", "cable-40x30"];
pub const MAX_MATERIAL_NAME_LENGTH: usize = 80;
pub const MAX_MATERIAL_NOTES_LENGTH: usize = 500;
pub const MIN_OFFSET_X_DOTS: f64 = -32.0;
pub const MAX_OFFSET_X_DOTS: f64 = 32.0;
pub const MIN_OFFSET_Y_DOTS: f64 = -64.0;
pub const MAX_OFFSET_Y_DOTS: f64 = 64.0;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MaterialValidationResult {
    pub valid: bool,
    pub errors: Vec<String>,
}

/// Validates a `MaterialConfig` against NIIMBOT B1 limits (`density 1..=5`, `offset_x -32..=32`, `offset_y -64..=64`).
pub fn validate_material_config(
    input: &MaterialConfig,
    available_profile_ids: &[&str],
) -> MaterialValidationResult {
    let mut errors = Vec::new();
    let name = input.name.trim();
    if name.is_empty() {
        errors.push("O nome do material é obrigatório.".to_string());
    } else if name.len() > MAX_MATERIAL_NAME_LENGTH {
        errors.push(format!(
            "O nome do material não pode exceder {MAX_MATERIAL_NAME_LENGTH} caracteres."
        ));
    }

    let profile_id = input.profile_id.trim();
    if profile_id.is_empty() {
        errors.push("O perfil de etiqueta associado é obrigatório.".to_string());
    } else if !available_profile_ids.contains(&profile_id) {
        errors.push(format!("Perfil de etiqueta desconhecido: \"{profile_id}\"."));
    }

    if !(1..=5).contains(&input.density) {
        errors.push("A densidade de impressão deve ser um número inteiro entre 1 e 5.".to_string());
    }

    if !input.offset_x_dots.is_finite() {
        errors.push("O deslocamento horizontal (X) deve ser um número válido.".to_string());
    } else if input.offset_x_dots < MIN_OFFSET_X_DOTS || input.offset_x_dots > MAX_OFFSET_X_DOTS {
        errors.push(format!(
            "O deslocamento X deve estar entre {MIN_OFFSET_X_DOTS} e {MAX_OFFSET_X_DOTS} pontos."
        ));
    }

    if !input.offset_y_dots.is_finite() {
        errors.push("O deslocamento vertical (Y) deve ser um número válido.".to_string());
    } else if input.offset_y_dots < MIN_OFFSET_Y_DOTS || input.offset_y_dots > MAX_OFFSET_Y_DOTS {
        errors.push(format!(
            "O deslocamento Y deve estar entre {MIN_OFFSET_Y_DOTS} e {MAX_OFFSET_Y_DOTS} pontos."
        ));
    }

    if let Some(notes) = &input.notes {
        if notes.len() > MAX_MATERIAL_NOTES_LENGTH {
            errors.push(format!(
                "As observações não podem exceder {MAX_MATERIAL_NOTES_LENGTH} caracteres."
            ));
        }
    }

    MaterialValidationResult {
        valid: errors.is_empty(),
        errors,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RestoreMode {
    AddCopies,
    Replace,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreIdCollision {
    pub original_name: String,
    pub incoming_id: String,
    pub existing_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RestoreConflictReport {
    pub template_name_collisions: Vec<RestoreIdCollision>,
    pub template_id_collisions: Vec<String>,
    pub personal_icon_name_collisions: Vec<RestoreIdCollision>,
    pub personal_icon_id_collisions: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestorePreview {
    pub valid: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub format: String,
    pub version: u32,
    pub exported_at: String,
    pub templates_count: usize,
    pub personal_icons_count: usize,
    pub drafts_count: usize,
    pub versions_count: usize,
    pub material_configs_count: usize,
    pub print_history_count: usize,
    pub has_relay_url: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub relay_url: Option<String>,
    pub has_starter_favorites: bool,
    pub conflicts: RestoreConflictReport,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RestoreOptions {
    pub mode: RestoreMode,
    pub include_print_history: bool,
    pub include_relay_url: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RestoreSettingEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RestoreIdRemapping {
    pub templates: BTreeMap<String, String>,
    pub personal_icons: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedRestoreData {
    pub mode: RestoreMode,
    pub templates: Vec<Template>,
    pub drafts: Vec<DraftRecord>,
    pub personal_icons: Vec<PersonalIcon>,
    pub template_versions: Vec<TemplateVersion>,
    pub material_configs: Vec<MaterialConfig>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub print_history: Option<Vec<PrintJobRecord>>,
    pub settings_to_set: Vec<RestoreSettingEntry>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recovery_backup: Option<BackupPackage>,
    pub id_remapping: RestoreIdRemapping,
}

/// Validates a `BackupPackage` for restore, enforcing supported profiles, SVG whitelist, and B1 material bounds.
pub fn validate_backup_for_restore(pkg: &BackupPackage) -> Result<()> {
    validate_backup_package(pkg)?;

    for tpl in &pkg.templates {
        if !SUPPORTED_BACKUP_PROFILES.contains(&tpl.label_profile.as_str()) {
            return Err(LabelError::InvalidBackup(format!(
                "O modelo \"{}\" utiliza o perfil de etiqueta não suportado \"{}\".",
                tpl.name, tpl.label_profile
            )));
        }
    }

    for icon in &pkg.personal_icons {
        if let Some(svg) = &icon.original_svg {
            if !is_valid_backup_svg_quick(svg) {
                return Err(LabelError::InvalidBackup(format!(
                    "O ícone \"{}\" possui código SVG incompatível ou inseguro.",
                    icon.name
                )));
            }
        }
    }

    if let Some(materials) = &pkg.material_configs {
        for (i, mat) in materials.iter().enumerate() {
            let check = validate_material_config(mat, &SUPPORTED_BACKUP_PROFILES);
            if !check.valid {
                return Err(LabelError::InvalidMaterial(format!(
                    "Configuração de material no índice {i} é inválida: {}",
                    check.errors.join(" ")
                )));
            }
        }
    }

    Ok(())
}

/// Analyzes ID and case-insensitive name collisions against a current DB snapshot.
pub fn analyze_restore_conflicts(
    pkg: &BackupPackage,
    current: &RawDbSnapshot,
) -> RestorePreview {
    let existing_tpl_ids: HashSet<&str> = current.templates.iter().map(|t| t.id.as_str()).collect();
    let existing_tpl_names: HashMap<String, &str> = current
        .templates
        .iter()
        .map(|t| (t.name.trim().to_lowercase(), t.id.as_str()))
        .collect();

    let existing_icon_ids: HashSet<&str> =
        current.personal_icons.iter().map(|i| i.id.as_str()).collect();
    let existing_icon_names: HashMap<String, &str> = current
        .personal_icons
        .iter()
        .map(|i| (i.name.trim().to_lowercase(), i.id.as_str()))
        .collect();

    let mut template_id_collisions = Vec::new();
    let mut template_name_collisions = Vec::new();

    for tpl in &pkg.templates {
        if existing_tpl_ids.contains(tpl.id.as_str()) {
            template_id_collisions.push(tpl.id.clone());
        }
        if let Some(&existing_id) = existing_tpl_names.get(&tpl.name.trim().to_lowercase()) {
            template_name_collisions.push(RestoreIdCollision {
                original_name: tpl.name.clone(),
                incoming_id: tpl.id.clone(),
                existing_id: existing_id.to_string(),
            });
        }
    }

    let mut personal_icon_id_collisions = Vec::new();
    let mut personal_icon_name_collisions = Vec::new();

    for icon in &pkg.personal_icons {
        if existing_icon_ids.contains(icon.id.as_str()) {
            personal_icon_id_collisions.push(icon.id.clone());
        }
        if let Some(&existing_id) = existing_icon_names.get(&icon.name.trim().to_lowercase()) {
            personal_icon_name_collisions.push(RestoreIdCollision {
                original_name: icon.name.clone(),
                incoming_id: icon.id.clone(),
                existing_id: existing_id.to_string(),
            });
        }
    }

    let relay_url = pkg
        .settings
        .backend_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);

    let has_starter_favorites = pkg
        .settings
        .favorite_starter_keys
        .as_ref()
        .is_some_and(|v| !v.is_empty());

    RestorePreview {
        valid: true,
        error: None,
        format: pkg.format.clone(),
        version: pkg.version,
        exported_at: pkg.exported_at.clone(),
        templates_count: pkg.templates.len(),
        personal_icons_count: pkg.personal_icons.len(),
        drafts_count: pkg.drafts.len(),
        versions_count: pkg.template_versions.len(),
        material_configs_count: pkg.material_configs.as_ref().map_or(0, Vec::len),
        print_history_count: pkg.print_history.as_ref().map_or(0, Vec::len),
        has_relay_url: relay_url.is_some(),
        relay_url,
        has_starter_favorites,
        conflicts: RestoreConflictReport {
            template_name_collisions,
            template_id_collisions,
            personal_icon_name_collisions,
            personal_icon_id_collisions,
        },
    }
}

fn deduplicate_copy_name(base: &str, used_lower: &mut HashSet<String>) -> String {
    let trimmed = base.trim();
    if !used_lower.contains(&trimmed.to_lowercase()) {
        used_lower.insert(trimmed.to_lowercase());
        return trimmed.to_string();
    }
    let mut counter = 1usize;
    loop {
        let candidate = format!("{trimmed} (Cópia {counter})");
        let lower = candidate.to_lowercase();
        if !used_lower.contains(&lower) {
            used_lower.insert(lower);
            return candidate;
        }
        counter += 1;
    }
}

/// Prepares a deterministic restore payload (`replace` or `add-copies`), demoting imported materials
/// to `origin = ImportedPackage` and `test_status = Untested` per specification rule E15.
pub fn prepare_restore_payload<F>(
    pkg: &BackupPackage,
    current: &RawDbSnapshot,
    options: RestoreOptions,
    now_iso: &str,
    mut id_generator: F,
) -> PreparedRestoreData
where
    F: FnMut() -> String,
{
    let mut id_remapping = RestoreIdRemapping::default();
    let mut settings_to_set = Vec::new();

    if options.include_relay_url {
        if let Some(url) = &pkg.settings.backend_url {
            if !url.is_empty() {
                settings_to_set.push(RestoreSettingEntry {
                    key: "backendUrl".to_string(),
                    value: url.clone(),
                });
            }
        }
    }

    if options.mode == RestoreMode::Replace {
        let recovery_backup = BackupPackage {
            format: BACKUP_FORMAT_ID.to_string(),
            version: BACKUP_SCHEMA_VERSION,
            exported_at: now_iso.to_string(),
            app: BACKUP_APP_ID.to_string(),
            templates: current.templates.clone(),
            drafts: current.drafts.clone(),
            personal_icons: current.personal_icons.clone(),
            template_versions: current.template_versions.clone(),
            settings: BackupSettings::default(),
            print_history: Some(current.print_history.clone()),
            material_configs: Some(current.material_configs.clone()),
            extra: BTreeMap::new(),
        };

        if let Some(favs) = &pkg.settings.favorite_starter_keys {
            if let Ok(json) = serde_json::to_string(favs) {
                settings_to_set.push(RestoreSettingEntry {
                    key: "starter_favorite_template_keys".to_string(),
                    value: json,
                });
            }
        }
        if let Some(last_id) = &pkg.settings.last_template_id {
            if !last_id.is_empty() {
                settings_to_set.push(RestoreSettingEntry {
                    key: "lastTemplateId".to_string(),
                    value: last_id.clone(),
                });
            }
        }

        let material_configs = pkg
            .material_configs
            .as_deref()
            .unwrap_or(&[])
            .iter()
            .cloned()
            .map(|mut m| {
                m.origin = MaterialOrigin::ImportedPackage;
                m.test_status = MaterialTestStatus::Untested;
                m.updated_at = now_iso.to_string();
                m
            })
            .collect();

        return PreparedRestoreData {
            mode: RestoreMode::Replace,
            templates: pkg.templates.clone(),
            drafts: pkg.drafts.clone(),
            personal_icons: pkg.personal_icons.clone(),
            template_versions: pkg.template_versions.clone(),
            material_configs,
            print_history: if options.include_print_history {
                pkg.print_history.clone()
            } else {
                None
            },
            settings_to_set,
            recovery_backup: Some(recovery_backup),
            id_remapping,
        };
    }

    // RestoreMode::AddCopies
    let mut used_tpl_names: HashSet<String> = current
        .templates
        .iter()
        .map(|t| t.name.trim().to_lowercase())
        .collect();
    let mut used_icon_names: HashSet<String> = current
        .personal_icons
        .iter()
        .map(|i| i.name.trim().to_lowercase())
        .collect();
    let mut used_mat_names: HashSet<String> = current
        .material_configs
        .iter()
        .map(|m| m.name.trim().to_lowercase())
        .collect();

    let mut new_templates = Vec::with_capacity(pkg.templates.len());
    for tpl in &pkg.templates {
        let new_id = id_generator();
        id_remapping
            .templates
            .insert(tpl.id.clone(), new_id.clone());
        let new_name = deduplicate_copy_name(&tpl.name, &mut used_tpl_names);
        let mut cloned = tpl.clone();
        cloned.id = new_id;
        cloned.name = new_name;
        cloned.created_at = now_iso.to_string();
        cloned.updated_at = now_iso.to_string();
        new_templates.push(cloned);
    }

    let mut new_drafts = Vec::new();
    for draft in &pkg.drafts {
        if let Some(remapped) = id_remapping.templates.get(&draft.id) {
            let mut cloned = draft.clone();
            cloned.id = remapped.clone();
            cloned.updated_at = now_iso.to_string();
            new_drafts.push(cloned);
        }
    }

    let mut new_icons = Vec::with_capacity(pkg.personal_icons.len());
    for icon in &pkg.personal_icons {
        let new_id = id_generator();
        id_remapping
            .personal_icons
            .insert(icon.id.clone(), new_id.clone());
        let new_name = deduplicate_copy_name(&icon.name, &mut used_icon_names);
        let mut cloned = icon.clone();
        cloned.id = new_id;
        cloned.name = new_name;
        cloned.created_at = now_iso.to_string();
        cloned.updated_at = now_iso.to_string();
        new_icons.push(cloned);
    }

    let new_print_history = if options.include_print_history {
        pkg.print_history.as_ref().map(|jobs| {
            jobs.iter()
                .map(|job| {
                    let mut cloned = job.clone();
                    cloned.id = id_generator();
                    if let Some(remapped) = id_remapping.templates.get(&job.template_id) {
                        cloned.template_id = remapped.clone();
                    }
                    cloned
                })
                .collect()
        })
    } else {
        None
    };

    let mut new_versions = Vec::new();
    for vs in &pkg.template_versions {
        if let Some(remapped_tpl) = id_remapping.templates.get(&vs.template_id) {
            let mut cloned = vs.clone();
            cloned.id = id_generator();
            cloned.template_id = remapped_tpl.clone();
            new_versions.push(cloned);
        }
    }

    if let Some(incoming_favs) = &pkg.settings.favorite_starter_keys {
        let mut merged: Vec<String> = Vec::new();
        let mut seen = HashSet::new();
        if let Some(existing) = current
            .settings
            .iter()
            .find(|s| s.key == "starter_favorite_template_keys")
        {
            if let Ok(parsed) = serde_json::from_str::<Vec<String>>(&existing.value) {
                for item in parsed {
                    if seen.insert(item.clone()) {
                        merged.push(item);
                    }
                }
            }
        }
        for item in incoming_favs {
            if seen.insert(item.clone()) {
                merged.push(item.clone());
            }
        }
        if let Ok(json) = serde_json::to_string(&merged) {
            settings_to_set.push(RestoreSettingEntry {
                key: "starter_favorite_template_keys".to_string(),
                value: json,
            });
        }
    }

    let mut new_materials = Vec::new();
    for mat in pkg.material_configs.as_deref().unwrap_or(&[]) {
        let mat_name = deduplicate_copy_name(&mat.name, &mut used_mat_names);
        let mut cloned = mat.clone();
        cloned.id = format!("mat-{}", id_generator());
        cloned.name = mat_name;
        cloned.origin = MaterialOrigin::ImportedPackage;
        cloned.test_status = MaterialTestStatus::Untested;
        cloned.created_at = now_iso.to_string();
        cloned.updated_at = now_iso.to_string();
        new_materials.push(cloned);
    }

    PreparedRestoreData {
        mode: RestoreMode::AddCopies,
        templates: new_templates,
        drafts: new_drafts,
        personal_icons: new_icons,
        template_versions: new_versions,
        material_configs: new_materials,
        print_history: new_print_history,
        settings_to_set,
        recovery_backup: None,
        id_remapping,
    }
}
