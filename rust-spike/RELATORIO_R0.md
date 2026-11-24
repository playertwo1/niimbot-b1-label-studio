# Relatório Técnico — Fase R0 (Spikes e Decisões Arquiteturais)

**Projeto:** `niimbot-b1-label-studio` (migração para Rust 100% nativo, sem WebView, Python, C# ou Node em produção)  
**Branch:** `spike/rust-r0` (a partir de `origin/main` @ `fb7e9ec`)  
**Workspace do spike:** `rust-spike/` (`frontend/`, `backend/` e `launcher/` intocados)  
**Data da execução:** 2026-11-24  

---

## Resumo Executivo e Recomendações

| Área | Decisão / Recomendação | Evidência Principal |
|---|---|---|
| **Renderizador HTML (Gate)** | **Blitz** (`blitz-html`/`dom`/`paint` `0.3.0-beta.5` + `anyrender_vello_cpu 0.19`) | Renderiza Flex, Grid, `@font-face`, SVG, PNG, `border-radius`, `transform: rotate`, `overflow`, `object-fit` em **5–11 ms** (CPU); `out_1px <= 0.30%` nos templates sem bug do `html2canvas`; MIT/Apache-2.0. |
| **UI Nativa** | **egui (`eframe 0.37`)** + preview HTML offscreen via Blitz | MIT/Apache-2.0; binário **14.03 MiB**; controle direto via `Painter` para canvas 2D Konva-like (arrastar, redimensionar, girar, zoom, snapping); zero conflito Cargo com `blitz 0.3`. |
| **Texto e Ícones (Canvas)** | **`cosmic-text 0.19`** + **`resvg 0.50`** | `cosmic-text` teve `out_2px = 0.00%` com acentuação PT-BR; `resvg` obteve `out_1px = 0.00%` (`IoU >= 0.991`) e **93/93** SVGs do catálogo em **0.32 ms** médios. |
| **Métrica e Tolerância de Paridade** | **`out_1px <= 0.50%`** e **`out_2px <= 0.05%`** (além de `0%` para protocolo/calibração) | Absorve subpixel hinting/antialias entre Edge/DirectWrite e FreeType/Parley após limiar 1-bit `128`, mantendo sensibilidade a deslocamentos/falhas reais de layout. |
| **Impressora NIIMBOT B1** | **`btleplug 0.13` (BLE primário)** + **`serialport 4.10` (USB/SPP fallback)** | Paridade **bit-a-bit (SHA-256)** com `@mmote/niimbluelib` provada em `384x240`; enumeração validada no Windows sem conectar ou imprimir (`NOT_RUN` físico). |

---

## 1. R1 — Congelamento do Oráculo (`rust-spike/oracle-gen/` e `rust-spike/golden/`)

Foi criado um gerador isolado em `rust-spike/oracle-gen/` (`esbuild` + `playwright-core` sobre Edge headless local) que importa **em modo somente leitura** os módulos reais de `frontend/src/` (`renderB1Calibration`, `canvasTo1BitBitmap`, `prepareBitmapForB1`, `htmlTo1BitBitmap`, `defaultHtmlForProfile`, `starterTemplates`, `CURATED_ICONS`, `generateQRDataURL`) sem alterar nenhum arquivo de `frontend/`.

- **Saída congelada:** **20 arquivos golden** em `rust-spike/golden/` no formato PNG 1-bit (`{0, 255}`, `384x240`, `printDirection = "top"`) + JSON individual + `manifest.json` + entradas originais em `golden/inputs/` e fonte local em `golden/fonts/local-test.ttf`.
  - **(a) Calibração:** `a_calibration_50x30` (**0 px de diferença** contra `calibration/b1-50x30-calibracao.png` recortada em `x=8..391`).
  - **(b) 8 starter templates canvas:** `b_starter_pantry`, `b_starter_spice`, `b_starter_frozen`, `b_starter_box`, `b_starter_asset`, `b_starter_price`, `b_starter_wifi`, `b_starter_vintage_ticket`.
  - **(c) Primitivas:** `c_qr_code`, `c_accented_text` (30px bold, 20px regular, 16px italic com `çãõéáíóú`), `c_icon_svg_food_coffee`, `c_icon_svg_org_box`, `c_icon_png_caixa`.
  - **(d) 6 modelos do Modo HTML:** `d_html_default_50x30`, `d_html_default_fallback` e 4 sintéticos cobrindo flexbox, `@font-face` TTF base64, imagem SVG grande com `object-fit: contain`, `overflow: hidden` + `text-overflow: ellipsis`, `transform: rotate(...)`, borda tracejada e CSS Grid + `monospace`.
- **Reuso para novos HTMLs:**
  ```sh
  node rust-spike/oracle-gen/generate-golden.mjs --html caminho/etiqueta.html --vars '{"titulo":"Teste"}'
  ```

---

## 2. R0(e) — Métrica de Paridade (`crates/r0-parity`)

Implementada em `rust-spike/crates/r0-parity/src/lib.rs` (4 testes unitários passando):

- `diff_pixels` / `diff_pct`: divergência pixel a pixel exata (`0` vs `255`).
- `fp_black` / `fn_black`: falsos positivos/negativos de tinta preta.
- `ink_iou`: Interseção sobre União apenas dos pixels pretos (evita distorção por 85–95% de fundo branco).
- `diff_outside_1px_mask` / `diff_outside_1px_pct`: dilatação 3×3 (Chebyshev `<= 1 px`) em torno dos pixels pretos do par para isolar **deslocamento de layout/glifo faltante** de jitter de antialias/hinting.
- `diff_outside_2px_mask` / `diff_outside_2px_pct`: dilatação 5×5 (`<= 2 px`) para detectar deslocamentos estruturais mesmo com leve diferença de métricas entre DirectWrite e HarfBuzz/Parley.
- Geração automática de `.diff.png` colorido (preto = match, azul/ciano = FP, vermelho/laranja = FN).

### Proposta de Tolerância (baseada nas medições de R0(b) e R0(d))

1. **Protocolo B1 / Recorte 384×240 / Folha de Calibração:** `raw_diff = 0.00%` (igualdade exata por SHA-256).
2. **Ícones SVG (`resvg`) e Formas Vetoriais:** **`out_1px <= 0.10%`**, `raw_diff <= 0.25%`, `IoU >= 0.95`. (Medido: `0.00%` `out_1px`, `0.04%` `raw_diff`, `IoU = 0.991–0.992`).
3. **Modo HTML (`Blitz` vs `html2canvas`):** **`out_1px <= 0.50%`** e **`out_2px <= 0.05%`**, `raw_diff <= 2.50%` (para fontes equivalentes). *Nota:* quando o oráculo `html2canvas` divergir por bug conhecido do próprio `html2canvas` (colapso de espaço em `@font-face` sintético ou ignorar `object-fit: contain`), o golden deve ser inspecionado visualmente ou re-ancorado no navegador nativo (Chromium/Edge) sem `html2canvas`.
4. **Texto Canvas (`cosmic-text` vs Konva):** **`out_2px <= 0.05%`** (`out_1px <= 1.50%`) após alinhar `line_height` de Konva (`1.0` default vs `1.2` testado).

---

## 3. R0(b) — Spike do Modo HTML (Gate do Projeto)

Comparados dois renderizadores **100% Rust puro, CPU, sem WebView**:
1. **Candidato A — Blitz (`r0-html-blitz`)**: `blitz-html` + `blitz-dom` + `blitz-paint` (`0.3.0-beta.5`) + `anyrender_vello_cpu 0.19.0`, com `NetProvider` local decodificando `data:` e `file://` síncrono.
2. **Candidato B — Subconjunto Próprio (`r0-html-custom`)**: `scraper 0.29` + parser CSS próprio + `taffy 0.16` + `cosmic-text 0.19` + `tiny-skia 0.12`.

### Tabela Comparativa de Paridade e Desempenho (`384x240`, release)

| Template HTML | Engine | Cold (ms) | Warm (ms) | `raw_diff` | `out_1px` | `out_2px` | `ink_iou` | Diagnóstico |
|---|---|---:|---:|---:|---:|---:|---:|---|
| `d_html_default_50x30` | **Blitz** | 34.07 | 7.22 | 0.91% | **0.01%** (6 px) | **0.00%** | 0.678 | Praticamente idêntico |
| `d_html_default_50x30` | Custom | 65.02 | 3.86 | 1.50% | 0.29% (265 px) | 0.03% | 0.522 | Pequeno desvio de largura/linha |
| `d_html_default_fallback` | **Blitz** | 8.47 | 5.32 | 1.15% | **0.00%** (0 px) | **0.00%** | 0.615 | **0 px fora de 1 px** |
| `d_html_default_fallback` | Custom | 2.74 | 2.88 | 1.14% | **0.00%** (0 px) | **0.00%** | 0.619 | Empate no caso simples |
| `d_html_synth_flex_badge` | **Blitz** | 10.15 | 9.42 | 2.46% | **0.03%** (24 px) | **0.00%** | 0.887 | Flex + badge + borda perfeitos |
| `d_html_synth_flex_badge` | Custom | 11.20 | 6.33 | 6.70% | 1.80% (1656 px) | 0.54% | 0.712 | Perde `letter-spacing`, padding flex |
| `d_html_synth_webfont` | **Blitz** | 45.23 | 40.40 | 3.84% | **1.11%** (1022 px) | 0.43% | 0.426 | **Blitz correto**: `html2canvas` colapsou espaço em `"Edição Especial"` |
| `d_html_synth_webfont` | Custom | 72.50 | 23.70 | 6.54% | 4.24% (3905 px) | 3.65% | 0.230 | Não carrega `@font-face` base64 |
| `d_html_synth_image_overflow` | **Blitz** | 9.96 | 9.26 | 1.87% | **0.50%** (457 px) | 0.43% | 0.801 | **Blitz correto**: respeitou `object-fit: contain`; `html2canvas` esticou SVG |
| `d_html_synth_image_overflow` | Custom | 14.95 | 8.38 | 18.27% | 16.35% | 15.08% | 0.165 | Falha SVG, `position: absolute`, `rotate`, `overflow` |
| `d_html_synth_grid_mono` | **Blitz** | 16.57 | 11.25 | 1.98% | **0.30%** (272 px) | **0.00%** | 0.914 | Grid/linhas exatos; apenas fallback `monospace` distinto |
| `d_html_synth_grid_mono` | Custom | 26.73 | 5.82 | 11.59% | 10.24% | 9.20% | 0.533 | Quebra CSS Grid |

### Matriz de Recursos, Maturidade e Binário

| Critério | Blitz (`0.3.0-beta.5`) | Custom (`taffy` + `cosmic-text` + `tiny-skia`) |
|---|---|---|
| Flexbox & CSS Grid | Sim (Stylo + Taffy) | Apenas Flex parcial (Grid ausente) |
| Fontes web (`@font-face` TTF/data URI) e locais | Sim (via `NetProvider` + `fontique`) | Não no parser mínimo (exige trabalho manual) |
| Imagens PNG / SVG + `object-fit` | Sim (`image` + `anyrender_svg`/`usvg`) | Apenas PNG raster simples |
| Bordas (`border-radius`, tracejada), `rotate`, `overflow`, `position: absolute` | Sim (CSS padrão via Stylo) | Não / parcial (custo alto de reimplementação) |
| Tamanho do binário release | **18.58 MiB** (`19,486,720` B) | **4.43 MiB** (`4,647,424` B) |
| Maturidade e Licença | `0.3.0-beta.5` (DioxusLabs, ativo, **MIT OR Apache-2.0**, MSRV 1.91) | Estável (`taffy 0.16` MIT, `cosmic-text 0.19` MIT/Apache-2.0, `tiny-skia 0.12` BSD-3) |

**Recomendação R0(b):** **Adotar Blitz (`blitz-html`/`blitz-dom`/`blitz-paint` + `anyrender_vello_cpu`)**. O modo HTML é usado intensamente pelo dono com CSS livre (Flex, Grid, rotações, bordas, SVG/PNG embutido, `@font-face`), e tentar reimplementar CSS em subconjunto próprio reproduz um esforço contínuo de anos com paridade inferior (`10–16%` de erro nos testes).

---

## 4. R0(a) — Spike da UI Nativa

Todos os 3 candidatos foram implementados com canvas lógico `400x240` (`8 px/mm`), modo escuro, retângulo + texto acentuado (`"Atenção: Café & Maçã"`), arrastar, redimensionar, girar e edição de texto, compilados em `--release`:

| Critério | **egui (`eframe 0.37.0`)** | **Slint (`1.19.1`)** | **Dioxus Native (`0.7.10` / `blitz-shell 0.2.3`)** |
|---|---|---|---|
| **Binário release** | **14.03 MiB** (`14,711,808` B) | 14.74 MiB (`15,454,208` B) | 24.82 MiB (`26,026,496` B) |
| **Build limpo `--release`** | **126 s** | 130 s | 229 s (`3m49s`) |
| **LOC do spike** | 427 linhas (com geometria rotacionada + testes) | 231 linhas | 200 linhas |
| **Licença** | **MIT OR Apache-2.0** | **GPL-3.0-only** ou *Royalty-free* (exige atribuição/splash) ou comercial | **MIT OR Apache-2.0** |
| **Canvas 2D (arrastar/redim./girar)** | `Painter` imediato: `PathShape`, `TextShape::angle`, hit-test inverso simples, zoom/snap triviais | `.slint` declarativo: tem `transform-rotation`, mas editor dinâmico multi-nó exige ponte complexa de modelos/overlays | DOM + CSS `transform: rotate`; drag/capture e hit-test em elementos rotacionados dependem de maturidade do `blitz-dom` |
| **Texto com acento / IME** | Nativo via `winit` + `TextEdit` (testado no smoke) | Nativo via `winit` + `LineEdit` | Input HTML dentro do `blitz-dom` ainda imaturo para IME/seleção complexa |
| **Compatibilidade Cargo c/ `blitz 0.3.0-beta.5`** | **100% compatível** no mesmo workspace | **100% compatível** | **Conflito estrito:** `0.7.10` trava `blitz-dom =0.2.4` (`image =0.25.6`); `0.8.0-alpha.3` trava `blitz-dom =0.3.0-beta.4` |
| **Execução validada** | Teste unitário + `--smoke` headless OK (janela interativa `NOT_RUN`) | Teste compile DSL + `--smoke` OK (janela interativa `NOT_RUN`) | Build release + `--smoke` OK (janela interativa `NOT_RUN`) |

**Recomendação R0(a):** **Adotar `egui` (`eframe`)** para a UI desktop e editor de canvas, acoplado ao **Blitz (`anyrender_vello_cpu`)** como motor offscreen do Modo HTML (renderizando para `TextureHandle` no preview em tempo real e para bitmap 1-bit na impressão).
- **Por quê:** (1) Licença 100% MIT/Apache-2.0 (sem atrito GPL/Royalty-free do Slint); (2) controle absoluto de canvas estilo Konva (handles rotacionados, guias de alinhamento, grid `8 px/mm`, zoom, undo/redo) sem lutar contra abstração declarativa; (3) zero conflito de versões com `blitz 0.3` (ao contrário de `dioxus-native`); (4) menor binário e build mais rápido.

---

## 5. R0(c) — Spike do Protocolo da Impressora (`crates/r0-printer`)

Implementado em `rust-spike/crates/r0-printer/` a partir de `@mmote/niimbluelib` (`B1PrintTask`, `ImageEncoder`, `PacketGenerator`):

- **Descoberta crítica capturada pelo golden:** `PacketGenerator.mapped()` envia `[0x01]` como payload padrão em comandos sem argumento (`Connect`, `PageStart`, `PageEnd`, `PrintEnd`), além do prefixo `0x03` no pacote `Connect` (`03 55 55 c1 01 01 c1 aa aa`).
- **Paridade byte-a-byte com `@mmote/niimbluelib`:**
  - `a_calibration_50x30` (`384x240`): **74 pacotes**, **3.646 bytes**, `sha256=bd3a4c1b5818202e...` -> **`exact = true`**.
  - `c_qr_code` (`384x240`): **73 pacotes**, **3.888 bytes**, `sha256=983071c30ca97191...` -> **`exact = true`**.
  - Testes unitários de checksum XOR, frame `0x5555..0xAAAA` e golden passam (`cargo test -p r0-printer`).
- **Enumeração segura no Windows (`--enumerate`, sem abrir porta ou conectar):**
  - `serialport 4.10.1`: enumerou **2 portas seriais** (`COM4`, `COM5`, reportadas como `[Unknown]` quando virtuais/SPP sem descritor USB).
  - `btleplug 0.13.5`: enumerou **1 adaptador BLE (`WinRT`)** e realizou scan passivo de 2s (4 periféricos vistos no ar, 0 NIIMBOT ligadas, zero conexões efetuadas).
- **Binário release:** `1,058,304` bytes (**1.01 MiB**).
- **Testes físicos (`NOT_RUN`):** Conexão real e impressão na NIIMBOT B1 não executadas conforme proibição explícita.

**Recomendação R0(c):** Implementar transporte dual com **BLE (`btleplug`, serviço `e7810a71-73ae-499d-8c15-faa9aef0c3f2`)** como padrão sem fio e **Serial USB/SPP (`serialport`)** como fallback, enriquecendo a listagem de portas COM no Windows via consulta PnP/FriendlyName (já que `serialport` retorna `[Unknown]` em portas Bluetooth SPP).

---

## 6. R0(d) — Texto e Ícones (`crates/r0-text-icons`)

Avaliação contra `c_accented_text` (usando Arial do Windows) e os ícones SVG curados (`resvg 0.50`):

| Motor | Caso | Limiar | AA Pixels (`1..254`) | Tempo (ms) | `raw_diff` | `out_1px` | `out_2px` | `ink_iou` |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **`cosmic-text 0.19`** | `c_accented_text` | 96 | 5885 | 9.48 | 5.43% | 1.12% | 0.01% | 0.372 |
| **`cosmic-text 0.19`** | `c_accented_text` | **128** | 5885 | 9.48 | 5.62% | 1.13% | **0.00%** | **0.381** |
| **`cosmic-text 0.19`** | `c_accented_text` | 160 | 5885 | 9.48 | 5.80% | 1.18% | 0.02% | 0.389 |
| `fontdue 0.9` | `c_accented_text` | 128 | 6298 | 113.58 | 8.22% | 4.04% | 1.64% | 0.204 |
| `ab_glyph 0.2` | `c_accented_text` | 128 | 5848 | 1.26 | 7.56% | 4.03% | 2.16% | 0.188 |
| **`resvg 0.50`** | `food-coffee` (128px) | **128** | 627 | 1.46 | **0.04%** | **0.00%** | **0.00%** | **0.991** |
| **`resvg 0.50`** | `org-box` (128px) | **128** | 902 | 0.88 | **0.04%** | **0.00%** | **0.00%** | **0.992** |

- **Varredura completa do catálogo (`frontend/src/data/curated-icons.ts`):** **93/93 SVGs** (`svg(...)` + `mdiSvg(...)`) parseados e rasterizados sem erro pelo `resvg 0.50` em **0.32 ms** médios por ícone.
- **Como o limiar 1-bit absorve antialias:** A variação de limiar (`96 -> 128 -> 160`) sobre ~5.8k pixels acinzentados de texto altera `out_1px` em apenas **0.06%** (`1.12% -> 1.18%`), provando que a binarização `luma < 128` absorve com estabilidade o suavizado subpixel. A diferença restante de `cosmic-text` (`out_1px = 1.13%`, `out_2px = 0.00%`) vem apenas de deslocamento vertical de ~1–2 px por `line_height = 1.2` vs `1.0` padrão do Konva.

**Recomendação R0(d):** **`cosmic-text`** (shaping HarfBuzz/HarfRust + suporte completo a acentos e quebra de linha) + **`resvg`** (rasterização vetorial SVG exata).

---

## 7. Riscos que Mudam o Roadmap

1. **Dependência `blitz` em `0.3.0-beta.x` com pins rígidos:** Não misturar `dioxus-native` com `blitz-html` de versões beta diferentes; usar `blitz-*` diretamente em modo headless com `eframe` elimina o conflito.
2. **Oráculo HTML via `html2canvas` possui divergências de CSS:** Na fase R1 definitiva, gerar goldens de HTML diretamente via screenshot do navegador (sem `html2canvas`) para não calibrar o Rust contra bugs do `html2canvas` (`object-fit: contain`, espaçamento `@font-face`).
3. **Fontes de sistema e `monospace` no Windows:** Resolver explicitamente família padrão (`Arial` / `Consolas` ou fonte TTF embarcada) no preview HTML e canvas para eliminar variação entre plataformas.
4. **Portas Bluetooth SPP no Windows (`serialport`):** Aparecem como `Unknown`; será necessário ler `FriendlyName` via Win32 SetupAPI/Registry na fase de driver USB/Serial.
5. **Escopo não validado interativamente / fisicamente (`NOT_RUN`):** Drag/IME em janela gráfica real (`egui`/`Slint`/`Dioxus` testados via compilação, testes unitários e `--smoke` CLI) e impressão térmica real na NIIMBOT B1.
