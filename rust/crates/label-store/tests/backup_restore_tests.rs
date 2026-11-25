#![forbid(unsafe_code)]

use label_core::limits::MAX_BACKUP_JSON_BYTES;
use label_core::model::{
    parse_backup, BackupExportOptions, LabelCornerStyle, LabelDisplayOrientation, LabelMode,
    MaterialOrigin, MaterialTestStatus, RestoreMode, RestoreOptions,
};
use label_core::LabelError;
use label_store::{
    packages_equivalent, verify_backup_import_round_trip, LabelStore, NewTemplate, RestoreStage,
    StoreError,
};
use rusqlite::Connection;
use serde_json::json;
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use tempfile::TempDir;

fn fixture_path(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(name)
}

fn read_fixture(name: &str) -> String {
    fs::read_to_string(fixture_path(name)).expect("fixture JSON should exist")
}

#[test]
fn ts_generated_backups_round_trip_losslessly_through_sqlite() {
    let fixtures = [
        "ts_backup_01_canvas_versions_icons.json",
        "ts_backup_02_html_and_svg_icons.json",
        "ts_backup_03_legacy_minimal_and_collisions.json",
    ];

    for name in fixtures {
        let json = read_fixture(name);
        let report = verify_backup_import_round_trip(&json)
            .unwrap_or_else(|e| panic!("fixture {name} failed verify_backup_import_round_trip: {e}"));
        assert!(report.valid, "{name}");
        assert!(report.round_trip_equivalent, "{name}");
        assert!(report.add_copies_verified, "{name}");
        assert_eq!(report.format, "niimbot-b1-backup");
        assert_eq!(report.version, 1);
    }

    // Also verify material E15 demotion specifically on fixture 2 (which starts tested_ok / local_created)
    let mut store = LabelStore::open_in_memory().unwrap();
    let f2 = read_fixture("ts_backup_02_html_and_svg_icons.json");
    let incoming = parse_backup(&f2).unwrap();
    store
        .restore_backup_json(
            &f2,
            RestoreOptions {
                mode: RestoreMode::Replace,
                include_print_history: true,
                include_relay_url: false,
            },
        )
        .unwrap();

    let mats = store.list_material_configs().unwrap();
    assert_eq!(mats.len(), 1);
    assert_eq!(mats[0].origin, MaterialOrigin::ImportedPackage);
    assert_eq!(mats[0].test_status, MaterialTestStatus::Untested);

    let exported = store
        .export_backup(BackupExportOptions {
            include_print_history: true,
            include_relay_url: false,
        })
        .unwrap();
    assert!(packages_equivalent(&incoming, &exported));
}

