#![forbid(unsafe_code)]

use label_assets::frames::frames;
use label_assets::i18n::t;
use label_assets::icons::icon_by_id;
use label_assets::starters::starter_by_id;
use label_assets::svg_import::{import_svg_icon, SvgImportOptions};
use label_core::geometry::B1_MAX_PRINT_WIDTH;
use label_core::model::{
    BackupExportOptions, IconProcessingParameters, IconSource, IconSourceFormat, LabelCornerStyle,
    LabelDisplayOrientation, LabelMode, LabelPrintDirection, RestoreMode, RestoreOptions,
    VersionReason,
};
use label_core::{
    compare_bitmaps, Bitmap1Bit, CanvasRenderer, HtmlRenderer, RenderOptions, TolerancePolicy,
};
use label_html::{BlitzHtmlRenderer, HtmlRenderOptions, VariableSubstitutionMode};
use label_store::{LabelStore, NewBasketItem, NewPersonalIcon, NewPrintJob, NewTemplate};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use tempfile::TempDir;

fn rust_workspace_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..")
}

fn repo_root() -> PathBuf {
    rust_workspace_root().join("..")
}

fn load_golden_png(path: &Path) -> Bitmap1Bit {
    Bitmap1Bit::load_png(path)
        .unwrap_or_else(|e| panic!("Falha ao carregar golden {}: {e}", path.display()))
}

