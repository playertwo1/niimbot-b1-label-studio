use crate::limits::HtmlLimits;
use blitz_traits::net::{Bytes, NetHandler, NetProvider, Request};
use data_url::DataUrl;
use label_core::limits::{
    inspect_raster_dimensions_before_decode, validate_svg_bytes, MAX_SVG_SIZE_BYTES,
};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

/// Controls filesystem access in [`StrictOfflineNetProvider`].
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum AssetAccessPolicy {
    /// Production default: denies ALL network requests AND ALL filesystem reads (`file://`).
    /// Only bounded `data:` URIs and explicit in-memory embedded assets are permitted.
    #[default]
    StrictOffline,
    /// Allows read-only `file://` access ONLY inside the canonicalized `root` directory
    /// (prevents path traversal). All network schemes (`http`, `https`, `ws`, etc.) remain denied.
    SandboxedDir { root: PathBuf },
}

/// Offline-only `NetProvider` blocking all remote network access and enforcing `label-core` limits
/// on `data:` URIs and embedded/sandboxed assets before Blitz decodes images or fonts.
pub struct StrictOfflineNetProvider {
    limits: HtmlLimits,
    policy: AssetAccessPolicy,
    embedded_assets: BTreeMap<String, Arc<[u8]>>,
    blocked_urls: Arc<Mutex<Vec<String>>>,
    limit_error: Arc<Mutex<Option<String>>>,
    total_image_pixels: AtomicU64,
}

impl StrictOfflineNetProvider {
    pub fn new(
        limits: HtmlLimits,
        policy: AssetAccessPolicy,
        embedded_assets: BTreeMap<String, Arc<[u8]>>,
    ) -> Self {
        Self {
            limits,
            policy,
            embedded_assets,
            blocked_urls: Arc::new(Mutex::new(Vec::new())),
            limit_error: Arc::new(Mutex::new(None)),
            total_image_pixels: AtomicU64::new(0),
        }
    }

