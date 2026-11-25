//! Catalog tests: counts, stable ids, pt-BR names/keywords, search, fonts, frames, i18n, icon prompt.
//! Mirrors frontend/tests/{curated-icons,i18n-pt-br,icon-prompt}.test.mjs; the `*_oracle.json` files come from the TS code.

use label_assets::fonts::{curated_fonts, is_embedded};
use label_assets::frames::{frame_by_id, frames};
use label_assets::i18n;
use label_assets::icon_prompt::{build_icon_prompt, Simplification, Style, Variation};
use label_assets::icons::*;
use label_core::{
    sanitize_svg_icon, CanvasRenderer, LabelPrintDirection, SYSTEM_PROPRIETARY_FAMILIES,
};
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};

#[test]
fn curated_icons_match_ts_catalog() {
    let icons = curated_icons();
    assert_eq!(icons.len(), 307);
    // 93 TS "Lucide" icons: 67 proven/replaced upstream Lucide + 26 adapted (see icon-overrides.json).
    assert_eq!(icons.iter().filter(|i| i.source == "Lucide").count(), 67);
    assert_eq!(
        icons
            .iter()
            .filter(|i| i.source == "Lucide-adaptado")
            .count(),
        26
    );
    assert_eq!(icons.iter().filter(|i| i.source == "Material").count(), 214);
    // Stable ids and order (first/last as in curated-icons.ts).
    assert_eq!(icons[0].id, "food-coffee");
    assert_eq!(icons[0].name, "Café / Xícara");
    assert_eq!(
        icons[0].keywords,
        ["cafe", "cha", "xicara", "bebida", "quente", "despensa"]
    );
    assert_eq!(icons[306].id, "off-phone");
    assert_eq!(
        icon_by_id("off-phone").map(|i| i.name.as_str()),
        Some("Telefone Fixo / Ramal")
    );

    let mut ids = BTreeSet::new();
    let allowed: BTreeSet<&str> = [
        "Cozinha",
        "Organização",
        "Eletrônicos",
        "Comércio",
        "Oficina",
        "Rede",
        "Logística",
        "Saúde",
        "Escritório",
    ]
    .into();
    for i in icons {
        assert!(
            i.id.len() > 2 && ids.insert(&i.id),
            "id inválido/duplicado: {}",
            i.id
        );
        assert!(
            !i.name.trim().is_empty() && !i.keywords.is_empty(),
            "{}",
            i.id
        );
        assert!(
            allowed.contains(i.category.as_str()),
            "categoria {} em {}",
            i.category,
            i.id
        );
        assert!(["Lucide", "Lucide-adaptado", "Material"].contains(&i.source.as_str()));
        let check = sanitize_svg_icon(&i.svg);
        assert!(check.valid, "SVG rejeitado em {}: {:?}", i.id, check.error);
        assert!(
            i.svg.starts_with("<svg") && i.svg.contains("viewBox=\"0 0 24 24\""),
            "{}",
            i.id
        );
    }
    let cats = categories();
    assert_eq!(cats.len(), 9);
    assert!(cats.iter().all(|&(_, n)| n >= 30), "{cats:?}");
    assert_eq!(cats.iter().map(|&(_, n)| n).sum::<usize>(), 307);
}

#[test]
fn png_library_index_has_1483_entries() {
    let idx = png_icon_index();
    assert_eq!(idx.len(), 1483);
    assert_eq!(
        idx[0].filename,
        "Alchemy_Alembic_Crafting_Brewing_Station_Empty.png"
    );
    assert!(idx
        .iter()
        .all(|e| e.filename.ends_with(".png") && !e.name.is_empty()));
    assert!(!search_png_icons("weather").is_empty());
}

#[derive(Deserialize)]
struct SearchCase {
    q: String,
    category: Option<String>,
    ids: Vec<String>,
}