#[test]
fn add_copies_mode_remaps_ids_and_suffixes_colliding_names() {
    let mut store = LabelStore::open_in_memory().unwrap();
    let f1 = read_fixture("ts_backup_01_canvas_versions_icons.json");
    let f3 = read_fixture("ts_backup_03_legacy_minimal_and_collisions.json");

    // Seed store with fixture 1
    store
        .restore_backup_json(
            &f1,
            RestoreOptions {
                mode: RestoreMode::Replace,
                include_print_history: true,
                include_relay_url: true,
            },
        )
        .unwrap();

    // Preview fixture 3 before importing: must detect name collision "Despensa Sintética 50x30"
    let preview = store.preview_backup_json(&f3).unwrap();
    assert!(preview.valid);
    assert_eq!(preview.templates_count, 1);
    assert_eq!(preview.personal_icons_count, 1);
    assert_eq!(preview.versions_count, 1);
    assert_eq!(preview.conflicts.template_name_collisions.len(), 1);
    assert_eq!(
        preview.conflicts.template_name_collisions[0].original_name,
        "Despensa Sintética 50x30"
    );
    assert_eq!(preview.conflicts.personal_icon_name_collisions.len(), 1);
    assert_eq!(
        preview.conflicts.personal_icon_name_collisions[0].original_name,
        "Caixa Sintética PNG"
    );

    // Import fixture 3 as copies (1st collision -> Cópia 1)
    let out1 = store
        .restore_backup_json(
            &f3,
            RestoreOptions {
                mode: RestoreMode::AddCopies,
                include_print_history: false,
                include_relay_url: false,
            },
        )
        .unwrap();
    assert_eq!(out1.templates_restored, 1);
    let new_tpl_id = out1
        .id_remapping
        .templates
        .get("syn-tpl-pantry-01")
        .expect("template id must be remapped")
        .clone();
    assert_ne!(new_tpl_id, "syn-tpl-pantry-01");
    let copied_tpl = store.get_template(&new_tpl_id).unwrap().unwrap();
    assert_eq!(copied_tpl.name, "Despensa Sintética 50x30 (Cópia 1)");

    let copied_versions = store.list_template_versions(&new_tpl_id).unwrap();
    assert_eq!(copied_versions.len(), 1);
    assert_eq!(copied_versions[0].template_id, new_tpl_id);
    assert_ne!(copied_versions[0].id, "syn-ver-leg-1");

    // Import fixture 1 as copies as well: verify draft & print history remapping + "(Cópia 2)"
    let out2 = store
        .restore_backup_json(
            &f1,
            RestoreOptions {
                mode: RestoreMode::AddCopies,
                include_print_history: true,
                include_relay_url: true,
            },
        )
        .unwrap();
    assert_eq!(out2.templates_restored, 2);
    assert_eq!(out2.drafts_restored, 1);
    assert_eq!(out2.print_history_restored, 1);

    let pantry_copy2_id = out2
        .id_remapping
        .templates
        .get("syn-tpl-pantry-01")
        .unwrap()
        .clone();
    assert_eq!(
        store.get_template(&pantry_copy2_id).unwrap().unwrap().name,
        "Despensa Sintética 50x30 (Cópia 2)"
    );
    assert!(store.get_draft(&pantry_copy2_id).unwrap().is_some());

    let history = store.get_print_history(1, 20).unwrap();
    assert_eq!(history.total, 2);
    assert!(history
        .items
        .iter()
        .any(|job| job.template_id == pantry_copy2_id));
}

