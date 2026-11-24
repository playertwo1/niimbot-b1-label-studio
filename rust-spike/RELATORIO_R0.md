# Relatório Técnico — Fase R0 (Spikes e Decisões Arquiteturais)

**Projeto:** `niimbot-b1-label-studio` (migração para Rust 100% nativo, sem WebView, Python, C# ou Node em produção)  
**Branch:** `spike/rust-r0` (a partir de `origin/main` @ `fb7e9ec`)  
**Workspace do spike:** `rust-spike/` (`frontend/`, `backend/` e `launcher/` intocados)  
**Data da execução:** 2026-11-24  

---

## Resumo Executivo e Recomendações

> **Nota de atualização (R0-B):** Na reavaliação com amostra realista de **16 HTMLs públicos** contra o oráculo oficial **Chromium headless (O1)** e métricas sobre tinta **(O2/O3)**, o gate do modo HTML foi reclassificado para **`FALHA`** (6/16 reprovações no Blitz por ausência de `<table>` e `float`). Ver [Seção 8 — R0-B](#8-r0-b--gate-do-modo-html-com-amostra-realista-e-complementos-o1o8) abaixo.

| Área | Decisão / Recomendação | Evidência Principal |
|---|---|---|
| **Renderizador HTML (Gate)** | **Blitz** (`blitz-html`/`dom`/`paint` `0.3.0-beta.5` + `anyrender_vello_cpu 0.19`) — **em R0-B: `FALHA` para HTML genérico** | Renderiza Flex, Grid, `@font-face`, SVG, PNG, `border-radius`, `transform: rotate`, `overflow`, `object-fit` em **4–9 ms** (warm); porém falha em `<table>` e `float` (6/16 templates públicos). Ver R0-B. |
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

---

## 8. R0-B — Gate do Modo HTML com Amostra Realista e Complementos O1–O8

### 8.1 Veredito do Gate R0-B: **`FALHA`** (sem decisão por WebView; escalado ao coordenador)

Na validação de R0-A sobre 6 HTMLs mínimos/sintéticos contra `html2canvas`, o Blitz parecia pronto. Porém, ao testar uma amostra realista de **16 templates HTML públicos** (licenças MIT / Apache-2.0) contra o oráculo oficial **Chromium headless (O1)** com a métrica e tolerância sobre tinta **(O2/O3)**:
- **Blitz (`blitz-dom 0.3.0-beta.5`):** **10/16 passam** (`ink_iou` `0.891–0.987`, `ink_err` `1.27%–11.42%`, `out_2px` `<= 0.01%`) e **6/16 reprovam severamente** (`ink_iou` `0.289–0.528`, `ink_err` `60.10%–138.68%`, `out_2px` `2.84%–8.39%`).
- **Custom (`r0-html-custom`):** **1/16 passa** (`15_fancy_coupon_gradient`) e **15/16 reprovam** (`ink_iou` mediano `0.236`, `ink_err` mediano `111.79%`).

**Por que o veredito é `FALHA` (e não `PASSA COM RESSALVAS`):**
Os 6 modelos reprovados falharam por recursos CSS cotidianos em etiquetas/recibos/cartões públicos — **`<table>`** (4 recibos/faturas) e **`float: left / right` + `clear: both`** (2 cartões/notas). O pré-processamento só contorna isso em **templates controlados** (reescrevendo manualmente ou via AST para Flexbox/Grid); para HTML/CSS arbitrário colado pelo usuário, o `blitz-dom 0.3.0-beta.5` quebra o layout. Conforme escopo de R0-B, **não se decide pela WebView**: as lacunas e opções de Plano B são escaladas abaixo para decisão do coordenador.

---

### 8.2 Corpus Público (16 Modelos + O4 Assets Locais/Embutidos)

Catalogado em [`rust-spike/html-corpus/FONTES.md`](html-corpus/FONTES.md) com URL, autor, licença explícita (**MIT** ou **Apache-2.0**) e recursos exercitados, adaptado para `400×240` lógico (`8 px/mm`, saída `384×240` 1-bit) sem alterar a lógica de layout original:
- **Layouts e CSS cobertos:** `display: flex`, CSS Grid (`repeat(3, 1fr)`, `span 2`), `<table>` (`border-collapse: collapse`, 2–5 colunas), `float: left / right` + `clear: both`, `position: absolute`, `transform: rotate(...)`, `overflow: hidden`, `white-space: nowrap`, `border-radius` simétrico/assimétrico, borda `dashed` + `box-shadow`, `linear-gradient`, texto muito grande (`32px`) e muito pequeno (`8–9px`), acentuação PT-BR/ES (`çãéí€`).
- **O4 (imagens e fontes reais):**
  - **4 modelos com PNG embutido/local** (`appsnipp-logo.png` MIT, `price-favicon-32x32.png` Apache-2.0, `icons/niimbot-caixa.png` MIT — em `07`, `09`, `11`, `12`, `13`).
  - **3 modelos com SVG inline** (`08`, `09`, `10`).
  - **3 modelos com `@font-face` local/embutido** (`OpenSans-Regular.ttf` / `OpenSans-Bold.ttf`, licença Apache-2.0 em `html-corpus/assets/`): em base64 (`14`, `15`) e por caminho relativo `url('assets/OpenSans-Regular.ttf')` carregado via `file:///` (`16_business_card_fontface`, exigiu corrigir `path_to_file_url()` em `r0-html-blitz`).

---

### 8.3 O1 — Oráculo Chromium Headless vs `html2canvas` (Informativo)

Gerado por [`rust-spike/oracle-gen/generate-corpus-golden.mjs`](oracle-gen/generate-corpus-golden.mjs) usando **Chromium `156.0.8078.4` headless** (`400×240`, `deviceScaleFactor=1`, `document.fonts.ready` + `img.complete`) seguido da mesma composição sobre branco, luminância BT.601 (`< 128`) e recorte central `384×240` de `frontend/src/lib/label-renderer.ts`.

A saída do `html2canvas` (app atual) foi gerada em `html-corpus/golden-h2c/` e `golden-existing/` apenas como diagnóstico de divergência do app atual contra o Chromium:
- **Nos 6 templates `d_html_*` de R0-A:** `html2canvas` divergiu do Chromium em `d_html_synth_webfont` (`ink_err=74.67%`, `out_1px=1.08%`, `iou=0.453` — colapso de espaços em `@font-face`), `d_html_default_50x30` (`ink_err=39.32%`, `iou=0.667`), `d_html_default_fallback` (`ink_err=43.39%`, `iou=0.639`) e `d_html_synth_image_overflow` (`ink_err=23.09%`, `out_1px=0.53%`, `iou=0.798` — esticamento sem `object-fit`).
- **Nos 16 modelos do corpus novo:** `html2canvas` também divergiu fortemente em tabelas/fontes (`01_thermal_receipt` `ink_err=101.96% iou=0.351`, `04_taxi_receipt` `ink_err=93.61% iou=0.375`, `16_business_card_fontface` `ink_err=50.86% out_1px=1.04% iou=0.606`, `14_coupon_stitches` `out_1px=2.75% iou=0.903`), confirmando que **Chromium headless** deve ser a especificação oficial em R1.

---

### 8.4 Resultados por Modelo no Corpus (Blitz vs Custom vs Chromium)

Critério aplicado (`TolerancePolicy::b1_html_derived()`): `raw_diff <= 5.00%`, `ink_err <= 20.00%`, `out_1px <= 1.00%`, `out_2px <= 0.10%`, `ink_iou >= 0.80`.

| Modelo | Blitz Cold / Warm (ms) | Blitz `out_1px` | Blitz `out_2px` | Blitz `ink_err` | Blitz `ink_iou` | Custom `out_1px` / `out_2px` | Custom `ink_err` / `iou` | Resultado Blitz & Causa da Falha |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `01_thermal_receipt` | 17.92 / 6.93 | 4.57% | 3.62% | 100.48% | 0.289 | 6.31% / 5.65% | 127.51% / 0.111 | **REPROVA** — `<table>` (largura de colunas e espaçamento vertical deslocados) |
| `02_rent_grid_receipt` | 9.69 / 8.18 | 3.61% | 2.84% | 62.10% | 0.516 | 6.76% / 5.06% | 116.15% / 0.218 | **REPROVA** — `<table>` desalinhada sob Grid/Flex que alinharam corretamente |
| `03_medical_copay_receipt` | 7.03 / 7.37 | 3.83% | 3.10% | 60.10% | 0.528 | 6.95% / 5.93% | 96.43% / 0.314 | **REPROVA** — tabela 5 colunas colapsa/desloca linhas |
| `04_taxi_receipt` | 5.32 / 7.27 | 3.83% | 3.26% | 88.77% | 0.352 | 6.14% / 5.52% | 112.26% / 0.174 | **REPROVA** — tabela itemizada + linha `grand-total` |
| `05_recibo_es` | 7.15 / 6.82 | **0.05%** | **0.01%** | **9.11%** | **0.912** | 8.45% / 6.58% | 111.32% / 0.254 | **PASSA** (`flex`, `border-radius`, carimbo `rotate(-8deg)` fiéis) |
| `06_cash_receipt_simple` | 8.64 / 9.39 | **0.06%** | **0.01%** | **11.42%** | **0.891** | 5.93% / 4.93% | 102.81% / 0.311 | **PASSA** (`flex`, bordas e assinatura fiéis) |
| `07_bill_vertical_png` | 6.63 / 6.40 | 5.18% | 5.03% | 79.69% | 0.427 | 14.33% / 13.04% | 224.22% / 0.157 | **REPROVA** — `float: left / right` + `clear: both` ignorados |
| `08_lot_label_abs_svg` | **1594.77** / 6.39 | **0.00%** | **0.00%** | **8.37%** | **0.920** | 9.13% / 7.89% | 108.55% / 0.169 | **PASSA** (aviso: cold 1.59 s no 1º scan de `fontdb` p/ SVG) |
| `09_mcm_qr_png_label` | 6.02 / 4.77 | **0.00%** | **0.00%** | **4.03%** | **0.961** | 23.45% / 22.66% | 162.64% / 0.083 | **PASSA** (`flex` aninhado + PNG + SVG QR + `object-fit`) |
| `10_id_card_badge` | 5.78 / 8.28 | **0.00%** | **0.00%** | **6.90%** | **0.933** | 8.58% / 7.70% | 70.54% / 0.383 | **PASSA** (`border-radius`, `overflow`, SVG avatar e limiar de cor) |
| `11_product_card_rotate` | 4.81 / 5.36 | **0.00%** | **0.00%** | **3.90%** | **0.962** | 18.95% / 17.46% | 244.38% / 0.123 | **PASSA** (`rotate(45deg)` + `overflow: hidden` + PNG) |
| `12_product_detail_radius` | 5.78 / 7.67 | **0.00%** | **0.00%** | **1.27%** | **0.987** | 16.19% / 15.14% | 33.53% / 0.742 | **PASSA** (`border-radius: 0 36px 0 0`, painel escuro + PNG) |
| `13_pricing_grid_cards` | 7.83 / 5.30 | **0.03%** | **0.01%** | **2.79%** | **0.973** | 37.33% / 32.63% | 145.65% / 0.209 | **PASSA** (Grid 3 colunas, PNG + texto 8–24 px) |
| `14_coupon_stitches` | 6.96 / 7.17 | **0.91%** | **0.00%** | **4.88%** | **0.953** | 7.88% / 5.72% | 16.80% / 0.840 | **PASSA** (`@font-face` base64 OK; leve diferença de cadência `dashed`) |
| `15_fancy_coupon_gradient` | 8.69 / 8.28 | **0.00%** | **0.00%** | **1.82%** | **0.982** | 0.19% / 0.00% | 6.45% / 0.938 | **PASSA** (ambos passam; único caso que Custom passa) |
| `16_business_card_fontface` | 4.99 / 3.98 | 9.53% | 8.39% | 138.68% | 0.351 | 8.35% / 7.18% | 121.50% / 0.332 | **REPROVA** — `@font-face` `file:///` carregou, mas `.flipbutton { float: right }` virou bloco 100% largo |

#### Lacunas Exatas de CSS no Blitz (`blitz-dom 0.3.0-beta.5`) e Contornos / Plano B
1. **`float: left / right` e `clear: both` não suportados no layout (`07`, `16`):** Elementos flutuantes ocupam largura inteira ou ficam no fluxo vertical normal, deslocando o cartão/nota inteiro.
2. **Layout `<table>` imaturo (`01`, `02`, `03`, `04`):** `border-collapse: collapse`, cálculo automático de largura de colunas `<td>`/`<th>` e espaçamento vertical divergem substancialmente do Chromium, mesmo quando blocos Flexbox/Grid no mesmo documento coincidem pixel a pixel.
3. **Cadência de borda `dashed` com `border-radius` (`14`):** Diferença menor na divisão dos traços (`out_1px=0.91%`, `out_2px=0.00%`).
4. **Cold-start de `fontdb` no primeiro SVG (`08`):** `1594.77 ms` no 1º render (`6.39 ms` warm); contornável pré-carregando o `FontSystem`/cache no startup da aplicação.
5. **Contorno vs Plano B (escalado sem decidir por WebView):**
   - *Contorno por pré-processamento CSS:* funciona apenas para **templates próprios ou perfil restrito** (convertendo `<table>` simples em CSS Grid e `float` em Flex), **não** resolve HTML arbitrário complexo com segurança.
   - *Plano B (opções para decisão do coordenador):* (i) aceitar Modo HTML apenas em subconjunto documentado (`Flex`/`Grid`/`Absolute`/SVG/PNG/`@font-face`, rejeitando/convertendo `<table>` e `float`); (ii) estender/patchear `blitz-dom` para `table`/`float`; ou (iii) reavaliar a arquitetura do Modo HTML (sem WebView decidida aqui).

---

### 8.5 O2 e O3 — Métrica sobre Tinta, Testes Negativos e Derivação de Tolerância

Em [`rust-spike/crates/r0-parity/src/lib.rs`](crates/r0-parity/src/lib.rs):
- **Novas métricas em `ParityMetrics`:** `ink_diff_pct` (`diff_pixels / golden_black * 100`), `ink_outside_1px_pct` e `ink_outside_2px_pct`, além de `ink_iou` e métricas globais.
- **Testes negativos reais (`cargo test -p r0-parity`, 5/5 passando):** renderizados com `cosmic-text` sobre `OpenSans-Regular.ttf`, `OpenSans-Bold.ttf` e `local-test.ttf` (`TolerancePolicy::b1_html_derived()` **reprova todos**):
  - `neg_glyph_8_vs_B` (`"8"` vs `"B"`): `raw=1.37%` **`ink_err=83.30%`** `out_1px=0.76%` **`out_2px=0.29%`** **`iou=0.437`** -> `pass=false`
  - `neg_bold_vs_reg` (Negrito vs Regular): `raw=2.96%` **`ink_err=163.96%`** `out_1px=1.73%` `out_2px=0.85%` **`iou=0.226`** -> `pass=false`
  - `neg_wrong_font` (Fonte errada): `raw=2.31%` **`ink_err=134.39%`** `out_1px=1.21%` `out_2px=0.55%` **`iou=0.224`** -> `pass=false`
  - `neg_shift_3x2px` (Deslocamento `+3,+2 px`): `raw=2.47%` **`ink_err=173.89%`** `out_1px=1.63%` `out_2px=0.38%` **`iou=0.070`** -> `pass=false`
  - Asserções explícitas confirmam também a **reprovação** de casos equivalentes a `d_html_default` (`IoU=0.678`, `ink_err=40.1%`) e `webfont` (`IoU=0.426`, `ink_err=88.9%`).

#### Distribuição Empírica (16 Modelos vs Chromium — sem ajuste para passar)

| Engine / Métrica | Mínimo | P25 | Mediana | P75 | P90 | Máximo |
|---|---:|---:|---:|---:|---:|---:|
| **Blitz — `raw_diff` (%)** | 0.333 | 0.827 | 1.207 | 5.554 | 5.923 | 11.501 |
| **Blitz — `ink_err` (%)** | 1.272 | 4.001 | 8.736 | 66.494 | 94.627 | 138.676 |
| **Blitz — `out_1px` (%)** | 0.001 | 0.002 | 0.052 | 3.826 | 4.875 | 9.529 |
| **Blitz — `out_2px` (%)** | 0.000 | 0.000 | 0.009 | 3.138 | 4.325 | 8.389 |
| **Blitz — `ink_iou`** | 0.289 | 0.494 | 0.916 | 0.961 | 0.977 | 0.987 |
| **Blitz — `warm_ms`** | 3.98 | 6.13 | 7.05 | 7.80 | 8.28 | 9.39 |
| **Custom — `raw_diff` (%)** | 4.680 | 8.662 | 10.929 | 17.002 | 22.615 | 43.305 |
| **Custom — `ink_err` (%)** | 6.452 | 89.962 | 111.789 | 132.047 | 193.431 | 244.375 |
| **Custom — `out_1px` (%)** | 0.192 | 6.650 | 8.400 | 14.798 | 21.199 | 37.329 |
| **Custom — `out_2px` (%)** | 0.000 | 5.620 | 6.877 | 13.564 | 20.057 | 32.632 |
| **Custom — `ink_iou`** | 0.083 | 0.166 | 0.236 | 0.345 | 0.791 | 0.938 |
| **Custom — `warm_ms`** | 2.70 | 3.70 | 5.76 | 6.73 | 8.26 | 8.54 |

- **Derivação da tolerância (`TolerancePolicy::b1_html_derived()`):** Os dados do Blitz formam dois aglomerados **totalmente disjuntos**: nos 10 templates suportados, `ink_iou` fica em `[0.891, 0.987]`, `ink_err` em `[1.27%, 11.42%]`, `out_2px <= 0.01%` e `out_1px <= 0.91%`; nos 6 templates com erro de layout + nos 4 negativos O2, `ink_iou <= 0.528`, `ink_err >= 60.10%` e `out_2px >= 0.29%`. Os limiares derivados no vão entre os dois aglomerados (**`ink_iou >= 0.80`**, **`ink_err <= 20.0%`**, **`out_2px <= 0.10%`**, **`out_1px <= 1.00%`**, **`raw_diff <= 5.0%`**) separam os casos válidos sem mascarar nenhum dos 6 quebrados nem nenhum teste negativo.

---

### 8.6 O5 — Spikes de UI (`egui`, `Slint`, `Dioxus Native`) com Escopo Idêntico + Testes em Janela

Os 3 spikes foram igualados com **escopo estritamente idêntico** (adicionados handles circulares laranjas de rotação no canvas do `r0-ui-slint`): canvas `400×240` (`8 px/mm`), retângulo + texto acentuado `"Atenção: Café & Maçã"`, modo escuro, mover, redimensionar, girar e editar texto. Testados com abertura real de janela e captura/automação via `agent-desktop`:

| Spike | Binário Release | Teste em Janela Real (observado via `agent-desktop`) | Limitações / Achados Empíricos & `NOT_RUN` |
|---|---|---|---|
| **`r0-ui-egui` (`eframe 0.37`)** | **14.25 MiB** (`14,940,672` B) | Janela renderizou nítida via GPU (`1200×620` captura); **28 elementos UIA** completos via AccessKit; edição ao vivo via `set-value` (`"Ação: Café #2"` no `TextEdit` e `Rotação = 30°` no slider) atualizou o canvas e handles rotacionados imediatamente. Teste unitário `drag_resize_rotate_and_accented_text_state` + `--smoke` OK. | Drag físico de ponteiro/IME via `SendInput`: **`NOT_RUN`** (sessão do worker roda no desktop isolado `WinSta0\exebox-...`, enquanto `SendInput` do `agent-desktop` injeta em `WinSta0\Default`). Lógica de ponteiro validada no teste unitário. |
| **`r0-ui-slint` (`1.19.1`)** | 14.77 MiB (`15,492,608` B) | Backend padrão OpenGL (`FemtoVG`) retornou área cliente branca em `PrintWindow`; sob `SLINT_BACKEND=winit-software` renderizou a janela e atualizou o `LineEdit` via UIA (`"Ação: Café #2"`). `--smoke` + teste de compilação OK. | **Bug real observado na janela (`winit-software`):** `transform-rotation` no container `Rectangle` foi **ignorado** no renderizador software (texto e borda ficaram em `0°` em vez de `-6°`). Sliders sem `accessible-label` falharam unicidade UIA (`AMBIGUOUS_TARGET`). Drag físico/IME: **`NOT_RUN`** (`exebox` desktop). |
| **`r0-ui-dioxus` (`0.7.3` / Blitz `0.2`)** | 24.82 MiB (`26,026,496` B) | Janela renderizou modo escuro, `@font-face`/acentos e texto CSS rotacionado (`-6°`). `--smoke` OK. | Na janela padrão (`~822×656`), o canvas `400×240` foi **cortado à direita** (exigiu `resize-window` p/ `1200×620`); árvore UIA expôs `<input>` com bounds `0×0` (`SetValue` -> `ACTION_NOT_SUPPORTED`) e botões sem nome (`AMBIGUOUS_TARGET`). Drag físico/IME: **`NOT_RUN`** (`exebox` desktop). |

**Conclusão O5:** O teste real em janela reforça objetivamente **`egui` (`eframe`)** frente a `Slint` (rotação quebrada no fallback software, UIA parcial e licença GPL/Royalty-free) e `Dioxus Native` (acessibilidade UIA incompleta, janela inicial cortada, sem drag/IME físico validado e conflito Cargo com `blitz 0.3`).

---

### 8.7 O6 — Auditoria de Licenças e Versões Duplicadas (`Cargo.lock` / `cargo tree`)

Auditoria executada com `cargo tree -e normal --prefix none -f "{p} | {l}"` no workspace `rust-spike/` e no crate isolado `crates/r0-ui-dioxus/`:

- **Resumo quantitativo do workspace (`cargo tree`):** maioria absoluta permissiva — **MIT / Apache-2.0** (`~1090` arestas), **Unicode-3.0** (`123`), **Zlib** (`56`), **BSD-2/3-Clause / ISC / CC0 / Unlicense / BSL / 0BSD** (`~33`); exceções copyleft / recíprocas / duais registradas abaixo:
  - **Blitz (`r0-html-blitz` -> `blitz-dom 0.3.0-beta.5`):** puxa **`stylo 0.24.0`** e família (`stylo_atoms`, `stylo_derive`, `stylo_dom`, `stylo_static_prefs`, `stylo_traits`, `selectors 0.41/0.43`, `cssparser 0.38`, `cssparser-macros`, `app_units 0.7.8`, `dtoa-short 0.3.5`, `to_shmem 0.8.0`, `to_shmem_derive 0.3.0`, `uluru 3.1.0`) sob **MPL-2.0** (copyleft fraco por arquivo). O adaptador **`stylo_taffy 0.3.0-beta.5`** é trilicenciado (**MIT OR Apache-2.0 OR MPL-2.0**).
  - **Comunicação Serial (`r0-printer`):** **`serialport 4.10.1`** é **MPL-2.0**.
  - **Slint (`r0-ui-slint`):** `slint 1.19.1`, `slint-macros` e 13 crates `i-slint-*` são **`GPL-3.0-only OR LicenseRef-Slint-Royalty-free-2.0 OR LicenseRef-Slint-Software-3.0`**.
  - **Ouroboros / `self_cell 1.3.0` (`cosmic-text 0.19` e `epaint 0.37`):** **`Apache-2.0 OR GPL-2.0-only`** (disjunção `OR`: adota-se `Apache-2.0`).
  - **`resvg` / `usvg` e duplicidades (`cargo tree -d`):** coexistem **duas versões de `resvg`/`usvg` no workspace** — **`resvg 0.49.0` + `usvg 0.49.0`** (puxadas por `slint 1.19.1` / `i-slint-common`) e **`resvg 0.50.0` + `usvg 0.50.0`** (em `r0-text-icons`), ambos sob `Apache-2.0 OR MIT`. No `blitz 0.3.0-beta.5`, `blitz-dom`/`anyrender_svg 0.16.0` usam **`usvg 0.50.0`** (unificando com `r0-text-icons` caso Slint seja descartado), enquanto o spike isolado `r0-ui-dioxus` (`blitz 0.2.4`) puxa `usvg 0.45.1` + `stylo 0.8.0` (**MPL-2.0**). Há também versões duplicadas entre crates de spike (`taffy 0.15.1` via `blitz-dom` vs `0.16.0` via `r0-html-custom`; `vello_cpu 0.2.0` via `i-slint` vs `0.4.0` via `anyrender_vello_cpu`).

---

### 8.8 O7 e O8 — Privacidade do Golden e Ampliação do Protocolo NIIMBOT B1

- **O7 (Privacidade/portabilidade):** Removido o caminho absoluto `C:\Users\...` de [`rust-spike/golden/b1_packets_golden.json`](golden/b1_packets_golden.json) e [`rust-spike/oracle-gen/export-b1-packets.mjs`](oracle-gen/export-b1-packets.mjs) (agora usa `source_lib` relativo `@mmote/niimbluelib@3.0.1 (frontend/node_modules/@mmote/niimbluelib/dist/cjs/index.js)`). Varredura `rg -n "C:\\Users"` sobre `rust-spike/` (excluindo `target/` e `node_modules/`) retorna **0 ocorrências**.
- **O8 (Protocolo NIIMBOT B1 byte a byte):** Corrigido `PrintStart7b(copies, 0)` em [`rust-spike/crates/r0-printer/src/lib.rs`](crates/r0-printer/src/lib.rs) (antes fixava `1`), implementados `PrintDirection::Left` (`encode_bitmap_1bit_left`) e `crop_center_1bit`, e ampliado o golden para **6 casos** gerados diretamente pelo `@mmote/niimbluelib`:

| Caso Golden (`b1_packets_golden.json`) | Dimensão | Direção | `q` | Densidade | `labelType` | Pacotes / Bytes | SHA-256 (prefixo) | Paridade `r0-printer` |
|---|---|---|---:|---:|---:|---:|---|---|
| `a_calibration_50x30` | `384×240` | `top` | 1 | 3 | 1 | 74 / 3.646 B | `bd3a4c1b5818202e` | **`exact = true`** |
| `c_qr_code` | `384×240` | `top` | 1 | 3 | 1 | 73 / 3.888 B | `983071c30ca97191` | **`exact = true`** |
| `o8_left_dir_pantry_384x240` | `384×240` | `left` | 1 | 3 | 1 | 278 / 11.620 B | `3df31e2a8b57cd1d` | **`exact = true`** |
| `o8_qty3_density5_50x30` | `384×240` | `top` | 3 | 5 | 1 | 111 / 5.759 B | `717743ac2159fa66` | **`exact = true`** |
| `o8_40x30_density1_lt2_qty2` | `320×240` | `top` | 2 | 1 | 2 | 73 / 3.392 B | `014a51ff950ac02d` | **`exact = true`** |
| `o8_30x15_left_density4` | `240×120` | `left` | 2 | 4 | 1 | 145 / 3.647 B | `4efc4fe3b82ce457` | **`exact = true`** |

Hardware físico / impressão térmica continuam **`NOT_RUN`** conforme regra de segurança.

