# Relatório — Integração 1 (`rust/integration`)

- **Branch:** `rust/integration` (criada a partir de `rust/r2-label-core` @ `e3a22fc`)
- **Crates integradas no workspace (`rust/`):**
  - `crates/label-core` (`R2`)
  - `crates/label-printer` (`R3`)
  - `crates/label-store` (`R4`)
  - `crates/label-assets` (`R5`)
  - `crates/label-html` (`R8` + ajustes H1/H2)
  - `crates/label-relay` (`R9`)
  - `crates/label-e2e-tests` (`publish = false`, suíte E2E offline do workspace)
- **Limites preservados:** nenhuma alteração em `frontend/`, `backend/`, `launcher/`, `CLAUDE.md`, `main` ou worktrees de outros bots; nenhum dado pessoal do dono; execução e testes 100% offline (sem conexão real de impressora nem rede externa).

---

## 1. Merges Executados (`--no-ff`, sem rebase)

| Ordem | Branch / Ref de origem | SHA de origem | Commit de merge em `rust/integration` | Conflitos & Resolução |
| --- | --- | --- | --- | --- |
| Base | `rust/r2-label-core` | `e3a22fc` | — | Base inicial (`R2`) |
| 1 | `rust/r4-label-store` *(ref local)* | `79747c0` | `afcb1b6` | Sem conflitos |
| 2 | `origin/rust/r5-label-assets` | `d8c8550` | `1da245b` | Conflito esperado em `rust/Cargo.toml` (`members`) resolvido mantendo todas as crates; `rust/Cargo.lock` atualizado via `cargo check` |
| 3 | `origin/rust/r8-label-html` | `893052c` | `169b737` | Conflitos esperados em `rust/Cargo.toml` (`members`) e `rust/Cargo.lock`; `Cargo.toml` mesclado mantendo as 4 crates e `rust/Cargo.lock` regenerado integralmente via `git checkout --ours rust/Cargo.lock && cargo check --manifest-path rust/Cargo.toml --workspace` (sem edição manual) |
| 4 | `origin/rust/r5-label-assets` *(atualização R5 doc)* | `7ce4ee4` | `345ad19` | Sem conflitos (`rust/docs/R5_RELATORIO.md`) |
| 5 | `origin/rust/r3-label-printer` | `3af96da` | `ed2a202` | Conflitos esperados apenas em `rust/Cargo.toml` (`members`) e `rust/Cargo.lock`; `Cargo.toml` mesclado e `rust/Cargo.lock` regenerado via `git checkout --ours rust/Cargo.lock && cargo check --manifest-path rust/Cargo.toml --workspace` |
| 6 | `origin/rust/r9-label-relay` | `7248888` | `d084636` | Conflitos esperados apenas em `rust/Cargo.toml` (`members`) e `rust/Cargo.lock`; `Cargo.toml` mesclado e `rust/Cargo.lock` regenerado via `git checkout --ours rust/Cargo.lock && cargo check --manifest-path rust/Cargo.toml --workspace` |

### Verificação de não-duplicação do `label-core`
- `label-store`, `label-assets` e `label-html` dependem diretamente de `label-core = { path = "../label-core" }` e reutilizam modelos/backup v1, geometria, perfis, limites, fontes, `icon_b1`, `apply_variables`, `HtmlRenderer` e `sanitize_svg_icon` sem duplicação.
- `label-printer` implementa exclusivamente o protocolo de pacotes NIIMBOT B1 e transportes BLE/Serial (`PrintJob`/`Confirmation`/`Session`).
- `label-relay` implementa o servidor HTTP/WebSocket local em `axum` e o conversor de upload (`image_job.rs` compatível com Pillow 13) para fila de revisão, sem duplicar os renderizadores nem os modelos do `label-core`.

---

## 2. Ajustes H1 e H2 do Golfinho em `label-html` (R8)

