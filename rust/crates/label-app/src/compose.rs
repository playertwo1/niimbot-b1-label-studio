//! Manual ChatGPT editable label composition (`LabelComposeModal.tsx` & `label-compose.ts`).
//!
//! Never calls external network APIs or OAuth; builds copyable prompts for offline/manual use
//! and strictly validates the pasted JSON v1 layout before inserting `CanvasNode` objects.

use label_core::model::{
    CanvasNode, IconGenerationMetadata, ImageB1Preparation, TextHeightMode,
};
use label_core::DitherAlgorithm;
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

pub const MAX_COMPOSE_DESCRIPTION_LEN: usize = 500;
pub const MAX_COMPOSE_OBJECTS: usize = 20;
pub const MAX_COMPOSE_ICONS: usize = 8;
pub const MAX_COMPOSE_ICON_DESC_LEN: usize = 120;
pub const MAX_COMPOSE_TEXT_LEN: usize = 160;
const PNG_DATA_URI_PREFIX: &str = "data:image/png;base64,";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LabelCompositionDimensions {
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LabelCompositionObject {
    Icon {
        description: String,
        x: u32,
        y: u32,
        width: u32,
        height: u32,
    },
    Text {
        x: u32,
        y: u32,
        width: u32,
        height: u32,
        text: String,
        font_size: u32,
        font_style: String,
        align: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LabelComposition {
    pub version: u32,
    pub canvas: LabelCompositionDimensions,
    pub objects: Vec<LabelCompositionObject>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ComposeIconSlotInput {
    pub name: String,
    pub data_url: String,
    pub b1_preparation: Option<ImageB1Preparation>,
    pub icon_generation: Option<IconGenerationMetadata>,
}

#[derive(Serialize)]
struct ExampleIconObj<'a> {
    #[serde(rename = "type")]
    kind: &'a str,
    description: &'a str,
    x: u32,
    y: u32,
    width: u32,
    height: u32,
}

#[derive(Serialize)]
struct ExampleTextObj<'a> {
    #[serde(rename = "type")]
    kind: &'a str,
    x: u32,
    y: u32,
    width: u32,
    height: u32,
    text: &'a str,
    #[serde(rename = "fontSize")]
    font_size: u32,
    #[serde(rename = "fontStyle")]
    font_style: &'a str,
    align: &'a str,
}

pub fn build_label_composition_prompt(
    description: &str,
    profile_name: &str,
    width: u32,
    height: u32,
) -> Result<String, String> {
    let desc = description.trim();
    if desc.is_empty() {
        return Err("Descreva a etiqueta antes de copiar o prompt.".to_string());
    }
    if desc.chars().count() > MAX_COMPOSE_DESCRIPTION_LEN {
        return Err(format!(
            "A descrição deve ter no máximo {MAX_COMPOSE_DESCRIPTION_LEN} caracteres."
        ));
    }
    if profile_name.trim().is_empty() {
        return Err("O perfil ativo não foi informado.".to_string());
    }
    if width == 0 || height == 0 {
        return Err("As dimensões do canvas ativo precisam ser inteiros positivos.".to_string());
    }

    let example = serde_json::json!({
        "version": 1,
        "canvas": { "width": width, "height": height },
        "objects": [
            ExampleIconObj {
                kind: "icon",
                description: "Raio",
                x: 16,
                y: 16,
                width: 64,
                height: 64,
            },
            ExampleTextObj {
                kind: "text",
                x: 96,
                y: 24,
                width: width.saturating_sub(112).max(1),
                height: 48,
                text: "TEXTO",
                font_size: 28,
                font_style: "bold",
                align: "left",
            },
        ],
    });
    let example_pretty = serde_json::to_string_pretty(&example)
        .map_err(|e| format!("Falha ao serializar exemplo: {e}"))?;
    let desc_quoted = serde_json::to_string(desc)
        .map_err(|e| format!("Falha ao serializar descrição: {e}"))?;

    Ok([
        format!("Prepare uma composição editável de etiqueta para o perfil {profile_name}."),
        format!("Descrição do usuário: {desc_quoted}"),
        format!("O canvas ativo mede exatamente {width} × {height} px."),
        "Na mesma resposta, entregue dois resultados separados nesta ordem: (1) comece a resposta pelo primeiro caractere { de um único objeto JSON bruto e válido e termine o bloco no } final desse objeto, usando a estrutura do exemplo abaixo; não envolva esse JSON em cercas Markdown nem escreva cabeçalho, rótulo de anexo ou prosa antes dele. Inclua no objeto somente os campos de layout do schema, sem comentários, prosa, rótulos de anexos ou conteúdo de imagem; o objeto deve poder ser copiado sozinho para o parser. (2) depois do objeto JSON, gere/anexe uma imagem PNG real para cada objeto type=icon, sempre fora do JSON.".to_string(),
        "Use coordenadas e dimensões em pixels inteiros, com origem (0, 0) no canto superior esquerdo.".to_string(),
        format!("Inclua de 1 a {MAX_COMPOSE_OBJECTS} objetos e no máximo {MAX_COMPOSE_ICONS} ícones. Todos devem caber inteiramente no canvas."),
        format!("Cada objeto type=icon define um slot de imagem e deve ter description curta de 1 a {MAX_COMPOSE_ICON_DESC_LEN} caracteres para identificar o ícone (ex.: \"Raio\"). Para cada slot, gere/anexe um PNG separado, identificado claramente pelo número e pela description do objeto (ex.: \"PNG do slot 1 — Raio\"). Os PNGs nunca devem ser embutidos no JSON como URL, base64, dados ou qualquer outro campo; mantenha o bloco JSON independente e próprio para o parser."),
        "A NIIMBOT B1 é uma impressora térmica de 203 DPI (aproximadamente 8 dots/mm); o bitmap final é 1-bit, somente preto e branco, e a área útil pode chegar a 384 × 240 dots. Para cada ícone, respeite as dimensões e a proporção do slot definidos no JSON e simplifique sua forma para que permaneça reconhecível nesse tamanho final. Gere o PNG real usando a capacidade de geração de imagem, não apenas uma descrição textual. Use alto contraste, símbolo preto puro (#000000) sobre fundo branco puro (#FFFFFF), centralizado com margem branca; mantenha traços importantes e vazios internos com pelo menos 3–4 dots quando possível. Não use dithering, cinza, sombra, gradiente, transparência ou detalhes finos.".to_string(),
        "Cada trecho escrito deve ser um objeto text independente e editável. Não gere uma imagem completa da etiqueta e não desenhe texto dentro ou sobre nenhum ícone. Não inclua outros tipos de objeto.".to_string(),
        "Para objetos text, use fontStyle normal, bold, italic ou bold italic; align left, center ou right; fontSize inteiro entre 8 e a altura do canvas. O editor aplicará texto preto e fonte Arial.".to_string(),
        "Não inclua IDs. O editor criará IDs novos e preservará os objetos que já existem.".to_string(),
        "Estrutura e valores ilustrativos; substitua as posições e os textos para atender à descrição:".to_string(),
        example_pretty,
        "Após o objeto JSON isolado, anexe um PNG gerado separadamente para cada slot type=icon, com identificação fora do objeto pela ordem e description correspondentes. Nunca embuta PNGs no JSON como URL, base64, dados, rótulos ou qualquer outro campo. Se não conseguir gerar/anexar algum PNG, não coloque explicação dentro do JSON; deixe claro fora dele qual slot ficou sem imagem, para o usuário usar o prompt alternativo individual daquele slot.".to_string(),
    ].join("\n\n"))
}

pub fn build_label_composition_icon_prompt(
    description: &str,
    width: u32,
    height: u32,
) -> Result<String, String> {
    let desc = description.trim();
    if desc.is_empty() {
        return Err("O slot do ícone precisa ter uma descrição.".to_string());
    }
    if desc.chars().count() > MAX_COMPOSE_ICON_DESC_LEN {
        return Err(format!(
            "A descrição do ícone deve ter no máximo {MAX_COMPOSE_ICON_DESC_LEN} caracteres."
        ));
    }
    if width == 0 || height == 0 {
        return Err("As dimensões do canvas ativo precisam ser inteiros positivos.".to_string());
    }
    let ratio = (width as f64) / (height as f64);
    let desc_quoted =
        serde_json::to_string(desc).map_err(|e| format!("Falha ao serializar descrição: {e}"))?;

    Ok([
        format!("Gere uma imagem PNG real, não apenas uma descrição, com um único ícone original que represente {desc_quoted} para um slot de etiqueta NIIMBOT B1."),
        format!("A NIIMBOT B1 é uma impressora térmica de 203 DPI (aproximadamente 8 dots/mm); o bitmap final é 1-bit (somente preto e branco) e a área útil da etiqueta pode chegar a 384 × 240 dots. O slot deste layout mede {width} × {height} px, com proporção largura/altura {ratio:.2}:1. Respeite exatamente essa proporção e simplifique a forma para continuar imediatamente reconhecível quando reduzida ao tamanho final desse slot."),
        "Use um símbolo preto puro (#000000) sobre fundo branco puro (#FFFFFF), com alto contraste. Prefira silhueta ou formas preenchidas simples, sem detalhes finos; mantenha traços importantes e vazios internos com pelo menos 3–4 dots quando possível. Centralize o símbolo e deixe margem branca ao redor.".to_string(),
        "Não crie a etiqueta completa, moldura, painel, cenário ou colagem. Não inclua texto, letras, números, palavras, logotipos, marcas, personagens protegidos ou marca-d’água. Não use cores, cinza, transparência, dithering, gradientes, sombras, textura, fotografia ou detalhes finos.".to_string(),
        "Este é um prompt de imagem separado do prompt de composição JSON. Gere e entregue somente o arquivo PNG do ícone do slot, sem retornar JSON, descrição textual ou instruções.".to_string(),
    ].join("\n\n"))
}

fn assert_exact_keys(
    obj: &serde_json::Map<String, Value>,
    expected: &[&str],
    path: &str,
) -> Result<(), String> {
    let expected_set: BTreeSet<&str> = expected.iter().copied().collect();
    if let Some(unknown) = obj.keys().find(|k| !expected_set.contains(k.as_str())) {
        return Err(format!(
            "{path} contém o campo não permitido \"{unknown}\"."
        ));
    }
    if let Some(missing) = expected.iter().find(|k| !obj.contains_key(**k)) {
        return Err(format!("{path}.{missing} é obrigatório."));
    }
    Ok(())
}

fn exact_u32(val: &Value, field_path: &str, must_be_int_msg: &str) -> Result<u32, String> {
    let n = val
        .as_i64()
        .ok_or_else(|| format!("{field_path} {must_be_int_msg}"))?;
    if n < 0 {
        return Err(format!("{field_path} não pode ser negativo."));
    }
    u32::try_from(n).map_err(|_| format!("{field_path} excede o limite numérico permitido."))
}

pub fn parse_label_composition(
    json: &str,
    canvas_w: u32,
    canvas_h: u32,
) -> Result<LabelComposition, String> {
    if canvas_w == 0 || canvas_h == 0 {
        return Err("As dimensões do canvas ativo precisam ser inteiros positivos.".to_string());
    }
    let source = json.trim();
    if source.starts_with("```") {
        return Err("Cole o JSON puro, sem cercas Markdown como ```json.".to_string());
    }
    let parsed: Value = serde_json::from_str(source).map_err(|_| {
        "JSON inválido. Corrija a sintaxe ou copie novamente a resposta do ChatGPT.".to_string()
    })?;
    let root = parsed
        .as_object()
        .ok_or_else(|| "A raiz do JSON precisa ser um objeto.".to_string())?;
    assert_exact_keys(root, &["version", "canvas", "objects"], "JSON")?;

    if root.get("version").and_then(Value::as_u64) != Some(1) {
        return Err("version deve ser o número 1.".to_string());
    }

    let canvas_obj = root
        .get("canvas")
        .and_then(Value::as_object)
        .ok_or_else(|| "canvas precisa ser um objeto com width e height.".to_string())?;
    assert_exact_keys(canvas_obj, &["width", "height"], "canvas")?;
    let cw = canvas_obj
        .get("width")
        .and_then(Value::as_i64)
        .ok_or_else(|| "canvas.width e canvas.height precisam ser números inteiros.".to_string())?;
    let ch = canvas_obj
        .get("height")
        .and_then(Value::as_i64)
        .ok_or_else(|| "canvas.width e canvas.height precisam ser números inteiros.".to_string())?;
    if cw != i64::from(canvas_w) || ch != i64::from(canvas_h) {
        return Err(format!(
            "canvas deve corresponder ao perfil ativo: {canvas_w} × {canvas_h} px."
        ));
    }

    let objs_arr = root
        .get("objects")
        .and_then(Value::as_array)
        .ok_or_else(|| "objects precisa ser uma lista de objetos.".to_string())?;
    if objs_arr.is_empty() || objs_arr.len() > MAX_COMPOSE_OBJECTS {
        return Err(format!(
            "objects deve conter de 1 a {MAX_COMPOSE_OBJECTS} objetos."
        ));
    }

    let mut icon_count = 0usize;
    let mut objects = Vec::with_capacity(objs_arr.len());

    for (idx, item) in objs_arr.iter().enumerate() {
        let path = format!("objects[{idx}]");
        let obj = item
            .as_object()
            .ok_or_else(|| format!("{path} precisa ser um objeto."))?;
        let kind = obj
            .get("type")
            .and_then(Value::as_str)
            .ok_or_else(|| format!("{path}.type deve ser \"icon\" ou \"text\"."))?;
        match kind {
            "icon" => assert_exact_keys(
                obj,
                &["type", "description", "x", "y", "width", "height"],
                &path,
            )?,
            "text" => assert_exact_keys(
                obj,
                &[
                    "type",
                    "x",
                    "y",
                    "width",
                    "height",
                    "text",
                    "fontSize",
                    "fontStyle",
                    "align",
                ],
                &path,
            )?,
            _ => return Err(format!("{path}.type deve ser \"icon\" ou \"text\".")),
        }

        let x = exact_u32(&obj["x"], &format!("{path}.x"), "precisa ser um número inteiro em pixels.")?;
        let y = exact_u32(&obj["y"], &format!("{path}.y"), "precisa ser um número inteiro em pixels.")?;
        let width = exact_u32(
            &obj["width"],
            &format!("{path}.width"),
            "precisa ser um número inteiro em pixels.",
        )?;
        let height = exact_u32(
            &obj["height"],
            &format!("{path}.height"),
            "precisa ser um número inteiro em pixels.",
        )?;
        if width == 0 || height == 0 {
            return Err(format!(
                "{path}.width e {path}.height precisam ser maiores que zero."
            ));
        }
        if x.saturating_add(width) > canvas_w || y.saturating_add(height) > canvas_h {
            return Err(format!(
                "{path} precisa ficar inteiramente dentro do canvas de {canvas_w} × {canvas_h} px."
            ));
        }

        if kind == "icon" {
            icon_count += 1;
            if icon_count > MAX_COMPOSE_ICONS {
                return Err(format!(
                    "A composição pode ter no máximo {MAX_COMPOSE_ICONS} ícones PNG."
                ));
            }
            let desc = obj["description"].as_str().ok_or_else(|| {
                format!("{path}.description precisa conter de 1 a {MAX_COMPOSE_ICON_DESC_LEN} caracteres.")
            })?;
            if desc.trim().is_empty() || desc.chars().count() > MAX_COMPOSE_ICON_DESC_LEN {
                return Err(format!(
                    "{path}.description precisa conter de 1 a {MAX_COMPOSE_ICON_DESC_LEN} caracteres."
                ));
            }
            objects.push(LabelCompositionObject::Icon {
                description: desc.trim().to_string(),
                x,
                y,
                width,
                height,
            });
        } else {
            let text = obj["text"].as_str().ok_or_else(|| {
                format!("{path}.text precisa conter de 1 a {MAX_COMPOSE_TEXT_LEN} caracteres.")
            })?;
            if text.trim().is_empty() || text.chars().count() > MAX_COMPOSE_TEXT_LEN {
                return Err(format!(
                    "{path}.text precisa conter de 1 a {MAX_COMPOSE_TEXT_LEN} caracteres."
                ));
            }
            if text.chars().any(|c| {
                matches!(c as u32, 0x00..=0x08 | 0x0B | 0x0C | 0x0E..=0x1F | 0x7F)
            }) {
                return Err(format!("{path}.text contém caracteres de controle inválidos."));
            }
            let font_size = obj["fontSize"].as_i64().ok_or_else(|| {
                format!("{path}.fontSize precisa ser um inteiro entre 8 e {canvas_h}.")
            })?;
            if font_size < 8 || font_size > i64::from(canvas_h) {
                return Err(format!(
                    "{path}.fontSize precisa ser um inteiro entre 8 e {canvas_h}."
                ));
            }
            let font_style = obj["fontStyle"].as_str().unwrap_or("");
            if !matches!(font_style, "normal" | "bold" | "italic" | "bold italic") {
                return Err(format!(
                    "{path}.fontStyle deve ser normal, bold, italic ou bold italic."
                ));
            }
            let align = obj["align"].as_str().unwrap_or("");
            if !matches!(align, "left" | "center" | "right") {
                return Err(format!("{path}.align deve ser left, center ou right."));
            }
            objects.push(LabelCompositionObject::Text {
                x,
                y,
                width,
                height,
                text: text.to_string(),
                font_size: font_size as u32,
                font_style: font_style.to_string(),
                align: align.to_string(),
            });
        }
    }

    Ok(LabelComposition {
        version: 1,
        canvas: LabelCompositionDimensions {
            width: canvas_w,
            height: canvas_h,
        },
        objects,
    })
}

pub fn to_canvas_nodes(
    composition: &LabelComposition,
    icon_slots: &[ComposeIconSlotInput],
) -> Result<Vec<CanvasNode>, String> {
    let icon_count = composition
        .objects
        .iter()
        .filter(|o| matches!(o, LabelCompositionObject::Icon { .. }))
        .count();
    if icon_slots.len() != icon_count {
        let suffix = if icon_count == 1 { "" } else { "s" };
        return Err(format!(
            "Selecione exatamente {icon_count} PNG{suffix} para os slots de ícone."
        ));
    }

    let mut icon_idx = 0usize;
    let mut nodes = Vec::with_capacity(composition.objects.len());

    for obj in &composition.objects {
        match obj {
            LabelCompositionObject::Icon {
                x,
                y,
                width,
                height,
                ..
            } => {
                let slot = &icon_slots[icon_idx];
                if !slot.data_url.starts_with(PNG_DATA_URI_PREFIX)
                    || slot.data_url.len() <= PNG_DATA_URI_PREFIX.len()
                {
                    return Err(format!(
                        "O PNG do ícone {} não foi carregado. Selecione um arquivo PNG válido.",
                        icon_idx + 1
                    ));
                }
                icon_idx += 1;
                nodes.push(CanvasNode::Image {
                    id: String::new(),
                    x: f64::from(*x),
                    y: f64::from(*y),
                    width: f64::from(*width),
                    height: f64::from(*height),
                    rotation: 0.0,
                    src: slot.data_url.clone(),
                    dither_algorithm: Some(DitherAlgorithm::Threshold),
                    dither_threshold: Some(128),
                    b1_preparation: slot.b1_preparation.clone(),
                    icon_generation: slot.icon_generation.clone(),
                    composition_icon: Some(true),
                    extra: BTreeMap::new(),
                });
            }
            LabelCompositionObject::Text {
                x,
                y,
                width,
                height,
                text,
                font_size,
                font_style,
                align,
            } => {
                nodes.push(CanvasNode::Text {
                    id: String::new(),
                    x: f64::from(*x),
                    y: f64::from(*y),
                    width: f64::from(*width),
                    rotation: 0.0,
                    text: text.clone(),
                    font_size: f64::from(*font_size),
                    font_style: font_style.clone(),
                    font_family: "Arial".to_string(),
                    align: align.clone(),
                    fill: "#000000".to_string(),
                    height: Some(f64::from(*height)),
                    height_mode: Some(TextHeightMode::Manual),
                    vertical_align: None,
                    extra: BTreeMap::new(),
                });
            }
        }
    }

    Ok(nodes)
}
