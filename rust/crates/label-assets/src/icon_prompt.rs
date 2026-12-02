//! Manual-use prompt for generating a B1 icon in an external tool (`icon-prompt.ts`). Text is byte-identical to the TS oracle.

use label_core::{LabelError, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Style {
    Silhueta,
    ContornoGrosso,
    Pictograma,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Simplification {
    Maxima,
    Alta,
    Moderada,
}

/// Variation 1, 2 or 3.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Variation {
    V1 = 1,
    V2 = 2,
    V3 = 3,
}

fn normalize_description(description: &str) -> Result<String> {
    let spaced: String = description
        .chars()
        .map(|c| {
            if c <= '\u{1f}' || c == '\u{7f}' {
                ' '
            } else {
                c
            }
        })
        .collect();
    let normalized = spaced.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.is_empty() {
        return Err(LabelError::Image(
            "Descreva o objeto que deseja transformar em ícone.".into(),
        ));
    }
    if normalized.encode_utf16().count() > 120 {
        return Err(LabelError::Image(
            "A descrição deve ter no máximo 120 caracteres.".into(),
        ));
    }
    Ok(normalized.replace('\\', "\\\\").replace('"', "\\\""))
}

pub fn build_icon_prompt(
    description: &str,
    style: Style,
    simplification: Simplification,
    variation: Variation,
) -> Result<String> {
    let description = normalize_description(description)?;
    let style = match style {
        Style::Silhueta => "silhueta sólida, simples e imediatamente reconhecível",
        Style::ContornoGrosso => {
            "contorno preto grosso, formas bem definidas e vazios internos amplos"
        }
        Style::Pictograma => "pictograma geométrico, direto e fácil de reconhecer",
    };
    let simplification = match simplification {
        Simplification::Maxima => "simplificação máxima: use somente as formas essenciais, sem detalhes secundários",
        Simplification::Alta => "alta simplificação: mantenha poucos detalhes grandes e essenciais",
        Simplification::Moderada => {
            "simplificação moderada: inclua apenas alguns detalhes amplos que ajudem a reconhecer o objeto"
        }
    };
    let variation = match variation {
        Variation::V1 => "mostre o objeto de frente, com composição compacta e equilibrada",
        Variation::V2 => "mostre o mesmo objeto de perfil ou em ângulo de três quartos, com uma silhueta diferente",
        Variation::V3 => {
            "use uma composição geométrica vertical ou diagonal para o mesmo objeto, preservando seus traços mais reconhecíveis"
        }
    };
    Ok([
        format!("Crie UMA única imagem contendo exatamente UM ícone de “{description}”."),
        format!("Direção de estilo: {style}. {simplification}."),
        format!("Direção desta variação: {variation}. Mantenha o mesmo objeto solicitado; varie somente a apresentação visual."),
        "Centralize o ícone em um fundo branco puro e liso (#FFFFFF), usando somente formas em preto puro (#000000), com alto contraste.".into(),
        "Faça o desenho funcionar como ícone para impressão térmica monocromática em 1-bit a 203 DPI: use traços grossos, formas simples e vazios amplos, sem detalhes finos que possam desaparecer ou se fechar.".into(),
        "Não inclua texto, letras, palavras, números, emoji, cenário, moldura, borda, elementos decorativos ou objetos adicionais.".into(),
        "Não use tons de cinza, outras cores, transparência, gradiente, sombra, textura, brilho, aparência fotográfica ou 3D.".into(),
        "Mostre somente o ícone solicitado, inteiro e centralizado, com espaço branco ao redor. Não crie uma grade, colagem ou múltiplas opções.".into(),
    ]
    .join("\n\n"))
}
