//! Guided QR Code wizard (`URL`, `Wi-Fi`, `MECARD`/`vCard 3.0`, `Texto`) matching `QrWizard.tsx` & `qr-payload.ts` (E12).

use label_core::limits::MAX_QR_CONTENT_BYTES;
use label_core::qr::{generate_qr_modules, QrEcLevel};

pub const MIN_QR_SIZE_DOTS: u32 = 48;
pub const MAX_QR_SIZE_DOTS: u32 = 400;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum QrPayloadMode {
    #[default]
    Url,
    Wifi,
    Contact,
    Text,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum QrWifiAuth {
    #[default]
    Wpa,
    Wep,
    Nopass,
}

impl QrWifiAuth {
    pub fn as_code(self) -> &'static str {
        match self {
            Self::Wpa => "WPA",
            Self::Wep => "WEP",
            Self::Nopass => "nopass",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Wpa => "WPA / WPA2 / WPA3",
            Self::Wep => "WEP",
            Self::Nopass => "Rede Aberta (Sem senha)",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum QrContactFormat {
    #[default]
    Mecard,
    Vcard,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct QrWizardState {
    pub mode: QrPayloadMode,
    pub url: String,
    pub wifi_ssid: String,
    pub wifi_password: String,
    pub wifi_auth: QrWifiAuth,
    pub wifi_hidden: bool,
    pub contact_name: String,
    pub contact_phone: String,
    pub contact_email: String,
    pub contact_org: String,
    pub contact_note: String,
    pub contact_format: QrContactFormat,
    pub text: String,
    pub error_correction: QrEcLevel,
    pub target_size_dots: u32,
}

impl Default for QrWizardState {
    fn default() -> Self {
        Self {
            mode: QrPayloadMode::Url,
            url: "https://".to_string(),
            wifi_ssid: String::new(),
            wifi_password: String::new(),
            wifi_auth: QrWifiAuth::Wpa,
            wifi_hidden: false,
            contact_name: String::new(),
            contact_phone: String::new(),
            contact_email: String::new(),
            contact_org: String::new(),
            contact_note: String::new(),
            contact_format: QrContactFormat::Mecard,
            text: String::new(),
            error_correction: QrEcLevel::M,
            target_size_dots: 120,
        }
    }
}

impl QrWizardState {
    /// Initializes wizard state from an existing QR node's content, size, and error correction level.
    pub fn from_initial(
        initial_payload: &str,
        current_size_dots: u32,
        ec_level: QrEcLevel,
        max_canvas_height: u32,
    ) -> Self {
        let mut st = Self {
            error_correction: ec_level,
            target_size_dots: current_size_dots
                .clamp(64, max_canvas_height.clamp(64, 240)),
            ..Self::default()
        };
        let trimmed = initial_payload.trim();
        if trimmed.is_empty() {
            return st;
        }
        if let Some(rest) = trimmed.strip_prefix("WIFI:") {
            st.mode = QrPayloadMode::Wifi;
            for (tag, val) in split_escaped_kv_segments(rest) {
                match tag {
                    "S" => st.wifi_ssid = val,
                    "T" => {
                        st.wifi_auth = if val.eq_ignore_ascii_case("WEP") {
                            QrWifiAuth::Wep
                        } else if val.eq_ignore_ascii_case("nopass") {
                            QrWifiAuth::Nopass
                        } else {
                            QrWifiAuth::Wpa
                        };
                    }
                    "P" => st.wifi_password = val,
                    "H" => st.wifi_hidden = val.eq_ignore_ascii_case("true"),
                    _ => {}
                }
            }
        } else if let Some(rest) = trimmed.strip_prefix("MECARD:") {
            st.mode = QrPayloadMode::Contact;
            st.contact_format = QrContactFormat::Mecard;
            for (tag, val) in split_escaped_kv_segments(rest) {
                match tag {
                    "N" => st.contact_name = val,
                    "TEL" => st.contact_phone = val,
                    "EMAIL" => st.contact_email = val,
                    "ORG" => st.contact_org = val,
                    "NOTE" => st.contact_note = val,
                    _ => {}
                }
            }
        } else if trimmed.contains("BEGIN:VCARD") {
            st.mode = QrPayloadMode::Contact;
            st.contact_format = QrContactFormat::Vcard;
            for line in trimmed.lines() {
                if let Some(v) = line.strip_prefix("FN:") {
                    st.contact_name = v.trim().to_string();
                } else if let Some(v) = line.strip_prefix("ORG:") {
                    st.contact_org = v.replace("\\;", ";").replace("\\,", ",");
                } else if let Some(v) = line.strip_prefix("TEL:") {
                    st.contact_phone = v.trim().to_string();
                } else if let Some(v) = line.strip_prefix("EMAIL:") {
                    st.contact_email = v.trim().to_string();
                } else if let Some(v) = line.strip_prefix("NOTE:") {
                    st.contact_note = v
                        .replace("\\n", "\n")
                        .replace("\\;", ";")
                        .replace("\\,", ",");
                }
            }
        } else if starts_with_http_scheme(trimmed) {
            st.mode = QrPayloadMode::Url;
            st.url = trimmed.to_string();
        } else {
            st.mode = QrPayloadMode::Text;
            st.text = initial_payload.to_string();
        }
        st
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct QrAnalysisResult {
    pub payload: String,
    pub module_count: usize,
    pub total_modules_with_quiet_zone: usize,
    pub min_recommended_dots: usize,
    pub actual_dots_per_module: f64,
    pub is_viable: bool,
    pub warnings: Vec<String>,
}

fn starts_with_http_scheme(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    (lower.starts_with("http://") && url.len() > "http://".len())
        || (lower.starts_with("https://") && url.len() > "https://".len())
}

/// Replaces line breaks (`\r`, `\n`, Unicode line/paragraph separators) and control characters
/// with a single space so structured QR payloads (`Wi-Fi`, `MECARD`, `vCard`) cannot suffer
/// field/line injection (intentional R2 security hardening over TS).
pub fn sanitize_qr_control_chars(val: &str) -> String {
    val.chars()
        .map(|ch| {
            if ch == '\r'
                || ch == '\n'
                || ch.is_control()
                || matches!(ch, '\u{0085}' | '\u{2028}' | '\u{2029}')
            {
                ' '
            } else {
                ch
            }
        })
        .collect()
}

/// Escapes QR control delimiters (`\`, `;`, `,`, `"`, `:`) matching `escapeWifi`/`escapeMecard`,
/// after stripping line breaks and control characters.
pub fn escape_qr_delimiters(val: &str) -> String {
    let clean = sanitize_qr_control_chars(val);
    let mut out = String::with_capacity(clean.len());
    for ch in clean.chars() {
        if matches!(ch, '\\' | ';' | ',' | '"' | ':') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

fn split_escaped_kv_segments(raw: &str) -> Vec<(&str, String)> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut escaped = false;
    let mut segments = Vec::new();
    for ch in raw.chars() {
        if escaped {
            cur.push(ch);
            escaped = false;
        } else if ch == '\\' {
            escaped = true;
        } else if ch == ';' {
            if !cur.is_empty() {
                segments.push(std::mem::take(&mut cur));
            }
        } else {
            cur.push(ch);
        }
    }
    if !cur.is_empty() {
        segments.push(cur);
    }
    for seg in segments {
        if let Some((tag, val)) = seg.split_once(':') {
            // Retain static tag slice via matching against known keys if needed; return slice of raw?
            // Actually `seg` owns the string, so let's match known tags directly.
            let key = match tag {
                "S" => "S",
                "T" => "T",
                "P" => "P",
                "H" => "H",
                "N" => "N",
                "TEL" => "TEL",
                "EMAIL" => "EMAIL",
                "ORG" => "ORG",
                "NOTE" => "NOTE",
                _ => continue,
            };
            out.push((key, val.to_string()));
        }
    }
    out
}

fn escape_vcard_text(val: &str) -> String {
    let clean = sanitize_qr_control_chars(val);
    let mut out = String::with_capacity(clean.len());
    for ch in clean.chars() {
        match ch {
            '\\' | ';' | ',' => {
                out.push('\\');
                out.push(ch);
            }
            _ => out.push(ch),
        }
    }
    out
}

pub fn build_qr_payload(state: &QrWizardState) -> String {
    match state.mode {
        QrPayloadMode::Url => sanitize_qr_control_chars(&state.url).trim().to_string(),
        QrPayloadMode::Wifi => {
            let ssid_clean = sanitize_qr_control_chars(&state.wifi_ssid);
            let ssid = escape_qr_delimiters(ssid_clean.trim());
            let auth = state.wifi_auth.as_code();
            let mut payload = format!("WIFI:S:{ssid};T:{auth};");
            if state.wifi_auth != QrWifiAuth::Nopass {
                let pass = escape_qr_delimiters(&state.wifi_password);
                payload.push_str(&format!("P:{pass};"));
            }
            if state.wifi_hidden {
                payload.push_str("H:true;");
            }
            payload.push(';');
            payload
        }
        QrPayloadMode::Contact => {
            let name_clean = sanitize_qr_control_chars(&state.contact_name);
            let name = name_clean.trim();
            let phone_clean = sanitize_qr_control_chars(&state.contact_phone);
            let phone = phone_clean.trim();
            let email_clean = sanitize_qr_control_chars(&state.contact_email);
            let email = email_clean.trim();
            let org_clean = sanitize_qr_control_chars(&state.contact_org);
            let org = org_clean.trim();
            let note_clean = sanitize_qr_control_chars(&state.contact_note);
            let note = note_clean.trim();

            match state.contact_format {
                QrContactFormat::Vcard => {
                    let mut lines = vec![
                        "BEGIN:VCARD".to_string(),
                        "VERSION:3.0".to_string(),
                        format!("FN:{}", escape_vcard_text(name)),
                    ];
                    if !org.is_empty() {
                        lines.push(format!("ORG:{}", escape_vcard_text(org)));
                    }
                    if !phone.is_empty() {
                        lines.push(format!("TEL:{}", escape_vcard_text(phone)));
                    }
                    if !email.is_empty() {
                        lines.push(format!("EMAIL:{}", escape_vcard_text(email)));
                    }
                    if !note.is_empty() {
                        lines.push(format!("NOTE:{}", escape_vcard_text(note)));
                    }
                    lines.push("END:VCARD".to_string());
                    lines.join("\n")
                }
                QrContactFormat::Mecard => {
                    let mut payload = format!("MECARD:N:{};", escape_qr_delimiters(name));
                    if !phone.is_empty() {
                        payload.push_str(&format!("TEL:{};", escape_qr_delimiters(phone)));
                    }
                    if !email.is_empty() {
                        payload.push_str(&format!("EMAIL:{};", escape_qr_delimiters(email)));
                    }
                    if !org.is_empty() {
                        payload.push_str(&format!("ORG:{};", escape_qr_delimiters(org)));
                    }
                    if !note.is_empty() {
                        payload.push_str(&format!("NOTE:{};", escape_qr_delimiters(note)));
                    }
                    payload.push(';');
                    payload
                }
            }
        }
        QrPayloadMode::Text => state.text.trim().to_string(),
    }
}

fn is_basic_valid_email(email: &str) -> bool {
    let sanitized = sanitize_qr_control_chars(email);
    let trimmed = sanitized.trim();
    if trimmed.contains(char::is_whitespace) {
        return false;
    }
    let Some((local, domain)) = trimmed.split_once('@') else {
        return false;
    };
    !local.is_empty()
        && !domain.is_empty()
        && !domain.contains('@')
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
}

pub fn validate_qr_state(state: &QrWizardState) -> Result<(), Vec<String>> {
    let mut errors = Vec::new();
    match state.mode {
        QrPayloadMode::Url => {
            let clean = sanitize_qr_control_chars(&state.url);
            let url = clean.trim();
            if url.is_empty() {
                errors.push("O endereço URL é obrigatório.".to_string());
            } else if !starts_with_http_scheme(url) {
                errors.push("O endereço URL deve iniciar com http:// ou https://.".to_string());
            }
        }
        QrPayloadMode::Wifi => {
            let ssid_clean = sanitize_qr_control_chars(&state.wifi_ssid);
            let ssid = ssid_clean.trim();
            if ssid.is_empty() {
                errors.push("O nome da rede Wi-Fi (SSID) é obrigatório.".to_string());
            } else if ssid.chars().count() > 32 {
                errors.push(
                    "O nome da rede Wi-Fi (SSID) deve ter no máximo 32 caracteres.".to_string(),
                );
            }
            if state.wifi_auth != QrWifiAuth::Nopass {
                let pass_clean = sanitize_qr_control_chars(&state.wifi_password);
                if pass_clean.is_empty() {
                    errors.push(
                        "A senha da rede Wi-Fi é obrigatória para redes protegidas.".to_string(),
                    );
                } else if state.wifi_auth == QrWifiAuth::Wpa
                    && pass_clean.chars().count() < 8
                {
                    errors.push(
                        "A senha WPA/WPA2 deve conter pelo menos 8 caracteres.".to_string(),
                    );
                }
            }
        }
        QrPayloadMode::Contact => {
            let name_clean = sanitize_qr_control_chars(&state.contact_name);
            if name_clean.trim().is_empty() {
                errors.push("O nome do contato é obrigatório.".to_string());
            }
            let email_clean = sanitize_qr_control_chars(&state.contact_email);
            if !email_clean.trim().is_empty()
                && !is_basic_valid_email(&email_clean)
            {
                errors.push("O e-mail informado possui um formato inválido.".to_string());
            }
        }
        QrPayloadMode::Text => {
            let txt = state.text.trim();
            if txt.is_empty() {
                errors.push("O conteúdo de texto do QR Code é obrigatório.".to_string());
            } else if txt.len() > MAX_QR_CONTENT_BYTES {
                errors.push(format!(
                    "O conteúdo do QR Code excede o limite de {MAX_QR_CONTENT_BYTES} bytes."
                ));
            }
        }
    }

    if state.target_size_dots < MIN_QR_SIZE_DOTS || state.target_size_dots > MAX_QR_SIZE_DOTS {
        errors.push(format!(
            "O tamanho do QR no canvas deve estar entre {MIN_QR_SIZE_DOTS} e {MAX_QR_SIZE_DOTS} pontos."
        ));
    }

    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors)
    }
}

/// Evaluates §3.4 thermal readability using `label_core::qr::generate_qr_modules` + 8-module quiet zone.
pub fn analyze_qr_viability(
    payload: &str,
    target_size_dots: u32,
    error_correction: QrEcLevel,
    max_canvas_height: u32,
) -> QrAnalysisResult {
    let mut warnings = Vec::new();
    let sample = if payload.is_empty() { "TEST" } else { payload };

    let (module_count, encoded_ok) = match generate_qr_modules(sample, error_correction) {
        Ok(mods) => (mods.len().max(21), true),
        Err(_) => {
            warnings.push(
                "Não foi possível calcular os módulos do QR com o conteúdo informado.".to_string(),
            );
            (21, false)
        }
    };

    let total_modules_with_quiet_zone = module_count + 8;
    let min_recommended_dots = total_modules_with_quiet_zone * 3;
    let raw_dots_per_module = (target_size_dots as f64) / (total_modules_with_quiet_zone as f64);
    let actual_dots_per_module = (raw_dots_per_module * 10.0).round() / 10.0;

    let mut is_viable = encoded_ok;
    if raw_dots_per_module < 2.5 {
        is_viable = false;
        warnings.push(format!(
            "Densidade insuficiente ({raw_dots_per_module:.1} dots/módulo). Mínimo recomendado é 3.0 dots/módulo (tamanho mínimo: {min_recommended_dots} px)."
        ));
    }

    if target_size_dots > max_canvas_height {
        is_viable = false;
        warnings.push(format!(
            "O tamanho solicitado ({target_size_dots} px) excede a altura útil da etiqueta ({max_canvas_height} px)."
        ));
    }

    QrAnalysisResult {
        payload: payload.to_string(),
        module_count,
        total_modules_with_quiet_zone,
        min_recommended_dots,
        actual_dots_per_module,
        is_viable,
        warnings,
    }
}
