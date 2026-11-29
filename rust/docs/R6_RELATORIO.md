# Relatório da Fase R6 — `label-app` (`egui`/`eframe`)

- **Branch:** `rust/r6-app` (commits novos sobre `ad88622`, sem reescrever histórico)
- **Workspace Cargo:** `rust/` (`crates/label-app`, com correção aditiva pontual em `crates/label-relay/tests/contract.rs`)
- **Limites preservados:** nenhuma alteração em `frontend/`, `backend/`, `launcher/`, `CLAUDE.md` ou `main`; nenhuma impressão ou conexão física com a impressora; `#![forbid(unsafe_code)]` em `lib.rs` e `main.rs`.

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

## 3. Validações Executadas (após a última edição)

| Verificação | Comando | Resultado observado |
| --- | --- | --- |
| Testes completos do workspace | `cargo test --manifest-path rust/Cargo.toml --workspace` | **OK (exit 0)** — **118 testes + 1 doc-test = 119 passaram, 0 falharam** (`label-app`: 10, `label-assets`: 18, `label-core`: 16, `label-e2e-tests`: 5, `label-html`: 14, `label-printer`: 9 + 1 doc-test, `label-relay`: 30, `label-store`: 16) *(nota: em uma execução anterior em loopback Windows, `label-relay::security::huge_body_is_413` sofreu erro transitório `ConnectionAborted 10053` durante escrita de corpo gigante; na reexecução completa após a última edição todos os 119 passaram)* |
| Clippy estrito | `cargo clippy --manifest-path rust/Cargo.toml --workspace --all-targets -- -D warnings` | **OK (exit 0)** — 0 warnings, 0 errors |
| Documentação Rustdoc | `cargo doc --manifest-path rust/Cargo.toml --workspace --no-deps` | **OK (exit 0)** — 0 warnings nas 8 crates |
| Smoke headless da UI | `rust\target\debug\label-app.exe --smoke` | **OK (exit 0)** — `label-app smoke ok: template=Caixa, nodes=6, b1=384x240 (3050 black dots)` |
| Auditoria estática `label-app/src/` | `rg -n "\.unwrap\(\|\.expect\(\|panic!\(\|unsafe" rust/crates/label-app/src/` | **0 `.unwrap()`, 0 `panic!()`, apenas `#![forbid(unsafe_code)]` em `lib.rs`/`main.rs` e 3 `.expect()` de bootstrap em `main.rs`** |

### Screenshots de QA em Janela Real (`--db` temporário e caminho neutro)
Todos os screenshots abaixo foram gerados executando `label-app.exe` em janela real com `--db` temporário e inspecionados visualmente:
- Marco 1 (regenerados sem caminho de usuário):
  - `rust/docs/screenshots/r6-marco1-editor-b1.png`
  - `rust/docs/screenshots/r6-marco1-icons-modal.png`
  - `rust/docs/screenshots/r6-marco1-preview-tonal.png`
- Marco 2:
  - `rust/docs/screenshots/r6-marco2-galeria.png` (Galeria dos 24 modelos iniciais com miniaturas renderizadas e categorias)
  - `rust/docs/screenshots/r6-marco2-html-aviso.png` (Editor HTML com realce sintático, aviso não bloqueante de `<table>`, prévia B1 1-bit ao vivo e tabela/linhas CSV)
  - `rust/docs/screenshots/r6-marco2-versoes.png` (Histórico de versões `v1..v4` com prévia de snapshot e botão de restauração)

---

## 4. O que NÃO foi validado
- Interação contínua com ponteiro humano (arraste/clique/scroll manual em janela), digitação humana com IME/acentuação em tempo real no editor HTML/Canvas e seleção interativa de arquivos nos diálogos nativos do SO (`rfd` para imagem/CSV) não foram testadas manualmente nesta sessão automatizada.
- Impressão física ou comunicação real com a impressora NIIMBOT B1 não foi executada (fora do escopo do Marco 2 e vetada pelas regras da tarefa).
