//! Centralized pt-BR strings backed by `label_assets::i18n`.

/// Looks up a pt-BR string from `label-assets` or falls back to `fallback`.
pub fn tr<'a>(key: &str, fallback: &'a str) -> &'a str {
    label_assets::i18n::t(key).unwrap_or(fallback)
}

pub const APP_TITLE: &str = "NIIMBOT B1 Label Studio";
pub const UNDO: &str = "Desfazer";
pub const REDO: &str = "Refazer";
pub const COPY: &str = "Copiar";
pub const PASTE: &str = "Colar";
pub const PREVIEW_B1_BTN: &str = "Prévia B1 (1-bit)";
pub const PREVIEW_TONAL_BTN: &str = "Prévia Tonal";
pub const READY_TEMPLATES_BTN: &str = "Galeria (24)";
pub const MY_TEMPLATES_BTN: &str = "Modelos";
pub const NEW_TEMPLATE_BTN: &str = "+ Novo";
pub const DUPLICATE_BTN: &str = "Duplicar";
pub const VERSIONS_BTN: &str = "Versões";
pub const PRINT_BTN: &str = "Imprimir...";
pub const BACKUP_BTN: &str = "Backup";
pub const RENAME_BTN: &str = "Renomear";
pub const DELETE_BTN: &str = "Excluir";
pub const HIDE_LAYER: &str = "Ocultar camada";
pub const SHOW_LAYER: &str = "Mostrar camada";
pub const LOCK_LAYER: &str = "Bloquear camada";
pub const UNLOCK_LAYER: &str = "Desbloquear camada";
pub const MOVE_TO_FRONT: &str = "Trazer para frente";
pub const MOVE_TO_BACK: &str = "Enviar para trás";
pub const FIT_ZOOM: &str = "Ajustar";
pub const NO_SELECTION_HINT: &str = "Selecione um elemento no canvas ou na lista de camadas.";
pub const MULTI_SELECTION_HINT: &str = "Use os botões de alinhamento acima para alinhar ou distribuir a seleção.";
pub const LOCKED_NODE_HINT: &str = "Camada bloqueada — desbloqueie no painel de camadas para editar no canvas.";
