#![forbid(unsafe_code)]

use label_app::csv_vars::{
    parse_csv_variables, serialize_csv_variables, MAX_CSV_BYTES, MAX_CSV_COLS, MAX_CSV_ROWS,
};
use label_app::geometry::{
    clamp_node_coords, is_node_locked, is_node_visible, node_center_canvas, node_id,
    node_resize_handle_canvas, node_rotate_handle_canvas, node_rotation, node_xy,
    set_node_xy, AlignDirection, AlignDocDirection, DistributeDirection, Vec2,
};
use label_app::html_highlight::{tokenize_html_spans, HtmlTokenKind};
use base64::Engine as _;
use label_app::preview::{
    decode_bounded_image, encode_image_bytes_to_data_uri, render_svg_thumbnail, PreviewMode,
};
use label_app::ui::LabelStudioApp;
use label_app::print::{
    PrintReviewSession, PrintReviewState, PrinterCandidate, PrinterTransportKind,
};
use label_app::dates::{
    add_days_to_calendar_date, calculate_date_fields, format_calendar_date, is_valid_calendar_date,
    parse_formatted_date, parse_iso_date, validate_date_fields_options, CalendarDate,
    DateFieldsOptions,
};
use label_app::qr_wizard::{
    analyze_qr_viability, build_qr_payload, validate_qr_state, QrContactFormat, QrPayloadMode,
    QrWifiAuth, QrWizardState,
};
use label_app::quick_label::{
    build_quick_label_nodes, load_quick_label_png_bytes, prepare_all_quick_label_options,
    prepare_quick_label_option, QuickLabelFields, QuickLabelLayoutId,
};
use label_app::sequences::{
    apply_sequence_to_rows, generate_sequence_values, preview_sequence, validate_sequence_options,
    SequenceApplyMode, SequenceOptions, MAX_SAFE_INT, MAX_SEQUENCE_COUNT,
};
use label_app::about::{about_summary, bundled_fonts, parsed_third_party_crates, THIRD_PARTY_NOTICES_MD};
use label_app::compose::{
    build_label_composition_icon_prompt, build_label_composition_prompt, parse_label_composition,
    to_canvas_nodes, ComposeIconSlotInput,
};
use label_app::icon_prepare::{decode_image_src_to_rgba, format_b1_diagnostics, run_icon_b1_preview};
use label_app::relay_host::{RelayRuntime, RelaySettings};
use label_app::state::{
    sanitize_db_path_label, MaterialConfigDraft, PersonalIconImportRequest, StudioState,
};
use label_assets::frames::frames;
use label_assets::icons::search_curated;
use label_assets::starters::starter_templates;
use label_core::model::{
    parse_canvas_json, IconSource, ImageB1Preparation, LabelCornerStyle, LabelDisplayOrientation,
    LabelMode, MaterialOrigin, MaterialTestStatus, NormalizedIconCrop, RestoreMode,
};
use label_core::qr::QrEcLevel;
use label_core::{CanvasNode, CanvasRenderer, RenderOptions, TextFitResult, MAX_COORD_ABS};
use label_html::HtmlWarningCode;
use label_store::BasketItemStatus;
use std::collections::{BTreeMap, VecDeque};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

#[test]
fn store_opens_creates_lists_renames_saves_and_persists_templates() {
    let dir = tempfile::tempdir().expect("tempdir");
    let db_path = dir.path().join("studio-test.db");

    // Verify default %APPDATA% path API is non-empty and ends with label-store.db
    let default_path = label_store::default_db_path().expect("default_db_path");
    assert!(default_path.ends_with("label-store.db"));

    {
        let mut state = StudioState::open_path(&db_path, None).expect("open_path");
        assert_eq!(state.templates.len(), 1);
        assert_eq!(state.canvas_dims(), (400, 240));
        assert!(state.preview.is_some());

        let created = state.create_blank_template("Etiqueta Café & Maçã").expect("create");
        assert_eq!(state.templates.len(), 2);
        assert_eq!(state.active_template_id.as_deref(), Some(created.id.as_str()));

        let txt_id = state.add_text(Some("Atenção: Café №1"));
        assert!(!txt_id.is_empty());
        assert!(state.is_dirty);

        state.save_active_template().expect("save_active_template");
        assert!(!state.is_dirty);

        state
            .rename_active_template("Etiqueta Café Revisada")
            .expect("rename");
    }

    // Reopen from disk to confirm persistence
    let reopened = StudioState::open_path(&db_path, None).expect("reopen");
    assert_eq!(reopened.templates.len(), 2);
    assert!(reopened
        .templates
        .iter()
        .any(|t| t.name == "Etiqueta Café Revisada"));
}

#[test]
fn starter_templates_b1_preview_matches_label_core_bit_for_bit() {
    let mut state = StudioState::open_in_memory(None).expect("open_in_memory");
    let mut reference_renderer = CanvasRenderer::default();
    let empty_vars = BTreeMap::new();

    let mut checked = 0usize;
    for starter in starter_templates() {
        let tpl = starter.to_template().expect("starter to_template");
        if tpl.mode != LabelMode::Canvas {
            continue;
        }
        state.load_template_in_memory(&tpl).expect("load_template_in_memory");

        let app_snap = state.preview.as_ref().expect("app preview snapshot");
        let ref_b1 = reference_renderer
            .render_label_with_options(&tpl, &empty_vars, RenderOptions::b1_ready())
            .expect("reference render");

        assert_eq!(
            app_snap.b1_bitmap.width, ref_b1.width,
            "width mismatch for starter {}",
            starter.id
        );
        assert_eq!(
            app_snap.b1_bitmap.height, ref_b1.height,
            "height mismatch for starter {}",
            starter.id
        );
        assert_eq!(
            app_snap.b1_bitmap.data, ref_b1.data,
            "B1 bitmap byte parity mismatch for starter {}",
            starter.id
        );

        // Toggle preview mode and confirm underlying B1 bitmap does not diverge
        state.preview_mode = PreviewMode::Tonal;
        assert_eq!(
            state.preview.as_ref().unwrap().b1_bitmap.data,
            ref_b1.data
        );
        state.preview_mode = PreviewMode::B1;
        checked += 1;
    }
    assert!(checked >= 10, "expected >= 10 canvas starter templates, got {checked}");
}

#[test]
fn all_element_types_icons_frames_and_image_import_work_offline() {
    let mut state = StudioState::open_in_memory(None).expect("open_in_memory");
    state.create_blank_template("Elementos").expect("blank");

    let txt_id = state.add_text(Some("Órgão & Café"));
    let rect_id = state.add_rect();
    let circle_id = state.add_circle();
    let line_id = state.add_line();
    let qr_id = state.add_qr(Some("https://niimbot.local/b1"));
    let bc_id = state.add_barcode(Some("7891000100103"));
    assert_eq!(state.nodes.len(), 6);
    assert!(state.nodes.iter().any(|n| node_id(n) == txt_id));
    assert!(state.nodes.iter().any(|n| node_id(n) == rect_id));
    assert!(state.nodes.iter().any(|n| node_id(n) == circle_id));
    assert!(state.nodes.iter().any(|n| node_id(n) == line_id));
    assert!(state.nodes.iter().any(|n| node_id(n) == qr_id));
    assert!(state.nodes.iter().any(|n| node_id(n) == bc_id));

    // Accent-insensitive pt-BR curated icon search + thumbnail rasterization + insertion
    let icons = search_curated("coracao", None);
    assert!(!icons.is_empty(), "curated icon search should match 'coracao'");
    let (thumb_rgba, tw, th) = render_svg_thumbnail(&icons[0].svg, 48).expect("svg thumb");
    assert_eq!((tw, th), (48, 48));
    assert_eq!(thumb_rgba.len(), 48 * 48 * 4);
    let icon_node_id = state.insert_curated_icon(&icons[0].id).expect("insert icon");
    assert!(state.nodes.iter().any(|n| node_id(n) == icon_node_id));

    // Frame insertion for 400x240
    let first_frame = frames()
        .iter()
        .find(|f| f.nodes.contains_key("400x240"))
        .expect("400x240 frame");
    let frame_ids = state.insert_frame(&first_frame.id).expect("insert frame");
    assert!(!frame_ids.is_empty());

    // Synthetic PNG image upload encoding
    let mut img = image::RgbaImage::new(24, 16);
    for p in img.pixels_mut() {
        *p = image::Rgba([0, 0, 0, 255]);
    }
    let mut png_bytes = Vec::new();
    {
        use image::ImageEncoder as _;
        image::codecs::png::PngEncoder::new(&mut png_bytes)
            .write_image(img.as_raw(), 24, 16, image::ExtendedColorType::Rgba8)
            .unwrap();
    }
    let (uri, iw, ih) = encode_image_bytes_to_data_uri(&png_bytes, "teste.png").expect("png uri");
    assert_eq!((iw, ih), (24, 16));
    assert!(uri.starts_with("data:image/png;base64,"));
    let img_id = state.add_image_data_uri(uri, iw, ih);
    assert!(state.nodes.iter().any(|n| node_id(n) == img_id));

    let snap = state.preview.as_ref().expect("preview after inserts");
    assert!(snap.black_pixels > 0);
}

#[test]
fn pointer_drag_resize_rotate_inline_edit_and_undo_redo() {
    let mut state = StudioState::open_in_memory(None).expect("open_in_memory");
    state.create_blank_template("Pointer").expect("blank");

    let rect_id = state.add_rect();
    let (rx0, ry0) = node_xy(state.nodes.iter().find(|n| node_id(n) == rect_id).unwrap());

    // Drag move rect by (+20, +15)
    let hit = Vec2::new(rx0 as f32 + 20.0, ry0 as f32 + 20.0);
    state.handle_canvas_pointer(hit, true, false, false, false);
    state.handle_canvas_pointer(Vec2::new(hit.x + 20.0, hit.y + 15.0), false, true, false, false);
    state.handle_canvas_pointer(Vec2::new(hit.x + 20.0, hit.y + 15.0), false, false, false, false);

    let (rx1, ry1) = node_xy(state.nodes.iter().find(|n| node_id(n) == rect_id).unwrap());
    assert!((rx1 - (rx0 + 20.0)).abs() < 1e-3);
    assert!((ry1 - (ry0 + 15.0)).abs() < 1e-3);

    // Resize via bottom-right handle
    let rh = node_resize_handle_canvas(state.primary_selected_node().unwrap());
    state.handle_canvas_pointer(rh, true, false, false, false);
    state.handle_canvas_pointer(Vec2::new(rh.x + 30.0, rh.y + 12.0), false, true, false, false);
    state.handle_canvas_pointer(Vec2::new(rh.x + 30.0, rh.y + 12.0), false, false, false, false);
    match state.primary_selected_node().unwrap() {
        CanvasNode::Rect { width, height, .. } => {
            assert!(*width > 120.0);
            assert!(*height > 64.0);
        }
        other => panic!("expected Rect, got {other:?}"),
    }

    // Rotate via rotate handle (with Shift 15-deg snap)
    let node_now = state.primary_selected_node().unwrap().clone();
    let roth = node_rotate_handle_canvas(&node_now);
    let center = node_center_canvas(&node_now);
    state.handle_canvas_pointer(roth, true, false, false, false);
    state.handle_canvas_pointer(
        Vec2::new(center.x + 50.0, center.y),
        false,
        true,
        false,
        true,
    );
    state.handle_canvas_pointer(
        Vec2::new(center.x + 50.0, center.y),
        false,
        false,
        false,
        true,
    );
    let rot = node_rotation(state.primary_selected_node().unwrap());
    assert!((rot - 90.0).abs() < 1e-3, "expected 90 deg, got {rot}");

    // Undo restores pre-rotate -> pre-resize -> pre-move
    assert!(state.undo());
    assert!((node_rotation(state.nodes.iter().find(|n| node_id(n) == rect_id).unwrap()) - 0.0).abs() < 1e-3);
    assert!(state.undo());
    assert!(state.undo());
    let (rx_undo, _) = node_xy(state.nodes.iter().find(|n| node_id(n) == rect_id).unwrap());
    assert!((rx_undo - rx0).abs() < 1e-3);
    assert!(state.redo());

    // Double-click text opens inline edit
    let txt_id = state.add_text(Some("Texto acentuado: ÉéÇç"));
    let (tx, ty) = node_xy(state.nodes.iter().find(|n| node_id(n) == txt_id).unwrap());
    state.handle_canvas_pointer(Vec2::new(tx as f32 + 12.0, ty as f32 + 10.0), false, false, true, false);
    assert_eq!(state.inline_edit_node_id.as_deref(), Some(txt_id.as_str()));

    // Copy & paste
    state.copy_selected();
    let pasted = state.paste_selected();
    assert_eq!(pasted.len(), 1);
    assert_ne!(pasted[0], txt_id);
}

