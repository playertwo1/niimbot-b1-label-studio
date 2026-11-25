use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use label_core::barcode::{encode_code128_auto, render_code128_rgba, render_code128_svg};
use label_core::fonts::{FontSourceKind, MissingFontBehavior, EMBEDDED_CURATED_FONTS};
use label_core::icon_b1::{icon_to_b1_bitmap, process_icon_for_b1, IconB1ProcessingOptions};
use label_core::limits::{
    MAX_BARCODE_CONTENT_BYTES, MAX_CANVAS_NODES, MAX_POLYLINE_POINTS, MAX_QR_CONTENT_BYTES,
    MAX_SVG_SIZE_BYTES,
};
use label_core::model::{
    analyze_restore_conflicts, calculate_backup_summary, create_backup_package, parse_backup,
    parse_canvas_json, prepare_restore_payload, sanitize_svg_icon, serialize_backup,
    validate_backup_for_restore, validate_material_config, BackupExportOptions, BackupPackage,
    BackupSettings, CanvasNode, DraftRecord, IconGenerationMetadata, IconProcessingParameters,
    IconSource, IconSourceFormat, LabelCornerStyle, LabelDisplayOrientation, LabelMode,
    LabelPrintDirection, MaterialConfig, MaterialOrigin, MaterialTestStatus, NormalizedIconCrop,
    PersonalIcon, PrintJobRecord, RawDbSnapshot, RestoreMode, RestoreOptions, SettingEntry,
    Template, TemplateVersion, Variable, VariableType, VersionReason, BACKUP_APP_ID,
    BACKUP_FORMAT_ID, BACKUP_SCHEMA_VERSION,
};
use label_core::preflight::{
    get_print_preflight_warnings, PrintPreflightOptions, CALIBRATION_WARNING, CROP_WARNING,
    FINE_DETAIL_WARNING, SMALL_TEXT_WARNING,
};
use label_core::qr::{generate_qr_modules, render_qr_rgba, QrEcLevel};
use label_core::text_fit::{
    format_text_fit_preview, layout_text_at_size, suggest_text_fit, CosmicTextMeasurer,
    TextFitRegion, TextFitResult, TextFitTypography, TEXT_FIT_MIN_FONT_SIZE,
};
use label_core::{
    apply_variables, canvas_rgba_to_1bit_bitmap, get_canvas_dims, get_effective_print_direction,
    get_profile_by_id, prepare_bitmap_for_b1, render_label, rgba_to_1bit_bitmap,
    rotate_bitmap_90_ccw, rotate_bitmap_90_cw, select_bitmap_half_for_b1, B1PrepareOptions,
    Bitmap1Bit, CanvasRenderer, DitherAlgorithm, FontStore, HtmlRenderer, ImageDitherRegion,
    LabelError, PrintHalf, RenderOptions, UnimplementedHtmlRenderer,
};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::Path;
use std::time::Instant;

const ONE_PX_PNG_B64: &str =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

fn synthetic_canvas_json_all_elements() -> String {
    json!({
        "version": 1,
        "nodes": [
            {
                "id": "frame-1",
                "type": "rect",
                "x": 12,
                "y": 10,
                "width": 376,
                "height": 220,
                "rotation": 0,
                "fill": "transparent",
                "stroke": "#000000",
                "strokeWidth": 2
            },
            {
                "id": "circle-1",
                "type": "circle",
                "x": 52,
                "y": 50,
                "radiusX": 18,
                "radiusY": 18,
                "fill": "#000000",
                "stroke": "#000000",
                "strokeWidth": 0,
                "rotation": 0
            },
            {
                "id": "line-1",
                "type": "line",
                "x": 0,
                "y": 0,
                "points": [24, 96, 376, 96],
                "stroke": "#000000",
                "strokeWidth": 2,
                "rotation": 0
            },
            {
                "id": "text-1",
                "type": "text",
                "x": 84,
                "y": 26,
                "width": 200,
                "rotation": 0,
                "text": "LOTE {{batch}}",
                "fontSize": 22,
                "fontStyle": "bold",
                "fontFamily": "Arial",
                "align": "left",
                "fill": "#000000",
                "height": 54,
                "heightMode": "manual",
                "verticalAlign": "middle"
            },
            {
                "id": "qr-1",
                "type": "qr",
                "x": 292,
                "y": 110,
                "width": 80,
                "height": 80,
                "rotation": 0,
                "content": "LOT-{{batch}}",
                "src": "",
                "errorCorrectionLevel": "M"
            },
            {
                "id": "bc-1",
                "type": "barcode",
                "x": 24,
                "y": 115,
                "width": 240,
                "height": 64,
                "rotation": 0,
                "content": "B1{{batch}}",
                "src": ""
            },
            {
                "id": "icon-svg-1",
                "type": "image",
                "x": 28,
                "y": 190,
                "width": 28,
                "height": 28,
                "rotation": 0,
                "src": "data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%2212%22%20r%3D%228%22%20fill%3D%22%23000%22%2F%3E%3C%2Fsvg%3E",
                "compositionIcon": true,
                "b1Preparation": {
                    "crop": { "x": 0.0, "y": 0.0, "width": 1.0, "height": 1.0 },
                    "threshold": 128,
                    "thickening": 1
                }
            },
            {
                "id": "img-png-1",
                "type": "image",
                "x": 70,
                "y": 190,
                "width": 28,
                "height": 28,
                "rotation": 0,
                "src": ONE_PX_PNG_B64,
                "ditherAlgorithm": "floyd-steinberg",
                "ditherThreshold": 120
            }
        ]
    })
    .to_string()
}

