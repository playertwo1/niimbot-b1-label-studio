# Relatório da Fase R4 — Crate `label-store` (NIIMBOT B1 Label Studio)

- **Branch:** `rust/r4-label-store` (base: `rust/r2-label-core` / `e3a22fc`)
- **Workspace Cargo:** `rust/` (`crates/label-store`, diff mínimo de 1 linha em `rust/Cargo.toml`)
- **Origem dos requisitos e licença:** derivado de `albznw/niimbot-label-designer` (MIT, copyright Albin Winkelmann) e do esquema IndexedDB/TypeScript local do projeto.
- **Reutilização de `label-core`:** todos os tipos e helpers do backup v1 (`Template`, `TemplateVersion`, `DraftRecord`, `PersonalIcon`, `MaterialConfig`, `PrintJobRecord`, `SettingEntry`, `RawDbSnapshot`, `BackupPackage`, `parse_backup`, `serialize_backup`, `validate_backup_for_restore`, `analyze_restore_conflicts`, `prepare_restore_payload`, `MAX_BACKUP_JSON_BYTES`, `validate_material_config`, `sanitize_svg_icon`) são importados diretamente de `label-core`, sem duplicação e sem alterações em `label-core`.
- **Execução:** 100% offline (`--offline`), zero rede, sem escrita no `%APPDATA%` real durante os testes (uso exclusivo de `open_in_memory()` e `tempfile::TempDir`), e apenas fixtures sintéticas (zero dados pessoais).

---

## 1. Arquitetura e Módulos (`#![forbid(unsafe_code)]`)

Inspeção estática em `rust/crates/label-store/src/**/*.rs`: **`0` ocorrências de `unsafe` (além da diretiva `#![forbid(unsafe_code)]`), `0` `.unwrap()`, `0` `.expect()` e `0` `panic!()`**.

| Módulo | Responsabilidade | Principais símbolos públicos |
| --- | --- | --- |
| `paths` | Resolução de diretório de dados padrão em `%APPDATA%` via `directories::ProjectDirs` (`com.niimbot.niimbot-b1-label-studio`) sem criar arquivos ao consultar o caminho | `default_app_data_dir`, `default_db_path`, `DEFAULT_DB_FILENAME` (`"label-store.db"`) |
| `error` | Erros tipados (`thiserror`) cobrindo SQLite, corrupção, schema futuro, limites e validação | `StoreError` (`CorruptedDatabase`, `FutureSchemaVersion`, `BasketIncompatible`, `TransactionAborted`, `Core(LabelError)`, ...), `Result` |
| `schema` | Validação pré-abertura (magic SQLite, `PRAGMA user_version`, `PRAGMA quick_check(1)` em modo read-only), ativação de `PRAGMA journal_mode = WAL`, `foreign_keys = ON`, `synchronous = FULL`, migração aditiva v0 -> v1 | `CURRENT_SCHEMA_VERSION` (`1`) |
| `versions` | Versões imutáveis, igualdade estrita de conteúdo (`isSameVersionContent`), hash SHA-256 determinístico, reconstrução de template e cálculo de armazenamento | `is_same_version_content`, `version_content_hash`, `template_version_content_hash`, `create_version_snapshot`, `reconstruct_template_from_version`, `calculate_versions_storage_bytes` |
| `icons` | Normalização de nome (`1..=80`) e categorias (`1..=10`, default `"Outros"`), unicidade case-insensitive, validação PNG/SVG e parâmetros B1 (`thickening` `0..=2`, `crop` `[0,1]`) | `normalize_personal_icon_name`, `normalize_personal_icon_categories`, `validate_personal_icon_png_bytes`, `validate_personal_icon_svg`, `validate_processing_parameters`, `assert_unique_personal_icon_name` |
| `basket` | Fila persistente da cesta de impressão (`print_basket_items`), checagem de compatibilidade por `label_profile` e `display_orientation`, validação 1-bit `{0, 255}`, clamps (`quantity 1..=1000`, `density 1..=5`) e resumo | `BasketItem`, `BasketItemStatus`, `BasketSummary`, `BasketExecutionReport`, `validate_basket_compatibility`, `validate_basket_bitmap`, `summarize_basket` |
| `store` | Motor SQLite `LabelStore` com CRUD transacional (`TransactionBehavior::Immediate`) para templates (`canvas`/`html`), drafts (`save_draft` shallow merge), versões deduplicadas, ícones pessoais, configurações de material (seed E15 sob demanda), settings, histórico paginado e execução sequencial E13 da cesta | `LabelStore`, `NewTemplate`, `TemplatePatch`, `NewPersonalIcon`, `PersonalIconPatch`, `NewPrintJob`, `PrintHistoryPage`, `default_material_configs` |
| `backup_io` | Exportação backup v1 (`includePrintHistory`, `includeRelayUrl`), preview com detecção de colisões, restauração atômica (`AddCopies` e `Replace` com snapshot de recuperação `recovery_backup_snapshot`), leitura limitada a `32 MiB`, hook determinístico para teste de crash no meio da transação e verificação round-trip | `RestoreStage`, `RestoreOutcome`, `ImportCheckReport`, `read_bounded_utf8_file`, `verify_backup_import_round_trip`, `packages_equivalent`, `RECOVERY_SNAPSHOT_SETTING_KEY` |
| `bin/import_check` | Binário CLI local/offline **`import-check`** (`--json` opcional) que lê arquivo JSON limitado a `32 MiB`, valida o schema v1 e executa round-trip completo `TS -> Rust SQLite -> JSON` + `add-copies` em memória | `import-check <arquivo-backup.json> [--json]` |