#[test]
fn layers_visibility_lock_and_alignment_work() {
    let mut state = StudioState::open_in_memory(None).expect("open_in_memory");
    state.create_blank_template("Layers").expect("blank");

    let a = state.add_rect();
    let b = state.add_rect();
    let c = state.add_rect();

    // Order is [a, b, c]; move_to_back moves c to index 0
    assert!(state.move_to_back(&c));
    assert_eq!(node_id(&state.nodes[0]), c);
    assert!(state.move_forward(&c));
    assert_eq!(node_id(&state.nodes[1]), c);

    // Hide all visible shapes -> black pixel count drops to 0
    let before_black = state.preview.as_ref().unwrap().black_pixels;
    assert!(before_black > 0);
    for id in [&a, &b, &c] {
        state.toggle_visible(id);
    }
    assert!(!is_node_visible(&state.nodes[0]));
    assert_eq!(state.preview.as_ref().unwrap().black_pixels, 0);

    // Show back
    for id in [&a, &b, &c] {
        state.toggle_visible(id);
    }
    assert_eq!(state.preview.as_ref().unwrap().black_pixels, before_black);

    // Lock a -> delete_selected skips it, drag skips it
    state.toggle_locked(&a);
    assert!(is_node_locked(state.nodes.iter().find(|n| node_id(n) == a).unwrap()));
    state.select_only(&a);
    assert_eq!(state.delete_selected(), 0);
    assert!(state.nodes.iter().any(|n| node_id(n) == a));

    // Align b and c to document and each other
    state.selected_ids = vec![a.clone(), b.clone(), c.clone()];
    assert!(state.align_to_document(AlignDocDirection::CenterH));
    assert!(state.align_selected(AlignDirection::Top));
    let (bx, _) = node_xy(state.nodes.iter().find(|n| node_id(n) == b).unwrap());
    let (cx, _) = node_xy(state.nodes.iter().find(|n| node_id(n) == c).unwrap());
    assert!((bx - cx).abs() < 1e-3);

    // Distribute horizontally across 3 unlocked rects
    state.toggle_locked(&a);
    state.update_primary_node_live(|_| {});
    // Spread positions first
    state.select_only(&a);
    state.nudge_selected(-80.0, 0.0);
    state.select_only(&c);
    state.nudge_selected(80.0, 0.0);
    state.selected_ids = vec![a, b, c];
    assert!(state.distribute_selected(DistributeDirection::Horizontal));
}

#[test]
fn assisted_text_fit_adjusts_long_text_inside_region() {
    let mut state = StudioState::open_in_memory(None).expect("open_in_memory");
    state.create_blank_template("TextFit").expect("blank");

    let id = state.add_text(Some("Café Especial Torra Média 250g"));
    state.update_primary_node_with_undo(|n| {
        if let CanvasNode::Text {
            font_size,
            width,
            height,
            ..
        } = n
        {
            *font_size = 48.0;
            *width = 200.0;
            *height = Some(90.0);
        }
    });

    let res = state
        .run_assisted_text_fit_on_selected()
        .expect("assisted text fit result");
    match res {
        label_core::TextFitResult::Fit { font_size, .. } => {
            assert!(font_size < 48);
            if let CanvasNode::Text {
                font_size: new_fs, ..
            } = state.nodes.iter().find(|n| node_id(n) == id).unwrap()
            {
                assert_eq!(*new_fs, font_size as f64);
            }
        }
        other => panic!("expected TextFitResult::Fit, got {other:?}"),
    }
}

#[test]
fn obs2_coordinates_and_line_points_clamp_to_label_core_max_coord() {
    let mut state = StudioState::open_in_memory(None).expect("open_in_memory");
    state.create_blank_template("CoordBounds").expect("blank");

    let rect_id = state.add_rect();
    state.update_primary_node_with_undo(|n| {
        set_node_xy(n, 99_999.0, -50_000.0);
    });
    let rect_node = state.nodes.iter().find(|n| node_id(n) == rect_id).unwrap();
    let (rx, ry) = node_xy(rect_node);
    assert_eq!(rx, MAX_COORD_ABS);
    assert_eq!(ry, -MAX_COORD_ABS);

    let line_id = state.add_line();
    state.update_primary_node_with_undo(|n| {
        if let CanvasNode::Line { x, y, points, .. } = n {
            *x = f64::NAN;
            *y = f64::INFINITY;
            points[2] = 50_000.0;
            points[3] = -25_000.0;
        }
    });
    let line_node = state.nodes.iter().find(|n| node_id(n) == line_id).unwrap();
    match line_node {
        CanvasNode::Line { x, y, points, .. } => {
            assert_eq!(*x, 0.0);
            assert_eq!(*y, 0.0);
            assert_eq!(points[2], MAX_COORD_ABS);
            assert_eq!(points[3], -MAX_COORD_ABS);
        }
        other => panic!("expected Line, got {other:?}"),
    }

    let mut stray = line_node.clone();
    if let CanvasNode::Line { x, points, .. } = &mut stray {
        *x = -90_000.0;
        points[0] = 20_000.0;
    }
    clamp_node_coords(&mut stray);
    assert_eq!(node_xy(&stray).0, -MAX_COORD_ABS);

    // Resulting serialized canvas_json must pass label-core validation without error
    let cj = state.serialize_canvas_json();
    let parsed = parse_canvas_json(&cj).expect("clamped canvas_json must validate in label-core");
    assert_eq!(parsed.len(), 2);
}

#[test]
fn obs3_db_path_label_never_exposes_os_username() {
    assert_eq!(sanitize_db_path_label(":memory:"), ":memory:");
    assert_eq!(
        sanitize_db_path_label("qa-db/niimbot-qa-1.db"),
        "qa-db/niimbot-qa-1.db"
    );
    let win_temp = sanitize_db_path_label(
        r"C:\Users\pessoa_real\AppData\Local\Temp\niimbot-qa-1.db",
    );
    assert!(!win_temp.contains("pessoa_real"));
    assert_eq!(win_temp, r"<temp>\niimbot-qa-1.db");

    let win_roam = sanitize_db_path_label(
        r"C:\Users\pessoa_real\AppData\Roaming\niimbot\label-store.db",
    );
    assert!(!win_roam.contains("pessoa_real"));
    assert_eq!(win_roam, r"%APPDATA%\niimbot\label-store.db");

    let mac_home = sanitize_db_path_label("/Users/pessoa_real/Library/label-store.db");
    assert!(!mac_home.contains("pessoa_real"));
    assert!(mac_home.starts_with("~/"));
}

#[test]
fn gallery_all_24_starters_duplicate_favorite_versions_restore_and_autodraft() {
    let dir = tempfile::tempdir().expect("tempdir");
    let db_path = dir.path().join("marco2-models.db");

    let all_starters = starter_templates();
    assert_eq!(all_starters.len(), 24, "expected 24 initial starter templates");

    let tpl_id = {
        let mut state = StudioState::open_path(&db_path, None).expect("open_path");
        for starter in all_starters {
            let created = state
                .create_from_starter(&starter.id)
                .unwrap_or_else(|e| panic!("failed to create from starter {}: {e}", starter.id));
            assert!(!created.id.is_empty());
            assert!(
                !state.versions_cache.is_empty(),
                "starter {} should have initial v1 version",
                starter.id
            );
        }

        // Duplicate active template and verify unique copy name + favorite toggle
        let dup1 = state.duplicate_active_template().expect("duplicate 1");
        assert!(dup1.name.starts_with("Cópia de "));
        let dup2 = state.duplicate_template(&dup1.id).expect("duplicate 2");
        assert_ne!(dup1.id, dup2.id);
        assert_ne!(dup1.name, dup2.name);

        let fav = state.toggle_template_favorite(&dup1.id).expect("fav");
        assert!(fav);

        // Delete dup2 cleanly
        let prev_len = state.templates.len();
        state.delete_template_by_id(&dup2.id).expect("delete dup2");
        assert_eq!(state.templates.len(), prev_len - 1);

        // Select dup1, create v1 -> edit -> save v2 -> edit -> save v3 -> restore v1
        state.select_template(&dup1.id).expect("select dup1");
        let v1_nodes_len = state.nodes.len();
        state.add_text(Some("Texto v2"));
        state.save_active_template().expect("save v2");
        state.add_rect();
        state.save_active_template().expect("save v3");

        let versions = state.versions_cache.clone();
        assert!(versions.len() >= 3);
        let v1 = versions
            .iter()
            .min_by_key(|v| v.version_number)
            .expect("v1");
        let restored_ver = state.restore_version(&v1.id).expect("restore v1");
        assert!(restored_ver.version_number >= 4);
        assert_eq!(state.nodes.len(), v1_nodes_len);

        // Mutate without saving -> auto-draft must persist across reopen
        state.add_text(Some("Rascunho Automático"));
        assert!(state.is_dirty);
        dup1.id
    };

    let mut reopened = StudioState::open_path(&db_path, None).expect("reopen");
    reopened.select_template(&tpl_id).expect("select with draft");
    assert!(reopened.has_restored_draft);
    assert!(reopened.is_dirty);
    assert!(reopened
        .nodes
        .iter()
        .any(|n| matches!(n, CanvasNode::Text { text, .. } if text == "Rascunho Automático")));

    reopened.revert_active_template().expect("revert draft");
    assert!(!reopened.has_restored_draft);
    assert!(!reopened.is_dirty);
}

