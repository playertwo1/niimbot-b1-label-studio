# Relatório — Integração 1 (`rust/integration`)

- **Branch:** `rust/integration` (criada a partir de `rust/r2-label-core` @ `e3a22fc`)
- **Crates integradas no workspace (`rust/`):**
  - `crates/label-core` (`R2`)
  - `crates/label-store` (`R4`)
  - `crates/label-assets` (`R5`)
  - `crates/label-html` (`R8` + ajustes H1/H2)
  - `crates/label-e2e-tests` (`publish = false`, suíte E2E offline do workspace)
- **Limites preservados:** nenhuma alteração em `frontend/`, `backend/`, `launcher/`, `CLAUDE.md`, `main` ou worktrees de outros bots; nenhum dado pessoal do dono; execução e testes 100% offline.

---

## 1. Merges Executados (ordem estrita `--no-ff`, sem rebase)

| Ordem | Branch / Ref de origem | SHA de origem | Commit de merge em `rust/integration` | Conflitos & Resolução |
| --- | --- | --- | --- | --- |
| Base | `rust/r2-label-core` | `e3a22fc` | — | Base inicial |
| 1 | `rust/r4-label-store` *(ref local)* | `79747c0` | `afcb1b6` | Sem conflitos |
| 2 | `origin/rust/r5-label-assets` | `d8c8550` | `1da245b` | Conflito esperado em `rust/Cargo.toml` (`members`) resolvido mantendo todas as crates; `rust/Cargo.lock` atualizado via `cargo check --workspace` |
| 3 | `origin/rust/r8-label-html` | `893052c` | `169b737` | Conflitos esperados em `rust/Cargo.toml` (`members`) e `rust/Cargo.lock`; `Cargo.toml` mesclado mantendo as 4 crates e `rust/Cargo.lock` regenerado integralmente via `git checkout --ours rust/Cargo.lock && cargo check --manifest-path rust/Cargo.toml --workspace` (sem edição manual) |

### Verificação de não-duplicação do `label-core`
Todas as crates integradas consomem `label-core = { path = "../label-core" }` diretamente, sem copiar módulos:
- `label-store`: reutiliza os tipos de modelo/backup v1 (`Template`, `TemplateVersion`, `DraftRecord`, `PersonalIcon`, `MaterialConfig`, `PrintJobRecord`, `SettingEntry`, `RawDbSnapshot`, `BackupPackage`), parser/serializador/restore/limites (`MAX_BACKUP_JSON_BYTES`, `validate_material_config`, `sanitize_svg_icon`) e `LabelError`.
- `label-assets`: reutiliza `Template`, `TemplateCanvas`, `StarterTemplate`, `LabelProfile`, `FontCatalogEntry`, `icon_b1` e `sanitize_svg_icon`.
- `label-html`: reutiliza `apply_variables`, `HtmlRenderer`, `HtmlRenderReport`, `MonochromeBitmap`, `LabelPrintDirection`, `LabelError`, fontes e perfis/limites do `label-core`.
- `label-e2e-tests`: exercita as 4 crates juntas sem duplicar utilitários internos.

---

## 2. Ajustes H1 e H2 do Golfinho em `label-html` (R8)

### H1 — Proteção contra injeção CSS em `{{var}}` dentro de `style="..."` e `<style>`
- **Problema:** a substituição simples (`escape_html`) escapava apenas `< > & " '`, permitindo que uma variável inserida dentro de `style="color: {{cor}}"` ou `<style>...</style>` com valor `;position:absolute;inset:0;background:#000` injetasse novas declarações CSS e pintasse toda a etiqueta.
- **Solução implementada em `rust/crates/label-html/src/renderer.rs` e reexportada em `src/lib.rs`:**
  - `escape_css_value(input: &str) -> String`: aplica escape hexadecimal CSS Syntax Level 3 (`\XX `) para delimitadores e caracteres estruturais (`; : { } ( ) " ' \ / * ! < > & = @` e caracteres de controle), preservando valores CSS legítimos (`#000`, `16px`, `100%`, `1px solid #000`, fontes/espaços).
  - `validate_css_value(input: &str) -> label_core::Result<()>`: valida estritamente rejeitando caracteres perigosos/estruturais de injeção e sequências `url(` / `expression(` / `javascript:` / `@import`.
  - `VariableSubstitutionMode`:
    - `ContextAwareCss` (**padrão** em `HtmlRenderOptions::default()` e no `BlitzHtmlRenderer`): escaneia o HTML diferenciando blocos `<style>...</style>` e valores do atributo `style` (com aspas duplas, simples ou sem aspas) de conteúdo HTML comum, aplicando `escape_css_value` no contexto CSS e `escape_html` fora dele.
    - `StrictCssValidation`: rejeita com `LabelError::Render` qualquer variável em contexto CSS que falhe em `validate_css_value`.
    - `HtmlOnly`: modo legado explícito (documentado como inseguro para templates com `{{var}}` em CSS).
  - Helpers públicos: `substitute_html_variables_with_mode`, `substitute_html_variables_context_aware` e campo `HtmlRenderOptions::variable_mode`. Documentação de segurança adicionada diretamente em `substitute_html_variables` e `VariableSubstitutionMode`.