#[test]
fn e2e_offline_starter_to_canvas_html_store_and_golden_parity() {
    let tmp = TempDir::new().expect("temp dir");
    let db_path = tmp.path().join("studio_e2e.sqlite");
    let db_restore_path = tmp.path().join("studio_e2e_restored.sqlite");

    // 1. Load starter templates from label-assets and verify canvas rendering against goldens.
    let starter_cases = [
        ("starter-box", "b_starter_box.png"),
        ("starter-pantry", "b_starter_pantry.png"),
        (
            "starter-apothecary-luxury",
            "b_starter_apothecary_luxury.png",
        ),
        ("starter-cable-flag", "b_starter_cable_flag.png"),
    ];

    let mut canvas_renderer = CanvasRenderer::default();
    let canvas_policy = TolerancePolicy::b1_canvas_derived();
    let mut rendered_starters = Vec::new();

    for (starter_id, golden_file) in starter_cases {
        let starter = starter_by_id(starter_id)
            .unwrap_or_else(|| panic!("Starter {starter_id} missing in label-assets"));
        let tpl = starter.to_template().expect("starter to_template");
        let bmp = canvas_renderer
            .render_label_with_options(&tpl, &BTreeMap::new(), RenderOptions::b1_ready())
            .expect("render starter canvas");
        assert_eq!(bmp.width, B1_MAX_PRINT_WIDTH);
        assert_eq!(bmp.height, 240);
        assert!(bmp.data.iter().all(|&b| b == 0 || b == 255));

        let golden_path = rust_workspace_root()
            .join("crates/label-core/tests/golden")
            .join(golden_file);
        let golden = load_golden_png(&golden_path);
        let metrics = compare_bitmaps(&golden, &bmp).expect("compare canvas bitmap");
        assert!(
            canvas_policy.passes(&metrics),
            "Starter {starter_id} failed canvas golden {golden_file}: diff={:.2}%, iou={:.3}",
            metrics.diff_pct,
            metrics.ink_iou
        );
        rendered_starters.push((tpl, bmp));
    }

    // 2. Render offline HTML templates with BlitzHtmlRenderer (label-html) and verify HTML goldens.
    let mut html_renderer = BlitzHtmlRenderer::new();
    let html_policy = TolerancePolicy::b1_html_derived();
    let html_cases = [
        (
            "d_html_default_50x30",
            "rust-spike/golden/inputs/d_html_default_50x30.html",
            "rust-spike/html-corpus/golden-existing/d_html_default_50x30.png",
        ),
        (
            "d_html_default_fallback",
            "rust-spike/golden/inputs/d_html_default_fallback.html",
            "rust-spike/html-corpus/golden-existing/d_html_default_fallback.png",
        ),
    ];

    let mut rendered_html = Vec::new();
    for (name, html_rel, golden_rel) in html_cases {
        let html_src = std::fs::read_to_string(repo_root().join(html_rel))
            .unwrap_or_else(|e| panic!("read {html_rel}: {e}"));
        let report = html_renderer
            .render_html_with_report(
                &html_src,
                400,
                240,
                LabelPrintDirection::Top,
                &BTreeMap::new(),
            )
            .unwrap_or_else(|e| panic!("render html {name}: {e}"));
        assert!(report.blocked_urls.is_empty());
        assert!(report.validation.is_within_supported_profile());
        assert_eq!(report.bitmap.width, B1_MAX_PRINT_WIDTH);
        assert_eq!(report.bitmap.height, 240);

        let golden = load_golden_png(&repo_root().join(golden_rel));
        let metrics = compare_bitmaps(&golden, &report.bitmap).expect("compare html bitmap");
        assert!(
            html_policy.passes(&metrics),
            "HTML {name} failed golden {golden_rel}: diff={:.2}%, out1={:.2}%, iou={:.3}",
            metrics.diff_pct,
            metrics.diff_outside_1px_pct,
            metrics.ink_iou
        );
        rendered_html.push((name.to_string(), html_src, report.bitmap));
    }

    // 3. Import a curated SVG icon via label-assets offline pipeline.
    let curated_box = icon_by_id("org-box").expect("org-box curated icon exists");
    let imported_icon = import_svg_icon(&curated_box.svg, SvgImportOptions::default())
        .expect("strict offline svg import");
    assert_eq!(imported_icon.bitmap.width, 400);
    assert_eq!(imported_icon.bitmap.height, 240);

    // 4. Persist templates, versions, personal icon, basket item, and print job in temporary SQLite.
    let mut store = LabelStore::open(&db_path).expect("open temp sqlite store");
    assert_eq!(store.journal_mode().unwrap().to_ascii_lowercase(), "wal");

    let mut saved_canvas_ids = Vec::new();
    for (tpl, _bmp) in &rendered_starters {
        let created = store
            .create_template(NewTemplate {
                name: format!("E2E {}", tpl.name),
                mode: tpl.mode,
                canvas_json: tpl.canvas_json.clone(),
                html: tpl.html.clone(),
                variables: tpl.variables.clone(),
                label_profile: tpl.label_profile.clone(),
                display_orientation: tpl.display_orientation,
                corner_style: tpl.corner_style,
                density: tpl.density,
                print_rows: tpl.print_rows.clone(),
                variable_text: tpl.variable_text.clone(),
                category: tpl.category.clone(),
                favorite: tpl.favorite,
                material_config_id: tpl.material_config_id.clone(),
            })
            .expect("create canvas template in sqlite");
        store
            .create_template_version(&created, VersionReason::Manual)
            .expect("create template version");
        saved_canvas_ids.push(created.id);
    }

    let mut saved_html_ids = Vec::new();
    for (name, html_src, bmp) in &rendered_html {
        let created = store
            .create_template(NewTemplate {
                name: format!("E2E HTML {name}"),
                mode: LabelMode::Html,
                canvas_json: None,
                html: Some(html_src.clone()),
                variables: vec![],
                label_profile: "simple-50x30".to_string(),
                display_orientation: LabelDisplayOrientation::Landscape,
                corner_style: LabelCornerStyle::Rect,
                density: 3,
                print_rows: vec![],
                variable_text: None,
                category: Some("Teste E2E".to_string()),
                favorite: Some(true),
                material_config_id: None,
            })
            .expect("create html template in sqlite");
        store
            .add_basket_item(NewBasketItem {
                template_id: created.id.clone(),
                template_name: created.name.clone(),
                label_profile: created.label_profile.clone(),
                display_orientation: created.display_orientation,
                density: created.density,
                quantity: 1,
                variable_values: BTreeMap::new(),
                canvas_json: None,
                bitmap: bmp.data.clone(),
                bitmap_width: bmp.width,
                bitmap_height: bmp.height,
                preflight_warnings: vec![],
            })
            .expect("add html bitmap to print basket");
        store
            .save_print_job(NewPrintJob {
                template_id: created.id.clone(),
                printed_at: None,
                variables_used: BTreeMap::new(),
                bitmap_png_b64: None,
                printer_name: "Offline E2E".to_string(),
                success: true,
                error: None,
            })
            .expect("record offline print job");
        saved_html_ids.push(created.id);
    }

    let saved_icon = store
        .create_personal_icon(NewPersonalIcon {
            name: "Caixa E2E".to_string(),
            categories: vec![curated_box.category.clone()],
            favorite: true,
            original_png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==".to_string(),
            original_svg: Some(imported_icon.sanitized_svg.clone()),
            source_format: Some(IconSourceFormat::Svg),
            width: imported_icon.source_width,
            height: imported_icon.source_height,
            source: IconSource::Local,
            generation: None,
            processing_parameters: IconProcessingParameters {
                crop: None,
                threshold: 128,
                thickening: 0,
                extra: BTreeMap::new(),
            },
        })
        .expect("store imported svg icon");
    assert_eq!(
        saved_icon.original_svg.as_deref(),
        Some(imported_icon.sanitized_svg.as_str())
    );

    // 5. Export Backup v1 JSON from SQLite, restore into a fresh SQLite DB, read back, and re-render.
    let backup_json = store
        .export_backup_json(
            BackupExportOptions {
                include_print_history: true,
                include_relay_url: false,
            },
            false,
        )
        .expect("export backup v1 json");

    let mut restored_store = LabelStore::open(&db_restore_path).expect("open restored sqlite");
    let restore_outcome = restored_store
        .restore_backup_json(
            &backup_json,
            RestoreOptions {
                mode: RestoreMode::Replace,
                include_print_history: true,
                include_relay_url: false,
            },
        )
        .expect("restore backup v1 json");
    assert_eq!(restore_outcome.templates_restored, 6);
    assert_eq!(restore_outcome.icons_restored, 1);

    // Verify all canvas starters read back from SQLite render identically to before storage & match goldens.
    for (idx, id) in saved_canvas_ids.iter().enumerate() {
        let loaded = restored_store
            .get_template(id)
            .expect("get restored canvas template")
            .expect("canvas template exists");
        let re_rendered = canvas_renderer
            .render_label_with_options(&loaded, &BTreeMap::new(), RenderOptions::b1_ready())
            .expect("re-render restored canvas");
        assert_eq!(
            re_rendered.data, rendered_starters[idx].1.data,
            "Canvas template {id} bitmap changed across SQLite + Backup v1 round-trip"
        );
    }

    // Verify all HTML templates read back from SQLite render identically via HtmlRenderer trait & match goldens.
    for (idx, id) in saved_html_ids.iter().enumerate() {
        let loaded = restored_store
            .get_template(id)
            .expect("get restored html template")
            .expect("html template exists");
        let html_body = loaded.html.as_deref().expect("html field present");
        let re_rendered = html_renderer
            .render_html_to_bitmap(
                html_body,
                400,
                240,
                LabelPrintDirection::Top,
                &BTreeMap::new(),
            )
            .expect("re-render restored html");
        assert_eq!(
            re_rendered.data, rendered_html[idx].2.data,
            "HTML template {id} bitmap changed across SQLite + Backup v1 round-trip"
        );
    }
}