#[test]
fn html_mode_live_1bit_preview_css_warnings_highlighter_and_csv_support() {
    let dir = tempfile::tempdir().expect("tempdir");
    let db_path = dir.path().join("marco2-html.db");

    {
        let mut state = StudioState::open_path(&db_path, None).expect("open_path");
        let html_tpl = state
            .create_blank_template_with_options(
                "Etiqueta HTML Teste",
                LabelMode::Html,
                "simple-50x30",
            )
            .expect("create html template");
        assert_eq!(state.active_mode, LabelMode::Html);
        assert!(state.html_validation.is_within_supported_profile());

        // Set HTML containing out-of-profile CSS features: <table>, filter, position: sticky, :has(), writing-mode
        let html_with_warnings = r#"
<style>
  body { width: 400px; height: 240px; background: #fff; color: #000; font-family: Inter, Arial; padding: 10px; }
  .box { filter: blur(1px); position: sticky; writing-mode: vertical-rl; }
  .box:has(span) { border: 2px solid #000; }
  /* comentário */
</style>
<div class="box"><span>{{produto}}</span></div>
<table><tr><td>Lote:</td><td>{{lote}}</td></tr></table>
"#;
        state.set_html_content(html_with_warnings.to_string());

        // Non-blocking warnings must be present AND 1-bit B1 preview must still render!
        let codes: Vec<_> = state
            .html_validation
            .warnings
            .iter()
            .map(|w| w.code)
            .collect();
        assert!(codes.contains(&HtmlWarningCode::TableElement));
        assert!(codes.contains(&HtmlWarningCode::CssFilter));
        assert!(codes.contains(&HtmlWarningCode::PositionSticky));
        assert!(codes.contains(&HtmlWarningCode::SelectorHas));
        assert!(codes.contains(&HtmlWarningCode::WritingMode));

        let snap_before = state
            .preview
            .as_ref()
            .expect("HTML preview must render even with non-blocking CSS warnings")
            .clone();
        assert_eq!(snap_before.b1_bitmap.width, 384);
        assert_eq!(snap_before.b1_bitmap.height, 240);
        assert!(snap_before.black_pixels > 0);
        assert!(snap_before
            .b1_bitmap
            .data
            .iter()
            .all(|&b| b == 0 || b == 255));

        // Syntax highlighter must cover entire UTF-8 string and identify tags, CSS, comments, placeholders
        let spans = tokenize_html_spans(html_with_warnings);
        let covered: usize = spans.iter().map(|(r, _)| r.len()).sum();
        assert_eq!(covered, html_with_warnings.len());
        assert!(spans.iter().any(|(_, k)| *k == HtmlTokenKind::TagName));
        assert!(spans.iter().any(|(_, k)| *k == HtmlTokenKind::CssProperty));
        assert!(spans.iter().any(|(_, k)| *k == HtmlTokenKind::Comment));
        assert!(spans.iter().any(|(_, k)| *k == HtmlTokenKind::Placeholder));

        // Import CSV with multiple rows, verify row switching updates live bitmap, and persist
        let csv_input = "produto,lote\n\"Café, Torra Média\",L-001\nChá Mate Forte Extra,L-999";
        let row_count = state.import_csv_text(csv_input).expect("import csv");
        assert_eq!(row_count, 2);
        assert_eq!(
            state.variable_values.get("produto").map(String::as_str),
            Some("Café, Torra Média")
        );
        let row0_bmp = state.preview.as_ref().unwrap().b1_bitmap.data.clone();

        state.select_print_row(1);
        assert_eq!(
            state.variable_values.get("produto").map(String::as_str),
            Some("Chá Mate Forte Extra")
        );
        let row1_bmp = state.preview.as_ref().unwrap().b1_bitmap.data.clone();
        assert_ne!(
            row0_bmp, row1_bmp,
            "switching CSV row must update the live 1-bit B1 bitmap"
        );

        state.save_active_template().expect("save html template");

        // Verify HTML auto-draft persistence before reopen
        state.set_html_content("<div>{{produto}} Rascunho</div>".to_string());
        assert!(state.is_dirty);

        let parsed_csv = parse_csv_variables(&serialize_csv_variables(
            &state.template_variables,
            &state.print_rows,
            &state.variable_values,
        ))
        .expect("round-trip CSV");
        assert_eq!(parsed_csv.print_rows.len(), 2);

        let _ = html_tpl.id;
    }

    let mut reopened = StudioState::open_path(&db_path, None).expect("reopen html db");
    let html_id = reopened
        .templates
        .iter()
        .find(|t| t.mode == LabelMode::Html)
        .expect("saved html template")
        .id
        .clone();
    reopened.select_template(&html_id).expect("select html");
    assert!(reopened.has_restored_draft);
    assert!(reopened.active_html.contains("Rascunho"));
    assert_eq!(reopened.print_rows.len(), 2);
}

#[test]
fn c1_csv_rejects_unclosed_quotes_and_limits_and_warns_on_column_mismatch() {
    // 1. Unclosed quote -> Err
    let unclosed = "produto,lote\n\"Café sem fim,L1";
    let err = parse_csv_variables(unclosed).unwrap_err();
    assert!(
        err.to_lowercase().contains("aspas abertas"),
        "expected unclosed quote error, got: {err}"
    );

    // 2. Column mismatch (too few / too many columns) -> Ok with pt-BR warnings
    let mismatched = "produto,lote\nCafé\nChá,L2,EXTRA";
    let parsed = parse_csv_variables(mismatched).expect("mismatched columns should warn, not fail");
    assert_eq!(parsed.print_rows.len(), 2);
    assert_eq!(parsed.warnings.len(), 2);
    assert!(parsed.warnings[0].contains("1 coluna(s), esperado 2"));
    assert!(parsed.warnings[1].contains("3 coluna(s), esperado 2"));
    assert_eq!(parsed.print_rows[0].get("lote").map(String::as_str), Some(""));
    assert_eq!(parsed.print_rows[1].get("lote").map(String::as_str), Some("L2"));

    // 3. Column ceiling (> MAX_CSV_COLS = 64)
    let too_many_cols = (0..=MAX_CSV_COLS)
        .map(|i| format!("c{i}"))
        .collect::<Vec<_>>()
        .join(",");
    let col_err = parse_csv_variables(&too_many_cols).unwrap_err();
    assert!(col_err.contains(&MAX_CSV_COLS.to_string()), "got: {col_err}");

    // 4. Row ceiling (> MAX_CSV_ROWS = 5000)
    let mut too_many_rows = String::from("a\n");
    for i in 0..=MAX_CSV_ROWS {
        too_many_rows.push_str(&format!("{i}\n"));
    }
    let row_err = parse_csv_variables(&too_many_rows).unwrap_err();
    assert!(row_err.contains(&MAX_CSV_ROWS.to_string()), "got: {row_err}");

    // 5. Byte ceiling (> 5 MB)
    let oversized = "a\n".to_string() + &"x".repeat(MAX_CSV_BYTES);
    let byte_err = parse_csv_variables(&oversized).unwrap_err();
    assert!(byte_err.contains("5 MB"), "got: {byte_err}");
}

#[derive(Default)]
struct MockTransportLog {
    connect_count: usize,
    packet_count: usize,
    commands: Vec<u8>,
    closed: bool,
    write_threads: Vec<std::thread::ThreadId>,
}

struct MockGate {
    notify: std::sync::mpsc::Sender<()>,
    release: Mutex<Option<std::sync::mpsc::Receiver<()>>>,
}

impl MockGate {
    fn pair() -> (
        Self,
        std::sync::mpsc::Receiver<()>,
        std::sync::mpsc::Sender<()>,
    ) {
        let (notify_tx, notify_rx) = std::sync::mpsc::channel();
        let (release_tx, release_rx) = std::sync::mpsc::channel();
        (
            Self {
                notify: notify_tx,
                release: Mutex::new(Some(release_rx)),
            },
            notify_rx,
            release_tx,
        )
    }

    fn wait(&self) {
        let _ = self.notify.send(());
        if let Some(rx) = self.release.lock().expect("gate lock").take() {
            let _ = rx.recv();
        }
    }
}

struct MockB1Transport {
    log: Arc<Mutex<MockTransportLog>>,
    replies: VecDeque<Vec<u8>>,
    fail_on_write: Option<usize>,
    writes_this_conn: usize,
    a3_polls: u16,
    gate_on_write_step: Option<(usize, MockGate)>,
    gate_on_close: Option<MockGate>,
}

impl MockB1Transport {
    fn new(log: Arc<Mutex<MockTransportLog>>, fail_on_write: Option<usize>) -> Self {
        Self {
            log,
            replies: VecDeque::new(),
            fail_on_write,
            writes_this_conn: 0,
            a3_polls: 0,
            gate_on_write_step: None,
            gate_on_close: None,
        }
    }

    fn make_reply(command: u8, data: &[u8]) -> Vec<u8> {
        let len = data.len() as u8;
        let chk = data.iter().fold(command ^ len, |acc, &b| acc ^ b);
        let mut frame = Vec::with_capacity(data.len() + 7);
        frame.extend_from_slice(&[0x55, 0x55, command, len]);
        frame.extend_from_slice(data);
        frame.push(chk);
        frame.extend_from_slice(&[0xaa, 0xaa]);
        frame
    }
}

#[async_trait::async_trait]
impl label_printer::Transport for MockB1Transport {
    async fn write(
        &mut self,
        frame: &label_printer::WireFrame,
        _: Duration,
    ) -> Result<(), label_printer::Error> {
        self.writes_this_conn += 1;
        let bytes = frame.as_bytes();
        let cmd = bytes[2 + usize::from(bytes[0] == 0x03)];
        {
            let mut log = self.log.lock().expect("mock lock");
            log.packet_count += 1;
            log.commands.push(cmd);
            log.write_threads.push(std::thread::current().id());
        }
        if let Some((step, _)) = &self.gate_on_write_step {
            if self.writes_this_conn == *step {
                if let Some((_, gate)) = self.gate_on_write_step.take() {
                    gate.wait();
                }
            }
        }
        if self.fail_on_write == Some(self.writes_this_conn) {
            return Err(label_printer::Error::Disconnected);
        }
        let reply = match cmd {
            0xc1 => Some(Self::make_reply(0xc2, &[1])),
            0x40 => Some(Self::make_reply(0x48, &[0x10, 0x00])),
            0x21 => Some(Self::make_reply(0x31, &[1])),
            0x23 => Some(Self::make_reply(0x33, &[1])),
            0x01 => Some(Self::make_reply(0x02, &[1])),
            0x03 => Some(Self::make_reply(0x04, &[1])),
            0x13 => Some(Self::make_reply(0x14, &[1])),
            0xe3 => Some(Self::make_reply(0xe4, &[1])),
            0xa3 => {
                self.a3_polls = self.a3_polls.saturating_add(1);
                let [hi, lo] = self.a3_polls.to_be_bytes();
                Some(Self::make_reply(0xb3, &[hi, lo, 100, 100]))
            }
            0xf3 => Some(Self::make_reply(0xf4, &[1])),
            0x83..=0x85 => None,
            other => panic!("unexpected NIIMBOT B1 command 0x{other:02x}"),
        };
        if let Some(r) = reply {
            self.replies.push_back(r);
        }
        Ok(())
    }

    async fn read(&mut self, _: Duration) -> Result<Vec<u8>, label_printer::Error> {
        match self.replies.pop_front() {
            Some(r) => Ok(r),
            None => Err(label_printer::Error::Timeout),
        }
    }

    async fn close(&mut self) -> Result<(), label_printer::Error> {
        self.log.lock().expect("mock lock").closed = true;
        if let Some(gate) = self.gate_on_close.take() {
            gate.wait();
        }
        Ok(())
    }
}

fn test_runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .expect("tokio runtime")
}

fn mock_candidate() -> PrinterCandidate {
    PrinterCandidate {
        kind: PrinterTransportKind::Serial,
        id: "MOCK-COM3".to_string(),
        label: "NIIMBOT B1 Mock (MOCK-COM3)".to_string(),
    }
}

#[test]
fn print_security_mock_transport_enforces_explicit_confirmation_cancel_single_job_and_no_auto_retry() {
    let rt = test_runtime();

    // 1. Sem ação do operador => 0 pacotes e 0 conexões
    {
        let mut state = StudioState::open_in_memory(Some("starter-box")).expect("open");
        let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
        session.set_candidates(vec![mock_candidate()]);
        assert_eq!(session.status, PrintReviewState::AwaitingOperatorAction);
        assert!(session.entries[0].packet_count > 10);
        // Drop session without operator action -> 0 packets, 0 connections
        let log = Arc::new(Mutex::new(MockTransportLog::default()));
        assert_eq!(log.lock().unwrap().packet_count, 0);
        assert_eq!(log.lock().unwrap().connect_count, 0);
    }

    // 2. Cancelar => 0 pacotes mesmo tentando enviar depois
    {
        let mut state = StudioState::open_in_memory(Some("starter-box")).expect("open");
        let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
        session.set_candidates(vec![mock_candidate()]);
        session.cancel();
        assert_eq!(
            session.status,
            PrintReviewState::Cancelled { sent_labels: 0 }
        );

        let log = Arc::new(Mutex::new(MockTransportLog::default()));
        let log_c = Arc::clone(&log);
        let res = session.confirm_and_send_with_connector(
            &rt,
            move |_| {
                log_c.lock().unwrap().connect_count += 1;
                Ok(MockB1Transport::new(Arc::clone(&log_c), None))
            },
            Some(&mut state.store),
        );
        assert!(res.is_err());
        assert_eq!(log.lock().unwrap().connect_count, 0);
        assert_eq!(log.lock().unwrap().packet_count, 0);
    }

    // 3. Segundo clique / duplo clique => no máximo 1 job
    {
        let mut state = StudioState::open_in_memory(Some("starter-box")).expect("open");
        let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
        session.set_candidates(vec![mock_candidate()]);

        let log = Arc::new(Mutex::new(MockTransportLog::default()));
        let log_1 = Arc::clone(&log);
        let first = session
            .confirm_and_send_with_connector(
                &rt,
                move |_| {
                    log_1.lock().unwrap().connect_count += 1;
                    Ok(MockB1Transport::new(Arc::clone(&log_1), None))
                },
                Some(&mut state.store),
            )
            .expect("first print");
        assert_eq!(first, 1);
        assert!(matches!(
            session.status,
            PrintReviewState::Completed { printed_labels: 1 }
        ));

        // Second click on same review session must be rejected without touching transport
        let log_2 = Arc::clone(&log);
        let second = session.confirm_and_send_with_connector(
            &rt,
            move |_| {
                log_2.lock().unwrap().connect_count += 1;
                Ok(MockB1Transport::new(Arc::clone(&log_2), None))
            },
            Some(&mut state.store),
        );
        assert!(second.is_err());
        assert_eq!(log.lock().unwrap().connect_count, 1);
        assert!(log.lock().unwrap().packet_count > 10);
        let hist = state.store.get_print_history(1, 10).unwrap();
        assert_eq!(hist.total, 1);
        assert!(hist.items[0].success);
    }

    // 4. Falha de transporte não reimprime sozinha (nem continua o lote)
    {
        let mut state = StudioState::open_in_memory(None).expect("open");
        state
            .create_blank_template_with_options("Lote Falha", LabelMode::Html, "simple-50x30")
            .expect("html");
        state
            .import_csv_text("titulo,subtitulo,lote\nItem A,Sub A,L1\nItem B,Sub B,L2")
            .expect("csv");
        let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
        session.set_candidates(vec![mock_candidate()]);

        let log = Arc::new(Mutex::new(MockTransportLog::default()));
        let log_1 = Arc::clone(&log);
        let res = session.confirm_and_send_with_connector(
            &rt,
            move |_| {
                log_1.lock().unwrap().connect_count += 1;
                Ok(MockB1Transport::new(Arc::clone(&log_1), Some(3)))
            },
            Some(&mut state.store),
        );
        assert!(res.is_err());
        assert!(matches!(session.status, PrintReviewState::Failed(_)));
        assert_eq!(log.lock().unwrap().connect_count, 1);
        assert_eq!(log.lock().unwrap().packet_count, 3);
        // Subsequent click on the failed session is also rejected (no auto/accidental reprint)
        let log_2 = Arc::clone(&log);
        let retry = session.confirm_and_send_with_connector(
            &rt,
            move |_| {
                log_2.lock().unwrap().connect_count += 1;
                Ok(MockB1Transport::new(Arc::clone(&log_2), None))
            },
            Some(&mut state.store),
        );
        assert!(retry.is_err());
        assert_eq!(log.lock().unwrap().connect_count, 1);
    }

    // 5. Lote CSV: seleção por linha + carrossel + 1 confirmação declarando quantidade
    {
        let mut state = StudioState::open_in_memory(None).expect("open");
        state
            .create_blank_template_with_options("Lote OK", LabelMode::Html, "simple-50x30")
            .expect("html");
        state
            .import_csv_text("titulo,subtitulo,lote\nUm,A,L1\nDois,B,L2\nTres,C,L3")
            .expect("csv");
        let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
        session.set_candidates(vec![mock_candidate()]);
        assert_eq!(session.entries.len(), 3);
        assert_eq!(session.selected_count(), 3);

        // Deselect row 2 and set copies = 2 -> 2 selected rows * 2 copies = 4 labels total
        session.entries[1].selected = false;
        session.copies = 2;
        session.recompute_offline_jobs().expect("recompute");
        session.carousel_index = 2;
        assert_eq!(session.selected_count(), 2);
        assert_eq!(session.total_copies_to_print(), 4);

        let log = Arc::new(Mutex::new(MockTransportLog::default()));
        let log_c = Arc::clone(&log);
        let printed = session
            .confirm_and_send_with_connector(
                &rt,
                move |_| {
                    log_c.lock().unwrap().connect_count += 1;
                    Ok(MockB1Transport::new(Arc::clone(&log_c), None))
                },
                Some(&mut state.store),
            )
            .expect("batch print");
        assert_eq!(printed, 4);
        assert_eq!(log.lock().unwrap().connect_count, 2);
    }
}

#[test]
fn m1_async_print_batch_cancel_midway_double_click_failure_and_nonblocking_ui() {
    let rt = test_runtime();

    // 1. Cancelar depois da etiqueta 1 de 3 => etiquetas 2 e 3 NÃO são enviadas (packet_count confere)
    {
        let mut state = StudioState::open_in_memory(None).expect("open");
        state
            .create_blank_template_with_options("Lote Cancel Meio", LabelMode::Html, "simple-50x30")
            .expect("html");
        state
            .import_csv_text("titulo,subtitulo,lote\nEtiqueta 1,A,L1\nEtiqueta 2,B,L2\nEtiqueta 3,C,L3")
            .expect("csv");
        let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
        session.set_candidates(vec![mock_candidate()]);
        assert_eq!(session.entries.len(), 3);
        let expected_packets_label_1 = session.entries[0].packet_count;

        let (close_gate, closed_rx, release_tx) = MockGate::pair();
        let close_gate_slot = Mutex::new(Some(close_gate));
        let log = Arc::new(Mutex::new(MockTransportLog::default()));
        let log_conn = Arc::clone(&log);

        let mut task = session
            .start_send_with_connector(
                rt.handle().clone(),
                move |_| {
                    log_conn.lock().unwrap().connect_count += 1;
                    let mut tr = MockB1Transport::new(Arc::clone(&log_conn), None);
                    tr.gate_on_close = close_gate_slot.lock().unwrap().take();
                    Ok(tr)
                },
                None,
            )
            .expect("start async send");

        // Enquanto o worker ainda está no meio da 1ª etiqueta/fechamento, duplo clique é bloqueado!
        let double_click = session.start_send_with_connector(
            rt.handle().clone(),
            |_| -> Result<MockB1Transport, label_printer::Error> {
                unreachable!("double click must never open a second transport")
            },
            None,
        );
        assert!(double_click.is_err());

        // Espera etiqueta 1 concluir escrita + close(), confirma packet_count exato da etiqueta 1 e cancela!
        closed_rx.recv().expect("label 1 closed");
        // Em Session::new/send para copies=1 há handshake + modelo + pacotes + status; compare com total após 1ª etiqueta:
        let packets_after_1 = log.lock().unwrap().packet_count;
        assert!(packets_after_1 >= expected_packets_label_1);

        task.request_cancel();
        session.cancel();
        let _ = release_tx.send(());

        while !session.apply_worker_events(&mut task, Some(&mut state.store)) {
            std::thread::yield_now();
        }
        task.join();

        assert_eq!(
            session.status,
            PrintReviewState::Cancelled { sent_labels: 1 }
        );
        assert_eq!(log.lock().unwrap().connect_count, 1);
        assert_eq!(log.lock().unwrap().packet_count, packets_after_1);
        let hist = state.store.get_print_history(1, 10).unwrap();
        assert_eq!(hist.total, 1);
    }

    // 2. Cancelar antes => 0 pacotes e 0 conexões
    {
        let mut state = StudioState::open_in_memory(Some("starter-box")).expect("open");
        let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
        session.set_candidates(vec![mock_candidate()]);
        session.cancel();
        let log = Arc::new(Mutex::new(MockTransportLog::default()));
        let log_conn = Arc::clone(&log);
        let res = session.start_send_with_connector(
            rt.handle().clone(),
            move |_| {
                log_conn.lock().unwrap().connect_count += 1;
                Ok(MockB1Transport::new(Arc::clone(&log_conn), None))
            },
            None,
        );
        assert!(res.is_err());
        assert_eq!(log.lock().unwrap().connect_count, 0);
        assert_eq!(log.lock().unwrap().packet_count, 0);
        assert_eq!(
            session.status,
            PrintReviewState::Cancelled { sent_labels: 0 }
        );
    }

    // 3. UI/chamadora não bloqueia: start_send_with_connector retorna imediatamente, roda em outra thread,
    //    e o estado de progresso `Printing { current: 1, total: 2 }` é observável durante o envio.
    {
        let caller_tid = std::thread::current().id();
        let mut state = StudioState::open_in_memory(None).expect("open");
        state
            .create_blank_template_with_options("Lote NonBlock", LabelMode::Html, "simple-50x30")
            .expect("html");
        state
            .import_csv_text("titulo,subtitulo,lote\nItem 1,Sub 1,L1\nItem 2,Sub 2,L2")
            .expect("csv");
        let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
        session.set_candidates(vec![mock_candidate()]);

        let (write_gate, write_started_rx, write_release_tx) = MockGate::pair();
        let write_gate_slot = Mutex::new(Some(write_gate));
        let log = Arc::new(Mutex::new(MockTransportLog::default()));
        let log_conn = Arc::clone(&log);

        let mut task = session
            .start_send_with_connector(
                rt.handle().clone(),
                move |_| {
                    log_conn.lock().unwrap().connect_count += 1;
                    let mut tr = MockB1Transport::new(Arc::clone(&log_conn), None);
                    if let Some(gate) = write_gate_slot.lock().unwrap().take() {
                        tr.gate_on_write_step = Some((1, gate));
                    }
                    Ok(tr)
                },
                None,
            )
            .expect("non-blocking start");

        // Worker já iniciou a escrita na thread de fundo e está pausado no MockGate:
        write_started_rx.recv().expect("worker entered transport write");
        let finished_while_paused = session.apply_worker_events(&mut task, Some(&mut state.store));
        assert!(!finished_while_paused);
        assert_eq!(
            session.status,
            PrintReviewState::Printing {
                current: 1,
                total: 2
            }
        );

        // Solta a escrita e acompanha até concluir
        let _ = write_release_tx.send(());
        while !session.apply_worker_events(&mut task, Some(&mut state.store)) {
            std::thread::yield_now();
        }
        task.join();

        assert_eq!(
            session.status,
            PrintReviewState::Completed { printed_labels: 2 }
        );
        let guard = log.lock().unwrap();
        assert_eq!(guard.connect_count, 2);
        assert!(!guard.write_threads.is_empty());
        assert!(guard.write_threads.iter().all(|tid| *tid != caller_tid));
    }

    // 4. Falha de transporte em lote de 3 para no primeiro erro sem retries
    {
        let mut state = StudioState::open_in_memory(None).expect("open");
        state
            .create_blank_template_with_options("Lote Falha 3", LabelMode::Html, "simple-50x30")
            .expect("html");
        state
            .import_csv_text("titulo,subtitulo,lote\nA,1,L1\nB,2,L2\nC,3,L3")
            .expect("csv");
        let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
        session.set_candidates(vec![mock_candidate()]);

        let log = Arc::new(Mutex::new(MockTransportLog::default()));
        let log_conn = Arc::clone(&log);
        let mut task = session
            .start_send_with_connector(
                rt.handle().clone(),
                move |_| {
                    log_conn.lock().unwrap().connect_count += 1;
                    Ok(MockB1Transport::new(Arc::clone(&log_conn), Some(3)))
                },
                None,
            )
            .expect("start failing batch");
        while !session.apply_worker_events(&mut task, Some(&mut state.store)) {
            std::thread::yield_now();
        }
        task.join();

        assert!(matches!(session.status, PrintReviewState::Failed(_)));
        assert_eq!(log.lock().unwrap().connect_count, 1);
        assert_eq!(log.lock().unwrap().packet_count, 3);
    }
}

#[test]
fn golfinho_single_label_cancel_mid_session_send_aborts_before_completion() {
    let rt = test_runtime();
    let mut state = StudioState::open_in_memory(Some("starter-box")).expect("open");
    let mut session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
    session.set_candidates(vec![mock_candidate()]);
    assert_eq!(session.entries.len(), 1);
    let total_packets_for_single_label = session.entries[0].packet_count;
    assert!(total_packets_for_single_label > 20);

    // Pausa exatamente no pacote 10 dentro de `Session::send` (bem no meio da única etiqueta).
    // Com `cancelled = || false`, `Session::send` enviaria todos os >60 pacotes e terminaria
    // em `Completed { printed_labels: 1 }`, fazendo este teste falhar.
    let stop_at_packet = 10usize;
    let (mid_gate, mid_started_rx, mid_release_tx) = MockGate::pair();
    let mid_gate_slot = Mutex::new(Some(mid_gate));
    let log = Arc::new(Mutex::new(MockTransportLog::default()));
    let log_conn = Arc::clone(&log);

    let mut task = session
        .start_send_with_connector(
            rt.handle().clone(),
            move |_| {
                log_conn.lock().unwrap().connect_count += 1;
                let mut tr = MockB1Transport::new(Arc::clone(&log_conn), None);
                if let Some(gate) = mid_gate_slot.lock().unwrap().take() {
                    tr.gate_on_write_step = Some((stop_at_packet, gate));
                }
                Ok(tr)
            },
            None,
        )
        .expect("start single label send");

    mid_started_rx
        .recv()
        .expect("worker reached packet 10 inside Session::send");
    task.request_cancel();
    session.cancel();
    let _ = mid_release_tx.send(());

    while !session.apply_worker_events(&mut task, Some(&mut state.store)) {
        std::thread::yield_now();
    }
    task.join();

    // A única etiqueta NÃO pode ter terminado:
    assert_eq!(
        session.status,
        PrintReviewState::Cancelled { sent_labels: 0 },
        "cancel_flag during Session::send must abort the in-flight single label"
    );
    let guard = log.lock().unwrap();
    assert_eq!(guard.connect_count, 1);
    assert_eq!(guard.packet_count, stop_at_packet);
    assert!(guard.packet_count < total_packets_for_single_label);
    assert!(guard.closed);

    let hist = state.store.get_print_history(1, 10).unwrap();
    assert!(
        hist.items.iter().all(|h| !h.success),
        "aborted single label must never be recorded as printed successfully"
    );
}

#[test]
fn backup_export_collision_preview_add_copies_and_replace_with_recovery_snapshot() {
    let dir = tempfile::tempdir().expect("tempdir");
    let db_a = dir.path().join("studio_a.db");
    let db_b = dir.path().join("studio_b.db");

    // 1. Export JSON v1 from studio A containing "Caixa" + a custom template + versions
    let exported_json = {
        let mut a = StudioState::open_path(&db_a, Some("starter-box")).expect("open A");
        a.create_blank_template_with_options("Etiqueta Backup", LabelMode::Html, "simple-50x30")
            .expect("create html");
        a.save_active_template().expect("save");
        let summary = a.backup_summary(true, false).expect("summary");
        assert!(summary.templates_count >= 2);
        assert!(summary.versions_count >= 2);
        a.export_backup_json(true, false).expect("export")
    };

    // 2. Open studio B already seeded with "Caixa" (collision!)
    let mut b = StudioState::open_path(&db_b, Some("starter-box")).expect("open B");
    let initial_b_count = b.templates.len();
    assert_eq!(initial_b_count, 1);

    let preview = b.preview_backup_json(&exported_json).expect("preview");
    assert_eq!(preview.version, 1);
    assert!(!preview.conflicts.template_name_collisions.is_empty());

    // 3. AddCopies keeps existing "Caixa" and imports suffixed copy + "Etiqueta Backup"
    let add_out = b
        .restore_backup_json(&exported_json, RestoreMode::AddCopies, false, false)
        .expect("add copies");
    assert_eq!(add_out.mode, RestoreMode::AddCopies);
    assert!(!add_out.has_recovery_snapshot);
    assert!(b.templates.len() >= initial_b_count + 2);
    assert!(b
        .templates
        .iter()
        .any(|t| t.name.contains("Cópia") || t.name == "Etiqueta Backup"));

    // 4. Replace mode creates automatic recovery snapshot and replaces DB cleanly
    let count_before_replace = b.templates.len();
    let rep_out = b
        .restore_backup_json(&exported_json, RestoreMode::Replace, false, false)
        .expect("replace");
    assert_eq!(rep_out.mode, RestoreMode::Replace);
    assert!(rep_out.has_recovery_snapshot);
    assert!(b.has_recovery_snapshot());
    assert_eq!(b.templates.len(), 2);

    // 5. Recovering from automatic snapshot restores the pre-Replace templates
    b.restore_from_recovery_snapshot().expect("restore snapshot");
    assert_eq!(b.templates.len(), count_before_replace);
}

#[test]
fn r7_m1_sequences_generate_validate_overflow_append_replace_and_batch_print() {
    let default_opts = SequenceOptions::default();
    assert!(validate_sequence_options(&default_opts).is_ok());
    let prev = preview_sequence(&default_opts).expect("preview");
    assert_eq!(prev.first, "CABO-001");
    assert_eq!(prev.last, "CABO-050");
    assert_eq!(prev.count, 50);

    let vals = generate_sequence_values(&SequenceOptions {
        target_variable: "item".to_string(),
        prefix: "LOTE-".to_string(),
        suffix: "-X".to_string(),
        start: 10,
        step: 5,
        count: 4,
        min_digits: 2,
    })
    .expect("generate");
    assert_eq!(vals, vec!["LOTE-10-X", "LOTE-15-X", "LOTE-20-X", "LOTE-25-X"]);

    // Boundary 1000 allowed, 1001 rejected
    assert!(validate_sequence_options(&SequenceOptions {
        count: MAX_SEQUENCE_COUNT,
        ..SequenceOptions::default()
    })
    .is_ok());
    assert!(validate_sequence_options(&SequenceOptions {
        count: MAX_SEQUENCE_COUNT + 1,
        ..SequenceOptions::default()
    })
    .is_err());

    // Invalid parameters & overflow
    assert!(validate_sequence_options(&SequenceOptions {
        start: -1,
        ..SequenceOptions::default()
    })
    .is_err());
    assert!(validate_sequence_options(&SequenceOptions {
        step: 0,
        ..SequenceOptions::default()
    })
    .is_err());
    assert!(validate_sequence_options(&SequenceOptions {
        target_variable: "var invalida!".to_string(),
        ..SequenceOptions::default()
    })
    .is_err());
    assert!(validate_sequence_options(&SequenceOptions {
        start: MAX_SAFE_INT - 5,
        step: 5,
        count: 10,
        ..SequenceOptions::default()
    })
    .is_err());

    // Pure row application
    let existing = vec![BTreeMap::from([("codigo".to_string(), "OLD-1".to_string())])];
    let appended = apply_sequence_to_rows(
        &existing,
        &["CABO-001".to_string(), "CABO-002".to_string()],
        "codigo",
        SequenceApplyMode::Append,
        &BTreeMap::new(),
    );
    assert_eq!(appended.len(), 3);
    assert_eq!(appended[0]["codigo"], "OLD-1");
    assert_eq!(appended[2]["codigo"], "CABO-002");

    // StudioState + PrintReviewSession batch parity
    let mut state = StudioState::open_in_memory(None).expect("open");
    state
        .create_blank_template_with_options("Etiqueta Cabo Seq", LabelMode::Html, "simple-50x30")
        .expect("create");
    state.set_html_content("<body><div>{{codigo}}</div></body>".to_string());
    let n = state
        .apply_sequence(
            &SequenceOptions {
                target_variable: "codigo".to_string(),
                prefix: "CABO-".to_string(),
                suffix: String::new(),
                start: 1,
                step: 1,
                count: 3,
                min_digits: 3,
            },
            SequenceApplyMode::Replace,
        )
        .expect("apply replace");
    assert_eq!(n, 3);
    assert_eq!(state.print_rows.len(), 3);
    assert_eq!(state.print_rows[0]["codigo"], "CABO-001");
    assert_eq!(state.print_rows[2]["codigo"], "CABO-003");

    let n2 = state
        .apply_sequence(
            &SequenceOptions {
                target_variable: "codigo".to_string(),
                prefix: "CABO-".to_string(),
                suffix: String::new(),
                start: 4,
                step: 1,
                count: 2,
                min_digits: 3,
            },
            SequenceApplyMode::Append,
        )
        .expect("apply append");
    assert_eq!(n2, 2);
    assert_eq!(state.print_rows.len(), 5);
    assert_eq!(state.print_rows[4]["codigo"], "CABO-005");

    let session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
    assert!(session.is_batch_mode);
    assert_eq!(session.entries.len(), 5);
    assert_eq!(session.entries[4].variables["codigo"], "CABO-005");
}

#[test]
fn r7_m1_dates_leap_year_non_leap_year_tz_offset_and_backup_freeze() {
    // Leap year: 28/02/2028 + 1 = 29/02/2028
    let leap = add_days_to_calendar_date(
        CalendarDate {
            year: 2028,
            month: 2,
            day: 28,
        },
        1,
    )
    .expect("leap");
    assert_eq!(format_calendar_date(leap), "29/02/2028");

    // Non-leap year: 28/02/2029 + 1 = 01/03/2029
    let non_leap = add_days_to_calendar_date(
        CalendarDate {
            year: 2029,
            month: 2,
            day: 28,
        },
        1,
    )
    .expect("non-leap");
    assert_eq!(format_calendar_date(non_leap), "01/03/2029");

    // Year rollover & 365 days
    assert_eq!(
        format_calendar_date(
            add_days_to_calendar_date(
                CalendarDate {
                    year: 2026,
                    month: 12,
                    day: 31
                },
                1
            )
            .unwrap()
        ),
        "01/01/2027"
    );
    assert_eq!(
        format_calendar_date(
            add_days_to_calendar_date(
                CalendarDate {
                    year: 2026,
                    month: 1,
                    day: 1
                },
                365
            )
            .unwrap()
        ),
        "01/01/2027"
    );

    // Invalid dates & negative days rejected
    assert!(!is_valid_calendar_date(2027, 2, 29));
    assert!(!is_valid_calendar_date(2026, 4, 31));
    assert!(parse_iso_date("2028-02-29").is_some());
    assert!(parse_formatted_date("15/08/2026").is_some());

    assert!(validate_date_fields_options(&DateFieldsOptions {
        expiry_days: -1,
        ..DateFieldsOptions::default()
    })
    .is_err());

    let calc = calculate_date_fields(&DateFieldsOptions {
        base_date: CalendarDate {
            year: 2026,
            month: 10,
            day: 26,
        },
        target_base_var: "fab".to_string(),
        include_expiry: true,
        expiry_days: 90,
        target_expiry_var: "val".to_string(),
        include_review: true,
        review_days: 180,
        target_review_var: "rev".to_string(),
    })
    .expect("calculate");
    assert_eq!(calc.base_date_formatted, "26/10/2026");
    assert_eq!(calc.expiry_date_formatted.as_deref(), Some("24/01/2027"));
    assert_eq!(calc.review_date_formatted.as_deref(), Some("24/04/2027"));
    assert!(!calc.time_zone.is_empty());

    // StudioState freezes dates in print_rows and backup v1
    let mut state = StudioState::open_in_memory(None).expect("open");
    state
        .create_blank_template_with_options("Etiqueta Datas", LabelMode::Html, "simple-50x30")
        .expect("create");
    state
        .apply_sequence(
            &SequenceOptions {
                target_variable: "lote".to_string(),
                prefix: "L-".to_string(),
                suffix: String::new(),
                start: 1,
                step: 1,
                count: 2,
                min_digits: 2,
            },
            SequenceApplyMode::Replace,
        )
        .expect("seq");
    state
        .apply_date_fields(
            &DateFieldsOptions {
                base_date: CalendarDate {
                    year: 2028,
                    month: 2,
                    day: 28,
                },
                target_base_var: "fabricacao".to_string(),
                include_expiry: true,
                expiry_days: 1,
                target_expiry_var: "validade".to_string(),
                include_review: false,
                review_days: 0,
                target_review_var: "revisao".to_string(),
            },
            true,
        )
        .expect("dates");

    assert_eq!(state.print_rows[0]["fabricacao"], "28/02/2028");
    assert_eq!(state.print_rows[0]["validade"], "29/02/2028");
    assert_eq!(state.print_rows[1]["validade"], "29/02/2028");
    state.save_active_template().expect("save");

    let json = state.export_backup_json(false, false).expect("export");
    let mut isolated = StudioState::open_in_memory(None).expect("isolated");
    isolated
        .restore_backup_json(&json, RestoreMode::Replace, false, false)
        .expect("restore");
    let restored = isolated
        .templates
        .iter()
        .find(|t| t.name == "Etiqueta Datas")
        .expect("restored template");
    assert_eq!(restored.print_rows[1]["validade"], "29/02/2028");
}

#[test]
fn r7_m1_qr_wizard_url_wifi_mecard_vcard_text_viability_and_roundtrip() {
    // URL
    let mut st = QrWizardState {
        mode: QrPayloadMode::Url,
        url: "https://exemplo.com.br/item/1".to_string(),
        ..QrWizardState::default()
    };
    assert!(validate_qr_state(&st).is_ok());
    assert_eq!(build_qr_payload(&st), "https://exemplo.com.br/item/1");
    st.url = "ftp://invalido".to_string();
    assert!(validate_qr_state(&st).is_err());

    // Wi-Fi escaping + short WPA password rejection + open network
    let wifi = QrWizardState {
        mode: QrPayloadMode::Wifi,
        wifi_ssid: "Minha;Rede\\Casa:5G".to_string(),
        wifi_password: "senha\"secreta,123".to_string(),
        wifi_auth: QrWifiAuth::Wpa,
        wifi_hidden: true,
        ..QrWizardState::default()
    };
    assert!(validate_qr_state(&wifi).is_ok());
    assert_eq!(
        build_qr_payload(&wifi),
        r#"WIFI:S:Minha\;Rede\\Casa\:5G;T:WPA;P:senha\"secreta\,123;H:true;;"#
    );
    let open_wifi = QrWizardState {
        mode: QrPayloadMode::Wifi,
        wifi_ssid: "Visitantes".to_string(),
        wifi_auth: QrWifiAuth::Nopass,
        ..QrWizardState::default()
    };
    assert_eq!(build_qr_payload(&open_wifi), "WIFI:S:Visitantes;T:nopass;;");
    let short_wpa = QrWizardState {
        mode: QrPayloadMode::Wifi,
        wifi_ssid: "Office".to_string(),
        wifi_password: "12345".to_string(),
        wifi_auth: QrWifiAuth::Wpa,
        ..QrWizardState::default()
    };
    assert!(validate_qr_state(&short_wpa).is_err());

    // Contact MECARD & vCard 3.0
    let mecard = QrWizardState {
        mode: QrPayloadMode::Contact,
        contact_format: QrContactFormat::Mecard,
        contact_name: "Silva, João".to_string(),
        contact_phone: "+55 11 99999-8888".to_string(),
        contact_email: "joao@empresa.com.br".to_string(),
        contact_org: "ACME; Ltda".to_string(),
        contact_note: "Suporte Técnico".to_string(),
        ..QrWizardState::default()
    };
    assert!(validate_qr_state(&mecard).is_ok());
    assert_eq!(
        build_qr_payload(&mecard),
        r"MECARD:N:Silva\, João;TEL:+55 11 99999-8888;EMAIL:joao@empresa.com.br;ORG:ACME\; Ltda;NOTE:Suporte Técnico;;"
    );

    let vcard = QrWizardState {
        mode: QrPayloadMode::Contact,
        contact_format: QrContactFormat::Vcard,
        contact_name: "Maria Santos".to_string(),
        contact_phone: "11988887777".to_string(),
        contact_email: "maria@empresa.com".to_string(),
        contact_org: "Empresa, SA".to_string(),
        contact_note: "Linha 1\nLinha 2".to_string(),
        ..QrWizardState::default()
    };
    let vcard_payload = build_qr_payload(&vcard);
    assert!(vcard_payload.starts_with("BEGIN:VCARD\nVERSION:3.0\nFN:Maria Santos"));
    assert!(vcard_payload.contains(r"ORG:Empresa\, SA"));
    assert!(vcard_payload.contains("NOTE:Linha 1 Linha 2"));
    assert!(vcard_payload.ends_with("END:VCARD"));

    // Text mode
    let text_mode = QrWizardState {
        mode: QrPayloadMode::Text,
        text: "PAT-{{codigo}}".to_string(),
        ..QrWizardState::default()
    };
    assert!(validate_qr_state(&text_mode).is_ok());
    assert_eq!(build_qr_payload(&text_mode), "PAT-{{codigo}}");

    // Viability §3.4
    let ok_v = analyze_qr_viability("https://exemplo.com.br", 120, QrEcLevel::M, 240);
    assert!(ok_v.is_viable);
    assert!(ok_v.module_count >= 21);
    assert_eq!(ok_v.total_modules_with_quiet_zone, ok_v.module_count + 8);
    assert!(ok_v.actual_dots_per_module >= 2.5);

    let dense_bad = analyze_qr_viability(
        "https://exemplo.com.br/caminho/muito/longo/com/muitos/parametros/de/rastreamento/1234567890/abcdefghijklmnopqrstuvwxyz",
        60,
        QrEcLevel::M,
        240,
    );
    assert!(!dense_bad.is_viable);
    assert!(dense_bad
        .warnings
        .iter()
        .any(|w| w.contains("Densidade insuficiente")));

    // StudioState creation + update + backup roundtrip
    let mut state = StudioState::open_in_memory(None).expect("open");
    state.create_blank_template("QR Test").expect("blank");
    let qr_id = state
        .apply_qr_wizard(None, build_qr_payload(&wifi), 120, QrEcLevel::Q)
        .expect("insert qr");
    let parsed_back = QrWizardState::from_initial(&build_qr_payload(&wifi), 120, QrEcLevel::Q, 240);
    assert_eq!(parsed_back.mode, QrPayloadMode::Wifi);
    assert_eq!(parsed_back.wifi_ssid, "Minha;Rede\\Casa:5G");
    assert_eq!(parsed_back.wifi_password, "senha\"secreta,123");
    assert!(parsed_back.wifi_hidden);

    state
        .apply_qr_wizard(Some(&qr_id), vcard_payload.clone(), 132, QrEcLevel::M)
        .expect("update qr");
    state.save_active_template().expect("save");
    let snap = state.preview.as_ref().expect("preview");
    assert_eq!(snap.b1_bitmap.width, 384);
    assert!(snap.black_pixels > 100);
}

#[test]
fn r7_m1_quick_label_layouts_text_fit_overflow_and_preserves_open_draft() {
    // Reject non-PNG bytes and build PNG from real encoder
    assert!(load_quick_label_png_bytes(b"NOT A PNG", "fake.png").is_err());

    let mut img = image::RgbaImage::new(32, 32);
    for p in img.pixels_mut() {
        *p = image::Rgba([0, 0, 0, 255]);
    }
    let mut png_bytes = Vec::new();
    {
        use image::ImageEncoder as _;
        image::codecs::png::PngEncoder::new(&mut png_bytes)
            .write_image(img.as_raw(), 32, 32, image::ExtendedColorType::Rgba8)
            .unwrap();
    }
    let icon = load_quick_label_png_bytes(&png_bytes, "quadrado.png").expect("valid png");
    assert_eq!((icon.width, icon.height), (32, 32));

    let fields = QuickLabelFields {
        title: "CARREGADOR".to_string(),
        complement: "USB-C · 65 W".to_string(),
        icon: Some(icon),
    };
    let nodes = build_quick_label_nodes(&fields, QuickLabelLayoutId::IconLeft).expect("nodes");
    assert_eq!(nodes.len(), 3);

    // Open template with unsaved draft must be preserved when Quick Label creates a new model
    let mut state = StudioState::open_in_memory(Some("starter-box")).expect("open");
    let original_id = state.active_template_id.clone().expect("orig id");
    state.add_text(Some("Rascunho não salvo"));
    assert!(state.is_dirty);

    let options =
        prepare_all_quick_label_options(&mut state.preview_engine, &fields).expect("3 options");
    assert_eq!(options.len(), 3);
    for opt in &options {
        assert_eq!(opt.b1_bitmap.width, 384);
        assert_eq!(opt.b1_bitmap.height, 240);
        assert!(opt.b1_bitmap.black_pixel_count() > 50);
    }

    // Long text triggers overflow + suggestion fit
    let long_fields = QuickLabelFields {
        title: "CARREGADOR PORTÁTIL MULTIPORTAS DE ALTA POTÊNCIA PARA BANCADA".to_string(),
        complement: "USB-C PD 65W".to_string(),
        icon: None,
    };
    let overflow_opt = prepare_quick_label_option(
        &mut state.preview_engine,
        &long_fields,
        QuickLabelLayoutId::TextOnly,
        &BTreeMap::new(),
    )
    .expect("overflow check");
    assert!(overflow_opt.text_overflow);
    let mut overrides = BTreeMap::new();
    for s in &overflow_opt.text_fit_suggestions {
        if let TextFitResult::Fit { font_size, .. } = s.result {
            if (font_size as f64) < s.source_font_size {
                overrides.insert(s.node_index, font_size as f64);
            }
        }
    }
    assert!(!overrides.is_empty(), "expected text-fit suggestion");
    let fitted_opt = prepare_quick_label_option(
        &mut state.preview_engine,
        &long_fields,
        QuickLabelLayoutId::TextOnly,
        &overrides,
    )
    .expect("fitted opt");
    assert!(!fitted_opt.text_overflow);

    let created = state
        .create_quick_label(&fields.title, options[0].nodes.clone())
        .expect("create quick");
    assert_ne!(created.id, original_id);
    assert_eq!(created.label_profile, "simple-50x30");
    assert_eq!(created.name, "Etiqueta rápida — CARREGADOR");
    assert!(state.store.get_draft(&original_id).unwrap().is_some());
}

#[test]
fn r7_m1_material_configs_crud_isolation_offsets_and_backup_roundtrip() {
    let mut state = StudioState::open_in_memory(None).expect("open");
    assert!(state.material_configs.len() >= 2);
    assert!(state
        .material_configs
        .iter()
        .any(|m| m.profile_id == "simple-50x30" && m.test_status == MaterialTestStatus::TestedOk));
    assert!(state
        .material_configs
        .iter()
        .any(|m| m.profile_id == "cable-40x30" && m.test_status == MaterialTestStatus::Untested));

    // Default material cannot be deleted
    assert!(state
        .delete_material_config("mat-default-thermal-50x30")
        .is_err());

    // Invalid offset rejected (> 32 on X)
    assert!(state
        .save_material_config(
            MaterialConfigDraft {
                name: "Inválido".to_string(),
                profile_id: "simple-50x30".to_string(),
                density: 3,
                offset_x_dots: 33,
                offset_y_dots: 0,
                notes: String::new(),
                test_status: MaterialTestStatus::Untested,
            },
            None,
        )
        .is_err());

    // Create valid calibrated material
    let created_mat = state
        .save_material_config(
            MaterialConfigDraft {
                name: "Vinil Fosco 50×30".to_string(),
                profile_id: "simple-50x30".to_string(),
                density: 4,
                offset_x_dots: 8,
                offset_y_dots: -4,
                notes: "Lote 2026-B".to_string(),
                test_status: MaterialTestStatus::TestedOk,
            },
            None,
        )
        .expect("save custom material");

    // E15: Duplicating a TestedOk material NEVER inherits physical test acceptance
    let duplicated = state
        .duplicate_material_config(&created_mat.id)
        .expect("duplicate");
    assert_ne!(duplicated.id, created_mat.id);
    assert_eq!(duplicated.origin, MaterialOrigin::LocalCreated);
    assert_eq!(duplicated.test_status, MaterialTestStatus::Untested);

    // Select custom material and verify B1 384-dot window + offset + PrintReviewSession + corner style
    state.create_blank_template("Material Test").expect("blank");
    state.add_rect();
    state.set_label_settings(
        "simple-50x30",
        label_core::model::LabelDisplayOrientation::Landscape,
        LabelCornerStyle::Rounded,
        4,
        Some(created_mat.id.clone()),
    );
    let snap = state.preview.as_ref().expect("preview");
    assert_eq!(snap.b1_bitmap.width, 384);
    assert_eq!(snap.b1_bitmap.height, 240);

    let session = PrintReviewSession::prepare_from_state(&mut state).expect("prepare");
    assert_eq!(session.density, 4);
    assert_eq!(session.material_name.as_deref(), Some("Vinil Fosco 50×30"));
    assert_eq!(
        session.material_test_status,
        Some(MaterialTestStatus::TestedOk)
    );
    assert_eq!(session.offset_x_dots, 8);
    assert_eq!(session.offset_y_dots, -4);
    assert_eq!(session.entries[0].b1_bitmap.width, 384);

    state.save_active_template().expect("save");
    let backup_json = state.export_backup_json(false, false).expect("backup");
    let mut restored_state = StudioState::open_in_memory(None).expect("open 2");
    restored_state
        .restore_backup_json(&backup_json, RestoreMode::Replace, false, false)
        .expect("restore");

    let restored_tpl = restored_state
        .templates
        .iter()
        .find(|t| t.name == "Material Test")
        .expect("restored tpl");
    assert_eq!(restored_tpl.corner_style, LabelCornerStyle::Rounded);
    assert_eq!(restored_tpl.density, 4);
    assert_eq!(
        restored_tpl.material_config_id.as_deref(),
        Some(created_mat.id.as_str())
    );
    // E15 demotion rule on backup restore: imported material becomes ImportedPackage + Untested
    let restored_mat = restored_state
        .material_configs
        .iter()
        .find(|m| m.id == created_mat.id)
        .expect("restored mat");
    assert_eq!(restored_mat.origin, MaterialOrigin::ImportedPackage);
    assert_eq!(restored_mat.test_status, MaterialTestStatus::Untested);
}

#[test]
fn r7_r2_qr_payload_prevents_field_and_control_injection() {
    // 1. vCard: newline + TEL injection inside FN / ORG must become space and NEVER emit an extra TEL line.
    let vcard = QrWizardState {
        mode: QrPayloadMode::Contact,
        contact_format: QrContactFormat::Vcard,
        contact_name: "Ana\nTEL:999".to_string(),
        contact_org: "ACME\r\nEMAIL:evil@attacker.example".to_string(),
        contact_phone: "11999990000\x00".to_string(),
        contact_email: "ana@empresa.com".to_string(),
        contact_note: "Obs\x1b[31m\nEND:VCARD".to_string(),
        ..QrWizardState::default()
    };
    assert!(validate_qr_state(&vcard).is_ok());
    let vcard_out = build_qr_payload(&vcard);
    assert_eq!(
        vcard_out
            .lines()
            .filter(|l| l.starts_with("TEL:"))
            .count(),
        1
    );
    assert_eq!(
        vcard_out
            .lines()
            .filter(|l| l.starts_with("EMAIL:"))
            .count(),
        1
    );
    assert_eq!(
        vcard_out
            .lines()
            .filter(|l| *l == "END:VCARD")
            .count(),
        1
    );
    assert!(vcard_out.lines().any(|l| l == "FN:Ana TEL:999"));
    assert!(!vcard_out.contains('\r'));
    assert!(!vcard_out.contains('\0'));
    assert!(!vcard_out.contains('\x1b'));

    // 2. MECARD: newlines/controls become space; delimiters remain escaped.
    let mecard = QrWizardState {
        mode: QrPayloadMode::Contact,
        contact_format: QrContactFormat::Mecard,
        contact_name: "Ana\nTEL:999".to_string(),
        contact_note: "Nota\r\x07ok".to_string(),
        ..QrWizardState::default()
    };
    let mecard_out = build_qr_payload(&mecard);
    assert!(!mecard_out.contains('\n'));
    assert!(!mecard_out.contains('\r'));
    assert!(!mecard_out.contains('\x07'));
    assert!(mecard_out.starts_with(r"MECARD:N:Ana TEL\:999;"));

    // 3. Wi-Fi: newlines/control chars in SSID or password become space, never raw control bytes.
    let wifi = QrWizardState {
        mode: QrPayloadMode::Wifi,
        wifi_ssid: "Lab\nP:hacked".to_string(),
        wifi_password: "secret\r\nH:false".to_string(),
        wifi_auth: QrWifiAuth::Wpa,
        ..QrWizardState::default()
    };
    let wifi_out = build_qr_payload(&wifi);
    assert!(!wifi_out.contains('\n'));
    assert!(!wifi_out.contains('\r'));
    assert!(wifi_out.contains(r"S:Lab P\:hacked;"));

    // Fields made solely of control/whitespace chars are rejected as empty.
    let blank_ctrl = QrWizardState {
        mode: QrPayloadMode::Contact,
        contact_name: "\n\r\t\x00".to_string(),
        ..QrWizardState::default()
    };
    assert!(validate_qr_state(&blank_ctrl).is_err());
}

#[test]
fn r7_m2_compose_validates_strict_json_and_inserts_into_canvas() {
    let prompt =
        build_label_composition_prompt("Etiqueta cabo USB-C", "simple-50x30", 400, 240).expect("prompt");
    assert!(prompt.contains("400 × 240 px"));
    let slot_prompt = build_label_composition_icon_prompt("Raio", 64, 64).expect("slot prompt");
    assert!(slot_prompt.contains("64 × 64 px"));

    // Reject markdown fence, wrong dims, out of bounds, extra keys, control chars
    assert!(parse_label_composition("```json\n{}\n```", 400, 240).is_err());
    assert!(parse_label_composition(
        r#"{"version":1,"canvas":{"width":320,"height":240},"objects":[]}"#,
        400,
        240
    )
    .is_err());
    assert!(parse_label_composition(
        r#"{"version":1,"canvas":{"width":400,"height":240},"objects":[{"type":"text","x":350,"y":10,"width":100,"height":40,"text":"X","fontSize":16,"fontStyle":"bold","align":"left"}]}"#,
        400,
        240
    )
    .is_err());
    assert!(parse_label_composition(
        r#"{"version":1,"canvas":{"width":400,"height":240},"objects":[{"type":"text","x":10,"y":10,"width":100,"height":40,"text":"X","fontSize":16,"fontStyle":"bold","align":"left","extraKey":1}]}"#,
        400,
        240
    )
    .is_err());

    let valid_json = r#"{
      "version": 1,
      "canvas": { "width": 400, "height": 240 },
      "objects": [
        { "type": "icon", "description": "Raio", "x": 16, "y": 24, "width": 64, "height": 64 },
        { "type": "text", "x": 96, "y": 28, "width": 280, "height": 44, "text": "CABO 65W", "fontSize": 28, "fontStyle": "bold", "align": "left" },
        { "type": "text", "x": 96, "y": 120, "width": 280, "height": 36, "text": "TIRA 2", "fontSize": 22, "fontStyle": "normal", "align": "left" }
      ]
    }"#;
    let comp = parse_label_composition(valid_json, 400, 240).expect("valid composition");
    assert_eq!(comp.objects.len(), 3);

    // Build 1x1 real PNG data URI
    let mut img = image::RgbaImage::new(16, 16);
    for p in img.pixels_mut() {
        *p = image::Rgba([0, 0, 0, 255]);
    }
    let mut png_bytes = Vec::new();
    img.write_to(&mut std::io::Cursor::new(&mut png_bytes), image::ImageFormat::Png)
        .unwrap();
    let png_uri = load_quick_label_png_bytes(&png_bytes, "raio.png").expect("png").src;

    let nodes = to_canvas_nodes(
        &comp,
        &[ComposeIconSlotInput {
            name: "raio.png".to_string(),
            data_url: png_uri,
            b1_preparation: None,
            icon_generation: None,
        }],
    )
    .expect("to_canvas_nodes");
    assert_eq!(nodes.len(), 3);

    let mut state = StudioState::open_in_memory(None).expect("open");
    state.create_blank_template("Compose Test").expect("blank");
    let before_id = state.add_rect();
    assert_eq!(state.nodes.len(), 1);

    let inserted_ids = state.insert_composed_nodes(nodes).expect("insert composed");
    assert_eq!(inserted_ids.len(), 3);
    assert_eq!(state.nodes.len(), 4);
    assert!(state.nodes.iter().any(|n| node_id(n) == before_id));
    state.save_active_template().expect("save");
    assert!(state.preview.as_ref().unwrap().black_pixels > 50);

    // Undo removes all 3 composed objects cleanly preserving earlier node
    state.undo();
    assert_eq!(state.nodes.len(), 1);
}