---

## 2. Esquema SQLite v1 (`PRAGMA user_version = 1`, Modo WAL)

Tabelas criadas em transação `IMMEDIATE` na migração aditiva v0 -> v1:

1. `templates` (+ índice `idx_templates_updated_at`): armazena `canvas` e `html`, `category` e `favorite` anuláveis para preservar ausência em backups legados sem mutar dados importados, além de `extra_json` para campos desconhecidos.
2. `drafts`: rascunhos ativos indexados por `id` do template, com `data_json` e `updated_at`.
3. `template_versions` (+ índices `idx_template_versions_template_id`, `idx_template_versions_created_at`, restrição `UNIQUE(template_id, version_number)`): snapshots imutáveis com `content_hash` SHA-256 para deduplicação; `variables_json` e `print_rows_json` anuláveis para round-trip fiel.
4. `personal_icons`: PNG base64, SVG sanitizado opcional, metadados de geração ChatGPT manual e ajustes B1 (`crop`, `threshold`, `thickening`).
5. `material_configs` (+ índices `idx_material_configs_profile_id`, `idx_material_configs_updated_at`): calibrações de material B1 (E15). `raw_snapshot()` lê sem semear defaults; `list_material_configs()` semeia `default_material_configs()` quando vazio (idêntico a `db.ts`).
6. `settings`: chave/valor (`lastTemplateId`, `backendUrl`, `starter_favorite_template_keys`, `recovery_backup_snapshot`, etc.).
7. `print_history` (+ índice `idx_print_history_printed_at`): histórico de impressões paginável ordenado por `printed_at DESC, rowid DESC`.
8. `print_basket_items` (+ índice `idx_print_basket_position`): fila ordenada de bitmaps 1-bit e status (`pending`, `sending`, `completed`, `failed`, `uncertain`) com parada imediata na primeira falha (E13).

---

## 3. Round-Trip IndexedDB (TS -> Rust -> JSON) e Robustez