#[test]
fn e2e_offline_assets_frames_i18n_and_html_css_injection_defense() {
    // Verify frames + pt-BR i18n from label-assets integrate cleanly.
    assert!(!frames().is_empty());
    assert!(!t("common.save").expect("common.save key").is_empty());

    // Store an HTML template with {{var}} inside both text and style="..." in SQLite,
    // read it back, and confirm BlitzHtmlRenderer neutralizes CSS injection by default (H1).
    let mut store = LabelStore::open_in_memory().expect("in-memory sqlite");
    let tpl = store
        .create_template(NewTemplate {
            name: "HTML Parametrizado Seguro".to_string(),
            mode: LabelMode::Html,
            canvas_json: None,
            html: Some(
                r#"<!DOCTYPE html>
                <html><body style="margin:0;width:400px;height:240px;background:#fff;padding:16px;">
                  <div style="border:3px solid {{cor}};padding:8px;color:#000;font-size:20px;">{{titulo}}</div>
                </body></html>"#
                    .to_string(),
            ),
            variables: vec![],
            label_profile: "simple-50x30".to_string(),
            display_orientation: LabelDisplayOrientation::Landscape,
            corner_style: LabelCornerStyle::Rect,
            density: 3,
            print_rows: vec![],
            variable_text: None,
            category: None,
            favorite: None,
            material_config_id: None,
        })
        .expect("save parameterized html template");

    let reloaded = store
        .get_template(&tpl.id)
        .expect("read template")
        .expect("template exists");
    let html = reloaded.html.as_deref().expect("html present");

    let vars = BTreeMap::from([
        (
            "cor".to_string(),
            "#000;position:absolute;inset:0;width:400px;height:240px;background:#000".to_string(),
        ),
        ("titulo".to_string(), "Etiqueta Segura".to_string()),
    ]);

    let mut renderer = BlitzHtmlRenderer::new();
    let opts = HtmlRenderOptions {
        variable_mode: VariableSubstitutionMode::ContextAwareCss,
        ..Default::default()
    };
    let report = renderer
        .render_html_with_options(html, 400, 240, LabelPrintDirection::Top, &vars, &opts)
        .expect("render parameterized html");
    let black = report.bitmap.data.iter().filter(|&&b| b < 128).count();
    assert!(
        black < 8_000,
        "Injected background:#000 via {{cor}} must be neutralized after SQLite load (got {black} black px)"
    );
}