fn synthetic_backup_package() -> BackupPackage {
    let tpl_canvas = Template {
        id: "tpl-canvas-1".to_string(),
        name: "Caixa Sintética".to_string(),
        mode: LabelMode::Canvas,
        canvas_json: Some(synthetic_canvas_json_all_elements()),
        html: None,
        variables: vec![
            Variable {
                name: "batch".to_string(),
                kind: VariableType::Text,
                default: Some("2026A".to_string()),
                extra: BTreeMap::new(),
            },
            Variable {
                name: "note".to_string(),
                kind: VariableType::Text,
                default: None,
                extra: BTreeMap::new(),
            },
        ],
        label_profile: "simple-50x30".to_string(),
        display_orientation: LabelDisplayOrientation::Landscape,
        corner_style: LabelCornerStyle::Rounded,
        density: 3,
        print_rows: vec![BTreeMap::from([("batch".to_string(), "2026A".to_string())])],
        variable_text: Some("batch\n2026A".to_string()),
        category: Some("organização".to_string()),
        favorite: Some(true),
        material_config_id: Some("mat-1".to_string()),
        created_at: "2026-11-24T10:00:00.000Z".to_string(),
        updated_at: "2026-11-24T10:30:00.000Z".to_string(),
        extra: BTreeMap::from([("customTag".to_string(), json!("keep-me"))]),
    };

    let tpl_html = Template {
        id: "tpl-html-1".to_string(),
        name: "HTML Futuro R8".to_string(),
        mode: LabelMode::Html,
        canvas_json: None,
        html: Some("<div>{{item}}</div>".to_string()),
        variables: vec![Variable {
            name: "item".to_string(),
            kind: VariableType::Text,
            default: Some("CABO".to_string()),
            extra: BTreeMap::new(),
        }],
        label_profile: "cable-40x30".to_string(),
        display_orientation: LabelDisplayOrientation::Portrait,
        corner_style: LabelCornerStyle::Rect,
        density: 4,
        print_rows: Vec::new(),
        variable_text: None,
        category: None,
        favorite: None,
        material_config_id: None,
        created_at: "2026-11-24T11:00:00.000Z".to_string(),
        updated_at: "2026-11-24T11:00:00.000Z".to_string(),
        extra: BTreeMap::new(),
    };

    let icon_svg = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" fill="#000"/></svg>"##;

    BackupPackage {
        format: BACKUP_FORMAT_ID.to_string(),
        version: BACKUP_SCHEMA_VERSION,
        exported_at: "2026-11-24T12:00:00.000Z".to_string(),
        app: BACKUP_APP_ID.to_string(),
        templates: vec![tpl_canvas, tpl_html],
        drafts: vec![DraftRecord {
            id: "tpl-canvas-1".to_string(),
            data: json!({"canvas_json": "[]", "dirty": true}),
            updated_at: "2026-11-24T11:45:00.000Z".to_string(),
            extra: BTreeMap::new(),
        }],
        personal_icons: vec![PersonalIcon {
            id: "icon-1".to_string(),
            name: "Caixa 1".to_string(),
            categories: vec!["organizacao".to_string()],
            favorite: true,
            original_png: ONE_PX_PNG_B64.to_string(),
            original_svg: Some(icon_svg.to_string()),
            source_format: Some(IconSourceFormat::Svg),
            width: 128,
            height: 128,
            source: IconSource::Local,
            generation: Some(IconGenerationMetadata {
                description: Some("Minimal crate box".to_string()),
                style: Some("silhouette".to_string()),
                simplification: Some("high".to_string()),
                variation: Some(1),
                prompt: Some("box icon".to_string()),
                extra: BTreeMap::new(),
            }),
            processing_parameters: IconProcessingParameters {
                crop: Some(NormalizedIconCrop::default()),
                threshold: 128,
                thickening: 1,
                extra: BTreeMap::new(),
            },
            created_at: "2026-11-24T09:00:00.000Z".to_string(),
            updated_at: "2026-11-24T09:00:00.000Z".to_string(),
            extra: BTreeMap::new(),
        }],
        template_versions: vec![TemplateVersion {
            id: "ver-1".to_string(),
            template_id: "tpl-canvas-1".to_string(),
            version_number: 1,
            name: "Caixa Sintética".to_string(),
            label_profile: "simple-50x30".to_string(),
            mode: LabelMode::Canvas,
            display_orientation: LabelDisplayOrientation::Landscape,
            density: 3,
            corner_style: LabelCornerStyle::Rounded,
            material_config_id: Some("mat-1".to_string()),
            canvas_json: Some("[]".to_string()),
            html_content: None,
            variables: Some(vec![]),
            variable_text: None,
            print_rows: None,
            created_at: "2026-11-24T10:15:00.000Z".to_string(),
            reason: Some(VersionReason::Save),
            extra: BTreeMap::new(),
        }],
        settings: BackupSettings {
            favorite_starter_keys: Some(vec!["starter-box".to_string()]),
            last_template_id: Some("tpl-canvas-1".to_string()),
            backend_url: Some("http://127.0.0.1:8787".to_string()),
            extra: BTreeMap::new(),
        },
        print_history: Some(vec![PrintJobRecord {
            id: "job-1".to_string(),
            template_id: "tpl-canvas-1".to_string(),
            printed_at: "2026-11-24T11:50:00.000Z".to_string(),
            variables_used: BTreeMap::from([("batch".to_string(), "2026A".to_string())]),
            bitmap_png_b64: Some(ONE_PX_PNG_B64.to_string()),
            printer_name: "NIIMBOT-B1-SIM".to_string(),
            success: true,
            error: None,
            extra: BTreeMap::new(),
        }]),
        material_configs: Some(vec![MaterialConfig {
            id: "mat-1".to_string(),
            name: "Térmico Fosco 50x30".to_string(),
            profile_id: "simple-50x30".to_string(),
            density: 3,
            offset_x_dots: 2.0,
            offset_y_dots: -4.0,
            notes: Some("Rolo padrão sintético".to_string()),
            origin: MaterialOrigin::LocalCreated,
            test_status: MaterialTestStatus::TestedOk,
            created_at: "2026-11-24T08:00:00.000Z".to_string(),
            updated_at: "2026-11-24T08:00:00.000Z".to_string(),
            extra: BTreeMap::new(),
        }]),
        extra: BTreeMap::from([("schemaNote".to_string(), json!("v1-compat"))]),
    }
}

#[test]
fn backup_v1_round_trip_canonical_bytes_and_semantics() {
    let pkg = synthetic_backup_package();
    let json1 = serialize_backup(&pkg).expect("serialize v1");
    let parsed1 = parse_backup(&json1).expect("parse v1");
    let json2 = serialize_backup(&parsed1).expect("re-serialize v1");

    assert_eq!(pkg, parsed1);
    assert_eq!(json1, json2, "Canonical compact JSON round-trip must match byte-for-byte");

    // Verify legacy array canvas_json and versioned canvas_json parse identically.
    let v_nodes = parse_canvas_json(&synthetic_canvas_json_all_elements()).expect("versioned canvas");
    assert_eq!(v_nodes.len(), 8);
    let arr_only = serde_json::to_string(&v_nodes).unwrap();
    let a_nodes = parse_canvas_json(&arr_only).expect("legacy array canvas");
    assert_eq!(v_nodes, a_nodes);

    // Flattened extra unknown fields serialize directly on parent object (not nested under "extra").
    let raw: Value = serde_json::from_str(&json1).unwrap();
    assert_eq!(raw["schemaNote"], json!("v1-compat"));
    assert_eq!(raw["templates"][0]["customTag"], json!("keep-me"));
}