#[test]
fn search_matches_ts_filter_and_adds_accent_folding() {
    let cases: Vec<SearchCase> =
        serde_json::from_str(include_str!("../data/search_oracle.json")).unwrap();
    assert!(cases.len() >= 20);
    for c in &cases {
        let ids = |v: Vec<&CuratedIcon>| v.iter().map(|i| i.id.clone()).collect::<Vec<_>>();
        let legacy = ids(search_curated_legacy(&c.q, c.category.as_deref()));
        assert_eq!(legacy, c.ids, "legacy != TS para {:?}", c.q);
        // Folded search never loses a TS hit and keeps catalog order.
        let folded = ids(search_curated(&c.q, c.category.as_deref()));
        let mut it = folded.iter();
        assert!(
            c.ids.iter().all(|id| it.any(|f| f == id)),
            "perdeu resultado do TS para {:?}",
            c.q
        );
    }
    assert_eq!(search_curated("", None).len(), 307);
    // Accent- and case-insensitive.
    let a: Vec<_> = search_curated("CAFÉ", None).iter().map(|i| &i.id).collect();
    let b: Vec<_> = search_curated("cafe", None).iter().map(|i| &i.id).collect();
    assert_eq!(a, b);
    assert!(a.iter().any(|id| *id == "food-coffee"));
    // Category filter is exact; unknown words give nothing.
    assert!(search_curated("rede", Some("Rede"))
        .iter()
        .all(|i| i.category == "Rede"));
    assert!(search_curated("zzzz", None).is_empty());
    assert_eq!(fold("Ação Ç Ü"), "acao c u");
}

#[test]
fn icon_data_url_is_encode_uri_component() {
    let i = icon_by_id("food-coffee").unwrap();
    let url = icon_data_url(i);
    assert!(url.starts_with(
        "data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22"
    ));
    assert!(!url.contains(' ') && !url.contains('<'));
}

#[test]
fn fonts_catalog_is_resolvable_without_duplicating_font_files() {
    let fonts = curated_fonts();
    assert_eq!(fonts.len(), 26);
    let (mut embedded, mut system) = (0, 0);
    for f in fonts {
        if is_embedded(&f.name) {
            embedded += 1;
        } else {
            assert!(
                SYSTEM_PROPRIETARY_FAMILIES.contains(&f.name.as_str()),
                "{} sem fonte",
                f.name
            );
            system += 1;
        }
    }
    assert_eq!((embedded, system), (24, 2)); // Arial + Courier New come from Windows
}

#[test]
fn frames_match_ts_and_render_inside_every_profile_canvas() {
    let fs = frames();
    // The task brief says 10 frames; frame-templates.ts defines 9 (see R5 report).
    assert_eq!(fs.len(), 9);
    let ids: Vec<_> = fs.iter().map(|f| f.id.as_str()).collect();
    assert_eq!(
        ids,
        [
            "frame-double-apothecary",
            "frame-simple-solid",
            "frame-rounded",
            "frame-industrial-alert",
            "frame-corner-ticks",
            "frame-ticket-stub",
            "frame-cable-flag",
            "frame-split-header",
            "frame-three-sections"
        ]
    );
    assert_eq!(
        frame_by_id("frame-simple-solid").unwrap().category,
        "Básicas"
    );
    let mut r = CanvasRenderer::default();
    for f in fs {
        // Print direction per canvas as in the profiles (cable and portrait swaps flip it).
        for (w, h, dir) in [
            (400, 240, LabelPrintDirection::Top),
            (240, 240, LabelPrintDirection::Top),
            (640, 240, LabelPrintDirection::Left),
            (240, 400, LabelPrintDirection::Left),
            (240, 640, LabelPrintDirection::Top),
        ] {
            let nodes = f
                .create_nodes(w, h)
                .unwrap_or_else(|e| panic!("{} {w}x{h}: {e}", f.id));
            assert!(!nodes.is_empty());
            let bmp = r
                .render_canvas_nodes(&nodes, w, h, dir, &BTreeMap::new())
                .unwrap_or_else(|e| panic!("{} {w}x{h}: {e}", f.id));
            assert!(bmp.data.contains(&0), "{} {w}x{h} sem tinta", f.id);
        }
        assert!(f.create_nodes(123, 45).is_err());
    }
}