- Gerados **3 pacotes de backup sintéticos pelo código TypeScript real** (`frontend/src/lib/backup.ts`, `restore.ts`, `types/template-version.ts`, `types/material.ts`, `data/starter-templates.ts`, `data/curated-icons.ts`) via [`generate_ts_backups.mjs`](../crates/label-store/scripts/generate_ts_backups.mjs) em `Node v24.20.0`:
  1. `tests/fixtures/ts_backup_01_canvas_versions_icons.json` — templates canvas (`simple-50x30`, `cable-40x30`), 2 versões, draft ativo, ícone pessoal PNG com parâmetros B1, configs padrão, relay URL e histórico (`8.402` bytes exportados, `roundTripEquivalent=true`, `addCopiesVerified=true`).
  2. `tests/fixtures/ts_backup_02_html_and_svg_icons.json` — template HTML + `double-30x15`, 2 versões, draft, ícone pessoal SVG curado, material local `tested_ok` verificando demote E15 (`imported_package`/`untested`) na restauração (`4.696` bytes exportados, `roundTripEquivalent=true`, `addCopiesVerified=true`).
  3. `tests/fixtures/ts_backup_03_legacy_minimal_and_collisions.json` — pacote legado mínimo (sem chave `materialConfigs` e sem `category`/`favorite`) com nomes/IDs colidentes para validar detecção de conflitos no preview e sufixação `"(Cópia 1)"` / `"(Cópia 2)"` no modo `AddCopies` (`1.258` bytes exportados, `roundTripEquivalent=true`, `addCopiesVerified=true`).
- **Robustez e atomicidade validadas por testes dedicados:**
  - JSON malformado (`StoreError::Core(LabelError::Json(_))`) e schema de backup futuro `v99` (`StoreError::Core(LabelError::InvalidBackup(_))`) rejeitados sem alterar o banco existente.
  - Arquivo excedendo `32 MiB` (`MAX_BACKUP_JSON_BYTES`) rejeitado pela leitura de metadados antes de alocar buffer (`LabelError::LimitExceeded`).
  - Banco SQLite com cabeçalho inválido, b-tree corrompido ou `PRAGMA user_version = 99` rejeitado em verificação read-only pré-migração (`CorruptedDatabase` / `FutureSchemaVersion`), preservando byte-a-byte o arquivo em disco.
  - Teste de falha determinística no meio da transação `Replace` (`RestoreStage::AfterTemplates`, após `DELETE` e `INSERT` parcial) em arquivo SQLite WAL em disco: rollback completo confirmado ao reabrir o banco.

---

## 4. Validações Executadas

Todos os comandos abaixo foram executados localmente em `rust/` com `--offline`:

| Verificação | Comando | Resultado |
| --- | --- | --- |
| Testes completos do workspace | `cargo test --manifest-path rust/Cargo.toml --offline` | **32/32 passaram, 0 falhas** (`label-core`: 4 parity + 12 unit = 16; `label-store`: 8 `store_tests` + 8 `backup_restore_tests` = 16) |
| Clippy estrito | `cargo clippy --manifest-path rust/Cargo.toml --all-targets --offline -- -D warnings` | **Verde (0 warnings, 0 erros)** |
| Documentação Rustdoc | `$env:RUSTDOCFLAGS="-D warnings"; cargo doc --manifest-path rust/Cargo.toml --no-deps --offline` | **Verde (0 warnings)** |
| Binário CLI `import-check` | `cargo run --manifest-path rust/Cargo.toml -p label-store --bin import-check --offline -- <fixture>` (3 fixtures TS + fixture inválida via teste) | **3/3 fixtures válidas OK (`roundTripEquivalent=true`, `addCopiesVerified=true`); entrada inválida retorna exit code != 0** |
| Gerador de fixtures TS | `node rust/crates/label-store/scripts/generate_ts_backups.mjs` | **3 fixtures geradas e validadas por `validateBackupPackage` + `validateBackupForRestore` do TS** |
| Auditoria estática `src/` | `Select-String -Path "rust/crates/label-store/src/**/*.rs","rust/crates/label-store/src/*.rs" -Pattern "unsafe\|\.unwrap\(\|\.expect\(\|panic!\("` | **0 `.unwrap()`, 0 `.expect()`, 0 `panic!()`, apenas `#![forbid(unsafe_code)]`** |

