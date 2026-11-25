//! Starter templates: each becomes a label-core `Template` (backup v1) and renders with the R2 golden parity (no looser tolerance).

use label_assets::starters::{starter_by_id, starter_templates};
use label_core::{
    compare_bitmaps, parse_backup, parse_canvas_json, serialize_backup, validate_backup_package,
    BackupPackage, Bitmap1Bit, CanvasRenderer, LabelPrintDirection, TolerancePolicy,
    BACKUP_FORMAT_ID, BACKUP_SCHEMA_VERSION,
};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Deserialize)]
struct Manifest {
    items: Vec<Item>,
}

#[derive(Deserialize)]
struct Item {
    id: String,
    starter_id: Option<String>,
    png_file: String,
    input_canvas_json: Option<String>,
    canvas_width: Option<u32>,
    canvas_height: Option<u32>,
    print_direction: String,
}

fn golden_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../label-core/tests/golden")
}

fn golden_items() -> Vec<Item> {
    let raw = std::fs::read_to_string(golden_dir().join("manifest.json")).unwrap();
    serde_json::from_str::<Manifest>(&raw)
        .unwrap()
        .items
        .into_iter()
        .filter(|i| i.starter_id.is_some())
        .collect()
}

#[test]
fn there_are_24_starters_with_stable_ids() {
    let s = starter_templates();
    assert_eq!(s.len(), 24);
    assert_eq!(s[0].id, "starter-pantry");
    assert_eq!(s[0].name, "Pote de Mantimentos");
    assert_eq!(s[23].id, "starter-cable-flag-dual");
    let cats = [
        "Cozinha",
        "Organização",
        "Comércio",
        "Eletrônicos",
        "Escritório",
        "Rede",
        "Oficina",
        "Logística",
        "Saúde",
    ];
    let mut ids = std::collections::BTreeSet::new();
    for st in s {
        assert!(
            st.id.starts_with("starter-") && ids.insert(&st.id),
            "{}",
            st.id
        );
        assert!(!st.name.trim().is_empty() && !st.description.trim().is_empty());
        assert!(
            cats.contains(&st.category.as_str()),
            "{} {}",
            st.id,
            st.category
        );
        let t = st.to_template().unwrap();
        assert_eq!(t.label_profile, "simple-50x30");
        assert_eq!(t.id, st.id);
        // Geometry rules of starter-templates.test.mjs: window x 8..392, y 0..240.
        for n in parse_canvas_json(t.canvas_json.as_deref().unwrap()).unwrap() {
            let v = serde_json::to_value(&n).unwrap();
            let (x, y) = (v["x"].as_f64().unwrap(), v["y"].as_f64().unwrap());
            assert!(x >= 8.0 && y >= 0.0, "{} {}", st.id, v["id"]);
            if matches!(v["type"].as_str(), Some("text" | "rect")) {
                assert!(
                    x + v["width"].as_f64().unwrap() <= 392.0,
                    "{} {}",
                    st.id,
                    v["id"]
                );
            }
        }
    }
    assert!(starter_by_id("starter-spice").is_some() && starter_by_id("nope").is_none());
}

#[test]
fn all_starters_round_trip_through_backup_v1() {
    let templates: Vec<_> = starter_templates()
        .iter()
        .map(|s| s.to_template().unwrap())
        .collect();
    let pkg = BackupPackage {
        format: BACKUP_FORMAT_ID.into(),
        version: BACKUP_SCHEMA_VERSION,
        exported_at: "1970-01-01T00:00:00.000Z".into(),
        app: label_core::model::BACKUP_APP_ID.into(),
        templates: templates.clone(),
        drafts: vec![],
        personal_icons: vec![],
        template_versions: vec![],
        settings: Default::default(),
        print_history: None,
        material_configs: None,
        extra: BTreeMap::new(),
    };
    validate_backup_package(&pkg).unwrap();
    let json = serialize_backup(&pkg).unwrap();
    let back = parse_backup(&json).unwrap();
    assert_eq!(back.templates, templates);
}

#[test]
fn starters_render_with_the_24_of_24_golden_parity() {
    let gdir = golden_dir();
    let items = golden_items();
    assert_eq!(items.len(), 24, "goldens de starter no manifest");
    let policy = TolerancePolicy::b1_canvas_derived(); // same tier as R2 for starters; not loosened
    let mut r = CanvasRenderer::default();
    for item in &items {
        let sid = item.starter_id.as_deref().unwrap();
        let st = starter_by_id(sid).unwrap_or_else(|| panic!("starter {sid} ausente"));
        let t = st.to_template().unwrap();
        let canvas_json = t.canvas_json.as_deref().unwrap();
        // The nodes are the very ones the oracle rendered (golden input), byte for byte.
        let input =
            std::fs::read_to_string(gdir.join(item.input_canvas_json.as_ref().unwrap())).unwrap();
        assert_eq!(
            canvas_json,
            input.trim_end(),
            "{sid}: canvas_json difere do input do golden"
        );

        let nodes = parse_canvas_json(canvas_json).unwrap();
        let dir = if item.print_direction == "left" {
            LabelPrintDirection::Left
        } else {
            LabelPrintDirection::Top
        };
        let bmp = r
            .render_canvas_nodes(
                &nodes,
                item.canvas_width.unwrap_or(400),
                item.canvas_height.unwrap_or(240),
                dir,
                &BTreeMap::new(),
            )
            .unwrap();
        let golden = Bitmap1Bit::load_png(&gdir.join(&item.png_file)).unwrap();
        let m = compare_bitmaps(&golden, &bmp).unwrap();
        assert!(
            policy.passes(&m),
            "{} fora da tolerância: raw={:.2}% ink_err={:.2}% out2={}px iou={:.3}",
            item.id,
            m.diff_pct,
            m.ink_diff_pct,
            m.diff_outside_2px_mask,
            m.ink_iou
        );
    }
}