#[test]
fn backup_v1_preserves_unknown_fields_and_legacy_defaults() {
    let raw_json = json!({
        "format": "niimbot-b1-backup",
        "version": 1,
        "exportedAt": "2026-11-24T12:00:00Z",
        "futureField": {"keep": 42},
        "templates": [{
            "id": "t1",
            "name": "Minimal",
            "mode": "canvas",
            "label_profile": "simple-50x30",
            "created_at": "2026-11-24T12:00:00Z",
            "updated_at": "2026-11-24T12:00:00Z",
            "unknownTplFlag": "yes"
        }],
        "personalIcons": [],
        "drafts": [],
        "settings": {}
    })
    .to_string();

    let pkg = parse_backup(&raw_json).expect("parse minimal legacy backup");
    assert_eq!(pkg.app, BACKUP_APP_ID);
    assert_eq!(pkg.templates[0].density, 3);
    assert_eq!(
        pkg.templates[0].display_orientation,
        LabelDisplayOrientation::Landscape
    );
    let reserialized = serialize_backup(&pkg).expect("reserialize");
    let v: Value = serde_json::from_str(&reserialized).unwrap();
    assert_eq!(v["futureField"]["keep"], json!(42));
    assert_eq!(v["templates"][0]["unknownTplFlag"], json!("yes"));
}