---

## 5. Licenças das Crates Utilizadas (`label-store`)

Inventário completo obtido diretamente de `cargo tree --manifest-path rust/Cargo.toml -p label-store --offline --prefix none --format "{p} | {l}"`. Todas as licenças são permissivas ou dual-licenciadas compatíveis com o projeto **MIT** (nenhuma dependência GPL exclusiva é utilizada):

### 5.1 Dependências Diretas e do Workspace (`label-store`)

| Crate | Versão | Licença | Papel |
| --- | --- | --- | --- |
| `label-core` | `0.1.0` | `MIT` | Tipos/validação/preparo do backup v1, limites (`32 MiB`), sanitização SVG e validação de materiais |
| `rusqlite` (`bundled`) | `0.39.0` | `MIT` | Engine SQLite embarcado (SQLite C amalgamado é Domínio Público; binding Rust é MIT) |
| `directories` | `6.0.0` | `MIT OR Apache-2.0` | Resolução de `%APPDATA%` / diretórios padrão do SO |
| `chrono` | `0.4.45` | `MIT OR Apache-2.0` | Timestamps ISO-8601 UTC determinísticos |
| `sha2` | `0.10.9` | `MIT OR Apache-2.0` | Hash de conteúdo para deduplicação de versões |
| `serde` | `1.0.229` | `MIT OR Apache-2.0` | Serialização/deserialização estruturada |
| `serde_json` | `1.0.154` | `MIT OR Apache-2.0` | Serialização JSON v1, `drafts` e `extra_json` |
| `thiserror` | `2.0.21` | `MIT OR Apache-2.0` | Derivação de `StoreError` |
| `uuid` (`v4`) | `1.29.3` | `Apache-2.0 OR MIT` | Geração de IDs únicos na criação e remapeamento `AddCopies` |
| `tempfile` *(dev-dep)* | `3.27.0` | `MIT OR Apache-2.0` | Diretórios temporários isolados em testes |

### 5.2 Dependências Transitivas e de Build (Compilação Windows `x86_64-pc-windows-msvc`)

