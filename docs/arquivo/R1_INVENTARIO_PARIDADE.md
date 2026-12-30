# R1 — Inventário e oráculos de paridade (migração Rust)

Data: 2026-12-01 · Subfase R1 do [ROADMAP §6](ROADMAP_G0_R6.md#6-migração-completa-para-rust--r0-a-r6) · Spec [§12](../../NIIMBOT_B1_PADRAO_IA.md#12-migração-para-rust--r0-a-r6).

**Método e limite:** mapeamento feito por leitura da estrutura de arquivos, dos testes e dos relatórios `rust/docs/R*_RELATORIO.md`. "Coberto" significa que existe código/teste Rust correspondente; **não** significa paridade provada nem aceita. Itens `a verificar` não foram confirmados no código. Nenhuma impressão física foi feita. O aceite deste checkpoint é do usuário.

**Numeração:** os relatórios em `rust/docs/` usam R2…R10 como fases internas do protótipo (R2 core, R3 printer, R4 store, R5 assets, R6 app, R7 paridade, R8 html, R9 relay, R10 UAT/empacotamento). Elas **não** coincidem com R0–R6 do roadmap.

**Teste de base (2026-12-01):** `cargo test --workspace --locked` em `rust/` → 35 suítes ok, 138 testes, 0 falhas.

## 1. Inventário: funcionalidade → origem atual → alvo Rust → oráculo

| Funcionalidade | Origem atual | Alvo Rust | Oráculo de paridade | Estado |
|---|---|---|---|---|
| Bitmap 1 bit, janela 384, sem dither em ícone/letra/código (G0) | `lib/label-renderer.ts`, `bitmap-utils.ts` | `label-core` `render.rs`, `geometry.rs` | `frontend/tests/label-renderer.test.mjs`; 40 goldens em `label-core/tests/golden` (`parity.rs`) | Coberto, testes passam |
| Folha de calibração G1 | `lib/b1-calibration.ts` | `label-core` `calibration.rs` | `calibration/b1-50x30-calibracao.png`; golden `a_calibration_50x30.png` | Coberto |
| Pipeline de ícone G2 | `lib/icon-b1.ts` | `label-core` `icon_b1.rs` | `icons/niimbot-caixa.png`; `icon-b1.test.mjs` | Coberto |
| Preflight de impressão G3.4 | `lib/print-preflight.ts` | `label-core` `preflight.rs` | `print-preflight.test.mjs` | Coberto |
| Prompts de ícone / composição G3–G4 | `icon-prompt.ts`, `label-compose.ts` | `label-assets` `icon_prompt.rs`; `label-app` `compose.rs` | `icon-prompt.test.mjs`, `label-compose.test.mjs` | Coberto |
| Texto assistido (ajuste de fonte) G5.2 | `text-fit.ts`, `text-fit-canvas.ts` | `label-core` `text_fit.rs` | `text-fit.test.mjs` | Coberto; teste depende de tempo (ver §3) |
| Criação rápida / galeria / starters G5 | `quick-label.ts`, `TemplateGallery.tsx` | `label-app` `quick_label.rs`; `label-assets` `starters.rs` | `starter-templates.test.mjs` | Coberto |
| Biblioteca de ícones pessoais G6 | `personal-icons.ts`, `icon-b1` | `label-store` `icons.rs`; `label-app` `icon_prepare.rs` | `personal-icons.test.mjs` | Coberto |
| Backup, restauração, versões G7 | `backup.ts`, `restore.ts`, `db.ts`, `TemplateVersionsModal` | `label-store` `backup_io.rs`, `versions.rs`, `schema.rs` | `backup.test.mjs`, `restore.test.mjs`, `template-versions.test.mjs`, `g7-roundtrip`; schema `niimbot-b1-backup` v1; `import-check` | Coberto com fixtures sintéticas; backup real **não rodado** |
| Sequências, datas, QR guiado G8 | `sequence-generator.ts`, `label-dates.ts`, `qr-payload.ts` | `label-app` `sequences.rs`, `dates.rs`, `qr_wizard.rs`; `label-core` `qr.rs`, `barcode.rs` | `sequence-generator`, `label-dates`, `qr-payload` tests | Coberto |
| Cesta de impressão G8.4 | `print-basket.ts`, `PrintBasketModal` | `label-store` `basket.rs`; `label-app` `print.rs` | `print-basket.test.mjs`, `g8-roundtrip` | Coberto |
| Interface em português G9.1 | `i18n` (testes `i18n-pt-br`) | `label-app` `i18n.rs`; `label-assets` `i18n.rs` | `i18n-pt-br.test.mjs` | Coberto |
| **Toque e responsividade (celular) G9.2** | PWA/Tailwind, `mobile-touch-responsive.test.mjs` | `egui` desktop | — | **Lacuna: decisão pendente** (ver §3) |
| Configurações por material G10.1 | `MaterialSettingsModal`, `material-config.test.mjs` | `label-store` `schema.rs`; `label-app` `modals_r7*.rs` | `material-config.test.mjs`, `g10-roundtrip` | Coberto, `a verificar` na UI |
| Importação SVG local G10.2 | `lib/svg-icon.ts` | `label-assets` `svg_import.rs` (`resvg`) | `svg-icon.test.mjs` | Coberto |
| Editor HTML com prévia | `html-renderer.ts`, `HtmlEditor.tsx` | `label-html` | Fixtures em `rust-spike/html-validation` e goldens | Coberto (sem WebView/JS) |
| Editor de canvas (snap, alinhar, distribuir, undo/redo 50 passos) | `LabelCanvas.tsx` (Konva), `canvas-utils.ts` | `label-app` `ui.rs`, `state.rs` | — (sem testes TS dedicados) | `a verificar`: paridade de edição não inventariada |
| Impressão Bluetooth/Serial com confirmação humana | `printer-client.ts`, `print-confirmation.ts`, `PrintDialog` | `label-printer` (`btleplug`, `serialport`) | `print-confirmation.test.mjs`; testes de sessão (0 pacotes sem confirmação) | Coberto em mock; **sem B1 real** |
| Histórico de impressão | `PrintHistory.tsx`, `db.ts` | `label-store` (`PrintJobRecord`) | `g7/g8-roundtrip` | `a verificar` na UI |
| Relay WebSocket e fila HTTP | `backend/app/main.py` (`/ws/terminal`, `/api/status`, `/api/{id}/print`, `/api/print/image`, `/api/print`), `ws-client.ts` | `label-relay`; `label-app` `relay_host.rs` | `backend/tests/test_print_image.py`; `label-relay/tests/contract.rs`, `routes.rs`, `security.rs`, `print_image.rs` | Coberto; relay desligado por padrão (E1) |
| Launcher Windows | `launcher/Program.cs`, `NiimbotLabelStudio.csproj`, `scripts/package-portable.ps1` | `label-app.exe` + `rust/packaging` (`build-release.ps1`, `installer.iss`) | — | Instalador previsto; **release não executado** (ver R5) |
| PWA / uso offline no navegador | `frontend` (Vite PWA) | App nativo offline | `e2e_offline.rs` | Troca de plataforma: o PWA deixa de existir (ver §3) |

## 2. Oráculos de paridade (o que mede "igual")

1. **Bitmaps:** PNG 1 bit de 384×240 por caso, TS vs Rust, comparação byte a byte. Base: os 40 goldens de `label-core/tests/golden/manifest.json` (itens com `system_font_dependent` são marcados e não são determinísticos entre máquinas).
2. **Dados:** `niimbot-b1-backup` v1. Round-trip TS→Rust→TS equivalente (`import-check`, `round_trip_equivalent`), teto 32 MiB. Fixtures sintéticas vêm de `frontend/tests`. O backup real do usuário não entra no Git.
3. **Protocolo da impressora:** pacotes de `label-printer` comparados com os do `@mmote/niimbluelib` por teste de sessão. Regra fixa: 0 pacotes sem confirmação humana, 1 confirmação = 1 envio.
4. **Relay:** contratos HTTP/WS do FastAPI (`test_print_image.py`, rotas acima) reproduzidos em `label-relay/tests/contract.rs`.
5. **Regras de produto:** testes `frontend/tests/*.test.mjs` (27 arquivos) são a lista de comportamentos. Cada um deve ter equivalente Rust ou justificativa de descarte.

## 3. Pontos que pedem decisão do usuário

1. **Celular (G9.2):** o alvo `egui` desktop não cobre toque/responsividade nem PWA. Aceitar a perda, manter o frontend web só para celular, ou planejar um alvo móvel/WASM. Fora de decisão, R6 não pode declarar paridade completa.
2. **Editor de canvas:** sem teste TS dedicado, a paridade de snap/alinhar/distribuir/undo fica sem oráculo. Definir se entra como requisito de R4 e com qual critério.
3. **Testes dependentes de tempo:** `assisted_text_fit…` (limite de relógio) e `huge_body_is_413` (conexão abortada no Windows) falharam em uma rodada anterior e passaram depois da integração do commit `1a1d750`. Não confiar neles como oráculo até rodarem estáveis na CI.
4. **Protótipos como candidatos:** a base `rust/` desta `main` (derivada de `rust/integration` + empacotamento + docs de UAT) é adotada como ponto de partida. Os clones locais foram incorporados e removidos.

## 4. Fora do R1

Não portado nem alterado: nenhum código. UAT físico, backup real e impressão seguem `NÃO RODADO`.