#[test]
fn backup_v1_rejects_invalid_headers_svgs_and_timestamps() {
    let valid_pkg = synthetic_backup_package();

    let mut bad_format = valid_pkg.clone();
    bad_format.format = "other-format".into();
    assert!(matches!(
        parse_backup(&serde_json::to_string(&bad_format).unwrap()),
        Err(LabelError::InvalidBackup(_))
    ));

    let mut bad_version = valid_pkg.clone();
    bad_version.version = 2;
    assert!(matches!(
        parse_backup(&serde_json::to_string(&bad_version).unwrap()),
        Err(LabelError::InvalidBackup(_))
    ));

    let mut bad_date = valid_pkg.clone();
    bad_date.exported_at = "not-a-date".into();
    assert!(matches!(
        parse_backup(&serde_json::to_string(&bad_date).unwrap()),
        Err(LabelError::InvalidBackup(_))
    ));

    let mut bad_svg = valid_pkg.clone();
    bad_svg.personal_icons[0].original_svg =
        Some(r#"<svg viewBox="0 0 24 24"><script>alert(1)</script></svg>"#.into());
    assert!(matches!(
        parse_backup(&serde_json::to_string(&bad_svg).unwrap()),
        Err(LabelError::InvalidBackup(_))
    ));
}

#[test]
fn backup_export_summary_and_restore_replace_vs_add_copies_e15() {
    let pkg = synthetic_backup_package();
    validate_backup_for_restore(&pkg).expect("valid package for restore");

    let current = RawDbSnapshot {
        templates: vec![pkg.templates[0].clone()],
        drafts: pkg.drafts.clone(),
        personal_icons: pkg.personal_icons.clone(),
        template_versions: pkg.template_versions.clone(),
        material_configs: pkg.material_configs.clone().unwrap(),
        settings: vec![
            SettingEntry {
                key: "starter_favorite_template_keys".into(),
                value: r#"["starter-pantry"]"#.into(),
            },
            SettingEntry {
                key: "backendUrl".into(),
                value: "http://127.0.0.1:8787".into(),
            },
        ],
        print_history: pkg.print_history.clone().unwrap(),
    };

    let exported = create_backup_package(
        &current,
        BackupExportOptions {
            include_print_history: false,
            include_relay_url: false,
        },
        "2026-11-24T13:00:00Z",
    );
    assert!(exported.print_history.is_none());
    assert!(exported.settings.backend_url.is_none());

    let summary = calculate_backup_summary(
        &current,
        BackupExportOptions {
            include_print_history: true,
            include_relay_url: true,
        },
        "2026-11-24T13:00:00Z",
    )
    .unwrap();
    assert_eq!(summary.templates_count, 1);
    assert_eq!(summary.personal_icons_count, 1);
    assert!(summary.has_relay_url);

    let preview = analyze_restore_conflicts(&pkg, &current);
    assert_eq!(preview.conflicts.template_id_collisions, vec!["tpl-canvas-1"]);
    assert_eq!(preview.conflicts.template_name_collisions.len(), 1);
    assert_eq!(preview.conflicts.personal_icon_id_collisions, vec!["icon-1"]);

    // 1. Replace mode builds recovery snapshot and enforces E15 demotion.
    let mut seq = 0usize;
    let replaced = prepare_restore_payload(
        &pkg,
        &current,
        RestoreOptions {
            mode: RestoreMode::Replace,
            include_print_history: true,
            include_relay_url: false,
        },
        "2026-11-24T14:00:00Z",
        || {
            seq += 1;
            format!("gen-{seq}")
        },
    );
    assert!(replaced.recovery_backup.is_some());
    assert_eq!(
        replaced.material_configs[0].origin,
        MaterialOrigin::ImportedPackage
    );
    assert_eq!(
        replaced.material_configs[0].test_status,
        MaterialTestStatus::Untested
    );
    assert!(!replaced.settings_to_set.iter().any(|s| s.key == "backendUrl"));

    // 2. AddCopies remaps IDs, deduplicates names `(Cópia 1)`, merges starter favorites, and demotes E15.
    let mut seq2 = 100usize;
    let added = prepare_restore_payload(
        &pkg,
        &current,
        RestoreOptions {
            mode: RestoreMode::AddCopies,
            include_print_history: true,
            include_relay_url: true,
        },
        "2026-11-24T14:05:00Z",
        || {
            seq2 += 1;
            format!("new-{seq2}")
        },
    );
    assert!(added.recovery_backup.is_none());
    assert_eq!(added.templates[0].name, "Caixa Sintética (Cópia 1)");
    assert_eq!(added.personal_icons[0].name, "Caixa 1 (Cópia 1)");
    assert_eq!(
        added.drafts[0].id,
        *added.id_remapping.templates.get("tpl-canvas-1").unwrap()
    );
    assert_eq!(
        added.template_versions[0].template_id,
        *added.id_remapping.templates.get("tpl-canvas-1").unwrap()
    );
    assert_eq!(
        added.material_configs[0].origin,
        MaterialOrigin::ImportedPackage
    );
    assert_eq!(
        added.material_configs[0].test_status,
        MaterialTestStatus::Untested
    );
    let fav_entry = added
        .settings_to_set
        .iter()
        .find(|s| s.key == "starter_favorite_template_keys")
        .unwrap();
    assert!(fav_entry.value.contains("starter-pantry"));
    assert!(fav_entry.value.contains("starter-box"));

    // Material bounds validation
    let mut bad_mat = current.material_configs[0].clone();
    bad_mat.density = 6;
    bad_mat.offset_x_dots = 40.0;
    bad_mat.offset_y_dots = -90.0;
    bad_mat.profile_id = "unknown-99".into();
    let res = validate_material_config(&bad_mat, &["simple-50x30"]);
    assert!(!res.valid);
    assert_eq!(res.errors.len(), 4);
}

#[test]
fn svg_sanitization_whitelists_shapes_and_blocks_xss() {
    let ok = sanitize_svg_icon(
        r#"<!-- strip --> <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 24"><path d="M0 0h24v24H0z"/></svg>"#,
    );
    assert!(ok.valid);
    assert_eq!(ok.width, 32);
    assert_eq!(ok.height, 24);
    assert!(!ok.sanitized_svg.contains("strip"));

    for bad in [
        "",
        r#"<svg viewBox="0 0 24 24"><script>x()</script></svg>"#,
        r#"<svg viewBox="0 0 24 24"><text>NO TEXT</text></svg>"#,
        r#"<svg viewBox="0 0 24 24"><foreignObject></foreignObject></svg>"#,
        r#"<svg viewBox="0 0 24 24" onload="evil()"><rect width="10" height="10"/></svg>"#,
        r#"<svg viewBox="0 0 24 24"><use href="https://evil.invalid/a.svg"/></svg>"#,
        r#"<svg viewBox="0 0 24 24"><path d="M0 0"/></svg><img src="data:image/png;base64,AA=="/>"#,
        r#"<svg><rect width="10" height="10"/></svg>"#,
    ] {
        assert!(!sanitize_svg_icon(bad).valid, "Should reject SVG: {bad}");
    }
}

#[test]
fn geometry_profiles_halves_rotation_offsets_and_dithering() {
    let p50 = get_profile_by_id("simple-50x30");
    assert_eq!(p50.canvas_size.w, 400);
    assert_eq!(p50.canvas_size.h, 240);
    assert_eq!(
        get_canvas_dims(p50, LabelDisplayOrientation::Portrait).w,
        240
    );
    assert_eq!(
        get_canvas_dims(p50, LabelDisplayOrientation::Portrait).h,
        400
    );
    assert_eq!(
        get_effective_print_direction(p50, LabelDisplayOrientation::Portrait),
        LabelPrintDirection::Left
    );

    let p_dbl = get_profile_by_id("double-30x15");
    assert_eq!(p_dbl.canvas_size.w, 240);
    assert_eq!(p_dbl.canvas_size.h, 240);

    let p_cable = get_profile_by_id("cable-40x30");
    assert_eq!(p_cable.canvas_size.w, 640);
    assert_eq!(p_cable.canvas_size.h, 240);
    assert_eq!(p_cable.print_direction, LabelPrintDirection::Left);

    // Double half selection (Top vs Left)
    let mut dbl_data = vec![255u8; 240 * 240];
    dbl_data[10 * 240 + 10] = 0; // top-left pixel
    dbl_data[130 * 240 + 130] = 0; // bottom-right pixel
    let dbl_bmp = Bitmap1Bit::from_raw(dbl_data, 240, 240).unwrap();

    let top_half = select_bitmap_half_for_b1(&dbl_bmp, LabelPrintDirection::Top, PrintHalf::Top).unwrap();
    let bot_half = select_bitmap_half_for_b1(&dbl_bmp, LabelPrintDirection::Top, PrintHalf::Bottom).unwrap();
    assert_eq!((top_half.width, top_half.height), (240, 120));
    assert_eq!(top_half.black_pixel_count(), 1);
    assert_eq!(bot_half.black_pixel_count(), 1);

    let left_half = select_bitmap_half_for_b1(&dbl_bmp, LabelPrintDirection::Left, PrintHalf::Top).unwrap();
    let right_half = select_bitmap_half_for_b1(&dbl_bmp, LabelPrintDirection::Left, PrintHalf::Bottom).unwrap();
    assert_eq!((left_half.width, left_half.height), (120, 240));
    assert_eq!(left_half.black_pixel_count(), 1);
    assert_eq!(right_half.black_pixel_count(), 1);

    // Calibration crop with offset shifts pixel deterministically on x-axis.
    let mut full = vec![255u8; 400 * 240];
    full[20 * 400 + 100] = 0;
    let full_bmp = Bitmap1Bit::from_raw(full, 400, 240).unwrap();
    let shifted = prepare_bitmap_for_b1(
        &full_bmp,
        LabelPrintDirection::Top,
        B1PrepareOptions {
            offset_transverse_dots: 4,
            offset_feed_dots: 2,
        },
    )
    .unwrap();
    assert_eq!((shifted.width, shifted.height), (384, 240));
    // base crop = 8, +4 => 12 -> x_in_384 = 100 - 12 = 88; feed +2 -> y_in_384 = 20 - 2 = 18
    assert_eq!(shifted.data[18 * 384 + 88], 0);

    // Rotate CW + CCW is identity
    let cw = rotate_bitmap_90_cw(&dbl_bmp);
    let back = rotate_bitmap_90_ccw(&cw);
    assert_eq!(back, dbl_bmp);

    // Dither algorithms (Threshold, Floyd-Steinberg, Atkinson, Ordered)
    let rgba_mid = [128u8, 128, 128, 255].repeat(16 * 16);
    assert_eq!(
        rgba_to_1bit_bitmap(&rgba_mid, 16, 16)
            .unwrap()
            .black_pixel_count(),
        0,
        "128 >= 128 must be white"
    );
    for alg in [
        DitherAlgorithm::FloydSteinberg,
        DitherAlgorithm::Atkinson,
        DitherAlgorithm::Ordered,
    ] {
        let b = canvas_rgba_to_1bit_bitmap(
            &rgba_mid,
            16,
            16,
            &[ImageDitherRegion {
                x: 0.0,
                y: 0.0,
                w: 16.0,
                h: 16.0,
                algorithm: alg,
                threshold: 128,
            }],
        )
        .unwrap();
        let blacks = b.black_pixel_count();
        assert!(blacks > 20 && blacks < 236, "Expected halftone pattern for {alg:?}, got {blacks}");
    }
}

#[test]
fn preflight_detects_small_text_crop_and_one_dot_icon_stroke() {
    let mut raw = vec![255u8; 400 * 240];
    // Black pixel at x=2 (outside 8..391) triggers crop warning
    raw[20 * 400 + 2] = 0;
    // 1-dot horizontal stroke inside icon box [40..80, 40..80]
    for x in 45..55 {
        raw[50 * 400 + x] = 0;
    }
    let bmp = Bitmap1Bit::from_raw(raw, 400, 240).unwrap();

    let json = json!({
        "version": 1,
        "nodes": [
            { "id": "t", "type": "text", "fontSize": 12 },
            { "id": "ic", "type": "image", "x": 40, "y": 40, "width": 40, "height": 40, "compositionIcon": true }
        ]
    })
    .to_string();

    let warnings = get_print_preflight_warnings(&PrintPreflightOptions {
        canvas_json: Some(&json),
        bitmap: Some(&bmp),
        print_direction: LabelPrintDirection::Top,
        profile_id: "simple-50x30",
    });

    assert!(warnings.contains(&CROP_WARNING));
    assert!(warnings.contains(&SMALL_TEXT_WARNING));
    assert!(warnings.contains(&FINE_DETAIL_WARNING));
    assert!(!warnings.contains(&CALIBRATION_WARNING));

    // Clean label returns 0 warnings
    let clean = Bitmap1Bit::new_white(400, 240).unwrap();
    let clean_json = r#"{"version":1,"nodes":[{"id":"t","type":"text","fontSize":18}]}"#;
    let w_clean = get_print_preflight_warnings(&PrintPreflightOptions {
        canvas_json: Some(clean_json),
        bitmap: Some(&clean),
        print_direction: LabelPrintDirection::Top,
        profile_id: "simple-50x30",
    });
    assert!(w_clean.is_empty());
}

#[test]
fn text_fit_solver_utf16_offsets_impossible_and_cosmic_measurer() {
    // Mock fixed-width 0.5 * font_size per UTF-16 unit measurer
    let mut mock = |text: &str, font_size: f64, _typ: &TextFitTypography| -> label_core::Result<f64> {
        Ok(text.encode_utf16().count() as f64 * font_size * 0.5)
    };
    let typography = TextFitTypography {
        font_size: 28.0,
        font_family: "Arial".into(),
        font_style: "normal".into(),
        line_height_multiplier: 1.2,
    };

    // Surrogate-pair emoji (😀 = 2 UTF-16 units) exercises UTF-16 offset preservation
    let text = "😀 Café Organizado B1";
    let res = suggest_text_fit(
        text,
        TextFitRegion {
            width: 140.0,
            height: 90.0,
        },
        &typography,
        &mut mock,
    );
    match res {
        TextFitResult::Fit {
            font_size,
            line_break_offsets,
            line_count,
            ..
        } => {
            assert!((TEXT_FIT_MIN_FONT_SIZE..=28).contains(&font_size));
            assert!(line_count >= 1);
            let preview = format_text_fit_preview(text, &line_break_offsets);
            assert!(!preview.is_empty());
        }
        other => panic!("Expected Fit, got {other:?}"),
    }

    // Impossible case stops at >= 16px
    let impossible = suggest_text_fit(
        "SUPERCALIFRAGILISTICEXPIALIDOCIOUS_EXTRALONG",
        TextFitRegion {
            width: 60.0,
            height: 24.0,
        },
        &typography,
        &mut mock,
    );
    assert!(matches!(
        impossible,
        TextFitResult::Impossible {
            minimum_font_size: 16,
            ..
        }
    ));

    // Invalid input
    let invalid = suggest_text_fit(
        "ok",
        TextFitRegion {
            width: 0.0,
            height: 20.0,
        },
        &typography,
        &mut mock,
    );
    assert!(matches!(invalid, TextFitResult::InvalidInput { .. }));

    // Real CosmicTextMeasurer
    let mut store = FontStore::from_system_fonts();
    let mut measurer = CosmicTextMeasurer::new(&mut store);
    let cosmic_fit = suggest_text_fit(
        "Pote de Café Torrado",
        TextFitRegion {
            width: 160.0,
            height: 80.0,
        },
        &typography,
        &mut measurer,
    );
    assert!(
        matches!(cosmic_fit, TextFitResult::Fit { font_size, .. } if (TEXT_FIT_MIN_FONT_SIZE..=28).contains(&font_size)),
        "Expected CosmicTextMeasurer suggest_text_fit to fit, got {cosmic_fit:?}"
    );
    let typ_small = TextFitTypography {
        font_size: 18.0,
        ..typography
    };
    let layout = layout_text_at_size(
        "Pote de Café Torrado",
        TextFitRegion {
            width: 160.0,
            height: 80.0,
        },
        &typ_small,
        &mut measurer,
    );
    assert!(layout.fits);
}

#[test]
fn barcode_qr_icon_b1_and_public_render_label_contract() {
    // Code 128 Set B + Set C + Set A control char + modulo-103 lengths
    let bits_num = encode_code128_auto("12345678").unwrap();
    assert_eq!(bits_num.len(), (1 + 4 + 1) * 11 + 13); // Start C + 4 pairs + checksum + STOP
    let bits_ctrl = encode_code128_auto("A\x07B").unwrap();
    assert!(!bits_ctrl.is_empty());
    assert!(encode_code128_auto("Café").is_err(), "Non-ASCII must fail Code128");

    let (bc_rgba, bw, bh) = render_code128_rgba("SKU-42", 48).unwrap();
    assert_eq!(bc_rgba.len(), (bw as usize) * (bh as usize) * 4);
    let svg = render_code128_svg("SKU-42", 48).unwrap();
    assert!(svg.contains("<svg") && svg.contains("<rect"));

    // QR ECC levels
    for ec in [QrEcLevel::L, QrEcLevel::M, QrEcLevel::Q, QrEcLevel::H] {
        let mods = generate_qr_modules("B1-TEST", ec).unwrap();
        assert_eq!(mods.len(), 21);
        let (q_rgba, qw, qh) = render_qr_rgba("B1-TEST", 100, ec).unwrap();
        assert_eq!(qw, 400);
        assert_eq!(qh, 400);
        assert_eq!(q_rgba.len(), 400 * 400 * 4);
    }

    // icon_b1 void closure + thickening
    let mut icon_src = vec![255u8; 32 * 32 * 4];
    for y in 10..22 {
        for x in 10..22 {
            if x == 10 || x == 21 || y == 10 || y == 21 {
                let off = (y * 32 + x) * 4;
                icon_src[off] = 0;
                icon_src[off + 1] = 0;
                icon_src[off + 2] = 0;
            }
        }
    }
    let b1_box = icon_to_b1_bitmap(&icon_src, 32, 32).unwrap();
    assert_eq!((b1_box.width, b1_box.height), (400, 240));
    let processed = process_icon_for_b1(
        &icon_src,
        32,
        32,
        &IconB1ProcessingOptions {
            crop: NormalizedIconCrop::default(),
            object_width: 32,
            object_height: 32,
            threshold: 128,
            thickening: 2,
        },
    )
    .unwrap();
    assert!(processed.diagnostics.has_ink);
    assert_eq!(processed.diagnostics.enclosed_voids_before, 1);
    assert!(processed.diagnostics.reduced_void_pixels > 0);

    // apply_variables & render_label(model, vars)
    let vars = BTreeMap::from([("batch".to_string(), "9901".to_string())]);
    assert_eq!(apply_variables("Lote {{batch}} ({{missing}})", &vars), "Lote 9901 ({{missing}})");

    let pkg = synthetic_backup_package();
    let bmp = render_label(&pkg.templates[0], &vars).expect("render_label canvas");
    assert_eq!((bmp.width, bmp.height), (384, 240));
    assert!(bmp.black_pixel_count() > 200);

    // Html mode & UnimplementedHtmlRenderer stub point to R8 error
    assert!(matches!(
        render_label(&pkg.templates[1], &vars),
        Err(LabelError::HtmlRendererNotImplemented)
    ));
    let mut html_stub = UnimplementedHtmlRenderer;
    assert!(matches!(
        html_stub.render_html_to_bitmap("<div>hi</div>", 400, 240, LabelPrintDirection::Top, &vars),
        Err(LabelError::HtmlRendererNotImplemented)
    ));
}

fn crc32_ieee(bytes: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for &b in bytes {
        crc ^= b as u32;
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xedb8_8320 & mask);
        }
    }
    !crc
}