- **Evidência em teste:** `h1_css_context_variable_escaping_blocks_style_injection_and_preserves_valid_values` em `crates/label-html/tests/unit_tests.rs` (comprova visualmente >85.000 px pretos no modo `HtmlOnly` vs <5.000 px no padrão `ContextAwareCss`, rejeição em `StrictCssValidation` e renderização normal de valores válidos) + cobertura E2E em `label-e2e-tests`.

### H2 — Limite de 1 render HTML em voo por vez (`GLOBAL_RENDER_SLOT`)
- **Problema:** quando o timeout do render dispara no chamador (`recv_timeout`), a thread worker `"label-html-blitz"` continuava viva em background; múltiplos timeouts concorrentes poderiam acumular threads e memória do Blitz/Vello.
- **Solução implementada em `rust/crates/label-html/src/renderer.rs` e reexportada em `src/lib.rs`:**
  - `RenderSlot` (`Mutex<bool>` + `Condvar`) e guard RAII `RenderSlotGuard` mantidos em `GLOBAL_RENDER_SLOT`.
  - O guard é adquirido antes do `thread::Builder::spawn` e **movido para dentro da thread worker**; assim, mesmo se o chamador sair por `LimitExceeded` após o timeout, nenhum novo render entra em voo até que o worker anterior finalize e libere o slot ao dropar `RenderSlotGuard`.
  - Função pública `in_flight_render_count() -> usize` exposta para observabilidade e testes (`0` ocioso, `1` em execução).
- **Evidência em teste:**
  - Unitário determinístico com `Barrier`/canais: `renderer::tests::h2_single_in_flight_render_prevents_thread_accumulation_on_timeout` valida `0 -> 1`, disparo de timeout no render 1 mantendo o slot ocupado (`in_flight == 1`), bloqueio do render 2 até o worker 1 liberar e retorno exato para `0`.
  - Integração concorrente: `h2_concurrent_renders_never_exceed_one_in_flight_and_drain_cleanly` em `crates/label-html/tests/unit_tests.rs`.

---

## 3. `rust/THIRD_PARTY_NOTICES.md`

Atualizado a partir da árvore real resolvida pelo workspace (`cargo tree -p label-core -p label-store -p label-assets -p label-html -e normal,build` + `cargo metadata --format-version 1`, totalizando **304 pacotes externos** normal+build no target Windows MSVC):
- Preservadas todas as atribuições de **ícones** (Lucide 67, Lucide-adaptado 26, MDI 214) e **fontes embutidas** (25 famílias) da R5.
- Adicionada a seção **`MPL-2.0, SQLite, and Dual-License Notices`** cobrindo:
  - As **16 crates `MPL-2.0`** trazidas pela família Blitz/`stylo` no R8 (`app_units`, `cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors` `0.41`/`0.43`, `stylo`, `stylo_atoms`, `stylo_derive`, `stylo_dom`, `stylo_static_prefs`, `stylo_traits`, `to_shmem`, `to_shmem_derive`, `uluru`) e `stylo_taffy` (`MIT OR Apache-2.0 OR MPL-2.0`), com links dos repositórios upstream e orientação de cumprimento das seções **3.1 / 3.2 da MPL-2.0**.
  - **SQLite / Public Domain** (`rusqlite` `0.32.1` + `libsqlite3-sys` `0.30.1` com `bundled` amalgamation), **`directories`** `6.0.0` / `dirs-sys`, **`sha2`** `0.10.9`, **`self_cell`** (`Apache-2.0`), **`encoding_rs`**, entre outras do R4 e R8.