#[test]
fn replace_mode_creates_recovery_snapshot_and_restores_original_state() {
    let mut store = LabelStore::open_in_memory().unwrap();
    let original = store
        .create_template(NewTemplate {
            name: "Modelo Original Local".to_string(),
            mode: LabelMode::Canvas,
            canvas_json: Some("[]".to_string()),
            html: None,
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
        .unwrap();

    let f2 = read_fixture("ts_backup_02_html_and_svg_icons.json");
    let outcome = store
        .restore_backup_json(
            &f2,
            RestoreOptions {
                mode: RestoreMode::Replace,
                include_print_history: true,
                include_relay_url: false,
            },
        )
        .unwrap();
    assert!(outcome.has_recovery_snapshot);
    assert!(store.get_template(&original.id).unwrap().is_none());
    assert!(store.get_template("syn-tpl-html-01").unwrap().is_some());

    let recovery = store
        .get_recovery_backup_snapshot()
        .unwrap()
        .expect("recovery snapshot must exist");
    assert_eq!(recovery.templates.len(), 1);
    assert_eq!(recovery.templates[0].id, original.id);

    // Undo Replace using automatic recovery snapshot
    store.restore_from_recovery_snapshot().unwrap();
    assert!(store.get_template(&original.id).unwrap().is_some());
    assert!(store.get_template("syn-tpl-html-01").unwrap().is_none());
}

#[test]
fn negative_malformed_json_and_future_backup_schema_preserve_existing_db() {
    let mut store = LabelStore::open_in_memory().unwrap();
    let existing = store
        .create_template(NewTemplate {
            name: "Intacto".to_string(),
            mode: LabelMode::Canvas,
            canvas_json: Some("[]".to_string()),
            html: None,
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
        .unwrap();

    // 1. Malformed JSON
    let bad_json = "{ not valid json !!!";
    assert!(matches!(
        store.preview_backup_json(bad_json).unwrap_err(),
        StoreError::Core(LabelError::Json(_))
    ));
    assert!(matches!(
        store
            .restore_backup_json(
                bad_json,
                RestoreOptions {
                    mode: RestoreMode::Replace,
                    include_print_history: true,
                    include_relay_url: true,
                },
            )
            .unwrap_err(),
        StoreError::Core(LabelError::Json(_))
    ));

    // 2. Future backup schema version (version = 99)
    let future_backup = json!({
        "format": "niimbot-b1-backup",
        "version": 99,
        "exportedAt": "2028-01-01T00:00:00.000Z",
        "templates": [],
        "drafts": [],
        "personalIcons": [],
        "templateVersions": [],
        "settings": { "favoriteStarterKeys": [] }
    })
    .to_string();

    let err = store
        .restore_backup_json(
            &future_backup,
            RestoreOptions {
                mode: RestoreMode::Replace,
                include_print_history: true,
                include_relay_url: true,
            },
        )
        .unwrap_err();
    assert!(
        matches!(&err, StoreError::Core(LabelError::InvalidBackup(_))),
        "unexpected error: {err:?}"
    );
    assert!(err.to_string().contains("não suportada"));

    // Existing template untouched
    assert_eq!(store.list_templates().unwrap().len(), 1);
    assert_eq!(store.get_template(&existing.id).unwrap().unwrap().name, "Intacto");
}

#[test]
fn negative_corrupted_sqlite_and_future_sqlite_schema_fail_without_deleting_file() {
    let tmp = TempDir::new().unwrap();

    // 1. Corrupted header file
    let bad_header_path = tmp.path().join("corrupted.sqlite");
    let garbage = b"NOT A SQLITE DATABASE AT ALL - KEEP UNTOUCHED";
    fs::write(&bad_header_path, garbage).unwrap();

    let err = LabelStore::open(&bad_header_path).err().unwrap();
    assert!(matches!(err, StoreError::CorruptedDatabase(_)));
    assert_eq!(fs::read(&bad_header_path).unwrap(), garbage);

    // 2. Future SQLite PRAGMA user_version = 99
    let future_db_path = tmp.path().join("future_v99.sqlite");
    {
        let conn = Connection::open(&future_db_path).unwrap();
        conn.pragma_update(None, "user_version", 99).unwrap();
        conn.execute_batch("CREATE TABLE t (x INTEGER PRIMARY KEY); INSERT INTO t VALUES (42);")
            .unwrap();
    }
    let before_bytes = fs::read(&future_db_path).unwrap();
    let err = LabelStore::open(&future_db_path).err().unwrap();
    assert!(matches!(
        err,
        StoreError::FutureSchemaVersion {
            found: 99,
            supported: 1
        }
    ));
    assert_eq!(fs::read(&future_db_path).unwrap(), before_bytes);

    // 3. Valid SQLite header with corrupted b-tree payload
    let corrupt_btree_path = tmp.path().join("corrupt_btree.sqlite");
    {
        let conn = Connection::open(&corrupt_btree_path).unwrap();
        conn.execute_batch("CREATE TABLE t (x INTEGER PRIMARY KEY, body TEXT); INSERT INTO t VALUES (1, 'ok');")
            .unwrap();
    }
    let mut raw = fs::read(&corrupt_btree_path).unwrap();
    for b in raw.iter_mut().skip(100) {
        *b = 0xAA;
    }
    fs::write(&corrupt_btree_path, &raw).unwrap();
    let err = LabelStore::open(&corrupt_btree_path).err().unwrap();
    assert!(
        matches!(err, StoreError::CorruptedDatabase(_) | StoreError::Sqlite(_)),
        "unexpected error for corrupted b-tree: {err:?}"
    );
    assert_eq!(fs::read(&corrupt_btree_path).unwrap(), raw);
}

#[test]
fn negative_oversized_backup_exceeding_32mib_is_rejected_before_allocating() {
    let tmp = TempDir::new().unwrap();
    let huge_path = tmp.path().join("oversized_backup.json");
    {
        let mut f = File::create(&huge_path).unwrap();
        f.set_len((MAX_BACKUP_JSON_BYTES as u64) + 64).unwrap();
        f.flush().unwrap();
    }

    let mut store = LabelStore::open_in_memory().unwrap();
    assert!(matches!(
        store.preview_backup_file(&huge_path).unwrap_err(),
        StoreError::Core(LabelError::LimitExceeded(_))
    ));
    assert!(matches!(
        store
            .restore_backup_file(
                &huge_path,
                RestoreOptions {
                    mode: RestoreMode::Replace,
                    include_print_history: true,
                    include_relay_url: true,
                },
            )
            .unwrap_err(),
        StoreError::Core(LabelError::LimitExceeded(_))
    ));
}

#[test]
fn crash_in_middle_of_replace_restore_rolls_back_atomically_on_wal_file_db() {
    let tmp = TempDir::new().unwrap();
    let db_path = tmp.path().join("atomicity_wal.sqlite");

    let existing_id = {
        let mut store = LabelStore::open(&db_path).unwrap();
        let existing = store
            .create_template(NewTemplate {
                name: "Sobrevivente Atômico".to_string(),
                mode: LabelMode::Canvas,
                canvas_json: Some("[]".to_string()),
                html: None,
                variables: vec![],
                label_profile: "simple-50x30".to_string(),
                display_orientation: LabelDisplayOrientation::Landscape,
                corner_style: LabelCornerStyle::Rect,
                density: 3,
                print_rows: vec![],
                variable_text: None,
                category: Some("Teste".to_string()),
                favorite: Some(true),
                material_config_id: None,
            })
            .unwrap();
        store.set_setting("sentinel", "preserve-me").unwrap();

        let f1 = read_fixture("ts_backup_01_canvas_versions_icons.json");
        let err = store
            .restore_backup_json_with_hook(
                &f1,
                RestoreOptions {
                    mode: RestoreMode::Replace,
                    include_print_history: true,
                    include_relay_url: true,
                },
                |stage| {
                    if stage == RestoreStage::AfterTemplates {
                        Err(StoreError::TransactionAborted(
                            "Falha simulada após DELETE e INSERT parcial".to_string(),
                        ))
                    } else {
                        Ok(())
                    }
                },
            )
            .unwrap_err();
        assert!(matches!(err, StoreError::TransactionAborted(_)));
        existing.id
    };

    // Reopen fresh from WAL file on disk: must have original template & sentinel intact, zero partial rows!
    let reopened = LabelStore::open(&db_path).unwrap();
    let templates = reopened.list_templates().unwrap();
    assert_eq!(templates.len(), 1);
    assert_eq!(templates[0].id, existing_id);
    assert_eq!(templates[0].name, "Sobrevivente Atômico");
    assert_eq!(
        reopened.get_setting("sentinel").unwrap().as_deref(),
        Some("preserve-me")
    );
    assert!(reopened.list_personal_icons().unwrap().is_empty());
    assert!(reopened.get_recovery_backup_snapshot().unwrap().is_none());
}

#[test]
fn import_check_binary_succeeds_on_valid_fixture_and_fails_on_bad_json() {
    let exe = env!("CARGO_BIN_EXE_import-check");

    let ok_out = Command::new(exe)
        .arg(fixture_path("ts_backup_01_canvas_versions_icons.json"))
        .arg("--json")
        .output()
        .expect("import-check binary should run");
    assert!(
        ok_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&ok_out.stderr)
    );
    let stdout = String::from_utf8(ok_out.stdout).unwrap();
    assert!(stdout.contains("\"roundTripEquivalent\": true"));
    assert!(stdout.contains("\"addCopiesVerified\": true"));

    let tmp = TempDir::new().unwrap();
    let bad_path = tmp.path().join("bad.json");
    fs::write(&bad_path, "{broken").unwrap();

    let fail_out = Command::new(exe)
        .arg(&bad_path)
        .output()
        .expect("import-check binary should run on invalid file");
    assert!(!fail_out.status.success());
}