fn minimal_png_header_bytes(width: u32, height: u32) -> Vec<u8> {
    let mut out = Vec::new();
    // PNG signature
    out.extend_from_slice(&[137, 80, 78, 71, 13, 10, 26, 10]);
    // IHDR chunk (length 13)
    out.extend_from_slice(&13u32.to_be_bytes());
    let mut ihdr = Vec::with_capacity(17);
    ihdr.extend_from_slice(b"IHDR");
    ihdr.extend_from_slice(&width.to_be_bytes());
    ihdr.extend_from_slice(&height.to_be_bytes());
    ihdr.push(8); // bit depth
    ihdr.push(6); // RGBA
    ihdr.push(0); // compression
    ihdr.push(0); // filter
    ihdr.push(0); // interlace
    let crc = crc32_ieee(&ihdr);
    out.extend_from_slice(&ihdr);
    out.extend_from_slice(&crc.to_be_bytes());
    // Empty IDAT chunk header so png::Decoder::read_info() stops right before pixel decoding
    out.extend_from_slice(&0u32.to_be_bytes());
    out.extend_from_slice(b"IDAT");
    out.extend_from_slice(&crc32_ieee(b"IDAT").to_be_bytes());
    // IEND chunk
    out.extend_from_slice(&0u32.to_be_bytes());
    out.extend_from_slice(b"IEND");
    out.extend_from_slice(&crc32_ieee(b"IEND").to_be_bytes());
    out
}

