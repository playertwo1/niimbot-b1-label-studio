# Relatório da Fase R6 — `label-app` (`egui`/`eframe`)

- **Branch:** `rust/r6-app` (commits novos sobre `ad88622`, `3bc2a9c` e `1cccd26`, sem reescrever histórico)
- **Workspace Cargo:** `rust/` (`crates/label-app`, com ajustes aditivos/pontuais em `crates/label-relay/tests/contract.rs`, `crates/label-html/src/renderer.rs` e `crates/label-store/src/store.rs`)
- **Limites preservados:** nenhuma alteração em `frontend/`, `backend/`, `launcher/`, `CLAUDE.md` ou `main`; nenhuma impressão, conexão ou enumeração física com a impressora nos testes/QA; `#![forbid(unsafe_code)]` em `lib.rs` e `main.rs`.

---

## 1. Marco 1 (`ad88622`) + Correções das Observações do Golfinho

1. **OBS 1 (pendente para Marco 3):** a atualização de `rust/THIRD_PARTY_NOTICES.md` cobrindo `eframe`/`egui`/`rfd` e as ~216 crates transitivas introduzidas pela interface desktop fica programada para o **Marco 3**.
2. **OBS 2 (faixa de coordenadas `MAX_COORD_ABS` = `16384`):**
   - `rust/crates/label-app/src/ui.rs`: os campos `X`, `Y` e os pontos finais `dX`, `dY` de `CanvasNode::Line` agora usam `.range(-MAX_COORD_ABS..=MAX_COORD_ABS)` (`±16_384.0`, de `label_core::MAX_COORD_ABS`).
   - `rust/crates/label-app/src/geometry.rs` e `state.rs`: adicionados `clamp_coord` e `clamp_node_coords`, aplicados em `set_node_xy`, `update_primary_node_live` e `update_primary_node_with_undo` (mapeando `NaN`/`Infinity` para `0.0`).
   - Teste sem janela: `obs2_coordinates_and_line_points_clamp_to_label_core_max_coord` valida clamping e validação via `label_core::model::parse_canvas_json`.
3. **OBS 3 (caminho neutro nos screenshots, sem expor usuário do SO):**
   - `rust/crates/label-app/src/state.rs`: `sanitize_db_path_label` substitui prefixos de perfil/temp do usuário por `<temp>\...`, `%APPDATA%\...`, `%USERPROFILE%\...` ou `~/...`.
   - Teste sem janela: `obs3_db_path_label_never_exposes_os_username`.
   - Os 3 screenshots do Marco 1 foram regenerados em janela real usando `--db` temporário e exibição neutralizada.
4. **OBS 4 (aditivo em crate aprovada — `label-relay` R9):**
   - `rust/crates/label-relay/tests/contract.rs`: `contract_print_image_matches_fastapi_or_fixture` passou a gravar o JSON capturado do FastAPI em arquivo temporário dentro de `std::env::temp_dir()` (removido logo em seguida), evitando reescrever `rust/crates/label-relay/tests/fixtures/fastapi_print_image.json` quando Python está disponível no ambiente.

---

## 2. Escopo Entregue no Marco 2

### 2.1 Modelos, Galeria (24), Versões e Rascunho Automático
- **Ciclo completo de modelos (`state.rs`, `ui.rs`, `label-store`):**
  - **Novo (`+ Novo`):** modal permitindo escolher nome, modo (`Canvas` ou `HTML (CSS)`) e perfil de etiqueta (`50×30mm`, `2×30×15mm`, `Cabo 40×30mm`), gerando marco inicial `v1`.
  - **Abrir / Alternar (`ComboBox` + aba `Meus Modelos`):** busca com folding de acentos, indicador `[HTML]`/`Canvas`, favoritos (`★`/`☆`).
  - **Salvar (`Salvar` / `Ctrl+S`):** persiste `mode`, `canvas_json`, `html`, `variables`, `variable_text`, `print_rows`, `label_profile`, `display_orientation` e `density`, criando snapshot imutável via `LabelStore::create_template_version` (`VersionReason::Save`) e limpando o rascunho ativo.
  - **Duplicar (`Duplicar`):** cria cópia fiel com nome único (`Cópia de ...`) preservando modo, conteúdo, variáveis e CSV.
  - **Excluir com confirmação (`Excluir`):** modal de confirmação obrigatório antes de remover o modelo e seu rascunho.
