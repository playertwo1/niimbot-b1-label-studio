#![forbid(unsafe_code)]

use label_core::model::{
    IconProcessingParameters, IconSource, IconSourceFormat, LabelCornerStyle,
    LabelDisplayOrientation, LabelMode, MaterialConfig, MaterialOrigin, MaterialTestStatus,
    NormalizedIconCrop, Variable, VariableType, VersionReason,
};
use label_store::{
    calculate_versions_storage_bytes, default_app_data_dir, default_db_path,
    default_material_configs, normalize_personal_icon_categories_csv,
    normalize_personal_icon_name, validate_personal_icon_png_bytes, validate_personal_icon_svg,
    BasketItemStatus, LabelStore, NewBasketItem, NewPersonalIcon, NewPrintJob, NewTemplate,
    PersonalIconPatch, StoreError, TemplatePatch, CURRENT_SCHEMA_VERSION,
};
use rusqlite::Connection;
use serde_json::json;
use std::collections::BTreeMap;
use tempfile::TempDir;

const PNG_1X1_DATA_URI: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PNG_1X1_BYTES: &[u8] = &[
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0,
    0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 218, 99, 100, 248, 207, 80, 15, 0, 3,
    134, 1, 160, 90, 71, 235, 171, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
];

fn sample_new_canvas_template(name: &str) -> NewTemplate {
    NewTemplate {
        name: name.to_string(),
        mode: LabelMode::Canvas,
        canvas_json: Some(r#"{"version":1,"nodes":[]}"#.to_string()),
        html: None,
        variables: vec![Variable {
            name: "item".to_string(),
            kind: VariableType::Text,
            default: Some("ARROZ".to_string()),
            extra: BTreeMap::new(),
        }],
        label_profile: "simple-50x30".to_string(),
        display_orientation: LabelDisplayOrientation::Landscape,
        corner_style: LabelCornerStyle::Rect,
        density: 3,
        print_rows: vec![BTreeMap::from([("item".to_string(), "ARROZ".to_string())])],
        variable_text: Some("item\nARROZ".to_string()),
        category: Some("Despensa".to_string()),
        favorite: Some(true),
        material_config_id: Some("mat-default-thermal-50x30".to_string()),
    }
}

#[test]
fn app_data_paths_resolve_under_appdata_without_creating_files() {
    let dir = default_app_data_dir().expect("AppData dir should resolve on host OS");
    let db = default_db_path().expect("DB path should resolve on host OS");
    assert!(db.starts_with(&dir));
    assert_eq!(
        db.file_name().and_then(|s| s.to_str()),
        Some(label_store::DEFAULT_DB_FILENAME)
    );
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            let appdata_lower = appdata.to_ascii_lowercase();
            let dir_lower = dir.to_string_lossy().to_ascii_lowercase();
            assert!(
                dir_lower.starts_with(&appdata_lower),
                "expected {dir_lower} inside %APPDATA% ({appdata_lower})"
            );
        }
    }
}

#[test]
fn file_store_uses_wal_and_additive_schema_version_1() {
    let tmp = TempDir::new().unwrap();
    let db_path = tmp.path().join("nested/studio.sqlite");

    {
        let store = LabelStore::open(&db_path).unwrap();
        assert_eq!(store.schema_version().unwrap(), CURRENT_SCHEMA_VERSION);
        assert_eq!(store.journal_mode().unwrap().to_ascii_lowercase(), "wal");
    }

    // Reopening an already-migrated DB succeeds and preserves schema version.
    let reopened = LabelStore::open(&db_path).unwrap();
    assert_eq!(reopened.schema_version().unwrap(), CURRENT_SCHEMA_VERSION);
    assert_eq!(
        reopened.journal_mode().unwrap().to_ascii_lowercase(),
        "wal"
    );
}