#[test]
fn f1_security_limits_reject_dos_at_parse_and_render_without_panics() {
    let mut renderer = CanvasRenderer::new(FontStore::embedded_only());
    let vars = BTreeMap::new();

    // 1. Giant fontSize=100000 must fail fast (< 250ms) at BOTH parse and render (plus text-fit).
    let giant_font_json = r##"{"version":1,"nodes":[{"id":"t1","type":"text","x":10,"y":10,"width":200,"text":"BOOM","fontSize":100000,"fontFamily":"Inter"}]}"##;
    let t0 = Instant::now();
    let parse_err = parse_canvas_json(giant_font_json);
    assert!(
        matches!(parse_err, Err(LabelError::LimitExceeded(_))),
        "Expected LimitExceeded on parse for fontSize=100000, got {parse_err:?}"
    );
    assert!(t0.elapsed().as_millis() < 250);

    let raw_giant_node = vec![CanvasNode::Text {
        id: "t1".into(),
        x: 10.0,
        y: 10.0,
        width: 200.0,
        rotation: 0.0,
        text: "BOOM".into(),
        font_size: 100_000.0,
        font_style: "normal".into(),
        font_family: "Inter".into(),
        align: "left".into(),
        fill: "#000000".into(),
        height: None,
        height_mode: None,
        vertical_align: None,
        extra: BTreeMap::new(),
    }];
    let t1 = Instant::now();
    let render_err = renderer.render_canvas_nodes(&raw_giant_node, 400, 240, LabelPrintDirection::Top, &vars);
    assert!(
        matches!(render_err, Err(LabelError::LimitExceeded(_))),
        "Expected LimitExceeded on render for fontSize=100000, got {render_err:?}"
    );
    assert!(t1.elapsed().as_millis() < 250);

    // Negative / zero / NaN font sizes
    for bad_fs in [0.0, -5.0, 0.5, f64::NAN] {
        let mut node = raw_giant_node.clone();
        if let CanvasNode::Text { ref mut font_size, .. } = node[0] {
            *font_size = bad_fs;
        }
        assert!(matches!(
            renderer.render_canvas_nodes(&node, 400, 240, LabelPrintDirection::Top, &vars),
            Err(LabelError::LimitExceeded(_))
        ));
    }

    // Text-fit bounds on giant fontSize, giant region, and giant text
    let mut store = FontStore::embedded_only();
    let mut measurer = CosmicTextMeasurer::new(&mut store);
    let t2 = Instant::now();
    let fit_giant = suggest_text_fit(
        "TESTE",
        TextFitRegion { width: 200.0, height: 80.0 },
        &TextFitTypography {
            font_size: 100_000.0,
            font_family: "Inter".into(),
            font_style: "normal".into(),
            line_height_multiplier: 1.2,
        },
        &mut measurer,
    );
    assert!(matches!(fit_giant, TextFitResult::InvalidInput { .. }));
    assert!(t2.elapsed().as_millis() < 250);

    let layout_giant = layout_text_at_size(
        "TESTE",
        TextFitRegion { width: 200.0, height: 80.0 },
        &TextFitTypography {
            font_size: 100_000.0,
            font_family: "Inter".into(),
            font_style: "normal".into(),
            line_height_multiplier: 1.2,
        },
        &mut measurer,
    );
    assert!(!layout_giant.fits);

    // 2. Crafted 20000x20000 PNG header rejected BEFORE pixel allocation at parse, backup, render & load_png.
    let png_20k = minimal_png_header_bytes(20_000, 20_000);
    let uri_20k = format!("data:image/png;base64,{}", BASE64_STANDARD.encode(&png_20k));
    let json_20k = json!({
        "version": 1,
        "nodes": [{
            "id": "img-huge",
            "type": "image",
            "x": 0,
            "y": 0,
            "width": 100,
            "height": 100,
            "src": uri_20k
        }]
    })
    .to_string();

    let t3 = Instant::now();
    assert!(matches!(
        parse_canvas_json(&json_20k),
        Err(LabelError::LimitExceeded(_))
    ));
    let node_20k = vec![CanvasNode::Image {
        id: "img-huge".into(),
        x: 0.0,
        y: 0.0,
        width: 100.0,
        height: 100.0,
        rotation: 0.0,
        src: uri_20k.clone(),
        dither_algorithm: None,
        dither_threshold: None,
        b1_preparation: None,
        icon_generation: None,
        composition_icon: None,
        extra: BTreeMap::new(),
    }];
    assert!(matches!(
        renderer.render_canvas_nodes(&node_20k, 400, 240, LabelPrintDirection::Top, &vars),
        Err(LabelError::LimitExceeded(_))
    ));
    let mut bad_backup = synthetic_backup_package();
    bad_backup.personal_icons[0].original_png = uri_20k;
    assert!(matches!(
        parse_backup(&serde_json::to_string(&bad_backup).unwrap()),
        Err(LabelError::LimitExceeded(_)) | Err(LabelError::InvalidBackup(_))
    ));
    let tmp_png = std::env::temp_dir().join("label_core_f1_20000x20000.png");
    std::fs::write(&tmp_png, &png_20k).unwrap();
    let load_err = Bitmap1Bit::load_png(&tmp_png);
    let _ = std::fs::remove_file(&tmp_png);
    assert!(matches!(load_err, Err(LabelError::LimitExceeded(_))));
    assert!(t3.elapsed().as_millis() < 250);

    // 3. Node count > MAX_CANVAS_NODES (512)
    let too_many: Vec<Value> = (0..=MAX_CANVAS_NODES)
        .map(|i| json!({"id": format!("r{i}"), "type": "rect", "x": 0, "y": 0, "width": 10, "height": 10}))
        .collect();
    let json_many = json!({"version": 1, "nodes": too_many}).to_string();
    assert!(matches!(
        parse_canvas_json(&json_many),
        Err(LabelError::LimitExceeded(_))
    ));

    // 4. Oversized SVG (> 2 MiB) & degenerate 0x0 SVG
    let huge_svg = format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 10 10\"><!--{}--></svg>",
        "a".repeat(MAX_SVG_SIZE_BYTES + 16)
    );
    let huge_svg_json = json!({
        "version": 1,
        "nodes": [{"id": "s1", "type": "image", "x": 0, "y": 0, "width": 40, "height": 40, "src": huge_svg}]
    })
    .to_string();
    assert!(matches!(
        parse_canvas_json(&huge_svg_json),
        Err(LabelError::LimitExceeded(_))
    ));

    let zero_svg_nodes = vec![CanvasNode::Image {
        id: "s0".into(),
        x: 0.0,
        y: 0.0,
        width: 40.0,
        height: 40.0,
        rotation: 0.0,
        src: r#"<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"></svg>"#.into(),
        dither_algorithm: None,
        dither_threshold: None,
        b1_preparation: None,
        icon_generation: None,
        composition_icon: None,
        extra: BTreeMap::new(),
    }];
    assert!(matches!(
        renderer.render_canvas_nodes(&zero_svg_nodes, 400, 240, LabelPrintDirection::Top, &vars),
        Err(LabelError::InvalidSvg(_))
    ));

    // 5. Giant line.points, extreme coords, oversized canvas dims, rotated scratch overflow, QR/Barcode limits
    let giant_line = json!({
        "version": 1,
        "nodes": [{"id": "l", "type": "line", "points": vec![1.0; MAX_POLYLINE_POINTS + 2]}]
    })
    .to_string();
    assert!(matches!(
        parse_canvas_json(&giant_line),
        Err(LabelError::LimitExceeded(_))
    ));

    let huge_coord = json!({
        "version": 1,
        "nodes": [{"id": "r", "type": "rect", "x": 999999.0, "y": 0.0, "width": 10.0, "height": 10.0}]
    })
    .to_string();
    assert!(matches!(
        parse_canvas_json(&huge_coord),
        Err(LabelError::LimitExceeded(_))
    ));

    assert!(matches!(
        renderer.render_canvas_nodes(&[], 5000, 5000, LabelPrintDirection::Top, &vars),
        Err(LabelError::LimitExceeded(_))
    ));

    let rot_overflow = vec![CanvasNode::Text {
        id: "rot".into(),
        x: 10.0,
        y: 10.0,
        width: 4000.0,
        rotation: 15.0,
        text: "A\n".repeat(12),
        font_size: 512.0,
        font_style: "normal".into(),
        font_family: "Inter".into(),
        align: "left".into(),
        fill: "#000000".into(),
        height: None,
        height_mode: None,
        vertical_align: None,
        extra: BTreeMap::new(),
    }];
    assert!(matches!(
        renderer.render_canvas_nodes(&rot_overflow, 400, 240, LabelPrintDirection::Top, &vars),
        Err(LabelError::LimitExceeded(_))
    ));

    assert!(matches!(
        generate_qr_modules(&"A".repeat(MAX_QR_CONTENT_BYTES + 1), QrEcLevel::M),
        Err(LabelError::LimitExceeded(_))
    ));
    assert!(matches!(
        encode_code128_auto(&"A".repeat(MAX_BARCODE_CONTENT_BYTES + 1)),
        Err(LabelError::LimitExceeded(_))
    ));

    // 6. Malformed JSON must never panic
    for malformed in [
        "",
        "{",
        "null",
        "42",
        r#"{"nodes": "not-an-array"}"#,
        r#"{"version": 1, "nodes": [{"type": "nonexistent"}]}"#,
        r#"{"version": 1, "nodes": [{"type": "text", "fontSize": "abc"}]}"#,
        r#"{"version": 1, "nodes": [{"type": "text", "x": 1e500}]}"#,
    ] {
        let _ = parse_canvas_json(malformed);
        assert!(parse_backup(malformed).is_err());
    }
    for bad_canvas_syntax in [
        "{",
        r#"{"version": 1, "nodes": [{"type": "nonexistent"}]}"#,
        r#"{"version": 1, "nodes": [{"type": "text", "fontSize": "abc"}]}"#,
        r#"{"version": 1, "nodes": [{"type": "text", "x": 1e500}]}"#,
    ] {
        assert!(parse_canvas_json(bad_canvas_syntax).is_err());
    }
}

