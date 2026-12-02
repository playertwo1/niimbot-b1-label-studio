use std::net::{IpAddr, Ipv4Addr, SocketAddr};

use crate::error::{RelayError, Result};

/// Maximum print-head width of the NIIMBOT B1, in dots.
pub const MAX_PRINT_WIDTH: u32 = 384;

/// Default HTTP listen address (loopback, same port as uvicorn).
pub const DEFAULT_BIND: SocketAddr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 8000);

/// Default maximum request body size (2 MiB).
pub const DEFAULT_MAX_BODY_BYTES: usize = 2 * 1024 * 1024;

/// Default maximum bitmap height after resize.
pub const DEFAULT_MAX_HEIGHT: u32 = 4096;

/// Default in-memory review queue length.
pub const DEFAULT_MAX_QUEUE: usize = 64;

/// Default HTTP requests accepted per client IP per window.
pub const DEFAULT_RATE_LIMIT: u32 = 60;

/// Default number of image decodes allowed in flight (memory cap under load).
pub const DEFAULT_DECODE_IN_FLIGHT: usize = 2;

/// Configuration for the embedded relay.
///
/// The relay is **off** until [`RelayConfig::enabled`] is set. Binding a
/// non-loopback address also requires [`RelayConfig::allow_lan`] and a
/// non-empty [`RelayConfig::token`].
#[derive(Debug, Clone)]
pub struct RelayConfig {
    /// When `false` (the default), [`crate::start`] refuses to listen.
    pub enabled: bool,
    /// Listen address. Defaults to `127.0.0.1:8000`.
    pub bind: SocketAddr,
    /// Explicit opt-in to a non-loopback bind. Token becomes mandatory.
    pub allow_lan: bool,
    /// Shared secret. Required for LAN. Checked on `X-Relay-Token` and
    /// `Authorization: Bearer`. Query `?token=` is off unless
    /// [`Self::allow_token_query`] is set (leaks into history and proxy logs).
    pub token: Option<String>,
    /// Accept `?token=` on HTTP/WS. Default `false`.
    pub allow_token_query: bool,
    /// Max concurrent `/api/print/image` decodes (semaphore).
    pub max_decode_in_flight: usize,
    /// Reject HTTP bodies larger than this.
    pub max_body_bytes: usize,
    /// Reject bitmaps wider than this (B1 head is 384 dots).
    pub max_width: u32,
    /// Reject bitmaps taller than this after resize.
    pub max_height: u32,
    /// Maximum review jobs kept in memory.
    pub max_queue: usize,
    /// HTTP requests per IP per minute.
    pub rate_limit_per_minute: u32,
    /// Exact `Origin` values allowed by CORS. Empty means the localhost set.
    pub cors_origins: Vec<String>,
}

impl Default for RelayConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            bind: DEFAULT_BIND,
            allow_lan: false,
            token: None,
            allow_token_query: false,
            max_decode_in_flight: DEFAULT_DECODE_IN_FLIGHT,
            max_body_bytes: DEFAULT_MAX_BODY_BYTES,
            max_width: MAX_PRINT_WIDTH,
            max_height: DEFAULT_MAX_HEIGHT,
            max_queue: DEFAULT_MAX_QUEUE,
            rate_limit_per_minute: DEFAULT_RATE_LIMIT,
            cors_origins: Vec::new(),
        }
    }
}

impl RelayConfig {
    /// Loopback relay for tests and the desktop app, already enabled.
    #[must_use]
    pub fn loopback(port: u16) -> Self {
        Self {
            enabled: true,
            bind: SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port),
            ..Self::default()
        }
    }

    /// Origins used when [`Self::cors_origins`] is empty.
    #[must_use]
    pub fn default_cors_origins() -> Vec<String> {
        [
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:4173",
            "http://localhost:4173",
            "http://127.0.0.1:8000",
            "http://localhost:8000",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect()
    }

    /// Fail closed if the config would expose the relay unsafely.
    pub fn validate(&self) -> Result<()> {
        if !self.enabled {
            return Err(RelayError::Disabled);
        }
        if self.allow_lan {
            match self.token.as_deref() {
                None | Some("") => return Err(RelayError::LanRequiresToken),
                Some(_) => {}
            }
        }
        if let Some(token) = self.token.as_deref() {
            if token.is_empty() {
                return Err(RelayError::EmptyToken);
            }
        }
        if !self.bind.ip().is_loopback() {
            if !self.allow_lan {
                return Err(RelayError::BindNotLoopback(self.bind));
            }
            match self.token.as_deref() {
                None | Some("") => return Err(RelayError::LanRequiresToken),
                Some(_) => {}
            }
        }
        if self.max_width == 0 || self.max_width > MAX_PRINT_WIDTH {
            return Err(RelayError::BadRequestOwned(format!(
                "max_width deve estar em 1..={MAX_PRINT_WIDTH}"
            )));
        }
        if self.max_height == 0 {
            return Err(RelayError::BadRequest("max_height deve ser > 0"));
        }
        if self.max_body_bytes == 0 {
            return Err(RelayError::BadRequest("max_body_bytes deve ser > 0"));
        }
        if self.max_queue == 0 {
            return Err(RelayError::BadRequest("max_queue deve ser > 0"));
        }
        Ok(())
    }

    pub(crate) fn cors_origin_list(&self) -> Vec<String> {
        if self.cors_origins.is_empty() {
            Self::default_cors_origins()
        } else {
            self.cors_origins.clone()
        }
    }

    pub(crate) fn token_required(&self) -> bool {
        self.allow_lan || !self.bind.ip().is_loopback()
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;
    use std::net::Ipv4Addr;

    #[test]
    fn default_is_disabled_and_loopback() {
        let cfg = RelayConfig::default();
        assert!(!cfg.enabled);
        assert!(cfg.bind.ip().is_loopback());
        assert!(!cfg.allow_lan);
        assert!(cfg.token.is_none());
        assert_eq!(cfg.max_width, MAX_PRINT_WIDTH);
    }

    #[test]
    fn lan_without_token_is_rejected() {
        let cfg = RelayConfig {
            enabled: true,
            bind: SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), 8000),
            allow_lan: true,
            token: None,
            ..RelayConfig::default()
        };
        assert!(matches!(cfg.validate(), Err(RelayError::LanRequiresToken)));
    }

    #[test]
    fn non_loopback_without_allow_lan_is_rejected() {
        let cfg = RelayConfig {
            enabled: true,
            bind: SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), 8000),
            allow_lan: false,
            token: Some("secret".into()),
            ..RelayConfig::default()
        };
        assert!(matches!(
            cfg.validate(),
            Err(RelayError::BindNotLoopback(_))
        ));
    }
}