#[test]
fn opening_empty_v0_sqlite_file_migrates_to_v1_cleanly() {
    let tmp = TempDir::new().unwrap();
    let db_path = tmp.path().join("legacy_v0.sqlite");

    {
        let conn = Connection::open(&db_path).unwrap();
        conn.pragma_update(None, "user_version", 0).unwrap();
        conn.execute_batch("CREATE TABLE legacy_marker (id INTEGER PRIMARY KEY);")
            .unwrap();
    }

    let mut store = LabelStore::open(&db_path).unwrap();
    assert_eq!(store.schema_version().unwrap(), 1);
    let tpl = store
        .create_template(sample_new_canvas_template("Migrado v0 -> v1"))
        .unwrap();
    assert_eq!(store.list_templates().unwrap().len(), 1);
    assert_eq!(store.get_template(&tpl.id).unwrap().unwrap().name, "Migrado v0 -> v1");
}

#[test]
fn templates_canvas_and_html_crud_and_draft_merge() {
    let mut store = LabelStore::open_in_memory().unwrap();

    let canvas_tpl = store
        .create_template(sample_new_canvas_template("Etiqueta Canvas"))
        .unwrap();
    assert_eq!(canvas_tpl.category.as_deref(), Some("Despensa"));
    assert_eq!(canvas_tpl.favorite, Some(true));

    let html_tpl = store
        .create_template(NewTemplate {
            name: "Etiqueta HTML".to_string(),
            mode: LabelMode::Html,
            canvas_json: None,
            html: Some("<div>{{codigo}}</div>".to_string()),
            variables: vec![],
            label_profile: "double-30x15".to_string(),
            display_orientation: LabelDisplayOrientation::Portrait,
            corner_style: LabelCornerStyle::Rounded,
            density: 9, // clamped to 5
            print_rows: vec![],
            variable_text: None,
            category: None, // defaults to "Outros"
            favorite: None, // defaults to false
            material_config_id: None,
        })
        .unwrap();
    assert_eq!(html_tpl.density, 5);
    assert_eq!(html_tpl.category.as_deref(), Some("Outros"));
    assert_eq!(html_tpl.favorite, Some(false));

    let updated = store
        .update_template(
            &canvas_tpl.id,
            TemplatePatch {
                density: Some(4),
                favorite: Some(false),
                ..Default::default()
            },
        )
        .unwrap();
    assert_eq!(updated.density, 4);
    assert_eq!(updated.favorite, Some(false));

    // Shallow merge on drafts
    let d1 = store
        .save_draft(&canvas_tpl.id, json!({ "name": "Rascunho 1", "density": 2 }))
        .unwrap();
    assert_eq!(d1.data["name"], "Rascunho 1");
    let d2 = store
        .save_draft(&canvas_tpl.id, json!({ "density": 5 }))
        .unwrap();
    assert_eq!(d2.data["name"], "Rascunho 1");
    assert_eq!(d2.data["density"], 5);

    store.delete_draft(&canvas_tpl.id).unwrap();
    assert!(store.get_draft(&canvas_tpl.id).unwrap().is_none());

    store.delete_template(&html_tpl.id).unwrap();
    assert_eq!(store.list_templates().unwrap().len(), 1);
}