#[test]
fn f2_embedded_curated_fonts_and_licenses_are_self_contained() {
    assert_eq!(EMBEDDED_CURATED_FONTS.len(), 25);
    let fonts_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("assets")
        .join("fonts");
    let manifest_text = std::fs::read_to_string(fonts_dir.join("manifest.json")).unwrap();
    let manifest_json: Value = serde_json::from_str(&manifest_text).unwrap();
    assert_eq!(manifest_json["fonts"].as_array().unwrap().len(), 25);

    let mut renderer = CanvasRenderer::new(FontStore::embedded_only());
    let vars = BTreeMap::new();
    let strict_opts = RenderOptions {
        missing_font_behavior: MissingFontBehavior::Error,
        ..RenderOptions::b1_ready()
    };

    for meta in EMBEDDED_CURATED_FONTS {
        let lic_path = fonts_dir.join(meta.license_file);
        assert!(
            lic_path.exists() && std::fs::metadata(&lic_path).unwrap().len() > 100,
            "Missing license file for {}: {:?}",
            meta.family,
            lic_path
        );
        for fname in meta.file_names {
            let ttf_path = fonts_dir.join(fname);
            assert!(
                ttf_path.exists() && std::fs::metadata(&ttf_path).unwrap().len() > 5000,
                "Missing font file for {}: {:?}",
                meta.family,
                ttf_path
            );
        }

        let nodes = vec![CanvasNode::Text {
            id: "t".into(),
            x: 16.0,
            y: 40.0,
            width: 340.0,
            rotation: 0.0,
            text: "Café B1 203 DPI".into(),
            font_size: 26.0,
            font_style: "normal".into(),
            font_family: meta.family.into(),
            align: "left".into(),
            fill: "#000000".into(),
            height: None,
            height_mode: None,
            vertical_align: None,
            extra: BTreeMap::new(),
        }];
        let report = renderer
            .render_canvas_nodes_with_report(
                &nodes,
                400,
                240,
                LabelPrintDirection::Top,
                &vars,
                strict_opts,
            )
            .unwrap_or_else(|e| panic!("Embedded curated font {} failed: {e}", meta.family));
        assert!(report.warnings.is_empty(), "Unexpected warning for {}", meta.family);
        assert_eq!(report.font_resolutions[0].source_kind, FontSourceKind::EmbeddedCurated);
        assert!(
            report.bitmap.black_pixel_count() > 50,
            "Embedded curated font {} produced empty ink",
            meta.family
        );
    }
}

