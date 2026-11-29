//! Embedded local print-review relay host (`label-relay`, Phase R9).
//!
//! Safety invariants:
//! - Disabled by default (`enabled == false` until the operator explicitly activates it).
//! - Always binds loopback (`127.0.0.1:<port>`, `allow_lan = false`, `allow_token_query = false`).
//! - Never prints directly or opens serial/BLE ports: incoming HTTP/WebSocket jobs ONLY enqueue
//!   into an unconfirmed `PrintReviewSession` (`AwaitingOperatorAction`).
//! - Token is NEVER logged, formatted in `Debug`, or displayed unmasked on screen/screenshots.

use label_core::geometry::get_profile_by_id;
use label_relay::{start as start_relay, RelayConfig, RelayHandle, ReviewJob, DEFAULT_BIND};
use label_store::LabelStore;
use std::collections::VecDeque;
use std::fmt;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use tokio::sync::broadcast;
use uuid::Uuid;

pub const DEFAULT_RELAY_PORT: u16 = DEFAULT_BIND.port();
pub const RELAY_ENABLED_SETTING_KEY: &str = "relayEnabled";
pub const RELAY_PORT_SETTING_KEY: &str = "relayPort";
pub const RELAY_TOKEN_SETTING_KEY: &str = "relayToken";
pub const BACKEND_URL_SETTING_KEY: &str = "backendUrl";

#[derive(Clone, PartialEq, Eq)]
pub struct RelaySettings {
    /// Disabled by default; operator must explicitly turn it on.
    pub enabled: bool,
    /// Loopback port (`127.0.0.1:<port>`).
    pub port: u16,
    /// Optional shared secret (`X-Relay-Token` / `Authorization: Bearer`). Redacted in `Debug`.
    pub token: Option<String>,
    /// Legacy optional external backend URL preserved for Backup v1 compatibility.
    pub backend_url: String,
}

impl Default for RelaySettings {
    fn default() -> Self {
        Self {
            enabled: false,
            port: DEFAULT_RELAY_PORT,
            token: None,
            backend_url: String::new(),
        }
    }
}

impl fmt::Debug for RelaySettings {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("RelaySettings")
            .field("enabled", &self.enabled)
            .field("port", &self.port)
            .field(
                "token",
                &self.token.as_ref().map(|_| "[REDACTED]"),
            )
            .field("backend_url", &self.backend_url)
            .finish()
    }
}

impl RelaySettings {
    pub fn normalized_token(&self) -> Option<String> {
        self.token
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
    }

    pub fn to_relay_config(&self) -> RelayConfig {
        RelayConfig {
            enabled: self.enabled,
            bind: SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), self.port),
            allow_lan: false,
            token: self.normalized_token(),
            allow_token_query: false,
            ..RelayConfig::default()
        }
    }
}

/// Loads relay settings from SQLite `settings`. Missing keys safely default to OFF / 127.0.0.1:8000 / no token.
pub fn load_relay_settings(store: &LabelStore) -> RelaySettings {
    let enabled = store
        .get_setting(RELAY_ENABLED_SETTING_KEY)
        .ok()
        .flatten()
        .is_some_and(|v| v.trim().eq_ignore_ascii_case("true"));
    let port = store
        .get_setting(RELAY_PORT_SETTING_KEY)
        .ok()
        .flatten()
        .and_then(|v| v.trim().parse::<u16>().ok())
        .unwrap_or(DEFAULT_RELAY_PORT);
    let token = store
        .get_setting(RELAY_TOKEN_SETTING_KEY)
        .ok()
        .flatten()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let backend_url = store
        .get_setting(BACKEND_URL_SETTING_KEY)
        .ok()
        .flatten()
        .unwrap_or_default();

    RelaySettings {
        enabled,
        port,
        token,
        backend_url,
    }
}

/// Persists relay settings in SQLite without logging or exposing secrets.
pub fn save_relay_settings(store: &mut LabelStore, settings: &RelaySettings) -> Result<(), String> {
    if settings.port == 0 && settings.enabled {
        // Port 0 is permitted programmatically for ephemeral loopback binds; warn only if negative/invalid in UI.
    }
    store
        .set_setting(
            RELAY_ENABLED_SETTING_KEY,
            if settings.enabled { "true" } else { "false" },
        )
        .map_err(|e| format!("Falha ao salvar estado do relay: {e}"))?;
    store
        .set_setting(RELAY_PORT_SETTING_KEY, &settings.port.to_string())
        .map_err(|e| format!("Falha ao salvar porta do relay: {e}"))?;

    if let Some(tok) = settings.normalized_token() {
        store
            .set_setting(RELAY_TOKEN_SETTING_KEY, &tok)
            .map_err(|e| format!("Falha ao salvar token do relay: {e}"))?;
    } else {
        store
            .delete_setting(RELAY_TOKEN_SETTING_KEY)
            .map_err(|e| format!("Falha ao limpar token do relay: {e}"))?;
    }

    let trimmed_url = settings.backend_url.trim();
    if trimmed_url.is_empty() {
        store
            .delete_setting(BACKEND_URL_SETTING_KEY)
            .map_err(|e| format!("Falha ao limpar URL do backend: {e}"))?;
    } else {
        store
            .set_setting(BACKEND_URL_SETTING_KEY, trimmed_url)
            .map_err(|e| format!("Falha ao salvar URL do backend: {e}"))?;
    }
    Ok(())
}

