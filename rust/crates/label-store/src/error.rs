use label_core::LabelError;
use thiserror::Error;

/// Unified error type for `label-store` operations.
#[derive(Debug, Error)]
pub enum StoreError {
    #[error("Erro no banco SQLite: {0}")]
    Sqlite(#[from] rusqlite::Error),

    #[error("Banco de dados corrompido ou formato inválido: {0}")]
    CorruptedDatabase(String),

    #[error(
        "Versão de schema futura não suportada (encontrada: {found}, suportada: {supported})."
    )]
    FutureSchemaVersion { found: i64, supported: i64 },

    #[error("Erro de E/S ao acessar armazenamento local: {0}")]
    Io(#[from] std::io::Error),

    #[error("Erro de serialização/deserialização JSON: {0}")]
    Json(#[from] serde_json::Error),

    #[error(transparent)]
    Core(#[from] LabelError),

    #[error("Diretório de dados do aplicativo indisponível no sistema.")]
    AppDataDirUnavailable,

    #[error("Registro não encontrado: {0}")]
    NotFound(String),

    #[error("Validação falhou: {0}")]
    Validation(String),

    #[error("Cesta de impressão incompatível: {0}")]
    BasketIncompatible(String),

    #[error("Falha controlada durante transação: {0}")]
    TransactionAborted(String),
}

pub type Result<T> = std::result::Result<T, StoreError>;