#[test]
fn f2_missing_system_font_reports_warning_or_error_deterministically() {
    let mut renderer = CanvasRenderer::new(FontStore::embedded_only());
    let vars = BTreeMap::new();

    // Arial & Courier New are NOT embedded (proprietary Windows fonts).
    // With DeterministicFallback, Arial -> Inter and Courier New -> Courier Prime with clear warning.
    for (req, expected_fb) in [
        ("Arial", "Inter"),
        ("Courier New", "Courier Prime"),
        ("Consolas", "Courier Prime"),
        ("Times New Roman", "Lora"),
    ] {
        let nodes = vec![CanvasNode::Text {
            id: "t".into(),
            x: 20.0,
            y: 60.0,
            width: 320.0,
            rotation: 0.0,
            text: "Teste Fallback".into(),
            font_size: 24.0,
            font_style: "normal".into(),
            font_family: req.into(),
            align: "left".into(),
            fill: "#000000".into(),
            height: None,
            height_mode: None,
            vertical_align: None,
            extra: BTreeMap::new(),
        }];

        let report = renderer
            .render_canvas_nodes_with_report(
                &nodes,
                400,
                240,
                LabelPrintDirection::Top,
                &vars,
                RenderOptions::b1_ready(),
            )
            .expect("deterministic fallback succeeds");
        assert_eq!(report.warnings.len(), 1);
        assert_eq!(report.font_resolutions[0].resolved_family, expected_fb);
        assert_eq!(
            report.font_resolutions[0].source_kind,
            FontSourceKind::DeterministicFallback
        );
        assert!(report.bitmap.black_pixel_count() > 50);

        // Under MissingFontBehavior::Error, missing system/unknown fonts fail cleanly with LabelError::MissingFont.
        let err = renderer.render_canvas_nodes_with_report(
            &nodes,
            400,
            240,
            LabelPrintDirection::Top,
            &vars,
            RenderOptions {
                missing_font_behavior: MissingFontBehavior::Error,
                ..RenderOptions::b1_ready()
            },
        );
        assert!(matches!(err, Err(LabelError::MissingFont(_))));
    }
}