- **Galeria dos 24 modelos iniciais (`label-assets`):**
  - Aba `Galeria (24 Modelos Iniciais)` com busca textual, filtros por categoria e miniaturas renderizadas offline via `PreviewEngine::render_template_thumbnail`.
  - `create_from_starter` suporta modelos Canvas e HTML e registra `v1` inicial.
- **Histórico de versões e restauração (`Versões (N)`):**
  - Lista versões imutáveis (`v1`, `v2`, ...) com motivo (`Salva`/`Restaurada`/`Manual`), timestamp e perfil.
  - Renderiza prévia do snapshot selecionado (`reconstruct_template_from_version`) e executa restauração atômica (`restore_version` via `LabelStore::restore_template_version`, preservando marco automático antes de restaurar).
- **Rascunho automático (`label-store`):**
  - `persist_draft` grava alterações não salvas (nós do canvas, código HTML, modo, perfil, variáveis e `print_rows`); ao reabrir o modelo/banco, `has_restored_draft` ativa um banner com ações rápidas `Salvar versão` e `Descartar rascunho`.

### 2.2 Modo HTML (`label-html`)
- **Editor de código com realce sintático (`html_highlight.rs`):**
  - `build_html_layout_job` / `tokenize_html_spans` com cores distintas para delimitadores (`<`, `>`), tags, atributos, strings, comentários (`<!-- -->`, `/* */`), propriedades CSS dentro de `<style>` e placeholders `{{var}}`.
- **Prévia ao vivo do bitmap 1-bit (`preview.rs`):**
  - `PreviewEngine::render_html` usa `BlitzHtmlRenderer::render_html_with_report` (offline, zero WebView/JS) para gerar simultaneamente o bitmap B1 `384×240` (1-bit `{0, 255}`) e a prévia tonal RGBA `400×240`, sincronizados com o painel lateral e lightbox.
- **Avisos não bloqueantes do perfil CSS (`ui.rs` + `label-html`):**
  - Painel dedicado no workspace HTML exibe avisos estruturados (`HtmlProfileWarning` para `<table>`, `filter:`, `position: sticky`, `:has()`, `writing-mode`, `text-overflow: ellipsis`, `<script>`, URLs remotas/externas) e URLs bloqueadas offline **sem bloquear a renderização**, além de modal de referência (`Ver Perfil CSS`) listando `SUPPORTED_CSS_FEATURES`, `PARTIAL_CSS_FEATURES` e `UNSUPPORTED_CSS_FEATURES`.
- **Variáveis `{{var}}` com tabela de valores e CSV (`csv_vars.rs`):**
  - Detecção automática de `{{var}}` tanto no Canvas quanto no HTML.
  - Aba `Tabela`: edição ao vivo da linha ativa, inclusão/remoção de variáveis e tabela multi-linhas clicável para alternar a linha da prévia.
  - Aba `CSV`: parser e serializador RFC-4180 (aspas, escape `""`, quebra de linha e migração de cabeçalho TSV), editor inline (`Aplicar CSV`) e botões `Importar .csv...` / `Exportar .csv...` via `rfd`, persistidos em `print_rows` e `variable_text`.

---

## 3. Correções Prévias e Escopo Entregue no Marco 3 (Final do R6)

### 3.1 Correções Prévias (C1, C2 e Save Atômico)
- **C1 (`rust/crates/label-app/src/csv_vars.rs`):**
  - Rejeita aspas abertas sem fechamento (inclusive após campos com quebra de linha ou no fim do arquivo) com erro explícito em pt-BR.
  - Emite avisos não bloqueantes em `ParsedCsvVariables::warnings` (exibidos na aba CSV) quando uma linha possui mais ou menos colunas do que o cabeçalho.
  - Impõe tetos de `5 MB` (`MAX_CSV_BYTES`), `5000` linhas (`MAX_CSV_ROWS`) e `64` colunas (`MAX_CSV_COLS`) com mensagens pt-BR.
  - Teste: `c1_csv_rejects_unclosed_quotes_and_limits_and_warns_on_column_mismatch`.