#[test]
fn r7_m2_icon_prepare_and_strict_svg_personal_icons_pipeline() {
    let dir = tempfile::tempdir().expect("tempdir");
    let db_path = dir.path().join("icons-test.db");

    // 1. Strict SVG hardening: script/DOCTYPE rejected
    let evil_svg = r##"<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><script>alert(1)</script><rect width="20" height="20"/></svg>"##;
    let valid_svg = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="#000000" stroke-width="3"/></svg>"##;

    {
        let mut state = StudioState::open_path(&db_path, None).expect("open");
        assert!(state
            .save_personal_icon_bytes(PersonalIconImportRequest {
                name: "Malicioso",
                categories_csv: "Teste",
                bytes: evil_svg.as_bytes(),
                is_svg: true,
                threshold: 128,
                thickening: 0,
                source: IconSource::Local,
                generation: None,
            })
            .is_err());

        let (saved, _warnings) = state
            .save_personal_icon_bytes(PersonalIconImportRequest {
                name: "Anel Teste",
                categories_csv: "Oficina, Elétrica",
                bytes: valid_svg.as_bytes(),
                is_svg: true,
                threshold: 128,
                thickening: 1,
                source: IconSource::Local,
                generation: None,
            })
            .expect("save strict svg");
        assert_eq!(state.personal_icons.len(), 1);
        assert!(saved.original_svg.is_some());

        // Insert onto canvas and test IconPrepareModal pipeline preserving original `src`
        state.create_blank_template("Icon Prepare").expect("blank");
        let nid = state.insert_personal_icon(&saved.id).expect("insert");
        let original_src = match state.nodes.iter().find(|n| node_id(n) == nid).unwrap() {
            CanvasNode::Image { src, .. } => src.clone(),
            _ => panic!("expected image node"),
        };
        let decoded = decode_image_src_to_rgba(&original_src).expect("decode original");
        let prep = ImageB1Preparation {
            crop: NormalizedIconCrop {
                x: 0.1,
                y: 0.1,
                width: 0.8,
                height: 0.8,
            },
            threshold: 140,
            thickening: 2,
        };
        let processed = run_icon_b1_preview(
            &decoded.rgba,
            decoded.width,
            decoded.height,
            &prep,
            80,
            80,
        )
        .expect("process_icon_for_b1");
        assert!(processed.diagnostics.has_ink);
        assert!(!format_b1_diagnostics(&processed.diagnostics).is_empty());

        state.apply_image_b1_preparation(&nid, prep).expect("apply prep");
        let after_src = match state.nodes.iter().find(|n| node_id(n) == nid).unwrap() {
            CanvasNode::Image {
                src,
                b1_preparation,
                ..
            } => {
                assert!(b1_preparation.is_some());
                assert_eq!(b1_preparation.as_ref().unwrap().thickening, 2);
                src.clone()
            }
            _ => panic!("expected image node"),
        };
        assert_eq!(original_src, after_src, "original source URI must stay untouched");

        state.toggle_personal_icon_favorite(&saved.id).expect("fav");
        state
            .rename_personal_icon(&saved.id, "Anel Renomeado", "Casa")
            .expect("rename");
        state.save_active_template().expect("save");
    }

    let reopened = StudioState::open_path(&db_path, None).expect("reopen");
    assert_eq!(reopened.personal_icons.len(), 1);
    assert_eq!(reopened.personal_icons[0].name, "Anel Renomeado");
    assert!(reopened.personal_icons[0].favorite);
}