#[test]
fn pt_br_strings_and_messages_match_ts() {
    assert_eq!(i18n::t("common.save"), Some("Salvar"));
    assert_eq!(i18n::t("common.loading"), Some("Carregando…"));
    assert_eq!(i18n::t("tools.barcode.label"), Some("Cód. Barras"));
    assert_eq!(
        i18n::t("printDialog.confirmPrint"),
        Some("Confirmar e Imprimir")
    );
    assert_eq!(i18n::t("layerPanel.title"), Some("Camadas"));
    assert_eq!(i18n::t("nope.nope"), None);
    assert_eq!(i18n::keys().count(), 197);
    assert_eq!(i18n::function_keys().len(), 9);
    assert_eq!(
        i18n::print_success(2, "B1-1234"),
        "Impressão concluída: 2 etiqueta(s) em B1-1234."
    );
    assert_eq!(
        i18n::batch_print_success(10, "B1-1234"),
        "Lote concluído: 10 etiqueta(s) impressa(s) em B1-1234."
    );
    assert_eq!(
        i18n::added_to_basket("Etiqueta A"),
        "\"Etiqueta A\" adicionado à cesta de impressão."
    );
    assert_eq!(i18n::history_load_more(5), "Carregar mais (5 restantes)");
    assert_eq!(
        i18n::incompatible_material("simple-50x30", "cable-40x30"),
        "Material incompatível: a cesta contém itens para perfil \"simple-50x30\", mas o modelo usa \"cable-40x30\"."
    );
    assert_eq!(
        i18n::template_confirm_delete("X"),
        "Deseja excluir \"X\"? Esta ação não pode ser desfeita."
    );
    assert_eq!(i18n::bitmap_label_count(3, 2), " · 3 etiquetas (linha 2)");
    assert_eq!(i18n::bitmap_label_count(1, 1), " · 1 etiqueta");
    assert_eq!(i18n::template_saved("M"), "Modelo \"M\" salvo com sucesso.");
    assert_eq!(i18n::template_deleted("M"), "Modelo \"M\" excluído.");
}

#[derive(Deserialize)]
struct PromptCase {
    description: String,
    style: String,
    simplification: String,
    variation: u8,
    prompt: String,
}

#[test]
fn icon_prompt_is_byte_identical_to_ts() {
    let cases: Vec<PromptCase> =
        serde_json::from_str(include_str!("../data/prompt_oracle.json")).unwrap();
    assert_eq!(cases.len(), 27);
    for c in cases {
        let style = match c.style.as_str() {
            "silhueta" => Style::Silhueta,
            "contorno-grosso" => Style::ContornoGrosso,
            _ => Style::Pictograma,
        };
        let simp = match c.simplification.as_str() {
            "maxima" => Simplification::Maxima,
            "alta" => Simplification::Alta,
            _ => Simplification::Moderada,
        };
        let var = match c.variation {
            1 => Variation::V1,
            2 => Variation::V2,
            _ => Variation::V3,
        };
        assert_eq!(
            build_icon_prompt(&c.description, style, simp, var).unwrap(),
            c.prompt
        );
    }
    let ok = |d: &str| build_icon_prompt(d, Style::Silhueta, Simplification::Alta, Variation::V1);
    assert!(ok("  ")
        .unwrap_err()
        .to_string()
        .contains("Descreva o objeto"));
    assert!(ok(&"x".repeat(121))
        .unwrap_err()
        .to_string()
        .contains("120 caracteres"));
    assert!(ok(&"x".repeat(120)).is_ok());
}

#[test]
fn replaced_icons_are_upstream_lucide_and_keep_ts_identity() {
    let ov: serde_json::Value =
        serde_json::from_str(include_str!("../scripts/icon-overrides.json")).unwrap();
    let replaced = ov["replaced"].as_object().unwrap();
    assert_eq!(replaced.len(), 7);
    assert_eq!(ov["identical"].as_object().unwrap().len(), 60);
    assert_eq!(ov["adapted"].as_array().unwrap().len(), 26);
    for (id, r) in replaced {
        let icon = icon_by_id(id).unwrap();
        assert_eq!(icon.source, "Lucide");
        assert_eq!(icon.svg, r["svg"].as_str().unwrap());
        assert_eq!(r["tag"], "1.79.0");
        assert!(r["blob"].as_str().unwrap().len() == 40);
        assert!(icon.svg.contains("stroke=\"#000000\"") && icon.svg.starts_with("<svg"));
    }
    // Same id/name/keywords as the TS catalog (pt-BR text untouched by the swap).
    let shield = icon_by_id("warn-shield").unwrap();
    assert!(!shield.name.is_empty() && !shield.keywords.is_empty());
    assert!(shield.svg.contains("M20 13c0 5-3.5 7.5-7.66 8.95"));
}
