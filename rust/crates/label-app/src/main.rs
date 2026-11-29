#![forbid(unsafe_code)]

use eframe::egui;
use label_app::preview::PreviewMode;
use label_app::state::StudioState;
use label_app::ui::{LabelStudioApp, QaOptions};
use std::path::PathBuf;

struct CliArgs {
    smoke: bool,
    db_path: Option<PathBuf>,
    starter_id: Option<String>,
    qa_screenshot: Option<PathBuf>,
    qa_preview: PreviewMode,
    qa_icons: bool,
    qa_icon_query: String,
    qa_select_first: bool,
    qa_gallery: bool,
    qa_versions: bool,
    qa_html: bool,
    qa_print: bool,
    qa_print_batch: bool,
    qa_print_progress: bool,
    qa_backup: bool,
    qa_qr_wizard: bool,
    qa_sequence: bool,
    qa_dates: bool,
    qa_quick_label: bool,
    qa_materials: bool,
    qa_compose: bool,
    qa_icon_prepare: bool,
    qa_basket: bool,
    qa_relay_settings: bool,
    qa_about: bool,
}

fn parse_args() -> CliArgs {
    let mut out = CliArgs {
        smoke: false,
        db_path: None,
        starter_id: None,
        qa_screenshot: None,
        qa_preview: PreviewMode::B1,
        qa_icons: false,
        qa_icon_query: String::new(),
        qa_select_first: false,
        qa_gallery: false,
        qa_versions: false,
        qa_html: false,
        qa_print: false,
        qa_print_batch: false,
        qa_print_progress: false,
        qa_backup: false,
        qa_qr_wizard: false,
        qa_sequence: false,
        qa_dates: false,
        qa_quick_label: false,
        qa_materials: false,
        qa_compose: false,
        qa_icon_prepare: false,
        qa_basket: false,
        qa_relay_settings: false,
        qa_about: false,
    };

    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--smoke" => out.smoke = true,
            "--qa-icons" => out.qa_icons = true,
            "--qa-select-first" => out.qa_select_first = true,
            "--qa-gallery" => out.qa_gallery = true,
            "--qa-versions" => out.qa_versions = true,
            "--qa-html" => out.qa_html = true,
            "--qa-print" => out.qa_print = true,
            "--qa-print-batch" => out.qa_print_batch = true,
            "--qa-print-progress" => out.qa_print_progress = true,
            "--qa-backup" => out.qa_backup = true,
            "--qa-qr-wizard" => out.qa_qr_wizard = true,
            "--qa-sequence" => out.qa_sequence = true,
            "--qa-dates" => out.qa_dates = true,
            "--qa-quick-label" => out.qa_quick_label = true,
            "--qa-materials" => out.qa_materials = true,
            "--qa-compose" => out.qa_compose = true,
            "--qa-icon-prepare" => out.qa_icon_prepare = true,
            "--qa-basket" => out.qa_basket = true,
            "--qa-relay-settings" => out.qa_relay_settings = true,
            "--qa-about" => out.qa_about = true,
            "--db" => {
                if let Some(p) = args.next() {
                    out.db_path = Some(PathBuf::from(p));
                }
            }
            "--starter" => {
                if let Some(s) = args.next() {
                    out.starter_id = Some(s);
                }
            }
            "--qa-screenshot" => {
                if let Some(p) = args.next() {
                    out.qa_screenshot = Some(PathBuf::from(p));
                }
            }
            "--qa-preview" => {
                if let Some(m) = args.next() {
                    out.qa_preview = if m.eq_ignore_ascii_case("tonal") {
                        PreviewMode::Tonal
                    } else {
                        PreviewMode::B1
                    };
                }
            }
            "--qa-icon-query" => {
                if let Some(q) = args.next() {
                    out.qa_icon_query = q;
                }
            }
            _ => {}
        }
    }
    out
}

fn main() -> eframe::Result<()> {
    let cli = parse_args();

    if cli.smoke {
        let state = StudioState::open_in_memory(cli.starter_id.as_deref())
            .expect("smoke StudioState initialization");
        let ctx = egui::Context::default();
        ctx.set_visuals(egui::Visuals::dark());
        let mut app = LabelStudioApp::new(state, None);
        let raw_input = egui::RawInput {
            screen_rect: Some(egui::Rect::from_min_size(
                egui::Pos2::ZERO,
                egui::vec2(1340.0, 820.0),
            )),
            ..Default::default()
        };
        let mut output = ctx.run_ui(raw_input, |ui| {
            app.render_ui(ui);
        });
        output.textures_delta.clear();
        let snap = app.state.preview.as_ref().expect("preview snapshot");
        println!(
            "label-app smoke ok: template={}, nodes={}, b1={}x{} ({} black dots)",
            app.state.active_template_name,
            app.state.nodes.len(),
            snap.b1_bitmap.width,
            snap.b1_bitmap.height,
            snap.black_pixels
        );
        return Ok(());
    }

    let state = match cli.db_path {
        Some(ref path) => StudioState::open_path(path, cli.starter_id.as_deref()),
        None => StudioState::open_default(),
    }
    .expect("Failed to initialize NIIMBOT B1 Label Studio store");

    let qa = cli.qa_screenshot.map(|path| QaOptions {
        screenshot_path: path,
        preview_mode: cli.qa_preview,
        open_icons_modal: cli.qa_icons,
        icon_query: cli.qa_icon_query,
        select_first_node: cli.qa_select_first,
        open_gallery_modal: cli.qa_gallery,
        open_versions_modal: cli.qa_versions,
        setup_html_demo: cli.qa_html,
        open_print_dialog: cli.qa_print,
        open_print_batch_dialog: cli.qa_print_batch,
        open_print_progress_qa: cli.qa_print_progress,
        open_backup_modal: cli.qa_backup,
        open_qr_wizard: cli.qa_qr_wizard,
        open_sequence_modal: cli.qa_sequence,
        open_dates_modal: cli.qa_dates,
        open_quick_label_modal: cli.qa_quick_label,
        open_materials_modal: cli.qa_materials,
        open_compose_modal: cli.qa_compose,
        open_icon_prepare_modal: cli.qa_icon_prepare,
        open_basket_modal: cli.qa_basket,
        open_relay_settings_modal: cli.qa_relay_settings,
        open_about_modal: cli.qa_about,
    });

    let native_options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([1340.0, 820.0])
            .with_min_inner_size([960.0, 620.0])
            .with_title("NIIMBOT B1 Label Studio"),
        ..Default::default()
    };

    eframe::run_native(
        "niimbot-b1-label-studio",
        native_options,
        Box::new(move |_cc| Ok(Box::new(LabelStudioApp::new(state, qa)))),
    )
}