#[test]
fn r7_m2_print_basket_queue_r6_cancel_mid_flight_and_no_retry() {
    let rt = test_runtime();
    let mut state = StudioState::open_in_memory(Some("starter-box")).expect("open");
    let first = state.add_active_template_to_basket(1).expect("add 1");
    let second = state.add_active_template_to_basket(2).expect("add 2");
    let third = state.add_active_template_to_basket(1).expect("add 3");
    assert_eq!(state.basket_summary().item_count, 3);
    assert_eq!(state.basket_summary().total_labels, 4);

    // Incompatible orientation must be rejected
    state.set_profile_and_orientation("simple-50x30", LabelDisplayOrientation::Portrait);
    assert!(state.add_active_template_to_basket(1).is_err());
    state.set_profile_and_orientation("simple-50x30", LabelDisplayOrientation::Landscape);

    // Reorder and update quantity/density
    state.reorder_basket_items(0, 1).expect("reorder");
    state.update_basket_item_density(&third.id, 5).expect("density");
    state.update_basket_item_quantity(&first.id, 3).expect("qty");

    // 1. Offline review preparation triggers ZERO hardware I/O or packets
    let mut session = PrintReviewSession::prepare_from_basket(&state.basket_items).expect("prep basket");
    assert_eq!(session.entries.len(), 3);
    assert_eq!(session.status, PrintReviewState::AwaitingOperatorAction);
    session.set_candidates(vec![mock_candidate()]);

    // 2. Mid-flight cancel during item #2 via MockGate + Arc<AtomicBool>
    let item1_packets = session.entries[0].packet_count;
    let item2_mid_stop = 8usize;
    let (gate, reached_rx, release_tx) = MockGate::pair();
    let gate_slot = Mutex::new(Some(gate));
    let log = Arc::new(Mutex::new(MockTransportLog::default()));
    let log_c = Arc::clone(&log);

    let mut task = session
        .start_send_with_connector(
            rt.handle().clone(),
            move |_| {
                let idx = {
                    let mut guard = log_c.lock().unwrap();
                    guard.connect_count += 1;
                    guard.connect_count
                };
                let mut tr = MockB1Transport::new(Arc::clone(&log_c), None);
                if idx == 2 {
                    if let Some(g) = gate_slot.lock().unwrap().take() {
                        tr.gate_on_write_step = Some((item2_mid_stop, g));
                    }
                }
                Ok(tr)
            },
            None,
        )
        .expect("start basket");

    reached_rx.recv().expect("reached mid-flight item #2");
    task.request_cancel();
    session.cancel();
    let _ = release_tx.send(());

    while !session.apply_worker_events(&mut task, Some(&mut state.store)) {
        std::thread::yield_now();
    }
    task.join();

    // Item #1 finished; item #2 stopped mid-flight; item #3 NEVER started (no retry / no remainder).
    assert!(matches!(session.status, PrintReviewState::Cancelled { sent_labels } if sent_labels > 0));
    {
        let guard = log.lock().unwrap();
        let item2_packets = session.entries[1].packet_count;
        assert_eq!(guard.connect_count, 2);
        assert!(guard.packet_count >= item1_packets + item2_mid_stop);
        assert!(
            guard.packet_count < item1_packets + item2_packets,
            "mid-flight cancel on item #2 must abort before finishing item #2 ({} < {} + {})",
            guard.packet_count,
            item1_packets,
            item2_packets
        );
    }

    // Same review cannot be re-sent (1 review = 1 print)
    let log_again = Arc::clone(&log);
    assert!(session
        .start_send_with_connector(
            rt.handle().clone(),
            move |_| Ok(MockB1Transport::new(Arc::clone(&log_again), None)),
            None,
        )
        .is_err());

    state.reload_basket_items();
    assert_eq!(
        state.basket_items.iter().find(|i| i.id == second.id).unwrap().status,
        BasketItemStatus::Completed
    );
    assert_ne!(
        state.basket_items.iter().find(|i| i.id == first.id).unwrap().status,
        BasketItemStatus::Completed
    );
    assert_eq!(
        state.basket_items.iter().find(|i| i.id == third.id).unwrap().status,
        BasketItemStatus::Pending,
        "item #3 must remain pending and never print after cancellation"
    );
}

