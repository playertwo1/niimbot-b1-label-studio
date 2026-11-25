//! pt-BR strings (`src/i18n/pt-BR.ts`). Plain strings are looked up by dotted key (`common.save`);
//! the 9 parameterised messages are functions below.

use serde::Deserialize;
use std::collections::BTreeMap;
use std::sync::OnceLock;

#[derive(Deserialize, Default)]
struct Dict {
    strings: BTreeMap<String, String>,
    functions: Vec<String>,
}

fn dict() -> &'static Dict {
    static D: OnceLock<Dict> = OnceLock::new();
    D.get_or_init(|| serde_json::from_str(include_str!("../data/pt_br.json")).unwrap_or_default())
}

/// Plain string by dotted key, e.g. `t("tools.text.label") == Some("Texto")`.
pub fn t(key: &str) -> Option<&'static str> {
    dict().strings.get(key).map(String::as_str)
}

pub fn keys() -> impl Iterator<Item = &'static str> {
    dict().strings.keys().map(String::as_str)
}

/// Dotted keys that are functions in TS (all implemented below).
pub fn function_keys() -> &'static [String] {
    &dict().functions
}

pub fn history_load_more(remaining: usize) -> String {
    format!("Carregar mais ({remaining} restantes)")
}

pub fn template_confirm_delete(name: &str) -> String {
    format!("Deseja excluir \"{name}\"? Esta ação não pode ser desfeita.")
}

pub fn bitmap_label_count(count: usize, row: usize) -> String {
    if count > 1 {
        format!(" · {count} etiquetas (linha {row})")
    } else {
        " · 1 etiqueta".into()
    }
}

pub fn print_success(qty: usize, device: &str) -> String {
    format!("Impressão concluída: {qty} etiqueta(s) em {device}.")
}

pub fn batch_print_success(total: usize, device: &str) -> String {
    format!("Lote concluído: {total} etiqueta(s) impressa(s) em {device}.")
}

pub fn added_to_basket(name: &str) -> String {
    format!("\"{name}\" adicionado à cesta de impressão.")
}

pub fn template_saved(name: &str) -> String {
    format!("Modelo \"{name}\" salvo com sucesso.")
}

pub fn template_deleted(name: &str) -> String {
    format!("Modelo \"{name}\" excluído.")
}

pub fn incompatible_material(current_profile: &str, new_profile: &str) -> String {
    format!(
        "Material incompatível: a cesta contém itens para perfil \"{current_profile}\", mas o modelo usa \"{new_profile}\"."
    )
}