- **C2 (`rust/crates/label-html/src/renderer.rs`):**
  - Mudança mínima e documentada em `run_with_render_slot`: `drop(slot_guard)` passa a ocorrer explicitamente **antes** de `tx.send(res)`, garantindo que `IN_FLIGHT_RENDER_COUNT` já foi decrementado antes que a thread chamadora retorne e permitindo execução determinística sem relaxar o limite H2 (`1` renderização em voo).
  - Nos testes (`renderer::tests`), adicionado `H2_TEST_SERIAL` para evitar interferência de testes futuros no contador global durante execução paralela.
- **Save atômico (`rust/crates/label-store/src/store.rs`):**
  - Adicionados `update_template_tx`, `create_template_version_tx` e o método aditivo `LabelStore::save_template_with_version` (mais `save_template_with_version_hook` para injeção em teste), agrupando atualização do modelo + criação deduplicada de versão + limpeza do rascunho numa única transação `TransactionBehavior::Immediate`.
  - `StudioState::save_active_template` em `label-app` passou a usar `save_template_with_version`.
  - Teste: `atomic_save_template_with_version_commits_and_rolls_back_cleanly` (valida commit atômico e rollback completo após falha intermediária).

### 3.2 Impressão Segura & Lote CSV (`label-app/src/print.rs`, `ui.rs`, `label-printer`)
- **Fluxo offline até a confirmação (`Revisão de Impressão B1`):**
  - Abrir o modal chama apenas `PrintJob::prepare` offline para gerar a prévia B1 1-bit exata (`label-core::render`), contagem de pacotes B1 e avisos de `get_print_preflight_warnings`.
  - Seleção entre `Serial / USB` (`SerialTransport`) e `Bluetooth BLE` (`BleTransport`): **nenhuma conexão ou enumeração ocorre automaticamente**; a descoberta roda somente ao clicar em `Listar portas seriais` / `Escanear Bluetooth BLE` (desabilitada em modo QA).
  - Controles de densidade (`1..=5`), cópias (`1..=100`) e papel (`WithGaps`, `BlackMark`, `Transparent`).
  - O botão `Confirmar e Imprimir` executa `PrintJob::confirm()` + `Session::send(...)` **no máximo uma vez por revisão** (trava contra duplo clique e cancelamento) e registra o histórico em `LabelStore::save_print_job`, sem *auto-retry* em falhas de transporte.
- **Lote CSV (`Imprimir Lote CSV`):**
  - Gera um job por linha selecionada do CSV, com checkboxes por linha (`Todas` / `Nenhuma`), carrossel `< Etiqueta i de N >` com prévia B1 exata de cada item e resumo explícito declarando `K etiqueta(s) × C cópia(s) = total`.
- **Testes obrigatórios de segurança com `MockB1Transport` (`print_security_mock_transport_enforces_explicit_confirmation_cancel_single_job_and_no_auto_retry`):**
  1. Sem ação do operador => `0` conexões e `0` pacotes gravados.
  2. Ao cancelar => `0` pacotes mesmo tentando enviar depois.
  3. Duplo clique em `Confirmar e Imprimir` => no máximo `1` job e `1` conexão executada.
  4. Falha no transporte durante envio => erro retornado ao operador com `0` retentativas automáticas e transporte fechado.
  5. Lote CSV com linhas marcadas/desmarcadas + múltiplas cópias => envia exatamente o total autorizado.

### 3.3 Roteiro Curto de Teste Físico (para o Dono Validar na NIIMBOT B1)
1. Ligue a NIIMBOT B1 com rolo de etiqueta compatível (ex.: 50×30 mm) e conecte via cabo USB (ou pareie via Bluetooth).
2. Abra `rust\target\release\label-app.exe` (sem flags `--qa-*`), carregue o modelo inicial **Caixa** e clique em **Imprimir...**.
3. Verifique que a prévia 1-bit e os avisos de preflight correspondem ao layout esperado e confirme que nenhum dispositivo foi conectado antes de clicar em **Listar portas seriais** (ou **Escanear Bluetooth BLE**).
4. Selecione a porta/dispositivo da B1, ajuste densidade (ex.: `3`) e papel (`Com espaçamento (Gaps)`), clique em **Confirmar e Imprimir** e valide a saída física; em seguida teste uma etiqueta HTML + CSV via **Imprimir...** conferindo a contagem do lote.