#[test]
fn template_versions_deduplicate_and_restore_atomically() {
    let mut store = LabelStore::open_in_memory().unwrap();
    let tpl = store
        .create_template(sample_new_canvas_template("Versionado"))
        .unwrap();

    // First version saved
    let v1 = store
        .create_template_version(&tpl, VersionReason::Save)
        .unwrap()
        .expect("v1 should be created");
    assert_eq!(v1.version_number, 1);

    // Identical content -> deduplicated (Ok(None))
    let dup = store
        .create_template_version(&tpl, VersionReason::Save)
        .unwrap();
    assert!(dup.is_none(), "identical content must deduplicate");

    // Mutate content -> v2 created
    let tpl_v2 = store
        .update_template(
            &tpl.id,
            TemplatePatch {
                name: Some("Versionado Rev2".to_string()),
                density: Some(5),
                ..Default::default()
            },
        )
        .unwrap();
    let v2 = store
        .create_template_version(&tpl_v2, VersionReason::Manual)
        .unwrap()
        .expect("v2 should be created");
    assert_eq!(v2.version_number, 2);

    // Mutate again without creating a version, and leave an active draft
    let _dirty = store
        .update_template(
            &tpl.id,
            TemplatePatch {
                name: Some("Editado Não Salvo".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
    store
        .save_draft(&tpl.id, json!({ "name": "Draft Pendente" }))
        .unwrap();

    // Restore back to v1 -> must create recovery version for dirty state, delete draft,
    // reconstruct template to v1 content, and append a Restore version.
    let (restored, restore_ver) = store.restore_template_version(&tpl.id, &v1.id).unwrap();
    assert_eq!(restored.name, "Versionado");
    assert_eq!(restored.density, 3);
    assert_eq!(restore_ver.reason, Some(VersionReason::Restore));
    assert_eq!(restore_ver.version_number, 4); // v1, v2, recovery(3), restore(4)
    assert!(store.get_draft(&tpl.id).unwrap().is_none());

    let versions = store.list_template_versions(&tpl.id).unwrap();
    assert_eq!(versions.len(), 4);
    assert!(calculate_versions_storage_bytes(&versions).unwrap() > 100);
}

#[test]
fn personal_icons_validation_b1_params_and_uniqueness() {
    let mut store = LabelStore::open_in_memory().unwrap();

    assert_eq!(normalize_personal_icon_name("  Caixa B1  ").unwrap(), "Caixa B1");
    assert!(normalize_personal_icon_name("   ").is_err());
    assert_eq!(
        normalize_personal_icon_categories_csv(" Casa , casa , Estoque , ").unwrap(),
        vec!["Casa".to_string(), "Estoque".to_string()]
    );
    assert_eq!(
        normalize_personal_icon_categories_csv(" , ").unwrap(),
        vec!["Outros".to_string()]
    );
    validate_personal_icon_png_bytes(PNG_1X1_BYTES).unwrap();
    assert!(validate_personal_icon_png_bytes(b"NOT_A_PNG").is_err());

    let safe_svg = validate_personal_icon_svg(
        r#"<svg viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20"/></svg>"#,
    )
    .unwrap();
    assert!(safe_svg.valid);
    assert!(validate_personal_icon_svg(r#"<svg><script>alert(1)</script></svg>"#).is_err());

    let icon = store
        .create_personal_icon(NewPersonalIcon {
            name: "  Caixa B1  ".to_string(),
            categories: vec!["Armazém".to_string()],
            favorite: true,
            original_png: PNG_1X1_DATA_URI.to_string(),
            original_svg: Some(safe_svg.sanitized_svg),
            source_format: Some(IconSourceFormat::Svg),
            width: 24,
            height: 24,
            source: IconSource::ChatgptManual,
            generation: None,
            processing_parameters: IconProcessingParameters {
                crop: Some(NormalizedIconCrop {
                    x: 0.1,
                    y: 0.1,
                    width: 0.8,
                    height: 0.8,
                }),
                threshold: 140,
                thickening: 2,
                extra: BTreeMap::new(),
            },
        })
        .unwrap();
    assert_eq!(icon.name, "Caixa B1");
    assert_eq!(icon.processing_parameters.thickening, 2);

    // Case-insensitive uniqueness enforced
    let dup_err = store
        .create_personal_icon(NewPersonalIcon {
            name: "caixa b1".to_string(),
            categories: vec![],
            favorite: false,
            original_png: PNG_1X1_DATA_URI.to_string(),
            original_svg: None,
            source_format: Some(IconSourceFormat::Png),
            width: 1,
            height: 1,
            source: IconSource::Local,
            generation: None,
            processing_parameters: IconProcessingParameters {
                crop: None,
                threshold: 128,
                thickening: 0,
                extra: BTreeMap::new(),
            },
        })
        .unwrap_err();
    assert!(matches!(dup_err, StoreError::Validation(_)));

    // Invalid B1 thickening rejected (> 2)
    let bad_b1 = store
        .update_personal_icon(
            &icon.id,
            PersonalIconPatch {
                processing_parameters: Some(IconProcessingParameters {
                    crop: None,
                    threshold: 128,
                    thickening: 3,
                    extra: BTreeMap::new(),
                }),
                ..Default::default()
            },
        )
        .unwrap_err();
    assert!(matches!(bad_b1, StoreError::Validation(_)));
}

#[test]
fn material_configs_settings_and_print_history_pagination() {
    let mut store = LabelStore::open_in_memory().unwrap();

    // raw_snapshot does not mutate empty defaults
    assert!(store.raw_snapshot().unwrap().material_configs.is_empty());

    // list_material_configs seeds default_material_configs() when empty
    let mats = store.list_material_configs().unwrap();
    assert_eq!(mats.len(), default_material_configs().len());

    // Invalid material config rejected (offset out of range)
    let mut bad_mat = mats[0].clone();
    bad_mat.id = "bad-mat".to_string();
    bad_mat.offset_x_dots = 999.0;
    assert!(store.save_material_config(bad_mat).is_err());

    let custom_mat = MaterialConfig {
        id: "mat-custom-01".to_string(),
        name: "BOPP Branco".to_string(),
        profile_id: "simple-50x30".to_string(),
        density: 4,
        offset_x_dots: 2.0,
        offset_y_dots: -4.0,
        notes: None,
        origin: MaterialOrigin::LocalCreated,
        test_status: MaterialTestStatus::TestedOk,
        created_at: "2026-11-24T10:00:00.000Z".to_string(),
        updated_at: "2026-11-24T10:00:00.000Z".to_string(),
        extra: BTreeMap::new(),
    };
    store.save_material_config(custom_mat).unwrap();
    assert!(store.get_material_config("mat-custom-01").unwrap().is_some());

    store.set_setting("lastTemplateId", "tpl-123").unwrap();
    assert_eq!(
        store.get_setting("lastTemplateId").unwrap().as_deref(),
        Some("tpl-123")
    );
    store.delete_setting("lastTemplateId").unwrap();
    assert!(store.get_setting("lastTemplateId").unwrap().is_none());

    // Print history ordered DESC by printed_at with pagination
    for idx in 1..=5 {
        store
            .save_print_job(NewPrintJob {
                template_id: format!("tpl-{idx}"),
                printed_at: Some(format!("2026-11-24T10:0{idx}:00.000Z")),
                variables_used: BTreeMap::new(),
                bitmap_png_b64: None,
                printer_name: "NIIMBOT B1".to_string(),
                success: true,
                error: None,
            })
            .unwrap();
    }

    let p1 = store.get_print_history(1, 2).unwrap();
    assert_eq!(p1.total, 5);
    assert_eq!(p1.items.len(), 2);
    assert_eq!(p1.items[0].template_id, "tpl-5");
    assert_eq!(p1.items[1].template_id, "tpl-4");

    let p3 = store.get_print_history(3, 2).unwrap();
    assert_eq!(p3.items.len(), 1);
    assert_eq!(p3.items[0].template_id, "tpl-1");
}

#[test]
fn print_basket_compatibility_bitmap_validation_and_e13_stop_on_failure() {
    let mut store = LabelStore::open_in_memory().unwrap();
    let valid_bitmap = vec![0u8, 255, 255, 0];

    let make_item = |name: &str, qty: u32, density: u8| NewBasketItem {
        template_id: format!("tpl-{name}"),
        template_name: name.to_string(),
        label_profile: "simple-50x30".to_string(),
        display_orientation: LabelDisplayOrientation::Landscape,
        density,
        quantity: qty,
        variable_values: BTreeMap::new(),
        canvas_json: None,
        bitmap: valid_bitmap.clone(),
        bitmap_width: 2,
        bitmap_height: 2,
        preflight_warnings: vec![],
    };

    // Invalid grayscale bitmap pixel (128 instead of {0, 255}) rejected
    let mut bad_item = make_item("BadPixel", 1, 3);
    bad_item.bitmap = vec![0, 128, 255, 0];
    assert!(store.add_basket_item(bad_item).is_err());

    let i1 = store.add_basket_item(make_item("ItemA", 2000, 9)).unwrap();
    assert_eq!(i1.quantity, 1000); // clamped
    assert_eq!(i1.density, 5); // clamped
    let i2 = store.add_basket_item(make_item("ItemB", 2, 3)).unwrap();
    let i3 = store.add_basket_item(make_item("ItemC", 1, 3)).unwrap();

    // Incompatible profile rejected without mutating basket
    let mut incompat = make_item("Cable", 1, 3);
    incompat.label_profile = "cable-40x30".to_string();
    assert!(matches!(
        store.add_basket_item(incompat).unwrap_err(),
        StoreError::BasketIncompatible(_)
    ));

    // Reorder ItemC (idx 2) -> idx 0
    let reordered = store.reorder_basket_items(2, 0).unwrap();
    assert_eq!(reordered[0].id, i3.id);
    assert_eq!(reordered[1].id, i1.id);
    assert_eq!(reordered[2].id, i2.id);

    // E13: stop immediately on first failure; remaining item stays pending
    let report = store
        .execute_basket_print(|item| {
            if item.id == i1.id {
                Err("Sem papel (simulado)".to_string())
            } else {
                Ok(())
            }
        })
        .unwrap();

    assert!(report.stopped);
    assert_eq!(report.completed_count, 1);
    assert_eq!(report.failed_item_id.as_deref(), Some(i1.id.as_str()));
    assert_eq!(report.final_items[0].status, BasketItemStatus::Completed);
    assert_eq!(report.final_items[1].status, BasketItemStatus::Failed);
    assert_eq!(
        report.final_items[1].error_message.as_deref(),
        Some("Sem papel (simulado)")
    );
    assert_eq!(report.final_items[2].status, BasketItemStatus::Pending);

    let summary = store.get_basket_summary().unwrap();
    assert_eq!(summary.item_count, 3);
    assert_eq!(summary.total_labels, 1003);

    store.remove_basket_item(&i1.id).unwrap();
    assert_eq!(store.list_basket_items().unwrap().len(), 2);
    store.clear_basket().unwrap();
    assert!(store.list_basket_items().unwrap().is_empty());
}

#[test]
fn atomic_save_template_with_version_commits_and_rolls_back_cleanly() {
    let tmp = TempDir::new().unwrap();
    let db_path = tmp.path().join("atomic_save.sqlite");
    let mut store = LabelStore::open(&db_path).unwrap();

    let tpl = store
        .create_template(sample_new_canvas_template("Original"))
        .unwrap();
    store
        .save_draft(&tpl.id, json!({ "canvas_json": r#"{"version":1,"nodes":[]}"# }))
        .unwrap();
    assert!(store.get_draft(&tpl.id).unwrap().is_some());

    // Simulate failure right before commit: template update, new version, and draft deletion must roll back.
    let err = store
        .save_template_with_version_hook(
            &tpl.id,
            TemplatePatch {
                name: Some("Alterado Abortado".to_string()),
                ..Default::default()
            },
            VersionReason::Save,
            true,
            || Err(StoreError::Validation("falha simulada".to_string())),
        )
        .unwrap_err();
    assert!(err.to_string().contains("falha simulada"));
    assert_eq!(store.get_template(&tpl.id).unwrap().unwrap().name, "Original");
    assert!(store.list_template_versions(&tpl.id).unwrap().is_empty());
    assert!(store.get_draft(&tpl.id).unwrap().is_some());

    // Successful atomic save commits template update, v1 version, and draft deletion together.
    let (saved, ver_opt) = store
        .save_template_with_version(
            &tpl.id,
            TemplatePatch {
                name: Some("Salvo Atomico".to_string()),
                density: Some(5),
                ..Default::default()
            },
            VersionReason::Save,
            true,
        )
        .unwrap();
    assert_eq!(saved.name, "Salvo Atomico");
    assert_eq!(saved.density, 5);
    assert_eq!(ver_opt.unwrap().version_number, 1);
    assert_eq!(store.list_template_versions(&tpl.id).unwrap().len(), 1);
    assert!(store.get_draft(&tpl.id).unwrap().is_none());

    // Saving identical content deduplicates the version (returns None).
    let (_saved2, ver2_opt) = store
        .save_template_with_version(&tpl.id, TemplatePatch::default(), VersionReason::Save, true)
        .unwrap();
    assert!(ver2_opt.is_none());
    assert_eq!(store.list_template_versions(&tpl.id).unwrap().len(), 1);
}