### H1 — Proteção contra injeção CSS em `{{var}}` dentro de `style="..."` e `<style>`
- **Problema:** a substituição simples (`escape_html`) escapava apenas `< > & " '`, permitindo que uma variável inserida dentro de `style="color: {{cor}}"` ou `<style>...</style>` com valor `;position:absolute;inset:0;background:#000` injetasse declarações CSS e pintasse toda a etiqueta.
- **Solução (`rust/crates/label-html/src/renderer.rs` e `src/lib.rs`):**
  - `escape_css_value(input: &str) -> String`: aplica escape hexadecimal CSS Syntax Level 3 (`\XX `) em delimitadores e caracteres estruturais (`; : { } ( ) " ' \ / * ! < > & = @` e caracteres de controle), preservando valores CSS legítimos (`#000`, `16px`, `100%`, `1px solid #000`).
  - `validate_css_value(input: &str) -> label_core::Result<()>`: rejeita caracteres estruturais de injeção e sequências `url(` / `expression(` / `javascript:` / `@import`.
  - `VariableSubstitutionMode` (`ContextAwareCss` como **default**, `StrictCssValidation`, `HtmlOnly`), `substitute_html_variables_with_mode`, `substitute_html_variables_context_aware` e `HtmlRenderOptions::variable_mode`, com aviso de segurança documentado na API.
- **Evidência:** `h1_css_context_variable_escaping_blocks_style_injection_and_preserves_valid_values` em `label-html/tests/unit_tests.rs` + teste E2E em `label-e2e-tests`.

### H2 — Limite de 1 render HTML em voo por vez (`GLOBAL_RENDER_SLOT`)
- **Problema:** ao disparar `recv_timeout` no chamador, a thread `"label-html-blitz"` continuava rodando em segundo plano, podendo acumular threads sob timeouts consecutivos.
- **Solução (`rust/crates/label-html/src/renderer.rs` e `src/lib.rs`):**
  - `RenderSlot` (`Mutex<bool>` + `Condvar`) e guard RAII `RenderSlotGuard` em `GLOBAL_RENDER_SLOT`, movendo o guard para dentro da worker thread para liberar o slot apenas quando a renderização realmente terminar. Exposta `in_flight_render_count() -> usize`.
- **Evidência:** `renderer::tests::h2_single_in_flight_render_prevents_thread_accumulation_on_timeout` (unitário determinístico com barreira) + `h2_concurrent_renders_never_exceed_one_in_flight_and_drain_cleanly` em `label-html/tests/unit_tests.rs`.

---

## 3. Consolidação de `rust/THIRD_PARTY_NOTICES.md` (R2 + R3 + R4 + R5 + R8 + R9)

Atualizado a partir da árvore real de dependências (`cargo tree -p label-core -p label-printer -p label-store -p label-assets -p label-html -p label-relay -e normal,build` + `cargo metadata --format-version 1`, totalizando **362 pacotes externos** normal+build no target Windows MSVC):
- **R5 (`label-assets`) & R2 (`label-core`)**: 67 ícones Lucide + 26 Lucide-adaptado (ISC / MIT), 214 ícones MDI (Apache-2.0) e 25 famílias de fontes embutidas (OFL / Apache-2.0).
- **R3 (`label-printer`)**: avisos e textos MIT de `niimbot-label-designer` (Copyright 2025 Albin Winkelmann) e `niimbluelib` (Copyright 2024 MultiMote) em `crates/label-printer/licenses/`, `crates/label-printer/NOTICES.md`, além de `serialport` `4.10.1` (**MPL-2.0**) e `btleplug` `0.13.5` (`MIT/Apache-2.0/BSD-3-Clause`).
- **R8 (`label-html`)**: 16 crates **MPL-2.0** da família Blitz/`stylo`/`selectors`/`cssparser` + `stylo_taffy` (`MIT OR Apache-2.0 OR MPL-2.0`), com instruções da MPL-2.0 §§ 3.1–3.2 e URLs upstream.
- **R4 (`label-store`)**: `rusqlite` `0.39.0` / `libsqlite3-sys` `0.37.0` (`MIT` + SQLite C amalgamation **Public Domain**), `directories` `6.0.0`, `sha2` `0.10.9`.
- **R9 (`label-relay`)**: stack `axum`/`hyper`/`tower-http`/`tokio-tungstenite`/`multer`/`matchit` (`MIT AND BSD-3-Clause`) registrada integralmente na tabela de 362 pacotes, com comando PowerShell reproduzível de regeneração.

