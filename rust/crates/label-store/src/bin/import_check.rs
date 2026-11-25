#![forbid(unsafe_code)]

use label_core::limits::MAX_BACKUP_JSON_BYTES;
use label_store::backup_io::read_bounded_utf8_file;
use label_store::verify_backup_import_round_trip;
use std::path::PathBuf;
use std::process::ExitCode;

fn print_usage() {
    eprintln!(
        "Uso: import-check <arquivo-backup.json> [--json]\n\
         Valida localmente (100% offline, sem enviar dados) um pacote de backup JSON v1\n\
         do NIIMBOT B1 Label Studio e testa o round-trip TS -> Rust SQLite -> JSON."
    );
}

fn run() -> Result<(), String> {
    let mut file_path: Option<PathBuf> = None;
    let mut json_output = false;

    for arg in std::env::args_os().skip(1) {
        let s = arg.to_string_lossy();
        if s == "-h" || s == "--help" {
            print_usage();
            return Ok(());
        } else if s == "--json" {
            json_output = true;
        } else if s.starts_with('-') {
            return Err(format!("Opção desconhecida: {s}"));
        } else if file_path.is_none() {
            file_path = Some(PathBuf::from(arg));
        } else {
            return Err("Informe apenas um arquivo de backup JSON.".to_string());
        }
    }

    let Some(path) = file_path else {
        print_usage();
        return Err("Caminho do arquivo de backup não informado.".to_string());
    };

    let raw = read_bounded_utf8_file(&path, MAX_BACKUP_JSON_BYTES).map_err(|e| e.to_string())?;
    let report = verify_backup_import_round_trip(&raw).map_err(|e| e.to_string())?;

    if json_output {
        let out = serde_json::to_string_pretty(&report).map_err(|e| e.to_string())?;
        println!("{out}");
    } else {
        println!(
            "OK: {} (formato={}, versão={}, exportedAt={})",
            path.display(),
            report.format,
            report.version,
            report.exported_at
        );
        println!(
            "  templates={}, drafts={}, personalIcons={}, templateVersions={}, materialConfigs={}, printHistory={}",
            report.templates_count,
            report.drafts_count,
            report.personal_icons_count,
            report.template_versions_count,
            report.material_configs_count,
            report.print_history_count
        );
        println!(
            "  round_trip_equivalent={}, add_copies_verified={}, exported_bytes={}",
            report.round_trip_equivalent, report.add_copies_verified, report.exported_bytes
        );
    }

    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            eprintln!("ERRO import-check: {err}");
            ExitCode::FAILURE
        }
    }
}