#[test]
fn r7_m2_relay_default_off_token_redacted_and_negative_e2e_zero_packets() {
    let rt = test_runtime();
    let mut state = StudioState::open_in_memory(Some("starter-box")).expect("open");
    let tpl_id = state.active_template_id.clone().expect("tpl id");

    // 1. Default state: Relay MUST be OFF and Debug MUST redact any token
    assert!(!state.relay_settings.enabled);
    assert!(state.relay_settings.token.is_none());
    let dbg_secret = RelaySettings {
        enabled: true,
        port: 0,
        token: Some("super-secret-relay-token-xyz".to_string()),
        backend_url: String::new(),
    };
    let dbg_str = format!("{dbg_secret:?}");
    assert!(!dbg_str.contains("super-secret-relay-token-xyz"));
    assert!(dbg_str.contains("[REDACTED]"));

    state.save_relay_settings(dbg_secret.clone()).expect("save");
    let backup = state.export_backup_json(false, true).expect("backup");
    assert!(
        !backup.contains("super-secret-relay-token-xyz"),
        "relayToken must never be exported inside Backup v1"
    );

    // 2. Start embedded relay ONLY after explicit settings toggle
    let mut relay = RelayRuntime::new();
    relay
        .sync_with_settings(rt.handle(), &dbg_secret)
        .expect("start loopback relay");
    let addr = relay.bound_addr().expect("bound addr");
    assert!(addr.ip().is_loopback());

    // 3. E2E HTTP requests against loopback listener: wrong token -> 401; valid X-Relay-Token -> 202
    let body = r#"[{"produto":"Cabo Test"}]"#;
    let unauth_req = format!(
        "POST /api/{tpl_id}/print HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    );
    let resp_unauth = rt.block_on(async move {
        let mut stream = TcpStream::connect(addr).await.unwrap();
        stream.write_all(unauth_req.as_bytes()).await.unwrap();
        let mut buf = Vec::new();
        stream.read_to_end(&mut buf).await.unwrap();
        String::from_utf8_lossy(&buf).into_owned()
    });
    assert!(resp_unauth.starts_with("HTTP/1.1 401"));

    let auth_req = format!(
        "POST /api/{tpl_id}/print HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Relay-Token: super-secret-relay-token-xyz\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    );
    let resp_ok = rt.block_on(async move {
        let mut stream = TcpStream::connect(addr).await.unwrap();
        stream.write_all(auth_req.as_bytes()).await.unwrap();
        let mut buf = Vec::new();
        stream.read_to_end(&mut buf).await.unwrap();
        String::from_utf8_lossy(&buf).into_owned()
    });
    assert!(resp_ok.starts_with("HTTP/1.1 202"), "got {resp_ok}");

    // 4. NEGATIVE E2E CHECK: Relay active & job received WITHOUT operator confirmation => 0 packets!
    let count = relay.poll_incoming_jobs();
    assert_eq!(count, 1);
    let job = relay.pop_next_job().expect("relay ReviewJob");

    let transport_log = Arc::new(Mutex::new(MockTransportLog::default()));
    let mut session =
        PrintReviewSession::prepare_from_relay_job(&mut state, &job).expect("prepare relay review");
    session.set_candidates(vec![mock_candidate()]);
    assert_eq!(session.status, PrintReviewState::AwaitingOperatorAction);
    {
        let guard = transport_log.lock().unwrap();
        assert_eq!(guard.connect_count, 0);
        assert_eq!(guard.packet_count, 0, "relay job must send 0 packets before explicit operator confirmation");
    }

    // Cancelling review sends 0 packets and shuts down cleanly
    session.cancel();
    assert_eq!(session.status, PrintReviewState::Cancelled { sent_labels: 0 });
    assert_eq!(transport_log.lock().unwrap().packet_count, 0);
    relay.stop(Some(rt.handle()));
}

#[test]
fn r7_m2_about_attributions_fonts_icons_and_third_party_notices() {
    let summary = about_summary();
    assert_eq!(summary.version, env!("CARGO_PKG_VERSION"));
    assert!(summary.font_count >= 25);
    assert!(summary.icon_count >= 280);
    assert!(summary.third_party_crate_count >= 200);

    let fonts = bundled_fonts();
    assert!(fonts.iter().any(|f| f.family == "Inter" && f.license == "OFL"));
    assert!(fonts.iter().any(|f| f.family == "Special Elite" && f.license == "APACHE2"));

    let crates = parsed_third_party_crates();
    assert!(crates.iter().any(|c| c.name == "eframe"));
    assert!(crates.iter().any(|c| c.name == "serialport" && c.license == "MPL-2.0"));
    assert!(crates.iter().any(|c| c.name == "axum"));

    assert!(THIRD_PARTY_NOTICES_MD.contains("niimbot-label-designer"));
    assert!(THIRD_PARTY_NOTICES_MD.contains("niimbluelib"));
}

fn minimal_png_ihdr_only(width: u32, height: u32) -> Vec<u8> {
    fn crc32(data: &[u8]) -> u32 {
        let mut crc = 0xFFFF_FFFFu32;
        for &b in data {
            crc ^= u32::from(b);
            for _ in 0..8 {
                let mask = if crc & 1 == 0 { 0 } else { 0xEDB8_8320 };
                crc = (crc >> 1) ^ mask;
            }
        }
        !crc
    }
    fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut body = Vec::with_capacity(4 + data.len());
        body.extend_from_slice(kind);
        body.extend_from_slice(data);
        let crc = crc32(&body);
        let mut out = Vec::with_capacity(12 + data.len());
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        out.extend_from_slice(&body);
        out.extend_from_slice(&crc.to_be_bytes());
        out
    }
    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&width.to_be_bytes());
    ihdr.extend_from_slice(&height.to_be_bytes());
    ihdr.extend_from_slice(&[8, 0, 0, 0, 0]);
    let mut png = vec![137, 80, 78, 71, 13, 10, 26, 10];
    png.extend(chunk(b"IHDR", &ihdr));
    png.extend(chunk(b"IEND", &[]));
    png
}