- Documentado no próprio arquivo o snippet PowerShell (`cargo metadata` / `cargo tree`) para regeneração determinística da tabela completa.

---

## 4. Teste E2E Offline e Validações Executadas

### Suíte E2E (`rust/crates/label-e2e-tests/tests/e2e_offline.rs`)
1. `e2e_offline_starter_to_canvas_html_store_and_golden_parity`:
   - Carrega starters de `label-assets` (`simple-50x30`, `cable-40x30`, `double-30x15`, `round-35x35`), renderiza via `CanvasRenderer` (`label-core`) e confere paridade golden (`b1_canvas_derived`).
   - Carrega e renderiza os modelos HTML padrão (`d_html_default_50x30.html` e `d_html_default_fallback.html`) via `BlitzHtmlRenderer` (`label-html`) conferindo paridade golden (`b1_html_derived`).
   - Importa ícone `org-box` via `import_svg_icon` (`label-assets`), salva templates, versões deduplicadas, ícone pessoal, item na cesta e registro de impressão em `LabelStore` (SQLite temporário em modo WAL), exporta Backup v1 JSON, restaura em um segundo SQLite limpo e re-renderiza ambos os fluxos garantindo identidade bit-a-bit 100% offline.
2. `e2e_offline_assets_frames_i18n_and_html_css_injection_defense`:
   - Verifica `frames()` e `t("common.save")` de `label-assets` e valida que um template HTML parametrizado gravado no `LabelStore` neutraliza tentativa de injeção CSS em `{{cor}}` ao renderizar via `BlitzHtmlRenderer`.

### Resultados dos comandos (todos executados em `rust/` após a última edição)

| Comando | Resultado | Detalhes / Números |
| --- | --- | --- |
| `cargo test --manifest-path rust/Cargo.toml --workspace` | **OK (exit 0)** | **66 passed, 0 failed** (`label-assets`: 18, `label-core`: 16, `label-e2e-tests`: 2, `label-html`: 14 [1 unit + 4 parity + 9 unit_tests], `label-store`: 16 [8 backup_restore + 8 store]) |
| `cargo clippy --manifest-path rust/Cargo.toml --workspace --all-targets -- -D warnings` | **OK (exit 0)** | 0 warnings, 0 errors |
| `cargo doc --manifest-path rust/Cargo.toml --workspace --no-deps` | **OK (exit 0)** | Documentação gerada para todas as 5 crates do workspace sem warnings |
| `cargo fmt --manifest-path rust/Cargo.toml -p label-e2e-tests -- --check` e `rustfmt --edition 2021 --check rust/crates/label-html/src/lib.rs` | **OK (exit 0)** | Todos os arquivos novos e todas as linhas adicionadas/alteradas em `label-html/src/renderer.rs` e `label-html/tests/unit_tests.rs` estão em conformidade com `rustfmt` *(obs.: linhas pré-existentes não tocadas das fases R2/R4/R8 continuam reportando diff em `cargo fmt --all -- --check` por não fazerem parte do escopo alterado)* |

---

## 5. O que NÃO entrou ainda na Integração 1 (e por quê)

- **`rust/r3-label-printer`**: camada de transporte e protocolo NIIMBOT B1 (Serial USB CDC, Bluetooth RFCOMM/SPP e driver/I/O de impressora física no Windows). Foi deixada fora da Integração 1 porque exige abstrações de I/O de hardware e execução/mocks de porta serial/BT, mantendo a Integração 1 focada exclusivamente no núcleo determinístico 100% offline (modelo/render canvas + SQLite + assets/SVG + HTML/Blitz).
- **`rust/r9-label-relay`**: daemon/serviço HTTP e WebSocket local (relay de impressão). Depende da camada de impressão do R3 (`label-printer`) e introduz servidor/socket de rede local, portanto entra junto com o R3 na **Integração 2**.
