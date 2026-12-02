use thiserror::Error;

/// Unified error type for `label-core` operations.
#[derive(Debug, Error)]
pub enum LabelError {
    #[error("Erro de serialização/deserialização JSON: {0}")]
    Json(#[from] serde_json::Error),

    #[error("Backup inválido: {0}")]
    InvalidBackup(String),

    #[error("Configuração de material inválida: {0}")]
    InvalidMaterial(String),

    #[error("SVG inválido ou inseguro: {0}")]
    InvalidSvg(String),

    #[error("Dimensões de bitmap inválidas: {0}")]
    InvalidBitmap(String),

    #[error("Erro ao gerar código de barras: {0}")]
    Barcode(String),

    #[error("Erro ao gerar QR Code: {0}")]
    QrCode(String),

    #[error("Erro ao processar imagem: {0}")]
    Image(String),

    #[error("Erro de calibração: {0}")]
    Calibration(String),

    #[error("Erro de renderização: {0}")]
    Render(String),

    #[error("Fonte indisponível: {0}")]
    MissingFont(String),

    #[error("Limite de segurança excedido: {0}")]
    LimitExceeded(String),

    #[error("O renderizador HTML será implementado na Fase R8 e não faz parte da Fase R2.")]
    HtmlRendererNotImplemented,
}

pub type Result<T> = std::result::Result<T, LabelError>;