#[test]
fn r7_e1_relay_always_starts_off_even_if_db_had_relay_enabled_true() {
    let dir = tempfile::tempdir().expect("tempdir");
    let db_path = dir.path().join("e1-relay-boot.db");

    // Simulate a legacy DB that persisted `relayEnabled = "true"` and custom port/token.
    {
        let mut store = label_store::LabelStore::open(&db_path).expect("open store");
        store
            .set_setting("relayEnabled", "true")
            .expect("set legacy relayEnabled");
        store.set_setting("relayPort", "18765").expect("set port");
        store
            .set_setting("relayToken", "tok-e1-secreto")
            .expect("set token");
    }

    // Booting StudioState + LabelStudioApp MUST ignore `relayEnabled=true` and bind ZERO ports.
    let state = StudioState::open_path(&db_path, None).expect("open StudioState");
    assert!(!state.relay_settings.enabled);
    assert_eq!(state.relay_settings.port, 18765);
    assert_eq!(
        state.relay_settings.token.as_deref(),
        Some("tok-e1-secreto")
    );

    let mut app = LabelStudioApp::new(state, None);
    assert!(!app.state.relay_settings.enabled);
    assert!(!app.relay_runtime.is_running());
    assert!(app.relay_runtime.bound_addr().is_none());

    // Saving relay preferences removes any legacy `relayEnabled` setting and keeps boot OFF.
    app.state
        .save_relay_settings(RelaySettings {
            enabled: true,
            port: 18765,
            token: Some("tok-e1-secreto".to_string()),
            backend_url: String::new(),
        })
        .expect("save prefs");
    assert!(app
        .state
        .store
        .get_setting("relayEnabled")
        .expect("query")
        .is_none());

    drop(app);
    let reopened = StudioState::open_path(&db_path, None).expect("reopen");
    assert!(!reopened.relay_settings.enabled);

    // Explicit per-session start activates loopback port ONLY when operator triggers it.
    let rt = test_runtime();
    let mut relay = RelayRuntime::new();
    relay
        .sync_with_settings(
            rt.handle(),
            &RelaySettings {
                enabled: true,
                port: 0,
                token: None,
                backend_url: String::new(),
            },
        )
        .expect("explicit start");
    assert!(relay.is_running());
    assert!(relay.bound_addr().is_some());
    relay.stop(Some(rt.handle()));
}