---

## 4. Suíte E2E Offline (`rust/crates/label-e2e-tests/tests/e2e_offline.rs`)

Todos os 4 cenários rodam 100% offline, sem conexão real com impressora física nem rede externa:
1. `e2e_offline_starter_to_canvas_html_store_and_golden_parity`: carrega starters do `label-assets`, renderiza via `CanvasRenderer` (`label-core`) e `BlitzHtmlRenderer` (`label-html`) validando goldens (`b1_canvas_derived` e `b1_html_derived`), importa ícone SVG `org-box`, persiste em SQLite WAL temporário (`LabelStore`), exporta/restaura Backup v1 em um segundo SQLite e valida bit-a-bit após re-renderização.
2. `e2e_offline_assets_frames_i18n_and_html_css_injection_defense`: valida `frames()`, `t("common.save")` e template HTML parametrizado no SQLite bloqueando payload de injeção CSS em `{{cor}}`.
3. `e2e_offline_printer_prepare_review_confirm_and_send_with_test_transport`: renderiza `starter-box` (`label-assets` + `label-core`), executa o fluxo `PrintJob::prepare` -> revisão do snapshot imutável (`bitmap()`, `settings()`, `packets()`) -> `confirm()` -> `Session::new(MockB1Transport).send(...)` validando handshake (`0xc1`/`0x40`), linhas, polling (`0xa3`), `PRINT_END` (`0xf3`) e fechamento limpo sem hardware.
4. `e2e_offline_relay_loopback_enqueues_review_job_and_bridges_to_printer_flow`: sobe `label_relay::start` em `127.0.0.1:0` (loopback), assina `handle.subscribe()`, checa `GET /api/status`, enfileira revisão via `POST /api/starter-box/print` (`202 {"queued": 1}`), recebe `ReviewJob::Variables`, renderiza com `label-assets` + `label-core` e conclui `PrintJob::prepare -> confirm -> Session::send` no transporte mock.

---

## 5. Validações Executadas (após a última alteração de código)

| Comando | Resultado | Números / Detalhes |
| --- | --- | --- |
| `cargo test --manifest-path rust/Cargo.toml --workspace` | **OK (exit 0)** | **107 testes + 1 doc-test = 108 passaram, 0 falharam** (`label-assets`: 18, `label-core`: 16, `label-e2e-tests`: 4, `label-html`: 14 [1 unit + 4 parity + 9 unit_tests], `label-printer`: 9 + 1 doc-test [2 goldens + 7 session + 1 compile_fail], `label-relay`: 30 [10 unit + 2 contract + 2 print_image + 6 routes + 10 security], `label-store`: 16 [8 backup_restore + 8 store]) |
| `cargo clippy --manifest-path rust/Cargo.toml --workspace --all-targets -- -D warnings` | **OK (exit 0)** | 0 warnings, 0 errors nas 7 crates |
| `cargo doc --manifest-path rust/Cargo.toml --workspace --no-deps` | **OK (exit 0)** | Documentação gerada para todas as 7 crates sem warnings |
| `cargo fmt --manifest-path rust/Cargo.toml -p label-e2e-tests -p label-printer -p label-relay -- --check` + `rustfmt --edition 2021 --check` nos trechos editados | **OK (exit 0)** | `label-assets`, `label-printer`, `label-relay`, `label-e2e-tests`, `label-html/src/lib.rs` e todas as linhas adicionadas/alteradas em `label-html` passam `rustfmt --check` *(obs.: linhas pré-existentes não alteradas de R2/R4/R8 mantêm diff em `cargo fmt --all -- --check`)* |
