use crate::error::Result;
use label_core::model::{
    LabelCornerStyle, LabelDisplayOrientation, LabelMode, Template, TemplateVersion, Variable,
    VersionReason,
};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

/// Checks strict content equality between a [`Template`] and a [`TemplateVersion`]
/// matching `isSameVersionContent` in `frontend/src/types/template-version.ts`.
pub fn is_same_version_content(template: &Template, version: &TemplateVersion) -> bool {
    if template.name.trim() != version.name.trim() {
        return false;
    }
    if template.label_profile != version.label_profile {
        return false;
    }
    if template.mode != version.mode {
        return false;
    }
    if template.display_orientation != version.display_orientation {
        return false;
    }
    if template.density != version.density {
        return false;
    }
    if template.corner_style != version.corner_style {
        return false;
    }
    if template.material_config_id != version.material_config_id {
        return false;
    }
    if template.canvas_json.as_deref().unwrap_or("[]")
        != version.canvas_json.as_deref().unwrap_or("[]")
    {
        return false;
    }
    if template.html.as_deref().unwrap_or("") != version.html_content.as_deref().unwrap_or("") {
        return false;
    }

    let vars_a = serde_json::to_string(&template.variables).unwrap_or_default();
    let empty_vars: &[Variable] = &[];
    let vars_b =
        serde_json::to_string(version.variables.as_deref().unwrap_or(empty_vars)).unwrap_or_default();
    if vars_a != vars_b {
        return false;
    }

    if template.variable_text != version.variable_text {
        return false;
    }

    true
}

/// Computes a deterministic SHA-256 hex digest over the versioned content fields of a [`Template`].
pub fn version_content_hash(template: &Template) -> String {
    let mut hasher = Sha256::new();
    let push_field = |h: &mut Sha256, tag: &[u8], val: &[u8]| {
        h.update(tag);
        h.update((val.len() as u64).to_le_bytes());
        h.update(val);
    };

    push_field(&mut hasher, b"name", template.name.trim().as_bytes());
    push_field(
        &mut hasher,
        b"profile",
        template.label_profile.as_bytes(),
    );
    let mode_bytes = match template.mode {
        LabelMode::Canvas => b"canvas".as_slice(),
        LabelMode::Html => b"html".as_slice(),
    };
    push_field(&mut hasher, b"mode", mode_bytes);
    let orient_bytes = match template.display_orientation {
        LabelDisplayOrientation::Landscape => b"landscape".as_slice(),
        LabelDisplayOrientation::Portrait => b"portrait".as_slice(),
    };
    push_field(&mut hasher, b"orient", orient_bytes);
    push_field(&mut hasher, b"density", &[template.density]);
    let corner_bytes = match template.corner_style {
        LabelCornerStyle::Rect => b"rect".as_slice(),
        LabelCornerStyle::Rounded => b"rounded".as_slice(),
    };
    push_field(&mut hasher, b"corner", corner_bytes);
    push_field(
        &mut hasher,
        b"material",
        template.material_config_id.as_deref().unwrap_or("").as_bytes(),
    );
    push_field(
        &mut hasher,
        b"canvas",
        template.canvas_json.as_deref().unwrap_or("[]").as_bytes(),
    );
    push_field(
        &mut hasher,
        b"html",
        template.html.as_deref().unwrap_or("").as_bytes(),
    );
    let vars_json = serde_json::to_string(&template.variables).unwrap_or_else(|_| "[]".to_string());
    push_field(&mut hasher, b"vars", vars_json.as_bytes());
    push_field(
        &mut hasher,
        b"vartext",
        template.variable_text.as_deref().unwrap_or("").as_bytes(),
    );

    let digest = hasher.finalize();
    let mut hex = String::with_capacity(digest.len() * 2);
    for b in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut hex, "{b:02x}");
    }
    hex
}

/// Computes the deterministic content hash for an already-created [`TemplateVersion`].
pub fn template_version_content_hash(version: &TemplateVersion) -> String {
    let synthetic_tpl = Template {
        id: version.template_id.clone(),
        name: version.name.clone(),
        mode: version.mode,
        canvas_json: version.canvas_json.clone(),
        html: version.html_content.clone(),
        variables: version.variables.clone().unwrap_or_default(),
        label_profile: version.label_profile.clone(),
        display_orientation: version.display_orientation,
        corner_style: version.corner_style,
        density: version.density,
        print_rows: version.print_rows.clone().unwrap_or_default(),
        variable_text: version.variable_text.clone(),
        category: None,
        favorite: None,
        material_config_id: version.material_config_id.clone(),
        created_at: version.created_at.clone(),
        updated_at: version.created_at.clone(),
        extra: BTreeMap::new(),
    };
    version_content_hash(&synthetic_tpl)
}

/// Creates an immutable [`TemplateVersion`] snapshot from a [`Template`].
pub fn create_version_snapshot(
    template: &Template,
    version_number: u32,
    reason: VersionReason,
    id: impl Into<String>,
    created_at: impl Into<String>,
) -> TemplateVersion {
    TemplateVersion {
        id: id.into(),
        template_id: template.id.clone(),
        version_number,
        name: template.name.trim().to_string(),
        label_profile: template.label_profile.clone(),
        mode: template.mode,
        display_orientation: template.display_orientation,
        density: template.density,
        corner_style: template.corner_style,
        material_config_id: template.material_config_id.clone(),
        canvas_json: template.canvas_json.clone(),
        html_content: template.html.clone(),
        variables: Some(template.variables.clone()),
        variable_text: template.variable_text.clone(),
        print_rows: Some(template.print_rows.clone()),
        created_at: created_at.into(),
        reason: Some(reason),
        extra: BTreeMap::new(),
    }
}

/// Reconstructs a [`Template`] from a [`TemplateVersion`] snapshot, preserving gallery metadata
/// (`category`, `favorite`, `created_at`) from `existing_template` when available.
pub fn reconstruct_template_from_version(
    version: &TemplateVersion,
    existing_template: Option<&Template>,
    now_iso: &str,
) -> Template {
    Template {
        id: version.template_id.clone(),
        name: version.name.clone(),
        mode: version.mode,
        canvas_json: Some(
            version
                .canvas_json
                .clone()
                .unwrap_or_else(|| "[]".to_string()),
        ),
        html: version.html_content.clone(),
        variables: version.variables.clone().unwrap_or_default(),
        label_profile: version.label_profile.clone(),
        display_orientation: version.display_orientation,
        corner_style: version.corner_style,
        density: version.density,
        print_rows: version.print_rows.clone().unwrap_or_default(),
        variable_text: version.variable_text.clone(),
        category: Some(
            existing_template
                .and_then(|t| t.category.clone())
                .unwrap_or_else(|| "Outros".to_string()),
        ),
        favorite: Some(existing_template.and_then(|t| t.favorite).unwrap_or(false)),
        material_config_id: version.material_config_id.clone(),
        created_at: existing_template
            .map(|t| t.created_at.clone())
            .unwrap_or_else(|| now_iso.to_string()),
        updated_at: now_iso.to_string(),
        extra: existing_template
            .map(|t| t.extra.clone())
            .unwrap_or_default(),
    }
}

/// Calculates total serialized storage size in UTF-8 bytes for a slice of [`TemplateVersion`].
pub fn calculate_versions_storage_bytes(versions: &[TemplateVersion]) -> Result<usize> {
    let json = serde_json::to_string(versions)?;
    Ok(json.len())
}
