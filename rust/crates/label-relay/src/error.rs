use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;
use thiserror::Error;

/// Errors returned by the relay library and HTTP handlers.
#[derive(Debug, Error)]
pub enum RelayError {
    #[error("relay desligado (RelayConfig.enabled = false)")]
    Disabled,

    #[error("escutar na rede local exige allow_lan = true e um token")]
    LanRequiresToken,

    #[error("endereço {0} não é loopback; defina allow_lan = true e um token")]
    BindNotLoopback(std::net::SocketAddr),

    #[error("token vazio")]
    EmptyToken,

    #[error("No terminal connected")]
    NoTerminal,

    #[error("{0}")]
    BadRequest(&'static str),

    #[error("{0}")]
    BadRequestOwned(String),

    #[error("JSON inválido")]
    InvalidJson,

    #[error("Token obrigatório")]
    Unauthorized,

    #[error("Corpo excede o limite")]
    BodyTooLarge,

    #[error("Fila de revisão cheia")]
    QueueFull,

    #[error("Rate limit")]
    RateLimited,

    #[error("falha ao escutar em {addr}: {source}")]
    Bind {
        addr: std::net::SocketAddr,
        #[source]
        source: std::io::Error,
    },

    #[error("servidor HTTP: {0}")]
    Io(#[from] std::io::Error),
}

impl RelayError {
    pub(crate) fn status(&self) -> StatusCode {
        match self {
            Self::NoTerminal => StatusCode::SERVICE_UNAVAILABLE,
            Self::BadRequest(_) | Self::BadRequestOwned(_) => StatusCode::BAD_REQUEST,
            Self::InvalidJson => StatusCode::UNPROCESSABLE_ENTITY,
            Self::Unauthorized | Self::EmptyToken => StatusCode::UNAUTHORIZED,
            Self::BodyTooLarge => StatusCode::PAYLOAD_TOO_LARGE,
            Self::QueueFull => StatusCode::TOO_MANY_REQUESTS,
            Self::RateLimited => StatusCode::TOO_MANY_REQUESTS,
            Self::Disabled
            | Self::LanRequiresToken
            | Self::BindNotLoopback(_)
            | Self::Bind { .. }
            | Self::Io(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    fn detail(&self) -> String {
        self.to_string()
    }
}

impl IntoResponse for RelayError {
    fn into_response(self) -> Response {
        let status = self.status();
        let body = Json(json!({ "detail": self.detail() }));
        (status, body).into_response()
    }
}

/// Result alias for relay operations.
pub type Result<T> = std::result::Result<T, RelayError>;
