use crate::error::{Result, StoreError};
use label_core::model::backup::SvgSanitizeResult;
use label_core::model::{IconProcessingParameters, PersonalIcon};
use label_core::sanitize_svg_icon;
use std::collections::HashSet;

pub const MAX_PERSONAL_ICON_FILE_BYTES: usize = 10 * 1024 * 1024;
pub const MAX_PERSONAL_ICON_SVG_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_PERSONAL_ICON_NAME_CHARS: usize = 80;
pub const MAX_PERSONAL_ICON_CATEGORY_CHARS: usize = 40;
pub const MAX_PERSONAL_ICON_CATEGORIES: usize = 10;

const PNG_SIGNATURE: [u8; 8] = [137, 80, 78, 71, 13, 10, 26, 10];

/// Trims and validates a personal icon name (`1..=80` characters), matching `personal-icons.ts`.
pub fn normalize_personal_icon_name(value: &str) -> Result<String> {
    let name = value.trim();
    if name.is_empty() {
        return Err(StoreError::Validation(
            "Informe um nome para o ícone.".to_string(),
        ));
    }
    if name.chars().count() > MAX_PERSONAL_ICON_NAME_CHARS {
        return Err(StoreError::Validation(
            "O nome do ícone deve ter no máximo 80 caracteres.".to_string(),
        ));
    }
    Ok(name.to_string())
}

/// Normalizes category labels (trims, removes empty, deduplicates case-insensitively, defaults to `["Outros"]`).
pub fn normalize_personal_icon_categories(values: &[String]) -> Result<Vec<String>> {
    let mut categories = Vec::new();
    let mut seen = HashSet::new();

    for item in values {
        let cat = item.trim();
        if cat.is_empty() {
            continue;
        }
        if cat.chars().count() > MAX_PERSONAL_ICON_CATEGORY_CHARS {
            return Err(StoreError::Validation(
                "Cada categoria deve ter no máximo 40 caracteres.".to_string(),
            ));
        }
        let key = cat.to_lowercase();
        if !seen.insert(key) {
            continue;
        }
        categories.push(cat.to_string());
        if categories.len() > MAX_PERSONAL_ICON_CATEGORIES {
            return Err(StoreError::Validation(
                "Informe no máximo 10 categorias por ícone.".to_string(),
            ));
        }
    }

    if categories.is_empty() {
        categories.push("Outros".to_string());
    }
    Ok(categories)
}

/// Splits a comma-separated category string and normalizes it via [`normalize_personal_icon_categories`].
pub fn normalize_personal_icon_categories_csv(csv: &str) -> Result<Vec<String>> {
    let parts: Vec<String> = csv.split(',').map(ToString::to_string).collect();
    normalize_personal_icon_categories(&parts)
}

/// Validates raw PNG file bytes (`1..=10 MiB` and 8-byte PNG signature).
pub fn validate_personal_icon_png_bytes(bytes: &[u8]) -> Result<()> {
    if bytes.is_empty() || bytes.len() > MAX_PERSONAL_ICON_FILE_BYTES {
        return Err(StoreError::Validation(
            "O arquivo PNG deve ter entre 1 byte e 10 MB.".to_string(),
        ));
    }
    if bytes.len() < PNG_SIGNATURE.len() || bytes[..PNG_SIGNATURE.len()] != PNG_SIGNATURE {
        return Err(StoreError::Validation(
            "O arquivo selecionado não tem uma assinatura PNG válida.".to_string(),
        ));
    }
    Ok(())
}

/// Validates a `data:image/png;base64,...` URI and enforces `label-core` raster limits.
pub fn validate_personal_icon_png_data_uri(data_uri: &str) -> Result<()> {
    if !data_uri.starts_with("data:image/png;base64,") {
        return Err(StoreError::Validation(
            "O ícone não possui imagem PNG válida em base64.".to_string(),
        ));
    }
    label_core::limits::validate_image_source_bounds(data_uri)?;
    Ok(())
}

/// Validates and sanitizes an SVG icon source (`1..=2 MiB`, `<svg` tag, safe whitelist).
pub fn validate_personal_icon_svg(svg: &str) -> Result<SvgSanitizeResult> {
    if svg.is_empty() || svg.len() > MAX_PERSONAL_ICON_SVG_BYTES {
        return Err(StoreError::Validation(
            "O arquivo SVG deve ter entre 1 byte e 2 MB.".to_string(),
        ));
    }
    if !svg.to_ascii_lowercase().contains("<svg") {
        return Err(StoreError::Validation(
            "O arquivo selecionado não contém uma tag <svg> válida.".to_string(),
        ));
    }
    let sanitized = sanitize_svg_icon(svg);
    if !sanitized.valid {
        return Err(StoreError::Validation(
            sanitized
                .error
                .unwrap_or_else(|| "SVG inválido ou inseguro.".to_string()),
        ));
    }
    Ok(sanitized)
}

/// Validates B1 processing adjustments (`thickening` in `0..=2` and normalized `crop` in `[0.0, 1.0]`).
pub fn validate_processing_parameters(params: &IconProcessingParameters) -> Result<()> {
    if params.thickening > 2 {
        return Err(StoreError::Validation(
            "O parâmetro thickening B1 deve estar entre 0 e 2.".to_string(),
        ));
    }
    if let Some(crop) = &params.crop {
        label_core::limits::validate_finite_range("processingParameters.crop.x", crop.x, 0.0, 1.0)?;
        label_core::limits::validate_finite_range("processingParameters.crop.y", crop.y, 0.0, 1.0)?;
        label_core::limits::validate_finite_range(
            "processingParameters.crop.width",
            crop.width,
            0.0,
            1.0,
        )?;
        label_core::limits::validate_finite_range(
            "processingParameters.crop.height",
            crop.height,
            0.0,
            1.0,
        )?;
    }
    Ok(())
}

/// Enforces case-insensitive uniqueness of a personal icon name across existing records.
pub fn assert_unique_personal_icon_name(
    name: &str,
    existing: &[PersonalIcon],
    exclude_id: Option<&str>,
) -> Result<()> {
    let normalized = normalize_personal_icon_name(name)?.to_lowercase();
    if existing.iter().any(|icon| {
        exclude_id.is_none_or(|ex| icon.id != ex) && icon.name.trim().to_lowercase() == normalized
    }) {
        return Err(StoreError::Validation(
            "Já existe um ícone pessoal com esse nome.".to_string(),
        ));
    }
    Ok(())
}