### 3.4 Backup & Restauração (`label-store` + `ui.rs`)
- Modal **Backup & Restauração (JSON v1)** (`Backup` na barra superior):
  - **Exportação JSON v1 (`export_backup_json`):** exibe resumo (modelos, versões, rascunhos, ícones, materiais, histórico e estimativa de bytes), checkboxes opcionais (`Incluir histórico de impressão`, `Incluir URL do relay`) e salva `.json` via `rfd`.
  - **Importação com prévia de colisões (`preview_backup_file`):** exibe contagem de itens no arquivo e destaca colisões por ID e por nome de modelos/ícones antes de aplicar.
  - **Modos de restauração (`restore_backup_file`):** `Adicionar cópias` (`RestoreMode::AddCopies`, preserva atuais e sufixa colisões) e `Substituir tudo` (`RestoreMode::Replace`, grava snapshot automático de recuperação `recovery_backup_snapshot`), além de botão para reverter ao snapshot automático quando disponível.
- Teste: `backup_export_collision_preview_add_copies_and_replace_with_recovery_snapshot`.

### 3.5 OBS 1 — `rust/THIRD_PARTY_NOTICES.md`
- Regenerado incluindo `-p label-app` no grafo completo de runtime + build do workspace (`429` crates externas no alvo host, `+67` em relação às `362` anteriores).
- **Auditoria de licenças:** **nenhuma nova crate GPL/LGPL/AGPL/MPL** foi introduzida por `eframe`/`egui`/`rfd` ou suas dependências transitivas. As únicas crates MPL-2.0 / GPL-dual no workspace continuam sendo as preexistentes em `label-html` (Blitz/Servo/Stylo), `label-printer` (`serialport` 4.10.1) e `self_cell` 1.3.0 (`Apache-2.0 OR GPL-2.0-only`, usada sob `Apache-2.0`). Foram documentadas as licenças especiais novas trazidas pela camada UI: `epaint_default_fonts` (`0.37.0`, `(MIT OR Apache-2.0) AND OFL-1.1 AND Ubuntu-font-1.0`) e `clipboard-win` (`5.4.3` via `arboard`, `BSL-1.0`).

### 3.6 Correção de Retorno do Golfinho (M1 + aviso de doc sobre `1cccd26`)
- **M1 (`label-app/src/print.rs`, `ui.rs`):**
  - Envio de lote/etiqueta (`start_send_real` / `start_send_with_connector`) e descoberta de dispositivos / scan BLE (`start_discover_explicitly`) movidos para threads dedicadas em segundo plano (`std::thread::spawn` + `tokio::runtime::Handle`), mantendo a thread da UI `egui` sempre responsiva.
  - Cancelamento cooperativo via `Arc<AtomicBool>` (`cancel_flag`): verificado antes de cada conexão/etiqueta do lote e passado como closure para `Session::send(confirmation, ...)`; ao clicar **Cancelar** durante o envio, as etiquetas restantes **não** são enviadas e o estado final `PrintReviewState::Cancelled { sent_labels }` informa exatamente quantas etiquetas já foram enviadas.
  - Progresso ao vivo (`Enviando etiqueta n de N...` com spinner), trava contra duplo clique e preservação de todas as invariantes (0 retries, `PrintJob::confirm()` -> `Session::send`, sem auto-impressão).
  - Novo teste determinístico com `MockB1Transport` (`m1_async_print_batch_cancel_midway_double_click_failure_and_nonblocking_ui`): valida cancelamento após a 1ª de 3 etiquetas (`packet_count` e `connect_count == 1`), cancelamento prévio (`0` pacotes), bloqueio de duplo clique (`1` job), falha parando no primeiro erro e execução em thread separada sem bloquear a thread chamadora com progresso `Printing { current: 1, total: 2 }` observável em voo.
- **Aviso de doc (`label-app/src/lib.rs:5`):** substituído `[`print`]` por `` [`mod@print`] `` para eliminar o aviso ambíguo do `rustdoc`.

---

## 4. Validações Executadas (após a última edição)