#[derive(Default)]
struct MockTransportLog {
    commands: Vec<u8>,
    packet_count: usize,
    closed: bool,
}

struct MockB1Transport {
    log: std::sync::Arc<std::sync::Mutex<MockTransportLog>>,
    replies: std::collections::VecDeque<Vec<u8>>,
}

impl MockB1Transport {
    fn new(log: std::sync::Arc<std::sync::Mutex<MockTransportLog>>) -> Self {
        Self {
            log,
            replies: std::collections::VecDeque::new(),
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
        _: std::time::Duration,
    ) -> Result<(), label_printer::Error> {
        let bytes = frame.as_bytes();
        let cmd = bytes[2 + usize::from(bytes[0] == 0x03)];
        {
            let mut log = self.log.lock().expect("mock transport lock");
            log.commands.push(cmd);
            log.packet_count += 1;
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
            0xa3 => Some(Self::make_reply(0xb3, &[0x00, 0x01, 100, 100])),
            0xf3 => Some(Self::make_reply(0xf4, &[1])),
            0x83..=0x85 => None,
            other => panic!("unexpected NIIMBOT B1 command 0x{other:02x}"),
        };
        if let Some(frame) = reply {
            self.replies.push_back(frame);
        }
        Ok(())
    }

    async fn read(&mut self, _: std::time::Duration) -> Result<Vec<u8>, label_printer::Error> {
        match self.replies.pop_front() {
            Some(bytes) => Ok(bytes),
            None => std::future::pending().await,
        }
    }

    async fn close(&mut self) -> Result<(), label_printer::Error> {
        self.log.lock().expect("mock transport lock").closed = true;
        Ok(())
    }
}

#[tokio::test]
async fn e2e_offline_printer_prepare_review_confirm_and_send_with_test_transport() {
    // 1. Render starter label from label-assets + label-core.
    let starter = starter_by_id("starter-box").expect("starter-box exists");
    let tpl = starter.to_template().expect("starter to_template");
    let mut canvas_renderer = CanvasRenderer::default();
    let bmp = canvas_renderer
        .render_label_with_options(&tpl, &BTreeMap::new(), RenderOptions::b1_ready())
        .expect("render starter-box");
    assert_eq!(bmp.width, 384);
    assert_eq!(bmp.height, 240);

    // 2. Prepare -> review immutable snapshot -> confirm -> send via mock Transport (zero hardware).
    let settings = label_printer::Settings {
        width: bmp.width as u16,
        height: bmp.height as u16,
        direction: label_printer::Direction::Top,
        density: 3,
        paper: label_printer::Paper::WithGaps,
        copies: 1,
    };
    let job = label_printer::PrintJob::prepare(bmp.data.clone(), settings).expect("prepare job");

    // Review phase: inspect immutable snapshot before explicit confirm.
    assert_eq!(job.bitmap(), bmp.data.as_slice());
    assert_eq!(job.settings(), settings);
    assert!(job.packets().len() > 10, "expected full B1 packet stream");

    let confirmation = job.confirm();
    let log = std::sync::Arc::new(std::sync::Mutex::new(MockTransportLog::default()));
    let transport = MockB1Transport::new(std::sync::Arc::clone(&log));
    let session = label_printer::Session::new(transport)
        .send(confirmation, || false)
        .await
        .expect("mock print session succeeds");
    session.close().await.expect("close mock transport");

    let log = log.lock().expect("mock log");
    assert!(log.closed);
    assert_eq!(log.commands.first().copied(), Some(0xc1));
    assert_eq!(log.commands.get(1).copied(), Some(0x40));
    assert_eq!(log.commands.last().copied(), Some(0xf3));
    assert!(log.commands.contains(&0xa3));
    assert!(log.packet_count > 10);
}

#[tokio::test]
async fn e2e_offline_relay_loopback_enqueues_review_job_and_bridges_to_printer_flow() {
    // 1. Start label-relay strictly on loopback (127.0.0.1:0) without any external connection.
    let cfg = label_relay::RelayConfig {
        enabled: true,
        bind: "127.0.0.1:0".parse().expect("loopback socket addr"),
        ..Default::default()
    };
    let handle = label_relay::start(cfg).await.expect("start loopback relay");
    let mut review_rx = handle.subscribe();
    let base_url = format!("http://{}", handle.local_addr());

    let client = reqwest::Client::new();
    let status: label_relay::StatusResponse = client
        .get(format!("{base_url}/api/status"))
        .send()
        .await
        .expect("GET /api/status")
        .json()
        .await
        .expect("status json");
    assert!(status.terminal_connected);

    // 2. Enqueue a parameterized print-review job over loopback HTTP.
    let res = client
        .post(format!("{base_url}/api/starter-box/print"))
        .json(&serde_json::json!([{"produto": "Parafuso M4", "qtd": "100"}]))
        .send()
        .await
        .expect("POST /api/starter-box/print");
    assert_eq!(res.status(), 202);
    let queued: label_relay::QueuedResponse = res.json().await.expect("queued json");
    assert_eq!(queued.queued, 1);

    let review_job = tokio::time::timeout(std::time::Duration::from_secs(2), review_rx.recv())
        .await
        .expect("receive queued job within timeout")
        .expect("review channel open");
    let vars_job = match review_job {
        label_relay::ReviewJob::Variables(v) => v,
        other => panic!("expected Variables review job, got {other:?}"),
    };
    assert_eq!(vars_job.template_id, "starter-box");

    // 3. Bridge the queued review variables into label-assets -> label-core -> label-printer mock send.
    let starter = starter_by_id(&vars_job.template_id).expect("starter exists");
    let tpl = starter.to_template().expect("starter to_template");
    let vars: BTreeMap<String, String> = vars_job.rows[0]
        .iter()
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    let mut canvas_renderer = CanvasRenderer::default();
    let bmp = canvas_renderer
        .render_label_with_options(&tpl, &vars, RenderOptions::b1_ready())
        .expect("render relayed variables");

    let job = label_printer::PrintJob::prepare(
        bmp.data,
        label_printer::Settings {
            width: bmp.width as u16,
            height: bmp.height as u16,
            direction: label_printer::Direction::Top,
            density: 3,
            paper: label_printer::Paper::WithGaps,
            copies: 1,
        },
    )
    .expect("prepare relayed print job");
    let confirmation = job.confirm();
    let log = std::sync::Arc::new(std::sync::Mutex::new(MockTransportLog::default()));
    let session = label_printer::Session::new(MockB1Transport::new(std::sync::Arc::clone(&log)))
        .send(confirmation, || false)
        .await
        .expect("send relayed print job over mock transport");
    session.close().await.expect("close mock transport");

    assert!(log.lock().expect("mock log").closed);
    handle.shutdown().await;
}

#[tokio::test]
async fn e2e_offline_relay_without_session_send_writes_zero_printer_packets() {
    // 1. Start label-relay strictly on loopback (127.0.0.1:0) and attach an open printer Session
    //    that never receives Session::send(...) (simulating queued review without explicit confirm).
    let cfg = label_relay::RelayConfig {
        enabled: true,
        bind: "127.0.0.1:0".parse().expect("loopback socket addr"),
        ..Default::default()
    };
    let handle = label_relay::start(cfg).await.expect("start loopback relay");
    let mut review_rx = handle.subscribe();
    let base_url = format!("http://{}", handle.local_addr());

    let log = std::sync::Arc::new(std::sync::Mutex::new(MockTransportLog::default()));
    let session = label_printer::Session::new(MockB1Transport::new(std::sync::Arc::clone(&log)));

    // 2. Enqueue both a parameterized variables job and a raw bitmap job over loopback HTTP.
    let client = reqwest::Client::new();
    let vars_res = client
        .post(format!("{base_url}/api/starter-box/print"))
        .json(&serde_json::json!([{"produto": "Parafuso M4", "qtd": "100"}]))
        .send()
        .await
        .expect("POST /api/starter-box/print");
    assert_eq!(vars_res.status(), 202);

    let first_job = tokio::time::timeout(std::time::Duration::from_secs(2), review_rx.recv())
        .await
        .expect("receive variables job within timeout")
        .expect("review channel open");
    let vars_job = match first_job {
        label_relay::ReviewJob::Variables(v) => v,
        other => panic!("expected Variables review job, got {other:?}"),
    };

    // Prepare the review snapshot (without calling job.confirm() or session.send(...)).
    let starter = starter_by_id(&vars_job.template_id).expect("starter exists");
    let tpl = starter.to_template().expect("starter to_template");
    let vars: BTreeMap<String, String> = vars_job.rows[0]
        .iter()
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    let mut canvas_renderer = CanvasRenderer::default();
    let bmp = canvas_renderer
        .render_label_with_options(&tpl, &vars, RenderOptions::b1_ready())
        .expect("render relayed variables");

    let prepared_review = label_printer::PrintJob::prepare(
        bmp.data.clone(),
        label_printer::Settings {
            width: bmp.width as u16,
            height: bmp.height as u16,
            direction: label_printer::Direction::Top,
            density: 3,
            paper: label_printer::Paper::WithGaps,
            copies: 1,
        },
    )
    .expect("prepare print job for review");
    assert!(prepared_review.packets().len() > 0);

    let raw_res = client
        .post(format!("{base_url}/api/print"))
        .json(&serde_json::json!({
            "bitmap_b64": base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &bmp.data),
            "width": bmp.width,
            "height": bmp.height,
        }))
        .send()
        .await
        .expect("POST /api/print");
    assert_eq!(raw_res.status(), 202);

    let second_job = tokio::time::timeout(std::time::Duration::from_secs(2), review_rx.recv())
        .await
        .expect("receive bitmap job within timeout")
        .expect("review channel open");
    assert!(matches!(second_job, label_relay::ReviewJob::Bitmap(_)));

    // 3. Close the printer session without ever calling Session::send and verify zero bytes were written.
    drop(prepared_review);
    session.close().await.expect("close idle mock session");
    handle.shutdown().await;

    let guard = log.lock().expect("mock log");
    assert!(guard.closed);
    assert_eq!(
        guard.packet_count, 0,
        "relay + unconfirmed review must never write packets to printer (got commands: {:?})",
        guard.commands
    );
    assert!(guard.commands.is_empty());
}