- **`MIT`:** `color_quant v1.1.0`, `core_maths v0.1.1`, `float-cmp v0.9.0`, `fontdb v0.23.0` / `v0.24.0`, `generic-array v0.14.7`, `harfrust v0.5.2` / `v0.15.0`, `imagesize v0.15.0`, `libm v0.2.16`, `libsqlite3-sys v0.37.0` *(SQLite C em Domínio Público)*, `pico-args v0.5.0`, `rgb v0.8.53`, `simd-adler32 v0.3.10`, `strict-num v0.1.1`, `synstructure v0.14.0`, `xmlwriter v0.1.0`, `zmij v1.0.23`.
- **`MIT OR Apache-2.0` / `Apache-2.0 OR MIT` / `MIT/Apache-2.0`:** `arrayvec v0.7.8`, `autocfg v1.5.1`, `base64 v0.22.1` / `v0.23.1`, `bitflags v2.13.2`, `block-buffer v0.10.4`, `cc v1.11.3`, `cfg-if v1.0.5`, `cpufeatures v0.2.17`, `crc32fast v1.5.6`, `crypto-common v0.1.7`, `data-url v0.3.2`, `digest v0.10.7`, `dirs-sys v0.5.0`, `fallible-iterator v0.3.0`, `fallible-streaming-iterator v0.1.9`, `fastrand v2.5.0`, `fdeflate v0.3.7`, `find-msvc-tools v0.1.15`, `flate2 v1.1.11`, `font-types v0.11.3` / `v0.12.7`, `getrandom v0.4.3`, `gif v0.14.2`, `hashbrown v0.16.1`, `hashlink v0.11.1`, `image v0.25.10`, `image-webp v0.2.4`, `itoa v1.0.19`, `kurbo v0.13.1`, `linebender_resource_handle v0.1.1`, `log v0.4.35`, `memmap2 v0.9.12`, `num-traits v0.2.19`, `once_cell v1.21.4`, `pkg-config v0.3.34`, `png v0.18.1`, `polycool v0.4.0`, `proc-macro2 v1.0.107`, `qrcode v0.14.1`, `quick-error v2.0.1`, `quote v1.0.47`, `rangemap v1.9.0`, `read-fonts v0.37.0` / `v0.41.0` / `v0.46.0`, `regex v1.13.2`, `regex-automata v0.4.19`, `regex-syntax v0.8.12`, `resvg v0.50.0`, `roxmltree v0.21.2`, `rustc-hash v2.1.3`, `serde_core v1.0.229`, `serde_derive v1.0.229`, `shlex v2.0.1`, `simplecss v0.2.2`, `siphasher v1.0.4`, `skrifa v0.40.0` / `v0.44.0` / `v0.49.0`, `smallvec v1.16.6`, `smol_str v0.3.7`, `stable_deref_trait v1.2.1`, `svgtypes v0.16.2`, `swash v0.2.10`, `syn v3.0.10`, `sys-locale v0.3.2`, `thiserror-impl v2.0.21`, `ttf-parser v0.25.1`, `typenum v1.20.1`, `unicode-bidi v0.3.18`, `unicode-script v0.5.9`, `unicode-segmentation v1.13.3`, `unicode-vo v0.1.0`, `usvg v0.50.0`, `vcpkg v0.2.15`, `version_check v0.9.5`, `weezl v0.1.12`, `windows-link v0.2.1`, `windows-sys v0.61.2`, `yazi v0.2.2`, `zeno v0.3.3`.
- **`BSD-2-Clause` / `BSD-3-Clause` / `BSD-3-Clause OR Apache-2.0`:** `arrayref v0.3.9` (`BSD-2-Clause`), `tiny-skia v0.12.0` (`BSD-3-Clause`), `tiny-skia-path v0.12.0` (`BSD-3-Clause`), `moxcms v0.8.1` (`BSD-3-Clause OR Apache-2.0`), `pxfm v0.1.30` (`BSD-3-Clause OR Apache-2.0`).
- **`Zlib` / `MIT OR Zlib OR Apache-2.0` / `0BSD OR MIT OR Apache-2.0`:** `adler2 v2.0.1` (`0BSD OR MIT OR Apache-2.0`), `bytemuck v1.25.2`, `bytemuck_derive v1.12.1`, `foldhash v0.2.0` (`Zlib`), `miniz_oxide v0.8.9` / `v0.9.1`, `slotmap v1.1.1` (`Zlib`), `tinyvec v1.13.3`, `zune-core v0.5.3`, `zune-jpeg v0.5.15`.
- **`Unlicense OR MIT`:** `aho-corasick v1.1.5`, `byteorder-lite v0.1.0`, `memchr v2.8.3`.
- **`Apache-2.0` / `Apache-2.0 OR GPL-2.0-only` / `Unicode-3.0`:** `unicode-linebreak v0.1.5` (`Apache-2.0`), `self_cell v1.3.0` (`Apache-2.0 OR GPL-2.0-only`, utilizada sob `Apache-2.0`), `unicode-ident v1.0.27` (`(MIT OR Apache-2.0) AND Unicode-3.0`), `yoke v0.8.4` (`Unicode-3.0`), `yoke-derive v0.8.4` (`Unicode-3.0`), `zerofrom v0.1.8` (`Unicode-3.0`), `zerofrom-derive v0.1.8` (`Unicode-3.0`).
- **`MPL-2.0`:** `option-ext v0.2.0` (dependência transitiva de `dirs-sys v0.5.0`, compatível como componente de biblioteca sob MPL-2.0 sem alteração do arquivo fonte da crate).