| Verificação | Comando | Resultado observado |
| --- | --- | --- |
| Testes completos do workspace (2x determinístico) | `cargo test --manifest-path rust/Cargo.toml --workspace` | **OK (exit 0) nas 2 execuções consecutivas** — **123 testes + 1 doc-test = 124 passaram, 0 falharam** (`label-app`: 14, `label-assets`: 18, `label-core`: 16, `label-e2e-tests`: 5, `label-html`: 14, `label-printer`: 9 + 1 doc-test, `label-relay`: 30, `label-store`: 17) |
| Clippy estrito | `cargo clippy --manifest-path rust/Cargo.toml --workspace --all-targets -- -D warnings` | **OK (exit 0)** — 0 warnings, 0 errors |
| Documentação Rustdoc | `cargo doc --manifest-path rust/Cargo.toml --workspace --no-deps` | **OK (exit 0)** — 0 warnings nas 8 crates (incluindo `label-app`) |
| Build release | `cargo build --manifest-path rust/Cargo.toml --release` | **OK (exit 0)** — binário release compilado sem warnings |
| Smoke headless da UI (release) | `.\rust\target\release\label-app.exe --smoke` | **OK (exit 0)** — `label-app smoke ok: template=Caixa, nodes=6, b1=384x240 (3050 black dots)` |
| Auditoria estática `label-app/src/` | `rg -n -e "\.unwrap\(" -e "\.expect\(" -e "panic!\(" -e "unsafe" rust/crates/label-app/src/` | **0 `.unwrap()`, 0 `panic!()`, apenas `#![forbid(unsafe_code)]` em `lib.rs`/`main.rs` e 3 `.expect()` de bootstrap em `main.rs`** |

### Screenshots de QA em Janela Real (`--db` temporário e caminho neutro)
Todos os screenshots abaixo foram gerados executando `label-app.exe` em janela real com `--db` temporário (sem expor usuário do SO e sem enumerar/conectar impressora) e inspecionados visualmente:
- Marco 1 (regenerados sem caminho de usuário):
  - `rust/docs/screenshots/r6-marco1-editor-b1.png`
  - `rust/docs/screenshots/r6-marco1-icons-modal.png`
  - `rust/docs/screenshots/r6-marco1-preview-tonal.png`
- Marco 2:
  - `rust/docs/screenshots/r6-marco2-galeria.png` (Galeria dos 24 modelos iniciais com miniaturas renderizadas e categorias)
  - `rust/docs/screenshots/r6-marco2-html-aviso.png` (Editor HTML com realce sintático, aviso não bloqueante de `<table>`, prévia B1 1-bit ao vivo e tabela/linhas CSV)
  - `rust/docs/screenshots/r6-marco2-versoes.png` (Histórico de versões `v1..v4` com prévia de snapshot e botão de restauração)
- Marco 3:
  - `rust/docs/screenshots/r6-marco3-print-dialog.png` (Diálogo de revisão de impressão B1 com prévia 1-bit exata, preflight, transporte sem conexão automática e botão explícito de confirmação)
  - `rust/docs/screenshots/r6-marco3-print-batch.png` (Diálogo de impressão em lote CSV com carrossel, prévia por linha e checkboxes de seleção)
  - `rust/docs/screenshots/r6-marco3-print-progress.png` (Diálogo de lote CSV em andamento exibindo spinner, `Enviando etiqueta 2 de 3...`, botão `Confirmar e Imprimir` travado contra duplo clique e botão `Cancelar` funcional)
  - `rust/docs/screenshots/r6-marco3-backup.png` (Modal de Backup & Restauração JSON v1 exibindo resumo de exportação, detecção de colisões e modos `Adicionar cópias` / `Substituir tudo`)

---

## 5. O que NÃO foi validado
- Interação contínua com ponteiro humano (arraste/clique/scroll manual em janela), digitação humana com IME/acentuação em tempo real nos editores e seleção interativa de arquivos nos diálogos nativos do SO (`rfd` para imagem/CSV/backup JSON) não foram testadas manualmente nesta sessão automatizada.
- Enumeração real de portas seriais/BLE (`SerialTransport::list` / `BleTransport::scan`) e impressão física na impressora NIIMBOT B1 real não foram executadas (vetadas pelas regras da tarefa; validar manualmente pelo roteiro da seção 3.3).