#[test]
fn r7_e2_image_decode_enforces_header_bounds_before_allocating() {
    let bomb_png = minimal_png_ihdr_only(20_000, 20_000);
    let bomb_data_uri = format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&bomb_png)
    );

    let start = std::time::Instant::now();
    assert!(decode_bounded_image(&bomb_png, Some(image::ImageFormat::Png)).is_err());
    assert!(encode_image_bytes_to_data_uri(&bomb_png, "bomb.png").is_err());
    assert!(decode_image_src_to_rgba(&bomb_data_uri).is_err());

    let mut state = StudioState::open_in_memory(None).expect("open");
    assert!(state
        .save_personal_icon_bytes(PersonalIconImportRequest {
            name: "Bomb",
            categories_csv: "Teste",
            bytes: &bomb_png,
            is_svg: false,
            threshold: 128,
            thickening: 0,
            source: IconSource::Local,
            generation: None,
        })
        .is_err());
    assert!(
        start.elapsed() < Duration::from_secs(1),
        "20000x20000 PNG bomb must fail fast from header without allocating pixel buffer"
    );

    // Normal 32x32 PNG still succeeds cleanly through all decode paths
    let mut img = image::RgbaImage::new(32, 32);
    for p in img.pixels_mut() {
        *p = image::Rgba([0, 0, 0, 255]);
    }
    let mut ok_png = Vec::new();
    img.write_to(&mut std::io::Cursor::new(&mut ok_png), image::ImageFormat::Png)
        .unwrap();

    let (ok_uri, w, h) = encode_image_bytes_to_data_uri(&ok_png, "ok.png").expect("ok import");
    assert_eq!((w, h), (32, 32));
    let decoded = decode_image_src_to_rgba(&ok_uri).expect("ok decode");
    assert_eq!((decoded.width, decoded.height), (32, 32));
    state
        .save_personal_icon_bytes(PersonalIconImportRequest {
            name: "Ok Icon",
            categories_csv: "Teste",
            bytes: &ok_png,
            is_svg: false,
            threshold: 128,
            thickening: 0,
            source: IconSource::Local,
            generation: None,
        })
        .expect("ok personal icon");
}
