# Relatório de Execução — Fase R7 (Paridade de Recursos)

## Marco 1 (R7-M1): Sequências, Datas, Assistente de QR, Etiqueta Rápida e Materiais

**Branch:** `rust/r7-parity` (base `origin/rust/integration`, `5b95cbd`)  
**Escopo implementado:** `rust/crates/label-app/` (sem alterações em `frontend/`, `backend/`, `launcher/`, `CLAUDE.md`, `main` nem nas crates aprovadas `label-core`, `label-store`, `label-assets`, `label-html`, `label-printer`, `label-relay`).

### 1. O que foi implementado no R7-M1

1. **Sequências numéricas/alfanuméricas (`{seq}`)** — [sequences.rs](../crates/label-app/src/sequences.rs), modal em [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - Geração com `start`, `end`, `step`, `min_digits` (até `MAX_MIN_DIGITS = 10`), `prefix`, `suffix`, `variable_name` e limite máximo de `MAX_SEQUENCE_COUNT = 1000` itens e `MAX_SAFE_INT` (`9_007_199_254_740_991`).
   - Modos de aplicação `SequenceApplyMode::Append` e `SequenceApplyMode::Replace` sobre a tabela de lote do `StudioState`, preservando as demais colunas existentes ao aplicar ou substituir linhas (`apply_sequence`), além da resolução determinística de variáveis na geração do lote de impressão.

2. **Campos de data** — [dates.rs](../crates/label-app/src/dates.rs), modal em [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - Calendário puro (`CalendarDate`, `is_leap_year`, `days_in_month`, `is_valid_calendar_date`) sem deslocamento de fuso UTC, suportando formato `dd/MM/yyyy`, data de `hoje` (`today_calendar_date`), e soma determinística de dias (`offset_days` positivo, zero ou negativo) para fabricação e validade, com aplicação no `StudioState` (`apply_date_fields`) preservando a compatibilidade com backup JSON v1.

3. **Assistente de QR Code Guiado (E12)** — [qr_wizard.rs](../crates/label-app/src/qr_wizard.rs), modal em [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - Modos `URL`, `Wi-Fi` (`Wpa`, `Wep`, `Nopass` + oculto), `Contato` (`MECARD` e `vCard 3.0`) e `Texto`, com escape de delimitadores (`escape_qr_delimiters`) e validação (`validate_qr_state`).
   - Análise de viabilidade física §3.4 (`analyze_qr_viability`) usando `label_core::qr::generate_qr_modules` com zona quieta de 8 módulos, gerando nó QR compatível com `label-core` e backup v1 (`apply_qr_wizard`).

4. **Etiqueta rápida (50×30 mm)** — [quick_label.rs](../crates/label-app/src/quick_label.rs), modal em [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - Layouts `IconLeft`, `IconAbove` e `TextOnly` sobre o perfil `simple-50x30` e área segura `8..392 × 0..240`.
   - Suporte a ícones internos e importação de PNG local com validação de assinatura PNG e limite de 10 MiB (`load_quick_label_png_bytes`).
   - Ajuste automático de texto na região útil via `PreviewEngine::suggest_text_fit_region` e criação de novo modelo no `StudioState::create_quick_label` preservando rascunho aberto anterior.

5. **Configurações da etiqueta e por material (E15)** — [state.rs](../crates/label-app/src/state.rs), [preview.rs](../crates/label-app/src/preview.rs), [print.rs](../crates/label-app/src/print.rs), [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - Modal `Configurações da Etiqueta` (largura/altura em mm, estilo de canto `square`/`rounded`, material ativo) e modal `Configurações de Materiais (E15)` com CRUD (`save_material_config`, `duplicate_material_config` resetando `test_status` para `Untested`, bloqueio de remoção para `Default`) respeitando os limites de `label-core` (`validate_material_config`).
   - Persistência em SQLite via `label-store` e preservação de `corner_style` e `material_config_id` no ciclo de backup/restauração JSON v1.
   - Aplicação dos parâmetros B1 (`B1PrepareOptions`: densidade e deslocamentos `offset_x_dots` / `offset_y_dots`) na prévia (`PreviewEngine::render_nodes_with_b1_options` / `render_html_with_b1_options`) e no `PrintReviewSession`.

---

### 2. Auditoria de escopo TS vs Rust (o que fica no R7-M2 e o que fica fora do R7)

#### Planejado para o Marco 2 (R7-M2)
- **Composição assistida com ChatGPT manual (`LabelComposeModal`) e criação de ícone (`IconModal`)**: aba de geração manual de prompt no padrão do projeto (usuário gera no ChatGPT e importa o PNG; sem API/OAuth).
- **Preparação de ícone para impressão térmica (`IconPrepareModal`) e gerenciamento de meus ícones (`MyIconsPanel` completo)**.
- **Cesta de impressão multi-modelos (`PrintBasketModal`)**.
- **Configurações de relay/backend (`SettingsPanel`)**, integração WebSocket `/ws/terminal` e revisão remota (`queue:variables` / `queue:bitmap`).
- **Tela Sobre / Atribuições (`THIRD_PARTY_NOTICES.md`)**.

#### Fora do escopo da Fase R7 (listado apenas para visibilidade; não implementado)
- **Histórico de impressão na UI (`PrintHistory.tsx`)**: a tabela `print_history` e a exportação/restauração no backup v1 existem em `label-store`, mas não há painel visual nem fluxo de reimpressão a partir do histórico na UI Rust.
- **Exportação e importação avulsa de um único modelo JSON (`TemplateDropdown` / `handleSaveTemplateFile`)**: fora do fluxo unificado de Backup v1.
- **Atalhos de teclado adicionais do app TS**: `I` para importar imagem, `Ctrl+[` / `Ctrl+]` para ordem de camada, `Ctrl+Shift+Z` (além de `Ctrl+Y`) e `Backspace` para excluir seleção no canvas.
- **Rotas URL dedicadas (`/edit/:id/preview`, `/edit/:id/print`)**: não aplicáveis diretamente ao app desktop nativo sem roteador browser.
- **Botão de impressão da folha de calibração B1 (`b1-calibration.ts`)**: `label-core::calibration` já possui a lógica, porém não há gatilho de interface no R7.
- **Moldura visual arredondada na prévia quando `corner_style: rounded`**: o campo já persiste no SQLite e no Backup v1, ficando pendente apenas o recorte visual estético na prévia.
- **Adaptações touch/responsivas mobile (`G9.2`)**: específicas para navegador em telas pequenas, não aplicáveis ao desktop nativo.

---

### 3. Validações executadas no R7-M1

- **Testes automatizados (`cargo test --manifest-path rust/Cargo.toml --workspace`):** 130 testes aprovados, 0 falhas (`129` unit/integration + `1` doc-test):
  - `label-app`: 20 (`tests/studio_tests.rs`, incluindo os 5 novos cenários `r7_m1_*`)
  - `label-assets`: 18
  - `label-core`: 16
  - `label-e2e-tests`: 5
  - `label-html`: 14
  - `label-printer`: 9 + 1 doc-test
  - `label-relay`: 30
  - `label-store`: 17
- **Lint (`cargo clippy --manifest-path rust/Cargo.toml --workspace --all-targets -- -D warnings`):** aprovado com 0 avisos.
- **Documentação (`cargo doc --manifest-path rust/Cargo.toml --workspace --no-deps`):** aprovada com 0 avisos.
- **Build release (`cargo build --manifest-path rust/Cargo.toml --release`):** aprovado.
- **Smoke CLI (`.\rust\target\release\label-app.exe --smoke`):** aprovado (`label-app smoke ok: template=Caixa, nodes=6, b1=384x240 (3050 black dots)`).
- **Screenshots em janela real (com `--db` temporário e caminho neutro em `%APPDATA%`):**
  - [r7-m1-qr-wizard.png](screenshots/r7-m1-qr-wizard.png)
  - [r7-m1-sequencias.png](screenshots/r7-m1-sequencias.png)
  - [r7-m1-datas.png](screenshots/r7-m1-datas.png)
  - [r7-m1-etiqueta-rapida.png](screenshots/r7-m1-etiqueta-rapida.png)
  - [r7-m1-materiais.png](screenshots/r7-m1-materiais.png)

### 4. Declaração honesta sobre o que não foi validado

Não foram validados neste marco: interação manual contínua com ponteiro/arrasto em sessão interativa de usuário, composição de entrada por IME real em campos de texto na janela e impressão ou conexão física com hardware Niimbot B1 (serial/BLE), os quais não foram executados conforme os limites do R7-M1.