    pub fn blocked_urls(&self) -> Vec<String> {
        self.blocked_urls
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    pub fn take_limit_error(&self) -> Option<String> {
        self.limit_error
            .lock()
            .ok()
            .and_then(|mut g| g.take())
    }

    fn record_blocked(&self, url: &str) {
        if let Ok(mut guard) = self.blocked_urls.lock() {
            if guard.len() < 128 {
                guard.push(url.to_string());
            }
        }
    }

    fn record_limit_error(&self, msg: String) {
        if let Ok(mut guard) = self.limit_error.lock() {
            if guard.is_none() {
                *guard = Some(msg);
            }
        }
    }

    fn check_raster_budget(&self, raw: &[u8]) -> std::result::Result<(), (bool, String)> {
        if raw.len() > self.limits.max_encoded_image_bytes {
            return Err((
                true,
                format!(
                    "Imagem codificada ({} bytes) excede o limite de {} bytes.",
                    raw.len(),
                    self.limits.max_encoded_image_bytes
                ),
            ));
        }
        let (w, h) = inspect_raster_dimensions_before_decode(raw).map_err(|e| {
            let is_limit = matches!(e, label_core::LabelError::LimitExceeded(_));
            (is_limit, e.to_string())
        })?;
        let px = (w as u64).saturating_mul(h as u64);
        let prev = self.total_image_pixels.fetch_add(px, Ordering::Relaxed);
        let next = prev.saturating_add(px);
        if next > self.limits.max_total_image_pixels {
            return Err((
                true,
                format!(
                    "Memória acumulada de imagens ({next} px) excede o limite de {} px.",
                    self.limits.max_total_image_pixels
                ),
            ));
        }
        Ok(())
    }

    fn handle_data_url(&self, url_str: &str) -> std::result::Result<Bytes, (bool, String)> {
        if url_str.len() > self.limits.max_data_uri_bytes {
            return Err((
                true,
                format!(
                    "Data URI de {} bytes excede o limite de {} bytes.",
                    url_str.len(),
                    self.limits.max_data_uri_bytes
                ),
            ));
        }

        let parsed = DataUrl::process(url_str)
            .map_err(|e| (false, format!("Data URI inválido: {e:?}")))?;
        let mime = parsed.mime_type();
        let type_lower = mime.type_.to_ascii_lowercase();
        let subtype_lower = mime.subtype.to_ascii_lowercase();

        let (bytes, _fragment) = parsed
            .decode_to_vec()
            .map_err(|e| (false, format!("Falha ao decodificar data URI: {e:?}")))?;

        match (type_lower.as_str(), subtype_lower.as_str()) {
            ("image", "svg+xml") => {
                if bytes.len() > MAX_SVG_SIZE_BYTES {
                    return Err((
                        true,
                        format!(
                            "SVG em data URI ({} bytes) excede o limite de {MAX_SVG_SIZE_BYTES} bytes.",
                            bytes.len()
                        ),
                    ));
                }
                let svg = std::str::from_utf8(&bytes)
                    .map_err(|e| (false, format!("SVG UTF-8 inválido: {e}")))?;
                validate_svg_bytes(svg).map_err(|e| (true, e.to_string()))?;
                Ok(Bytes::from(bytes))
            }
            ("image", _) => {
                self.check_raster_budget(&bytes)?;
                Ok(Bytes::from(bytes))
            }
            ("font", _) => {
                if bytes.len() > self.limits.max_font_bytes {
                    return Err((
                        true,
                        format!(
                            "Fonte embutida ({} bytes) excede o limite de {} bytes.",
                            bytes.len(),
                            self.limits.max_font_bytes
                        ),
                    ));
                }
                Ok(Bytes::from(bytes))
            }
            ("application", st)
                if st.starts_with("font")
                    || st.starts_with("x-font")
                    || st == "vnd.ms-fontobject"
                    || st == "octet-stream" =>
            {
                if bytes.len() > self.limits.max_font_bytes {
                    return Err((
                        true,
                        format!(
                            "Fonte embutida ({} bytes) excede o limite de {} bytes.",
                            bytes.len(),
                            self.limits.max_font_bytes
                        ),
                    ));
                }
                Ok(Bytes::from(bytes))
            }
            ("text", "css") => {
                if bytes.len() > self.limits.max_css_bytes {
                    return Err((
                        true,
                        format!(
                            "CSS em data URI ({} bytes) excede o limite de {} bytes.",
                            bytes.len(),
                            self.limits.max_css_bytes
                        ),
                    ));
                }
                Ok(Bytes::from(bytes))
            }
            _ => Err((
                false,
                format!("Tipo MIME '{type_lower}/{subtype_lower}' não permitido em data URI."),
            )),
        }
    }

    fn handle_file_url(&self, request: &Request) -> std::result::Result<Bytes, (bool, String)> {
        let url_str = request.url.as_str();
        let AssetAccessPolicy::SandboxedDir { root } = &self.policy else {
            self.record_blocked(url_str);
            return Err((
                false,
                "Acesso a arquivos locais bloqueado fora de assets embutidos.".to_string(),
            ));
        };

        let canon_root = std::fs::canonicalize(root).map_err(|e| {
            (
                false,
                format!("Diretório de assets inválido ({}): {e}", root.display()),
            )
        })?;
        let target_path = request.url.to_file_path().map_err(|()| {
            self.record_blocked(url_str);
            (false, "URL file:// inválida.".to_string())
        })?;
        let canon_target = std::fs::canonicalize(&target_path).map_err(|e| {
            self.record_blocked(url_str);
            (false, format!("Arquivo local inacessível: {e}"))
        })?;

        if !canon_target.starts_with(&canon_root) {
            self.record_blocked(url_str);
            return Err((
                false,
                format!(
                    "Acesso negado fora do diretório permitido: {}",
                    canon_target.display()
                ),
            ));
        }

        let meta = std::fs::metadata(&canon_target)
            .map_err(|e| (false, format!("Falha ao consultar arquivo: {e}")))?;
        let max_bytes = self
            .limits
            .max_encoded_image_bytes
            .max(self.limits.max_font_bytes) as u64;
        if meta.len() > max_bytes {
            return Err((
                true,
                format!(
                    "Arquivo '{}' ({} bytes) excede o limite de {} bytes.",
                    canon_target.display(),
                    meta.len(),
                    max_bytes
                ),
            ));
        }

        let bytes = std::fs::read(&canon_target)
            .map_err(|e| (false, format!("Falha ao ler arquivo: {e}")))?;
        let ext = canon_target
            .extension()
            .and_then(|s| s.to_str())
            .map(str::to_ascii_lowercase)
            .unwrap_or_default();

        match ext.as_str() {
            "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" => {
                self.check_raster_budget(&bytes)?;
            }
            "svg" => {
                if bytes.len() > MAX_SVG_SIZE_BYTES {
                    return Err((
                        true,
                        format!(
                            "SVG ({} bytes) excede o limite de {MAX_SVG_SIZE_BYTES} bytes.",
                            bytes.len()
                        ),
                    ));
                }
            }
            "ttf" | "otf" | "woff" | "woff2" | "ttc" => {
                if bytes.len() > self.limits.max_font_bytes {
                    return Err((
                        true,
                        format!(
                            "Fonte ({} bytes) excede o limite de {} bytes.",
                            bytes.len(),
                            self.limits.max_font_bytes
                        ),
                    ));
                }
            }
            "css" => {
                if bytes.len() > self.limits.max_css_bytes {
                    return Err((
                        true,
                        format!(
                            "CSS ({} bytes) excede o limite de {} bytes.",
                            bytes.len(),
                            self.limits.max_css_bytes
                        ),
                    ));
                }
            }
            _ => {
                self.record_blocked(url_str);
                return Err((
                    false,
                    format!("Extensão '.{ext}' não permitida no asset local."),
                ));
            }
        }

        Ok(Bytes::from(bytes))
    }
}

impl NetProvider for StrictOfflineNetProvider {
    fn fetch(&self, _doc_id: usize, request: Request, handler: Box<dyn NetHandler>) {
        let url_str = request.url.as_str().to_string();

        if let Some(asset_bytes) = self.embedded_assets.get(&url_str) {
            handler.bytes(url_str, Bytes::copy_from_slice(asset_bytes));
            return;
        }
        if request.url.scheme() == "asset" {
            let key = request.url.path().trim_start_matches('/');
            if let Some(asset_bytes) = self.embedded_assets.get(key) {
                handler.bytes(url_str, Bytes::copy_from_slice(asset_bytes));
                return;
            }
        }

        match request.url.scheme() {
            "data" => match self.handle_data_url(&url_str) {
                Ok(bytes) => handler.bytes(url_str, bytes),
                Err((is_limit, msg)) => {
                    if is_limit {
                        self.record_limit_error(msg.clone());
                    }
                    handler.error(url_str, msg);
                }
            },
            "file" => match self.handle_file_url(&request) {
                Ok(bytes) => handler.bytes(url_str, bytes),
                Err((is_limit, msg)) => {
                    if is_limit {
                        self.record_limit_error(msg.clone());
                    }
                    handler.error(url_str, msg);
                }
            },
            _ => {
                self.record_blocked(&url_str);
                handler.error(
                    url_str,
                    "Rede bloqueada no renderizador HTML offline.".to_string(),
                );
            }
        }
    }
}

/// Converts a filesystem path into a normalized `file://` URL string.
pub fn path_to_file_url(path: &Path) -> String {
    let abs = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let mut s = abs.to_string_lossy().replace('\\', "/");
    if let Some(stripped) = s.strip_prefix("//?/") {
        s = stripped.to_string();
    }
    if s.starts_with('/') {
        format!("file://{s}")
    } else {
        format!("file:///{s}")
    }
}
