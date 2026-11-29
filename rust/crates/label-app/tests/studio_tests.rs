#![forbid(unsafe_code)]

use label_app::csv_vars::{parse_csv_variables, serialize_csv_variables};
use label_app::geometry::{
    clamp_node_coords, is_node_locked, is_node_visible, node_center_canvas, node_id,
    node_resize_handle_canvas, node_rotate_handle_canvas, node_rotation, node_xy,
    set_node_xy, AlignDirection, AlignDocDirection, DistributeDirection, Vec2,
};
use label_app::html_highlight::{tokenize_html_spans, HtmlTokenKind};
use label_app::preview::{encode_image_bytes_to_data_uri, render_svg_thumbnail, PreviewMode};
use label_app::state::{sanitize_db_path_label, StudioState};
use label_assets::frames::frames;
use label_assets::icons::search_curated;
use label_assets::starters::starter_templates;
use label_core::model::{parse_canvas_json, LabelMode};
use label_core::{CanvasNode, CanvasRenderer, RenderOptions, MAX_COORD_ABS};
use label_html::HtmlWarningCode;
use std::collections::BTreeMap;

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
