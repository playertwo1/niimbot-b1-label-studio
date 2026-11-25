use crate::error::{LabelError, Result};
use crate::model::types::{
    DraftRecord, MaterialConfig, PersonalIcon, PrintJobRecord, RawDbSnapshot, Template,
    TemplateVersion,
};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::sync::OnceLock;

pub const BACKUP_FORMAT_ID: &str = "niimbot-b1-backup";
pub const BACKUP_SCHEMA_VERSION: u32 = 1;
pub const BACKUP_APP_ID: &str = "niimbot-b1-label-studio";
pub use crate::limits::MAX_SVG_SIZE_BYTES;
pub const B1_MAX_ICON_WIDTH: u32 = 384;
pub const B1_MAX_ICON_HEIGHT: u32 = 240;

fn cached_regex(cell: &'static OnceLock<Option<Regex>>, pattern: &str) -> Option<&'static Regex> {
    cell.get_or_init(|| Regex::new(pattern).ok()).as_ref()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BackupSettings {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub favorite_starter_keys: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_template_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backend_url: Option<String>,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPackage {
    pub format: String,
    pub version: u32,
    pub exported_at: String,
    #[serde(default = "default_app_id")]
    pub app: String,
    #[serde(default)]
    pub templates: Vec<Template>,
    #[serde(default)]
    pub drafts: Vec<DraftRecord>,
    #[serde(default)]
    pub personal_icons: Vec<PersonalIcon>,
    #[serde(default)]
    pub template_versions: Vec<TemplateVersion>,
    #[serde(default)]
    pub settings: BackupSettings,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub print_history: Option<Vec<PrintJobRecord>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub material_configs: Option<Vec<MaterialConfig>>,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, Value>,
}

fn default_app_id() -> String {
    BACKUP_APP_ID.to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct BackupExportOptions {
    pub include_print_history: bool,
    pub include_relay_url: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub templates_count: usize,
    pub personal_icons_count: usize,
    pub drafts_count: usize,
    pub versions_count: usize,
    pub material_configs_count: usize,
    pub has_relay_url: bool,
    pub relay_url: Option<String>,
    pub print_history_count: usize,
    pub estimated_bytes: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SvgSanitizeResult {
    pub valid: bool,
    pub sanitized_svg: String,
    pub width: u32,
    pub height: u32,
    pub view_box: Option<String>,
    pub error: Option<String>,
}

fn svg_allowed_tags() -> &'static HashSet<&'static str> {
    static SET: OnceLock<HashSet<&'static str>> = OnceLock::new();
    SET.get_or_init(|| {
        [
            "svg",
            "g",
            "path",
            "rect",
            "circle",
            "ellipse",
            "line",
            "polyline",
            "polygon",
            "defs",
            "clippath",
            "use",
        ]
        .into_iter()
        .collect()
    })
}

fn svg_forbidden_tags() -> &'static [(&'static str, &'static str)] {
    &[
        ("script", "Scripts (<script>) são proibidos por segurança."),
        (
            "animate",
            "Animações (<animate>) não são suportadas em impressoras térmicas.",
        ),
        (
            "animatetransform",
            "Animações (<animateTransform>) não são suportadas em impressoras térmicas.",
        ),
        (
            "animatemotion",
            "Animações (<animateMotion>) não são suportadas em impressoras térmicas.",
        ),
        ("set", "Tags de animação (<set>) não são suportadas."),
        (
            "text",
            "Texto (<text>) não é suportado diretamente em ícones vetoriais.",
        ),
        (
            "tspan",
            "Texto (<tspan>) não é suportado diretamente em ícones vetoriais.",
        ),
        (
            "textpath",
            "Texto (<textPath>) não é suportado diretamente em ícones vetoriais.",
        ),
        (
            "foreignobject",
            "Objetos externos (<foreignObject>) são proibidos por segurança e fidelidade térmica.",
        ),
        (
            "image",
            "Imagens embutidas (<image>) em SVG não são permitidas.",
        ),
        ("img", "Tags <img> não são permitidas em SVG."),
        ("iframe", "Tags <iframe> são proibidas."),
        ("object", "Tags <object> são proibidas."),
        ("embed", "Tags <embed> são proibidas."),
        ("a", "Links externos (<a>) não são permitidos em ícones."),
        (
            "style",
            "Tags <style> não são permitidas; use atributos inline fill/stroke.",
        ),
    ]
}

pub(crate) fn is_valid_backup_svg_quick(svg: &str) -> bool {
    if crate::limits::validate_svg_bytes(svg).is_err() {
        return false;
    }
    let lower = svg.to_ascii_lowercase();
    if !lower.contains("<svg") {
        return false;
    }
    static RE_FORBIDDEN: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_EVENT: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_XMLNS: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_URL: OnceLock<Option<Regex>> = OnceLock::new();

    let Some(re_forbidden) = cached_regex(
        &RE_FORBIDDEN,
        r"(?i)\b(script|animate|foreignobject|iframe|embed|object)\b",
    ) else {
        return false;
    };
    if re_forbidden.is_match(svg) {
        return false;
    }
    let Some(re_event) = cached_regex(&RE_EVENT, r"(?i)\bon[a-z]+\s*=") else {
        return false;
    };
    if re_event.is_match(svg) {
        return false;
    }
    let Some(re_xmlns) = cached_regex(
        &RE_XMLNS,
        r#"(?i)xmlns[^=]*=["']https?://www\.w3\.org/[^"']+["']"#,
    ) else {
        return false;
    };
    let clean = re_xmlns.replace_all(svg, "");
    let Some(re_url) = cached_regex(&RE_URL, r"(?i)https?://|javascript:|//") else {
        return false;
    };
    !re_url.is_match(&clean)
}

type ForbiddenSvgPattern = (&'static str, &'static str, Regex);

fn forbidden_tag_regexes() -> Option<&'static Vec<ForbiddenSvgPattern>> {
    static FORBIDDEN: OnceLock<Option<Vec<ForbiddenSvgPattern>>> = OnceLock::new();
    FORBIDDEN
        .get_or_init(|| {
            let mut out = Vec::with_capacity(svg_forbidden_tags().len());
            for &(tag, msg) in svg_forbidden_tags() {
                let re = Regex::new(&format!(r"(?i)<\s*{tag}(\s|>|/)")).ok()?;
                out.push((tag, msg, re));
            }
            Some(out)
        })
        .as_ref()
}

/// Validates and sanitizes an SVG icon using the same offline whitelist as `frontend/src/lib/svg-icon.ts`.
pub fn sanitize_svg_icon(svg_content: &str) -> SvgSanitizeResult {
    let fail = |msg: &str| SvgSanitizeResult {
        valid: false,
        sanitized_svg: String::new(),
        width: 0,
        height: 0,
        view_box: None,
        error: Some(msg.to_string()),
    };

    if svg_content.trim().is_empty() {
        return fail("Conteúdo SVG vazio ou inválido.");
    }
    if svg_content.len() > MAX_SVG_SIZE_BYTES {
        return fail("O arquivo SVG excede o limite máximo de 2 MB.");
    }

    static RE_XMLNS: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_HTTP: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_FTP: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_PROTO_REL: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_JS: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_DATA: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_CSS_URL: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_EVENT: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_TAGS: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_SVG_ROOT: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_VIEWBOX: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_WIDTH: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_HEIGHT: OnceLock<Option<Regex>> = OnceLock::new();
    static RE_COMMENTS: OnceLock<Option<Regex>> = OnceLock::new();

    let Some(re_xmlns) = cached_regex(
        &RE_XMLNS,
        r#"(?i)xmlns(:[a-zA-Z0-9_\-]+)?\s*=\s*["']https?://www\.w3\.org/[^"']+["']"#,
    ) else {
        return fail("Erro interno ao validar SVG.");
    };
    let without_ns = re_xmlns.replace_all(svg_content, "");

    let dangerous_patterns = [
        (&RE_HTTP, r"(?i)https?://"),
        (&RE_FTP, r"(?i)ftp://"),
        (&RE_PROTO_REL, r"//"),
        (&RE_JS, r"(?i)javascript:"),
    ];
    for (cell, pat) in dangerous_patterns {
        let Some(re) = cached_regex(cell, pat) else {
            return fail("Erro interno ao validar SVG.");
        };
        if re.is_match(&without_ns) {
            return fail(
                "O SVG contém referências a recursos externos ou scripts, o que é proibido.",
            );
        }
    }
    // Check `data:` except `data:image/svg+xml` (matching `data:(?!image/svg\+xml)` without lookahead).
    let Some(re_data) = cached_regex(&RE_DATA, r"(?i)data:([a-z0-9+/._-]+)?") else {
        return fail("Erro interno ao validar SVG.");
    };
    for m in re_data.find_iter(&without_ns) {
        if !without_ns[m.start()..]
            .to_ascii_lowercase()
            .starts_with("data:image/svg+xml")
        {
            return fail(
                "O SVG contém referências a recursos externos ou scripts, o que é proibido.",
            );
        }
    }
    let Some(re_css_url) = cached_regex(&RE_CSS_URL, r#"(?i)url\s*\(\s*["']?https?:"#) else {
        return fail("Erro interno ao validar SVG.");
    };
    if re_css_url.is_match(&without_ns) {
        return fail("O SVG contém referências a recursos externos ou scripts, o que é proibido.");
    }

    let Some(re_event) = cached_regex(&RE_EVENT, r"(?i)\bon[a-z]+\s*=") else {
        return fail("Erro interno ao validar SVG.");
    };
    if re_event.is_match(svg_content) {
        return fail(
            "O SVG contém manipuladores de eventos inline (ex.: onload, onclick), o que é proibido.",
        );
    }

    let Some(forbidden) = forbidden_tag_regexes() else {
        return fail("Erro interno ao validar SVG.");
    };
    for (tag, msg, re) in forbidden {
        if re.is_match(svg_content) {
            return fail(&format!("Elemento incompatível no SVG: \"{tag}\". {msg}"));
        }
    }

    let Some(re_tags) = cached_regex(&RE_TAGS, r"<\s*([a-zA-Z0-9_\-:]+)") else {
        return fail("Erro interno ao validar SVG.");
    };
    for cap in re_tags.captures_iter(svg_content) {
        let raw_tag = cap[1].to_ascii_lowercase();
        if raw_tag.starts_with('?') || raw_tag.starts_with('!') {
            continue;
        }
        let tag = raw_tag.split(':').next_back().unwrap_or(&raw_tag);
        if !svg_allowed_tags().contains(tag) {
            return fail(&format!(
                "Elemento SVG não suportado: \"<{tag}>\". Ícones térmicos aceitam apenas formas vetoriais básicas."
            ));
        }
    }

    let Some(re_svg_root) = cached_regex(&RE_SVG_ROOT, r"(?is)<svg\b([^>]*)>") else {
        return fail("Erro interno ao validar SVG.");
    };
    let Some(svg_cap) = re_svg_root.captures(svg_content) else {
        return fail("Tag <svg> raiz não encontrada no arquivo.");
    };
    let attrs = &svg_cap[1];

    let mut width = 0.0f64;
    let mut height = 0.0f64;
    let mut view_box: Option<String> = None;

    if let Some(re_vb) = cached_regex(&RE_VIEWBOX, r#"(?i)viewBox\s*=\s*["']([^"']+)["']"#) {
        if let Some(vb_cap) = re_vb.captures(attrs) {
            let vb = vb_cap[1].trim().to_string();
            let parts: Vec<f64> = vb
                .split(|c: char| c.is_whitespace() || c == ',')
                .filter(|s| !s.is_empty())
                .filter_map(|s| s.parse::<f64>().ok())
                .collect();
            if parts.len() == 4 && parts[2] > 0.0 && parts[3] > 0.0 {
                width = parts[2];
                height = parts[3];
            }
            view_box = Some(vb);
        }
    }

    if width <= 0.0 {
        if let Some(re_w) =
            cached_regex(&RE_WIDTH, r#"(?i)\bwidth\s*=\s*["']\s*([0-9]+(?:\.[0-9]+)?)"#)
        {
            if let Some(w_cap) = re_w.captures(attrs) {
                if let Ok(w) = w_cap[1].parse::<f64>() {
                    if w > 0.0 {
                        width = w;
                    }
                }
            }
        }
    }

    if height <= 0.0 {
        if let Some(re_h) = cached_regex(
            &RE_HEIGHT,
            r#"(?i)\bheight\s*=\s*["']\s*([0-9]+(?:\.[0-9]+)?)"#,
        ) {
            if let Some(h_cap) = re_h.captures(attrs) {
                if let Ok(h) = h_cap[1].parse::<f64>() {
                    if h > 0.0 {
                        height = h;
                    }
                }
            }
        }
    }

    if width <= 0.0 || height <= 0.0 {
        return fail("O arquivo SVG não possui dimensões válidas nem atributo \"viewBox\" calculável.");
    }

    let cleaned = if let Some(re_comments) = cached_regex(&RE_COMMENTS, r"<!--[\s\S]*?-->") {
        re_comments.replace_all(svg_content, "").trim().to_string()
    } else {
        svg_content.trim().to_string()
    };

    SvgSanitizeResult {
        valid: true,
        sanitized_svg: cleaned,
        width: width.round().clamp(1.0, crate::limits::MAX_RASTER_DIM as f64) as u32,
        height: height.round().clamp(1.0, crate::limits::MAX_RASTER_DIM as f64) as u32,
        view_box,
        error: None,
    }
}

pub fn create_backup_package(
    raw: &RawDbSnapshot,
    options: BackupExportOptions,
    exported_at: impl Into<String>,
) -> BackupPackage {
    let mut settings = BackupSettings::default();

    if let Some(fav) = raw
        .settings
        .iter()
        .find(|s| s.key == "starter_favorite_template_keys")
    {
        if let Ok(Value::Array(arr)) = serde_json::from_str::<Value>(&fav.value) {
            let keys: Vec<String> = arr
                .into_iter()
                .filter_map(|v| v.as_str().map(ToString::to_string))
                .collect();
            settings.favorite_starter_keys = Some(keys);
        }
    }

    if let Some(last) = raw.settings.iter().find(|s| s.key == "lastTemplateId") {
        let trimmed = last.value.trim();
        if !trimmed.is_empty() {
            settings.last_template_id = Some(trimmed.to_string());
        }
    }

    if options.include_relay_url {
        if let Some(backend) = raw.settings.iter().find(|s| s.key == "backendUrl") {
            let trimmed = backend.value.trim();
            if !trimmed.is_empty() {
                settings.backend_url = Some(trimmed.to_string());
            }
        }
    }

    BackupPackage {
        format: BACKUP_FORMAT_ID.to_string(),
        version: BACKUP_SCHEMA_VERSION,
        exported_at: exported_at.into(),
        app: BACKUP_APP_ID.to_string(),
        templates: raw.templates.clone(),
        drafts: raw.drafts.clone(),
        personal_icons: raw.personal_icons.clone(),
        template_versions: raw.template_versions.clone(),
        settings,
        print_history: if options.include_print_history {
            Some(raw.print_history.clone())
        } else {
            None
        },
        material_configs: Some(raw.material_configs.clone()),
        extra: BTreeMap::new(),
    }
}

pub fn calculate_backup_summary(
    raw: &RawDbSnapshot,
    options: BackupExportOptions,
    exported_at: impl Into<String>,
) -> Result<BackupSummary> {
    let pkg = create_backup_package(raw, options, exported_at);
    let json = serde_json::to_string(&pkg)?;
    let relay_url = raw
        .settings
        .iter()
        .find(|s| s.key == "backendUrl")
        .map(|s| s.value.trim().to_string())
        .filter(|s| !s.is_empty());

    Ok(BackupSummary {
        templates_count: raw.templates.len(),
        personal_icons_count: raw.personal_icons.len(),
        drafts_count: raw.drafts.len(),
        versions_count: raw.template_versions.len(),
        material_configs_count: raw.material_configs.len(),
        has_relay_url: relay_url.is_some(),
        relay_url,
        print_history_count: raw.print_history.len(),
        estimated_bytes: json.len(),
    })
}

fn is_non_empty_iso_timestamp(value: &str) -> bool {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return false;
    }
    static RE_ISO: OnceLock<Option<Regex>> = OnceLock::new();
    let Some(re) = cached_regex(
        &RE_ISO,
        r"^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$",
    ) else {
        return false;
    };
    re.is_match(trimmed)
}

/// Validates an already-deserialized `BackupPackage`.
pub fn validate_backup_package(pkg: &BackupPackage) -> Result<()> {
    if pkg.format != BACKUP_FORMAT_ID {
        return Err(LabelError::InvalidBackup(format!(
            "Formato de backup inválido ou não suportado (esperado: \"{BACKUP_FORMAT_ID}\", recebido: \"{}\").",
            pkg.format
        )));
    }
    if pkg.version != BACKUP_SCHEMA_VERSION {
        return Err(LabelError::InvalidBackup(format!(
            "Versão do esquema de backup não suportada (versão atual suportada: {BACKUP_SCHEMA_VERSION})."
        )));
    }
    if !is_non_empty_iso_timestamp(&pkg.exported_at) {
        return Err(LabelError::InvalidBackup(
            "Data de exportação inválida no pacote de backup.".to_string(),
        ));
    }

    for (i, tpl) in pkg.templates.iter().enumerate() {
        if tpl.id.trim().is_empty() {
            return Err(LabelError::InvalidBackup(format!(
                "Modelo no índice {i} não possui um ID válido."
            )));
        }
        if tpl.name.trim().is_empty() {
            return Err(LabelError::InvalidBackup(format!(
                "Modelo \"{}\" não possui um nome válido.",
                tpl.id
            )));
        }
        if let Some(cj) = &tpl.canvas_json {
            crate::model::types::parse_canvas_json(cj)?;
        }
    }

    for (i, ver) in pkg.template_versions.iter().enumerate() {
        if ver.id.trim().is_empty() {
            return Err(LabelError::InvalidBackup(format!(
                "Versão no índice {i} não possui um ID válido."
            )));
        }
        if let Some(cj) = &ver.canvas_json {
            crate::model::types::parse_canvas_json(cj)?;
        }
    }

    for (i, icon) in pkg.personal_icons.iter().enumerate() {
        if icon.id.trim().is_empty() {
            return Err(LabelError::InvalidBackup(format!(
                "Ícone no índice {i} não possui um ID válido."
            )));
        }
        if icon.name.trim().is_empty() {
            return Err(LabelError::InvalidBackup(format!(
                "Ícone \"{}\" não possui um nome válido.",
                icon.id
            )));
        }
        if !icon.original_png.starts_with("data:image/png;base64,") {
            return Err(LabelError::InvalidBackup(format!(
                "Ícone \"{}\" não possui imagem PNG válida em base64.",
                icon.name
            )));
        }
        crate::limits::validate_image_source_bounds(&icon.original_png)?;
        if icon.width > 0 || icon.height > 0 {
            crate::limits::validate_raster_dims(icon.width, icon.height)?;
        }
        if let Some(svg) = &icon.original_svg {
            crate::limits::validate_svg_bytes(svg)?;
            if !is_valid_backup_svg_quick(svg) {
                return Err(LabelError::InvalidBackup(format!(
                    "Ícone \"{}\" possui dados SVG inválidos ou não suportados.",
                    icon.name
                )));
            }
        }
    }

    if let Some(materials) = &pkg.material_configs {
        for (i, mat) in materials.iter().enumerate() {
            if mat.name.trim().is_empty() {
                return Err(LabelError::InvalidBackup(format!(
                    "Configuração de material no índice {i} é inválida."
                )));
            }
        }
    }

    Ok(())
}

/// Parses and validates a `"niimbot-b1-backup"` schema v1 JSON string.
pub fn parse_backup(json: &str) -> Result<BackupPackage> {
    if json.len() > crate::limits::MAX_BACKUP_JSON_BYTES {
        return Err(LabelError::LimitExceeded(format!(
            "Pacote de backup de {} bytes excede o limite de {} bytes.",
            json.len(),
            crate::limits::MAX_BACKUP_JSON_BYTES
        )));
    }
    let raw: Value = serde_json::from_str(json)?;
    let obj = raw.as_object().ok_or_else(|| {
        LabelError::InvalidBackup("O arquivo de backup deve ser um objeto JSON válido.".into())
    })?;

    let format = obj.get("format").and_then(Value::as_str).unwrap_or("");
    if format != BACKUP_FORMAT_ID {
        return Err(LabelError::InvalidBackup(format!(
            "Formato de backup inválido ou não suportado (esperado: \"{BACKUP_FORMAT_ID}\", recebido: \"{format}\")."
        )));
    }
    let version = obj.get("version").and_then(Value::as_u64);
    if version != Some(BACKUP_SCHEMA_VERSION as u64) {
        return Err(LabelError::InvalidBackup(format!(
            "Versão do esquema de backup não suportada (versão atual suportada: {BACKUP_SCHEMA_VERSION})."
        )));
    }
    for required_arr in ["templates", "personalIcons", "drafts"] {
        if !obj.get(required_arr).is_some_and(Value::is_array) {
            return Err(LabelError::InvalidBackup(format!(
                "A coleção \"{required_arr}\" deve ser uma lista."
            )));
        }
    }
    if let Some(tv) = obj.get("templateVersions") {
        if !tv.is_array() {
            return Err(LabelError::InvalidBackup(
                "A coleção de versões (\"templateVersions\") deve ser uma lista.".into(),
            ));
        }
    }
    if let Some(mc) = obj.get("materialConfigs") {
        if !mc.is_array() {
            return Err(LabelError::InvalidBackup(
                "A coleção de configurações de material (\"materialConfigs\") deve ser uma lista quando presente.".into(),
            ));
        }
    }
    if let Some(ph) = obj.get("printHistory") {
        if !ph.is_array() {
            return Err(LabelError::InvalidBackup(
                "A coleção de histórico (\"printHistory\") deve ser uma lista quando presente."
                    .into(),
            ));
        }
    }
    if !obj.get("settings").is_some_and(Value::is_object) {
        return Err(LabelError::InvalidBackup(
            "A seção de configurações (\"settings\") deve ser um objeto.".into(),
        ));
    }

    let pkg: BackupPackage = serde_json::from_value(raw)?;
    validate_backup_package(&pkg)?;
    Ok(pkg)
}

/// Serializes a `BackupPackage` to compact JSON matching `JSON.stringify(pkg)`.
pub fn serialize_backup(pkg: &BackupPackage) -> Result<String> {
    validate_backup_package(pkg)?;
    Ok(serde_json::to_string(pkg)?)
}

/// Serializes a `BackupPackage` to pretty-printed JSON (2-space indentation, matching `JSON.stringify(pkg, null, 2)`).
pub fn serialize_backup_pretty(pkg: &BackupPackage) -> Result<String> {
    validate_backup_package(pkg)?;
    Ok(serde_json::to_string_pretty(pkg)?)
}