/// Generates a random local secret token without ever printing it to stdout/logs.
pub fn generate_random_relay_token() -> String {
    let a = Uuid::new_v4().simple().to_string();
    let b = Uuid::new_v4().simple().to_string();
    format!("{}{}", &a[..16], &b[..16])
}

/// Parses a UI port string (`1024..=65535`, or `0` rejected for UI stability).
pub fn parse_ui_relay_port(raw: &str) -> Result<u16, String> {
    let trimmed = raw.trim();
    let port: u16 = trimmed
        .parse()
        .map_err(|_| "Porta inválida. Informe um número inteiro entre 1024 e 65535.".to_string())?;
    if port < 1024 {
        return Err("Use uma porta loopback entre 1024 e 65535 (ex.: 8000).".to_string());
    }
    Ok(port)
}

/// Manages the lifecycle of the embedded `label-relay` HTTP/WS server in loopback mode.
pub struct RelayRuntime {
    handle: Option<RelayHandle>,
    receiver: Option<broadcast::Receiver<ReviewJob>>,
    bound_addr: Option<SocketAddr>,
    pub last_error: Option<String>,
    pub pending_jobs: VecDeque<ReviewJob>,
}

impl Default for RelayRuntime {
    fn default() -> Self {
        Self::new()
    }
}

impl RelayRuntime {
    pub fn new() -> Self {
        Self {
            handle: None,
            receiver: None,
            bound_addr: None,
            last_error: None,
            pending_jobs: VecDeque::new(),
        }
    }

    pub fn is_running(&self) -> bool {
        self.handle.is_some()
    }

    pub fn bound_addr(&self) -> Option<SocketAddr> {
        self.bound_addr
    }

    pub fn queued_len(&self) -> usize {
        self.pending_jobs.len()
            + self.handle.as_ref().map_or(0, RelayHandle::queued_len)
    }

    pub fn stop(&mut self, rt: Option<&tokio::runtime::Handle>) {
        self.receiver = None;
        self.bound_addr = None;
        if let Some(handle) = self.handle.take() {
            if let Some(rt) = rt {
                rt.block_on(handle.shutdown());
            } else {
                drop(handle);
            }
        }
    }

    /// Starts or stops the embedded relay according to `settings`.
    /// When `settings.enabled` is `false`, ensures zero open sockets and clears `last_error`.
    pub fn sync_with_settings(
        &mut self,
        rt: &tokio::runtime::Handle,
        settings: &RelaySettings,
    ) -> Result<(), String> {
        self.stop(Some(rt));
        self.last_error = None;
        if !settings.enabled {
            return Ok(());
        }

        let cfg = settings.to_relay_config();
        let started = rt.block_on(start_relay(cfg)).map_err(|e| {
            let msg = format!("Não foi possível iniciar o relay local: {e}");
            self.last_error = Some(msg.clone());
            msg
        })?;
        self.bound_addr = Some(started.local_addr());
        self.receiver = Some(started.subscribe());
        self.handle = Some(started);
        Ok(())
    }

    /// Non-blockingly drains incoming `ReviewJob`s from the relay broadcast channel into `pending_jobs`.
    pub fn poll_incoming_jobs(&mut self) -> usize {
        let Some(ref mut rx) = self.receiver else {
            return 0;
        };
        let mut added = 0usize;
        loop {
            match rx.try_recv() {
                Ok(job) => {
                    self.pending_jobs.push_back(job);
                    added += 1;
                }
                Err(broadcast::error::TryRecvError::Lagged(_)) => continue,
                Err(broadcast::error::TryRecvError::Empty)
                | Err(broadcast::error::TryRecvError::Closed) => break,
            }
        }
        added
    }

    pub fn pop_next_job(&mut self) -> Option<ReviewJob> {
        self.pending_jobs.pop_front()
    }
}

pub fn describe_review_job(job: &ReviewJob) -> String {
    match job {
        ReviewJob::Variables(v) => format!(
            "Relay: modelo \"{}\" ({} linha(s))",
            v.template_id,
            v.rows.len().max(1)
        ),
        ReviewJob::Bitmap(b) => {
            let p = get_profile_by_id("simple-50x30");
            let _ = p;
            format!(
                "Relay: bitmap direto {}×{} (densidade {})",
                b.width,
                b.height,
                b.density.clamp(1, 5)
            )
        }
    }
}
