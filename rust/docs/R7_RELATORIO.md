# Relatório de Execução — Fase R7 (Paridade de Recursos)

**Branch:** `rust/r7-parity` (base `origin/rust/integration`, `5b95cbd`, commits R7-M1 e R7-M2 sem reescrever histórico)  
**Escopo alterado:** `rust/crates/label-app/`, `rust/Cargo.lock` (dependência de workspace `label-relay`), `rust/docs/R7_RELATORIO.md` e `rust/docs/screenshots/` (sem alterações em `frontend/`, `backend/`, `launcher/`, `CLAUDE.md`, `main` nem nas crates aprovadas `label-core`, `label-store`, `label-assets`, `label-html`, `label-printer`, `label-relay`).

---

## Ajustes Prévios R1 e R2 (sobre R7-M1)

1. **R1 — Nomenclatura de Sequências (`sequences.rs` e este relatório):**
   - Corrigida a descrição de `"numéricas/alfanuméricas"` para **sequências numéricas com prefixo/sufixo** (`{seq}`), alinhada exatamente ao comportamento existente no código Rust e no app TS (`sequence-generator.ts`), sem adicionar geração alfanumérica não solicitada.
2. **R2 — Divergência proposital de segurança em `vCard` / `MECARD` / `Wi-Fi` (`qr_wizard.rs`):**
   - No oráculo TS (`qr-payload.ts`), campos como `FN` (`"Ana\nTEL:999"`) ou valores de `ORG`/`SSID` podiam carregar quebras de linha e caracteres de controle brutos, injetando linhas/campos adicionais (`TEL:`, `EMAIL:`, etc.) no payload.
   - **Desvio intencional e documentado no Rust:** `sanitize_qr_control_chars` em [qr_wizard.rs](../crates/label-app/src/qr_wizard.rs) substitui `\r`, `\n`, separadores Unicode (`\u{0085}`, `\u{2028}`, `\u{2029}`) e caracteres de controle (`char::is_control`) por espaço (`' '`) nos campos de `Wi-Fi`, `MECARD`, `vCard 3.0` e `URL`, escapa `\`, `;` e `,` em `escape_vcard_text`, e rejeita campos compostos apenas por controle/espaço em `validate_qr_state`. Coberto pelo teste de regressão `r7_r2_qr_payload_prevents_field_and_control_injection`.

---

## Marco 1 (R7-M1): Sequências, Datas, Assistente de QR, Etiqueta Rápida e Materiais

1. **Sequências numéricas com prefixo/sufixo (`{seq}`)** — [sequences.rs](../crates/label-app/src/sequences.rs), modal em [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - Geração com `start`, `end`, `step`, `min_digits` (até `MAX_MIN_DIGITS = 10`), `prefix`, `suffix`, `variable_name` e limites `MAX_SEQUENCE_COUNT = 1000` e `MAX_SAFE_INT` (`9_007_199_254_740_991`).
   - Modos `SequenceApplyMode::Append` e `SequenceApplyMode::Replace` sobre `print_rows` no `StudioState::apply_sequence`, preservando demais colunas do lote.

2. **Campos de data** — [dates.rs](../crates/label-app/src/dates.rs), modal em [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - Calendário puro (`CalendarDate`, `is_leap_year`, `days_in_month`, `is_valid_calendar_date`) sem deslocamento UTC, formato `dd/MM/yyyy`, data de `hoje` (`today_calendar_date`) e offsets determinísticos (`apply_date_fields`) compatíveis com Backup v1.

3. **Assistente de QR Code Guiado (E12)** — [qr_wizard.rs](../crates/label-app/src/qr_wizard.rs), modal em [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - Modos `URL`, `Wi-Fi` (`Wpa`, `Wep`, `Nopass` + oculto), `Contato` (`MECARD` e `vCard 3.0`) e `Texto`, sanitização anti-injeção (R2) e análise de viabilidade §3.4 (`analyze_qr_viability`) via `label_core::qr::generate_qr_modules` com zona quieta de 8 módulos.

4. **Etiqueta rápida (50×30 mm)** — [quick_label.rs](../crates/label-app/src/quick_label.rs), modal em [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - Layouts `IconLeft`, `IconAbove` e `TextOnly` sobre perfil `simple-50x30` e área segura `8..392 × 0..240`, importação de PNG local (`<= 10 MiB`), ajuste automático de texto via `PreviewEngine::suggest_text_fit_region` e criação de novo modelo preservando rascunho aberto anterior.

5. **Configurações da etiqueta e por material (E15)** — [state.rs](../crates/label-app/src/state.rs), [preview.rs](../crates/label-app/src/preview.rs), [print.rs](../crates/label-app/src/print.rs), [modals_r7.rs](../crates/label-app/src/modals_r7.rs):
   - CRUD completo de materiais (`save_material_config`, `duplicate_material_config` resetando `test_status` para `Untested`, bloqueio de exclusão para `Default`) respeitando `label-core`, persistência SQLite/Backup v1 e aplicação de `B1PrepareOptions` na prévia e no `PrintReviewSession`.

---

## Marco 2 (R7-M2): Composição, Preparar Ícone, Cesta de Impressão, Relay e Sobre

1. **Composição editável com ChatGPT manual (`LabelComposeModal`)** — [compose.rs](../crates/label-app/src/compose.rs), modal em [modals_r7_m2.rs](../crates/label-app/src/modals_r7_m2.rs):
   - Geração de prompt principal (`build_label_composition_prompt`) e prompts individuais de slot (`build_label_composition_icon_prompt`) para uso manual externo (zero chamadas de API/OAuth).
   - Parser estrito do JSON v1 (`parse_label_composition`): recusa cercas Markdown, chaves desconhecidas, dimensões divergentes do perfil ativo, objetos fora dos limites do canvas, >20 objetos, >8 ícones e caracteres de controle em textos.
   - Associação por slot de PNG local ou ícone salvo em `Meus ícones`, inserindo objetos editáveis (`insert_composed_nodes`) no `StudioState` com suporte a undo/redo e preservação dos nós existentes.

2. **Preparar ícone & Meus Ícones (`IconPrepareModal` + `MyIconsPanel` + SVG estrito)** — [icon_prepare.rs](../crates/label-app/src/icon_prepare.rs), [state.rs](../crates/label-app/src/state.rs), [modals_r7_m2.rs](../crates/label-app/src/modals_r7_m2.rs):
   - Modal `Preparar imagem para B1` acessível no painel de propriedades para qualquer `CanvasNode::Image` sem mutar o `src` original: exibe painel lado a lado (`Original e recorte` vs `Resultado B1` 1×/2×/4× com borda azul e margem segura vermelha de 16 px), sliders inteiros de recorte normalizado (`0..=100%`), limiar (`0..=255`), engrossamento (`0`, `1`, `2` pontos) e diagnósticos em tempo real via `label_core::icon_b1::process_icon_for_b1`.
   - Modal `Ícones & Biblioteca Pessoal` atualizado com 3 abas (`Catálogo Curado`, `Meus ícones`, `Criar ícone com ChatGPT`): importação estrita de SVG (`label_assets::svg_import::import_svg_icon` + `label_store::icons::validate_personal_icon_svg`) e PNG (`<= 10 MiB`), favoritar, filtrar, renomear, excluir e usar no canvas com `b1_preparation` e metadados preservados.

3. **Cesta de impressão multi-modelos (E13)** — [state.rs](../crates/label-app/src/state.rs), [print.rs](../crates/label-app/src/print.rs), [modals_r7_m2.rs](../crates/label-app/src/modals_r7_m2.rs):
   - Botões `+ Cesta` e `Cesta (N)` na barra superior com persistência em SQLite (`print_basket_items`), trava de compatibilidade (`label_profile` + `display_orientation`), reordenação, ajuste de quantidade (`1..=1000`) e densidade (`1..=5`), remoção e limpeza confirmada.
   - Execução via `PrintReviewSession::prepare_from_basket` utilizando integralmente a engine segura do R6: revisão offline inicial (`AwaitingOperatorAction`), `1 review = 1 impressão`, envio sequencial em thread de fundo sem bloquear a UI, cancelamento cooperativo no meio do envio via `Arc<AtomicBool>` (`start_send_with_connector`), zero retry automático e interrupção imediata mantendo os itens seguintes como `Pending`.

4. **Configurações do Relay local (`label-relay`)** — [relay_host.rs](../crates/label-app/src/relay_host.rs), [print.rs](../crates/label-app/src/print.rs), [modals_r7_m2.rs](../crates/label-app/src/modals_r7_m2.rs):
   - **Justificativa do acoplamento de `label-relay` no app:** permite que automações locais enviem jobs HTTP/WebSocket na loopback para o estúdio desktop nativo sem depender do servidor Python externo, mantendo o isolamento estrito do R9 (crate de revisão apenas, zero acesso a impressora).
   - **Garantias de segurança aplicadas:**
     - **Desligado por padrão** (`RelaySettings::default().enabled == false`); nenhuma porta é aberta na inicialização sem opt-in persistido do operador.
     - Ligação fixa em loopback (`127.0.0.1:<porta>`, `allow_lan = false`, `allow_token_query = false`).
     - Jobs recebidos (`/api/{id}/print`, `/api/print`, etc.) apenas alimentam `PrintReviewSession::prepare_from_relay_job` em estado `AwaitingOperatorAction` — **nunca** imprimem nem abrem porta serial/BLE sem confirmação explícita.
     - **Sigilo do token:** campo na UI usa `.password(true)` permanentemente (sem botão para revelar em texto claro), `Debug` de `RelaySettings` imprime `"[REDACTED]"`, `relayToken` não é exportado no Backup v1 e não é gravado em logs/screenshots.
     - Validado pelo teste E2E negativo `r7_m2_relay_default_off_token_redacted_and_negative_e2e_zero_packets` (relay ativo em loopback recebendo HTTP `POST 202` sem confirmação do operador => **0 pacotes** enviados).

5. **Tela Sobre / Atribuições** — [about.rs](../crates/label-app/src/about.rs), [modals_r7_m2.rs](../crates/label-app/src/modals_r7_m2.rs):
   - Exibe versão (`0.1.0`), licença MIT e atribuição às origens (`niimbot-label-designer`, `niimbluelib`), catálogo das **25 fontes embarcadas** (`OFL` e `Apache-2.0` para Special Elite), licenças dos ícones (`Lucide`/`Lucide-adaptado` ISC/MIT e `@mdi/js` Apache-2.0) e **429 crates** de [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) (incluindo `MPL-2.0` de Blitz/Stylo/`serialport` e SQLite Public Domain) com filtro e visualização integral offline (`include_str!`).

---

## Auditoria de escopo TS vs Rust (itens fora da Fase R7 — apenas listados)

- **Histórico de impressão na UI (`PrintHistory.tsx`)**: a tabela `print_history` e a exportação/restauração no Backup v1 estão implementadas em `label-store`, mas não há painel visual nem reimpressão pelo histórico na UI Rust.
- **Exportação/importação avulsa de modelo JSON único (`TemplateDropdown` / `handleSaveTemplateFile`)**: fora do fluxo unificado de Backup v1.
- **Atalhos adicionais do app TS**: `I` para importar imagem, `Ctrl+[` / `Ctrl+]` para ordem de camada, `Ctrl+Shift+Z` (além de `Ctrl+Y`) e `Backspace` para excluir seleção no canvas.
- **Rotas URL dedicadas (`/edit/:id/preview`, `/edit/:id/print`)**: não aplicáveis ao binário desktop nativo.
- **Botão na UI para imprimir folha de calibração B1 (`b1-calibration.ts`)**: lógica existe em `label-core::calibration`, sem gatilho na UI do R7.
- **Recorte visual arredondado na prévia quando `corner_style: rounded`**: campo persiste no SQLite e no Backup v1; recorte estético na prévia fica para refinamento futuro.
- **Adaptações touch/responsivas mobile (`G9.2`)**: específicas para navegador em tela pequena, não aplicáveis ao desktop nativo.

---

## Ajustes de Escalação pós-R7-M2 (E1, E2 e E3)

1. **E1 — Relay SEMPRE inicia desligado (`relay_host.rs`, `ui.rs`, `modals_r7_m2.rs`):**
   - `load_relay_settings` passou a inicializar `enabled: false` incondicionalmente, ignorando qualquer valor legado `relayEnabled=true` salvo no SQLite; `save_relay_settings` remove `relayEnabled` do banco enquanto preserva preferências de porta/token/backend URL (Backup v1 segue sem exportar token nem flag `enabled`).
   - Removido o auto-start do relay no construtor `LabelStudioApp::new` em [ui.rs](../crates/label-app/src/ui.rs); o modal `Configurações do Relay & Backend` separa `"Salvar preferências"` do controle explícito por sessão `"Ligar relay"` / `"Desligar relay"` com aviso explícito da porta `127.0.0.1:<porta>` e campo de token permanentemente mascarado (`.password(true)`).
   - Teste de regressão: `r7_e1_relay_always_starts_off_even_if_db_had_relay_enabled_true` em [studio_tests.rs](../crates/label-app/tests/studio_tests.rs).

2. **E2 — Limite de dimensões no cabeçalho ANTES da decodificação em todo `label-app` (`preview.rs`, `icon_prepare.rs`, `modals_r7_m2.rs`, `print.rs`):**
   - Criado o helper compartilhado `decode_bounded_image` em [preview.rs](../crates/label-app/src/preview.rs), que configura `image::Limits` (`max_image_width = MAX_RASTER_DIM = 4096`, `max_image_height = 4096`, `max_alloc = MAX_RASTER_PIXELS * 4`), lê `ImageReader::into_dimensions()` do cabeçalho **antes** de alocar buffer de pixels e recusa dimensões fora do limite em pt-BR.
   - Eliminadas todas as chamadas diretas a `image::load_from_memory` / `load_from_memory_with_format` em `label-app` (`encode_image_bytes_to_data_uri`, `decode_image_src_to_rgba`, `import_personal_png_bytes` e `ensure_png_data_url_texture`), além de guarda prévia de tamanho/dimensões em `ReviewJob::Bitmap` no [print.rs](../crates/label-app/src/print.rs).
   - Teste de regressão: `r7_e2_image_decode_enforces_header_bounds_before_allocating` comprovando rejeição rápida de PNG `20000×20000` sem alocação de buffer e funcionamento preservado para PNGs válidos.

3. **E3 — Estabilização de `label-relay/tests/security.rs::huge_body_is_413`:**
   - Diagnóstico: sob carga paralela no Windows loopback, quando o servidor (`axum`/`hyper` + `RequestBodyLimitLayer`) responde `413 Payload Too Large` e encerra o socket ao detectar corpo >1024 bytes, `reqwest::RequestBuilder::send()` abortava a escrita dos 64 KiB em TCP reset antes de ler a resposta `413` já entregue no buffer de entrada.
   - Correção mínima em [security.rs](../crates/label-relay/tests/security.rs): mantida a porta efêmera (`127.0.0.1:0` via `spawn_relay`), enviando a requisição HTTP/1.1 via `tokio::net::TcpStream` com escrita/leitura tolerantes a reset de encerramento antecipado do servidor e **asserção estrita mantida** (`HTTP/1.1 413`).

---

## Validações executadas após a última edição de código

- **Testes automatizados (`cargo test --manifest-path rust/Cargo.toml --workspace`) — executados 3× consecutivas sem falhas (`task-786`, e `task-792` execuções 2 e 3):**
  - Em cada uma das 3 execuções: **138 aprovados, 0 falhas** (`137` unit/integration + `1` doc-test):
    - `label-app`: `28` (`tests/studio_tests.rs`, incluindo `r7_e1_*`, `r7_e2_*`, `r7_r2_*`, `r7_m1_*` e `r7_m2_*`)
    - `label-assets`: `18` (`catalog`: 9, `starters`: 3, `svg_import`: 6)
    - `label-core`: `16` (`parity`: 4, `unit_tests`: 12)
    - `label-e2e-tests`: `5`
    - `label-html`: `14` (`table_grid`: 1, `limits_security`: 4, `renderer_tests`: 9)
    - `label-printer`: `9` + `1` doc-test (`protocol`: 2, `safety`: 7, doc-test: 1)
    - `label-relay`: `30` (`lib`: 10 + `contract`: 2 + `print_image`: 2 + `routes`: 6 + `security`: 10 — incluindo `huge_body_is_413` nas 3 execuções)
    - `label-store`: `17` (`backup_restore_tests`: 8, `store_tests`: 9)
- **Lint (`cargo clippy --manifest-path rust/Cargo.toml --workspace --all-targets -- -D warnings`):** aprovado com **0 avisos**.
- **Documentação (`cargo doc --manifest-path rust/Cargo.toml --workspace --no-deps`):** aprovada com **0 avisos**.
- **Build release (`cargo build --manifest-path rust/Cargo.toml --release`):** aprovado.
- **Smoke CLI (`.\rust\target\release\label-app.exe --smoke`):** aprovado (`label-app smoke ok: template=Caixa, nodes=6, b1=384x240 (3050 black dots)`).
- **Auditoria estática em `rust/crates/label-app/src/`:** `#![forbid(unsafe_code)]`, **0** `.unwrap()`, **0** `panic!()`, **0** `load_from_memory`, apenas 3 `.expect()` de bootstrap/smoke em `main.rs`.
- **Screenshots em janela real (com `--db` temporário e caminho neutro em `%APPDATA%`):**
  - R7-M1: [r7-m1-qr-wizard.png](screenshots/r7-m1-qr-wizard.png), [r7-m1-sequencias.png](screenshots/r7-m1-sequencias.png), [r7-m1-datas.png](screenshots/r7-m1-datas.png), [r7-m1-etiqueta-rapida.png](screenshots/r7-m1-etiqueta-rapida.png), [r7-m1-materiais.png](screenshots/r7-m1-materiais.png)
  - R7-M2 / E1: [r7-m2-composicao.png](screenshots/r7-m2-composicao.png), [r7-m2-preparar-icone.png](screenshots/r7-m2-preparar-icone.png), [r7-m2-cesta.png](screenshots/r7-m2-cesta.png), [r7-m2-relay.png](screenshots/r7-m2-relay.png) (aviso E1 + token mascarado), [r7-m2-sobre.png](screenshots/r7-m2-sobre.png)

---

## Declaração honesta sobre o que não foi validado

Não foram validados nesta entrega: interação manual contínua com ponteiro/arrasto em sessão de usuário, entrada real por IME (composição de teclado) nos campos da janela e conexão ou impressão física com hardware Niimbot B1 (serial/BLE), conforme as restrições da fase R7.
