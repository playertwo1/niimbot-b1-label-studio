# Relatório Técnico — Fase R0 (Spikes e Decisões Arquiteturais)

**Projeto:** `niimbot-b1-label-studio` (migração para Rust 100% nativo, sem WebView, Python, C# ou Node em produção)  
**Branch:** `spike/rust-r0` (a partir de `origin/main` @ `fb7e9ec`)  
**Workspace do spike:** `rust-spike/` (`frontend/`, `backend/` e `launcher/` intocados)  
**Data da execução:** 2026-11-24  

---

## Resumo Executivo e Recomendações

> **Nota de atualização (R0-B → R0-C → R0-D):** Em R0-B, sobre **16 HTMLs públicos** contra **Chromium headless (O1)**, o Blitz sem a feature `floats` teve 6/16 reprovações (`FALHA`). Em **R0-C**, ativar `blitz-dom/floats` corrigiu 2/6 (`07`, `16`) e o pré-processador Plano B (`table -> CSS Grid`) elevou o corpus para **15/16 PASS** sob `TolerancePolicy::b1_html_derived()` (`03_medical_copay_receipt` **REPROVA** em `ink_err = 20.23% > 20.00%`; `01_thermal_receipt` passa na margem com `ink_err = 19.02%`), além de **2/2 (100%)** nos HTMLs reais do app. Em **R0-D**, a validação cega sobre **10 tabelas inéditas** (`0/10 PASS`) demonstrou que o Plano B sobreajustou as 4 tabelas do corpus e não generaliza para `<table>` arbitrária; o veredito **`PASSA COM RESSALVAS`** aplica-se estritamente ao **Perfil CSS Suportado** documentado na [Seção 10 — R0-D](#10-r0-d--fechamento-das-ressalvas-r1r4).

| Área | Decisão / Recomendação | Evidência Principal |
|---|---|---|
| **Renderizador HTML (Gate)** | **Blitz (`blitz-* 0.3.0-beta.5` + feature `floats`) — `PASSA COM RESSALVAS` (no Perfil CSS Suportado)** | **12/12 (100%)** nos modelos não-tabulares do corpus, **15/16 PASS** com Plano B no corpus (`03` reprova em `ink_err=20.23%`), **2/2 (100%)** nos HTMLs `50×30` do app (`iou >= 0.895`), **0/24** starters HTML; **3–9 ms** warm sem WebView. **Ressalva crítica (R0-D):** **0/10 PASS** em tabelas inéditas (`<table>` arbitrária, `filter`, `position: sticky`, `:has()`, `text-overflow: ellipsis`, `writing-mode` e fontes remotas ficam **fora** do perfil garantido até upstream `#1370`/Plano C). |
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

- **O7 (Privacidade/portabilidade):** Removido o caminho absoluto `C:\Users\...` de [`rust-spike/golden/b1_packets_golden.json`](golden/b1_packets_golden.json) e [`rust-spike/oracle-gen/export-b1-packets.mjs`](oracle-gen/export-b1-packets.mjs) (agora usa `source_lib` relativo `@mmote/niimbluelib@0.0.1-alpha.39 (frontend/node_modules/@mmote/niimbluelib/dist/cjs/index.js)`). Varredura `rg -n "C:\\Users"` sobre `rust-spike/` (excluindo `target/` e `node_modules/`) retorna **0 ocorrências**.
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

---

## 9. R0-C — Fechamento do Gate do Modo HTML (`table` e `float`)

### 9.1 Veredito Atualizado do Gate HTML: **`PASSA COM RESSALVAS`** (no Perfil CSS Suportado; ver R0-D)

Ao investigar a causa raiz das 6/16 falhas de R0-B (`01, 02, 03, 04, 07, 16`) no código-fonte de `blitz-dom`/`stylo_taffy`/`blitz-paint` `0.3.0-beta.5` e no `main` de `DioxusLabs/blitz`:
1. **`float` não era ausência no motor — era feature desligada:** `blitz-dom/Cargo.toml` mantém `floats = ["taffy/float_layout", "stylo_taffy/floats"]` fora de `default`. Ao ativar `blitz-dom/floats` (compila sem conflito Cargo com `taffy 0.16.0`), **`07_bill_vertical_png`** e **`16_business_card_fontface`** passaram imediatamente (`12/16` sem pré-processador).
2. **`table` existe no Blitz via flattening para CSS Grid, mas com 3 bugs conhecidos de largura e `border-collapse`:** Um pré-processador leve HTML/CSS (`table -> display: grid` com `grid-template-columns` proporcional antes do Blitz, implementado em [`crates/r0-html-blitz/src/preprocess.rs`](crates/r0-html-blitz/src/preprocess.rs)) elevou o corpus de desenvolvimento para **15/16 PASS** sob `TolerancePolicy::b1_html_derived()` (`03_medical_copay_receipt` **REPROVA** em `ink_err = 20.23% > 20.00%`; `01_thermal_receipt` passa na margem com `ink_err = 19.02%`, `ink_iou = 0.816`), com **0 regressões** nos 10 modelos que já passavam e tempo total **3.3–8.6 ms (warm)**. *(Nota R0-D: na validação cega sobre 10 tabelas inéditas em §10.2, o Plano B teve **0/10 PASS**, provando sobreajuste às 4 tabelas do corpus.)*
3. **Uso real no app:** **0/24** *starter templates* usam HTML (`100%` Canvas), e **2/2 (100%)** dos templates HTML padrão do app (`d_html_default_50x30` e `d_html_default_fallback`) passam com folga contra o Chromium headless (`iou = 0.895–0.931`, `out_2px = 0.00%`).

**Por que `PASSA COM RESSALVAS` (e não `PASSA` irrestrito nem `FALHA`):**
- **Não é `FALHA` no perfil-alvo:** Todos os layouts não-tabulares do corpus (`12/12` incluindo `float`, Flex, Grid, Absolute, `@font-face`, SVG, PNG) e `2/2` HTMLs reais do app passam nativamente no Blitz + `floats` sem pré-processador e sem WebView.
- **Ressalvas explícitas (reforçadas em R0-D §10):** (i) exige manter `blitz-dom/floats` ligado; (ii) sob `TolerancePolicy::b1_html_derived()`, o corpus fecha em **15/16 PASS** (`03` reprova em `ink_err = 20.23%`); (iii) na validação cega (§10.2), o pré-processador `table -> grid` obteve **0/10 PASS** em tabelas inéditas — logo, `<table>` complexa/arbitrária fica **fora do perfil suportado** em produção até o upstream (`#1370` + `taffy#1380`) ou Plano C.

---

### 9.2 Causa Raiz de `float` e `table` no Blitz (`0.3.0-beta.5` e `main`)

#### A) `float` e `clear`
- **Onde está no código:**
  - `blitz-dom-0.3.0-beta.5/Cargo.toml`: define `floats = ["taffy/float_layout", "stylo_taffy/floats"]`, **ausente** de `[features] default`.
  - `stylo_taffy-0.3.0-beta.5/src/convert.rs` (linhas `717–735`, `989–991`), `writing_mode.rs` (linhas `70–75`, `217–267`) e `wrapper.rs` (linhas `508–516`): toda conversão de `float` e `clear` fica atrás de `#[cfg(feature = "floats")]`.
  - `blitz-dom-0.3.0-beta.5/src/layout/inline/layout.rs` (linhas `17–176`): posicionamento de floats inline (`float_box_inputs`, `place_inline_float`) também protegido por `#[cfg(feature = "floats")]`.
- **Sobre o suposto conflito de versão com `taffy`:** Na auditoria O6 (`cargo tree -d`), o `taffy 0.15.1` duplicado no workspace vinha exclusivamente do `i-slint-core 1.19.1` (spike descartado); o `blitz-dom 0.3.0-beta.5` já usa **`taffy 0.16.0`**, que inclui `float_layout` sem conflito algum. O crate isolado `r0-ui-dioxus` (`blitz 0.2.4`) é que travava uma geração anterior.

#### B) `<table>` (`table-layout: auto` e `border-collapse: collapse`)
- **Onde está no código:**
  - `blitz-dom-0.3.0-beta.5/src/layout/mod.rs` (linhas `511–548`) e **`src/layout/table.rs` (856 linhas)**: ao encontrar `DisplayInside::Table` (`construct.rs:570`), o Blitz **não** executa um algoritmo CSS Table; ele converte a tabela em `taffy::compute_grid_layout`.
  - **Bug 1 — `table-layout: auto` iguala larguras no CSS Grid (`table.rs:253–258, 297–313, 690–692`):** Quando `is_fixed` é falso, `column_sizes` descarta larguras percentuais e atribui `style_helpers::auto()` (`MinMax(MinContent, MaxContent)`) a toda coluna sem `px` fixo. Em uma tabela `width: 100%`, o Taffy divide o espaço livre **igualmente** entre todas as colunas `auto` — alargando colunas estreitas (`Qty`, `CPT`) e comprimindo colunas de descrição (`Organic Arabica Coffee 12oz`), deslocando cabeçalhos e números em ~25–50 px (visto em `01..04.diff.png`).
  - **Bug 2 — `BorderCollapse::Collapse` gera gutter vertical fantasma (`table.rs:391–405, 644–650`):** `collect_table_cells` zera `style.border` de todas as células e salva apenas `first_cell_border` (primeira `<th>`/`<td>`). Depois usa `max(top, bottom)` dessa única célula como `style.gap.height` da tabela inteira, inserindo **1 px extra entre todas as linhas** (empurrando `Subtotal`/`TOTAL PAID` para baixo em ~3–4 px).
  - **Bug 3 — `draw_table_borders` apaga `border-bottom` de `<th>` (`blitz-paint-0.3.0-beta.5/src/render/border.rs:548–625`):** Na linha `583`, o pintor faz:
    `if border_style.border_top_style.none_or_hidden() { return; }`
    Como `.receipt-table th` define apenas `border-bottom: 1px solid #000` (e `border-top: none`), `draw_table_borders` retorna imediatamente e **não desenha nenhuma linha separadora** sob o cabeçalho da tabela.
- **Issues e PRs abertos em `DioxusLabs/blitz`:**
  - Issues: **`#386`** (*Bug: border-collapse rendered incorrectly*), **`#504`** (*Collapsed table borders paint a phantom 3px grid for borderless tables and use border-top-color for every edge*), **`#1435`** (*Percentage widths of table cells are ignored in auto table layout*), **`#1484`** (*Fixed table layout: extra table width isn't distributed when no column is `auto`*), **`#1431`** (*A table cell's height is applied as a fixed height, not as a minimum*), **`#1430`** (*Anonymous table boxes aren't generated*), **`#256`** (*Tracking: Layout and Text*).
  - PRs abertos (não mergeados): **`#1370`** (*Use Taffy table layout for CSS tables*, depende de `DioxusLabs/taffy#1380`), **`#1702`** (*Do not count collapsed table cell borders twice*), **`#1345`**, **`#1112`**, **`#1481`**, **`#638`**, **`#793`**.
- **Teste no `main` do GitHub (`084aa573539a4e099fbca852c6e5874e65371938`):** O `main` tem apenas 3 commits após `v0.3.0-beta.5` (`#1745` Cargo cleanup, `#1731` `cjk-decimal`, `#1751` lazy Stylo data) — **zero** alterações em `table.rs`, `border.rs` ou `floats`. Testado via `[patch.crates-io]` em `rev = "084aa57"` com `features = ["floats"]`: compilou sem conflitos e produziu resultados **bit-a-bit idênticos** aos de `0.3.0-beta.5` + `floats` (`07` e `16` passam; `01..04` permanecem idênticos).

---

### 9.3 Plano B — Pré-processador HTML/CSS (`crates/r0-html-blitz/src/preprocess.rs`)

Implementado com `scraper 0.29` (já presente no workspace) preservando o HTML original intacto quando não há `<table>`:
- **`table -> display: grid` (`--preprocess`):**
  - Mantém as tags `<table>`/`<th>`/`<td>` (para preservar seletores CSS de classe/tag do autor) aplicando `<style id="r0-preprocess-tables">` via `data-r0-tbl` / `data-r0-cell`:
    - `table` -> `display: grid !important; grid-template-columns: ...; gap: <border-spacing ou 0>;`
    - `thead, tbody, tfoot, tr` -> `display: contents !important;` (propagando `tr` `background`/`border-bottom` se existir)
    - `th, td` -> `display: block !important;` (ou `flex` em `vertical-align: middle/bottom`), `colspan`/`rowspan` -> `grid-column/row: span N`, colapso de borda interna duplicada quando há borda nas 4 faces.
    - Estimativa proporcional de `grid-template-columns` (`<peso>fr`) a partir de `font-family` (`0.60em` monospace vs tabela proporcional sans-serif), `font-size`, `text-transform`, `font-weight`, `padding`, `table-layout: fixed` e larguras explícitas em `<col>`/`<th>`/`<td>`.
- **Comparativo de `float -> flex` fallback vs `blitz-dom/floats` nativo (`--preprocess-floats`):**
  - Quando `blitz-dom/floats` está desligado, uma reescrita heurística simples converte `.amount span { float: right }` (`07` `iou=0.859`, `out_2px=0.51%`), mas falha em badge solto fora de container flex (`.flipbutton { float: right }` em `16` caiu para `iou=0.369`, `out_2px=5.39%`). Já com **`blitz-dom/floats` nativo**, ambos passam (`07`: **`iou=0.914`**, **`out_2px=0.00%`**; `16`: **`iou=0.854`**, **`out_2px=0.02%`**). Portanto, **a recomendação é usar `blitz-dom/floats` nativo e reservar o pré-processador apenas para `<table>`**.

#### Tabela Comparativa — 16 Modelos do Corpus (R0-B vs `floats` / `main 084aa57` vs Plano B `floats + table->grid`)

Critério (`TolerancePolicy::b1_html_derived()`): `raw_diff <= 5.00%`, `ink_err <= 20.00%`, `out_1px <= 1.00%`, `out_2px <= 0.10%`, `ink_iou >= 0.80`. *(Nota: `out_1px` e `out_2px` normalizam por `total_pixels = 92.160`; ver §10.1.)*

| # | Modelo | R0-B (sem `floats`) `out_2px` / `ink_err` / `iou` | `0.3.0-beta.5` & `main 084aa57` + `floats` | **Plano B (`floats` + `table->grid`) `warm` / `raw` / `out_1px` / `out_2px` / `ink_err` / `iou`** | Status Plano B (`b1_html_derived`) |
|---|---|---|---|---|---|
| 01 | `01_thermal_receipt` *(recibo)* | 3.62% / 100.48% / 0.289 (FAIL) | 3.62% / 100.48% / 0.289 (FAIL) | 5.39 ms / 1.15% / 0.11% / **0.01%** / **19.02%** / **0.816** | **PASSA (margem)** |
| 02 | `02_rent_grid_receipt` *(recibo)* | 2.84% / 62.10% / 0.516 (FAIL) | 2.84% / 62.10% / 0.516 (FAIL) | 8.46 ms / 1.04% / 0.05% / **0.01%** / **11.67%** / **0.889** | **PASSA** |
| 03 | `03_medical_copay_receipt` *(recibo)* | 3.10% / 60.10% / 0.528 (FAIL) | 3.10% / 60.10% / 0.528 (FAIL) | 8.46 ms / 1.88% / 0.28% / **0.08%** / 20.23% / **0.815** | **REPROVA** (`ink_err 20.23% > 20.00%`) |
| 04 | `04_taxi_receipt` *(recibo)* | 3.26% / 88.77% / 0.352 (FAIL) | 3.26% / 88.77% / 0.352 (FAIL) | 6.52 ms / 0.93% / 0.09% / **0.01%** / **15.41%** / **0.851** | **PASSA** |
| 05 | `05_recibo_es` *(recibo)* | 0.01% / 9.11% / 0.912 (PASS) | Idêntico (PASS) | 6.64 ms / 0.91% / 0.05% / 0.01% / 9.11% / 0.912 | **PASSA (0 regressão)** |
| 06 | `06_cash_receipt_simple` *(recibo)* | 0.01% / 11.42% / 0.891 (PASS) | Idêntico (PASS) | 7.21 ms / 0.83% / 0.06% / 0.01% / 11.42% / 0.891 | **PASSA (0 regressão)** |
| 07 | `07_bill_vertical_png` *(recibo)* | 5.03% / 79.69% / 0.427 (FAIL) | **0.00% / 8.97% / 0.914 (PASS)** | 6.07 ms / 0.65% / **0.00%** / **0.00%** / **8.97%** / **0.914** | **PASSA** (`floats`) |
| 08 | `08_lot_label_abs_svg` *(etiqueta)* | 0.00% / 8.37% / 0.920 (PASS) | Idêntico (PASS) | 5.32 ms / 0.83% / 0.00% / 0.00% / 8.37% / 0.920 | **PASSA (0 regressão)** |
| 09 | `09_mcm_qr_png_label` *(etiqueta)* | 0.00% / 4.03% / 0.961 (PASS) | Idêntico (PASS) | 4.50 ms / 0.60% / 0.00% / 0.00% / 4.03% / 0.961 | **PASSA (0 regressão)** |
| 10 | `10_id_card_badge` *(cartão)* | 0.00% / 6.90% / 0.933 (PASS) | Idêntico (PASS) | 6.29 ms / 1.09% / 0.00% / 0.00% / 6.90% / 0.933 | **PASSA (0 regressão)** |
| 11 | `11_product_card_rotate` *(etiqueta)* | 0.00% / 3.90% / 0.962 (PASS) | Idêntico (PASS) | 4.84 ms / 0.33% / 0.00% / 0.00% / 3.90% / 0.962 | **PASSA (0 regressão)** |
| 12 | `12_product_detail_radius` *(etiqueta)* | 0.00% / 1.27% / 0.987 (PASS) | Idêntico (PASS) | 6.61 ms / 0.73% / 0.00% / 0.00% / 1.27% / 0.987 | **PASSA (0 regressão)** |
| 13 | `13_pricing_grid_cards` *(etiqueta)* | 0.01% / 2.79% / 0.973 (PASS) | Idêntico (PASS) | 6.01 ms / 0.83% / 0.03% / 0.01% / 2.79% / 0.973 | **PASSA (0 regressão)** |
| 14 | `14_coupon_stitches` *(cupom)* | 0.00% / 4.88% / 0.953 (PASS) | Idêntico (PASS) | 7.68 ms / 3.51% / 0.91% / 0.00% / 4.88% / 0.953 | **PASSA (0 regressão)** |
| 15 | `15_fancy_coupon_gradient` *(cupom)* | 0.00% / 1.82% / 0.982 (PASS) | Idêntico (PASS) | 6.41 ms / 1.32% / 0.00% / 0.00% / 1.82% / 0.982 | **PASSA (0 regressão)** |
| 16 | `16_business_card_fontface` *(cartão)* | 8.39% / 138.68% / 0.351 (FAIL) | **0.02% / 15.56% / 0.854 (PASS)** | 3.73 ms / 1.29% / **0.09%** / **0.02%** / **15.56%** / **0.854** | **PASSA** (`floats`) |

---

### 9.4 Plano C — Estimativa de Patch / Fork Direto em `blitz-dom` + `blitz-paint`

Caso no futuro se deseje eliminar o pré-processador mantendo 100% de paridade nativa em tabelas arbitrárias (sem depender de `#1370` no upstream):
1. **C1 — Correção de `border-collapse` por célula/aresta (`blitz-dom/src/layout/table.rs` 856 LOC + `blitz-paint/src/render/border.rs` 681 LOC):**
   - *Escopo:* Armazenar bordas individuais por célula/aresta em `TableContext` em vez de `first_cell_border`, respeitar `border-bottom`/`border-left`/`border-right` independentes de `border-top` em `draw_table_borders`, e remover o `gap` fantasma quando não há borda horizontal entre linhas.
   - *Esforço / Risco:* ~250–400 LOC, **2–3 dias**, risco **baixo-médio** (módulos isolados).
2. **C2 — `table-layout: auto` proporcional com medição real de glifos (`table.rs` + `stylo_taffy` + `taffy`):**
   - *Escopo:* Antes de montar `grid_template_columns`, medir `min_content` e `max_content` reais via Parley/Taffy para cada coluna e distribuir largura excedente proporcionalmente a `max_content` (em vez de `auto` puro no Grid), além de tratar caixas anônimas de tabela (`#1430`).
   - *Esforço / Risco:* ~400–700 LOC, **4–7 dias**, risco **médio-alto** (interage com cache de layout do Taffy e quebra fácil com `colspan`/`rowspan`).
3. **Alternativa de fork temporário com PR `#1370` + `taffy#1380`:** Custo de escrita baixo (~1 dia de integração), porém **custo contínuo de rebase alto** enquanto `blitz 0.3.0-beta.x` e `taffy` pré-`0.17` mudam semanalmente.
- **Conclusão de custo-benefício (atualizada em R0-D):** No corpus de treino, o **Plano B** entrega **15/16 PASS** sem fork; porém, a validação cega de R0-D (§10.2) revelou **0/10 PASS** em tabelas inéditas. Portanto, o Plano B serve apenas como contorno experimental simples e **não** substitui o Plano C caso HTML arbitrário com `<table>` seja requisito de produto.

---

### 9.5 Classificação dos 16 Modelos, Relevância em `50×30 mm` e Paridade nos Templates Reais do App

#### Classificação do Corpus Público (16 modelos)
- **Etiquetas térmicas / produto / preço (`5` modelos: `08, 09, 11, 12, 13`):** **0/5** usam `<table>` ou `float` -> **5/5 (100%) passam nativamente** no Blitz puro.
- **Cartões / Crachás / Cupons (`4` modelos: `10, 14, 15, 16`):** **0/4** usam `<table>`; `1/4` (`16`) usa `float: right` -> **4/4 (100%) passam** com `blitz-dom/floats`.
- **Recibos simples sem tabela (`3` modelos: `05, 06, 07`):** **0/3** usam `<table>`; `1/3` (`07`) usa `float` -> **3/3 (100%) passam** com `blitz-dom/floats`.
- **Recibos tabulares estilo POS 80mm / fatura (`4` modelos: `01, 02, 03, 04`):** **4/4** usam `<table>` (nenhum é etiqueta `50×30 mm` original; são faturas/cupons fiscais comprimidos para `400×240`).
- **Quanto `table`/`float` importa para etiquetas `50×30 mm` de verdade:** `float` agora funciona nativamente via feature `floats`. Já `<table>` raramente aparece em etiquetas `50×30 mm` (384×240 px úteis — onde listas/grade de 2 colunas usam Flexbox ou CSS Grid), podendo aparecer pontualmente em tabelas nutricionais ou especificações técnicas; o Plano B cobre esses casos sem fork.

#### Medição nos Templates Reais do Repositório (vs Oráculo Chromium Headless)
- **24 *starter templates* (`frontend/src/data/starter-templates.ts`):** Auditados todos os 24 (`defineStarter(...)`): **0/24 são HTML** (`100%` usam `mode: 'canvas'`, `html: null`, já cobertos em R0-A pelo par `cosmic-text + resvg`).
- **Templates HTML padrão do app (`frontend/src/lib/defaults.ts` — `defaultHtmlForProfile`):** Os **2 templates `50×30 mm`** (`simple-50x30` e fallback `default`) e os outros 2 perfis (`double-30x15` `240×240` e `cable-40x30` `640×240`) usam exclusivamente **Flexbox** (`display: flex`), bordas, padding e tipografia — **zero `<table>` e zero `float`**. Medidos em `out-blitz-existing-chrom/` contra o screenshot oficial do **Chromium headless (`golden-existing/`)**:

| Template do App (`defaults.ts`) | Cold / Warm (ms) | `raw_diff` | `out_1px` | `out_2px` | `ink_err` | `ink_iou` | Resultado |
|---|---:|---:|---:|---:|---:|---:|---|
| `d_html_default_50x30` (`simple-50x30`) | 9.12 / 5.27 | **0.17%** | **0.01%** | **0.00%** | **7.10%** | **0.931** | **PASSA (100% estrutural)** |
| `d_html_default_fallback` (`default`) | 3.52 / 3.82 | **0.27%** | **0.00%** | **0.00%** | **11.09%** | **0.895** | **PASSA (100% estrutural)** |
| **Taxa nos templates HTML do app** | — | — | — | **2/2 (`0.00%`)** | — | **2/2 (`>= 0.895`)** | **2/2 (100%) PASSAM** |

*(Referência adicional nos 4 `d_html_synth_*` de R0-A vs Chromium em `out-blitz-existing-chrom/`: `flex_badge` `iou=0.974`, `image_overflow` `iou=0.956`, `grid_mono` `iou=0.958`, `webfont` `out_1px=0.00% out_2px=0.00% iou=0.803 ink_err=20.39%`.)*

---

### 9.6 Arquitetura Final Recomendada para o Modo HTML

1. **Motor único 100% Rust (sem WebView):** `egui` (`eframe 0.37`) na UI desktop + **Blitz `0.3.0-beta.5` com `features = ["floats"]`** + `anyrender_vello_cpu 0.19` renderizando offscreen (`400×240` lógico -> limiar `128` -> recorte `384×240` 1-bit e textura de preview).
2. **Escopo honesto de pré-processamento (`preprocess_html_for_blitz`):** Ativo apenas como contorno experimental para tabelas simples quando houver `<table>` (custo `0 ms` para Flexbox/Grid/Absolute/SVG/PNG), com **aviso explícito na UI** sempre que o HTML colado usar recursos fora do **Perfil CSS Suportado** (§10.3), incluindo `<table>` arbitrária.
3. **Higiene operacional em produção:** Pré-aquecer `FontSystem`/`fontdb` no startup (elimina o cold-start de `~25–1590 ms` no 1º SVG) e manter `NetProvider` bloqueando rede externa (`http://`/`https://`), permitindo apenas `data:` e caminhos locais do projeto.

---

## 10. R0-D — Fechamento das Ressalvas (R1–R4)

Esta seção registra o fechamento objetivo das 4 ressalvas apontadas na revisão de R0-C, sem reajustar tolerâncias nem sobreajustar o pré-processador após ver o conjunto de validação.

### 10.1 R1 — Correção de Contagem, Versão e Semântica em `r0-parity`

1. **Taxa exata do Plano B no corpus de 16 modelos:** Sob a política derivada fixa `TolerancePolicy::b1_html_derived()` (`raw_diff <= 5.0%`, `ink_err <= 20.0%`, `out_1px <= 1.00%`, `out_2px <= 0.10%`, `ink_iou >= 0.80`), o resultado correto é **15/16 PASS** — **`03_medical_copay_receipt` REPROVA** (`ink_err = 20.23% > 20.00%`, com `out_2px = 0.08%` e `iou = 0.815`) e **`01_thermal_receipt` passa na margem** (`ink_err = 19.02%`, `ink_iou = 0.816`). Removida a formulação ambígua `"16/16"` do resumo executivo e da Seção 9.
2. **Versão corrigida do `@mmote/niimbluelib`:** Corrigida na §8.8 para **`@mmote/niimbluelib@0.0.1-alpha.39`** (idêntica a `frontend/package.json` e `rust-spike/golden/b1_packets_golden.json`).
3. **Semântica de normalização em [`crates/r0-parity/src/lib.rs`](crates/r0-parity/src/lib.rs):** Documentado explicitamente em `ParityMetrics`, `TolerancePolicy` e `passes()` que `diff_outside_1px_pct` (`<= 1.00%`) e `diff_outside_2px_pct` (`<= 0.10%`) dividem pela **área total do canvas (`total_pixels = 92.160`)** — preservando intactos os limiares empíricos derivados em R0-B — enquanto `ink_diff_pct` (`<= 20.0%`) e `ink_iou` (`>= 0.80`) normalizam sobre tinta (`golden_black`), e `ink_outside_1px_pct` / `ink_outside_2px_pct` ficam expostos como diagnóstico adicional sobre tinta. O novo teste unitário `passes_enforces_all_five_criteria_and_normalization_contract` valida a conjunção estrita dos 5 critérios (reprovando `ink_err = 20.23%`).

---

### 10.2 R2 — Validação Cega em 10 Tabelas Inéditas (`html-validation/`) e Testes Reais de Paridade

Para testar se a heurística de larguras de `preprocess.rs` (linhas `330–362`, pesos por caractere + fator `1.06` para negrito) generalizava além das 4 tabelas do corpus (`01..04`), foram criadas **10 tabelas inéditas (`v01..v10`)** em [`rust-spike/html-validation/`](html-validation/), com goldens gerados no **Chromium `156.0.8078.4` headless** (`generate-dir-golden.mjs`) e medidos contra o **`preprocess.rs` intocado** e a **tolerância já fixada (`TolerancePolicy::b1_html_derived()`, zero reajuste)**:

- **Taxa de aprovação cega:** **0/10 PASS** no Blitz puro (`out-blitz-validation-raw/`) e **0/10 PASS** no Plano B (`out-blitz-validation/`) sob todos os 5 critérios da política fixa (`b1_html_derived()`).

| # | Tabela Inédita (`html-validation/`) | Recurso Exercitado | Blitz Puro (`out_2px` / `ink_err` / `iou`) | Plano B sem reajuste (`warm` / `raw` / `out_1px` / `out_2px` / `ink_err` / `iou`) | Diagnóstico (`.diff.png`) & Causa |
|---|---|---|---|---|---|
| `v01` | `v01_colspan_invoice` | `colspan="3"` + `colspan="4"` | 3.31% / 62.30% / 0.489 | 6.07 ms / 2.78% / 0.30% / **0.03%** / 20.29% / **0.818** | **REPROVA (+0.29 pp `ink_err`)** — estrutura passa (`out_2px=0.03%`), mas coluna `Hrs` deslocou ~3 px |
| `v02` | `v02_rowspan_categories` | `rowspan="2"`/`"3"` + `vertical-align: middle` | 3.88% / 58.20% / 0.561 | 5.85 ms / 1.85% / 0.39% / 0.39% / **15.02%** / **0.860** | **REPROVA (`out_2px=0.39%`)** — regra `[data-r0-tbl] td { display: block }` (especif. `0,1,1`) venceu `[data-r0-cell] { display: flex }` (`0,1,0`), deixando `COLD`/`DRY` no topo |
| `v03` | `v03_colgroup_fixed_pct` | `<colgroup><col>` + `table-layout: fixed` | 6.59% / 175.02% / 0.142 | 7.26 ms / 8.44% / 7.43% / 6.73% / 138.20% / 0.184 | **REPROVA (estrutural)** — `<colgroup>` sem `display: none` entrou como 1º filho do Grid, deslocando todas as células em 1 coluna |
| `v04` | `v04_long_wrapping_text` | Texto longo multi-linha + colunas numéricas | 1.35% / 94.09% / 0.335 | 5.79 ms / 1.41% / 0.21% / **0.08%** / 25.57% / 0.769 | **REPROVA (`ink_err/iou`)** — estimativa sem wrap inflou peso da col. 1 e comprimiu `Qty`/`Price` |
| `v05` | `v05_collapse_zebra_grid` | Grid `1px` + `tbody tr:nth-child(even)` | 4.73% / 68.34% / 0.502 | 5.47 ms / 10.51% / 7.14% / 5.67% / 79.21% / 0.295 | **REPROVA (estrutural)** — `tr_background` de `tbody tr:nth-child(even)` vazou globalmente e apagou `th { background: #000 }` |
| `v06` | `v06_separate_spacing_cards` | `border-collapse: separate` + `border-spacing` + `border-radius` | 0.68% / 22.86% / 0.795 | 4.68 ms / 11.52% / 6.95% / 4.88% / 94.42% / 0.365 | **REPROVA (estrutural)** — CSS Grid `gap` omite o espaçamento externo que CSS Table aplica nas bordas da tabela |
| `v07` | `v07_nutrition_50x30_label` | Rótulo nutricional `50×30` (`th`+`td`, `8–9px`) | 4.79% / 62.16% / 0.448 | 6.30 ms / 1.14% / 0.37% / 0.25% / **10.32%** / **0.902** | **REPROVA (`out_2px=0.25%`)** — proporção heurística deslocou coluna central `30 g` em ~4 px |
| `v08` | `v08_nested_table` | `<table>` aninhada em `<td>` | 2.61% / 32.75% / 0.716 | 3.27 ms / 8.45% / 7.18% / 6.97% / 60.34% / 0.453 | **REPROVA (estrutural)** — tabela interna cai no `table.rs` nativo defeituoso do Blitz |
| `v09` | `v09_tfoot_dashed_empty` | `<tfoot>` antes de `<tbody>` + `tr` `dashed` + vazias | 2.79% / 110.65% / 0.140 | 4.33 ms / 4.69% / 2.20% / 2.15% / 116.38% / 0.232 | **REPROVA (estrutural)** — `display: contents` exibe `<tfoot>` no topo (ordem DOM) em vez do rodapé |
| `v10` | `v10_headerless_kv_ptbr` | Sem `<thead>`, `td` PT-BR + `monospace` | 3.36% / 129.50% / 0.207 | 4.34 ms / 2.26% / 0.26% / 0.19% / 39.26% / 0.667 | **REPROVA (`ink_err/iou/out_2px`)** — coluna 1 alargada deslocou o divisor vertical central em ~3 px |

**Conclusão objetiva sobre overfitting e escopo de tabela:**
- O resultado (**0/10 PASS** em tabelas inéditas contra **3/4 PASS** nas tabelas do corpus) confirma que o pré-processador `table -> grid` de R0-C **sobreajustou as 4 tabelas de treino** e **não deve ser apresentado como suporte geral a `<table>`**.
- **Recursos de tabela explicitamente FORA do perfil suportado no Blitz + Plano B:**
  1. `<colgroup>` / `<col>` (`v03`);
  2. `<tfoot>` posicionado antes de `<tbody>` no DOM (`v09`);
  3. `border-collapse: separate` com `border-spacing` (`v06`);
  4. Seletores dinâmicos/fundo por linha em `<tr>`, como `tr:nth-child(...)` (`v05`);
  5. Tabelas aninhadas `<table>` dentro de `<td>` (`v08`);
  6. `rowspan` com `vertical-align: middle/bottom` (`v02`);
  7. `table-layout: auto` com células longas quebrando linha (`v04`) ou tabelas sem largura explícita sensíveis ao alinhamento de coluna (`v01`, `v07`, `v10`).
- **Novos testes unitários reais de paridade ([`crates/r0-html-blitz/src/lib.rs`](crates/r0-html-blitz/src/lib.rs)):** Extraído o renderizador para biblioteca e adicionados **4 testes de paridade de bitmap** (`cargo test --workspace` — **17/17 testes passando**, 0 falhas):
  - `parity_app_default_templates_pass_b1_policy`: renderiza `d_html_default_50x30` e `d_html_default_fallback` contra os goldens Chromium e exige `TolerancePolicy::b1_html_derived().passes(&m)`;
  - `parity_plan_b_corpus_tables_and_non_tables_pass_without_regression`: valida paridade real em `02`, `04`, `05`, `12`;
  - `parity_unseen_validation_locks_out_of_profile_table_failures`: trava em CI que casos fora do perfil (`v03`, `v05`, `v08`, `v09`) permanecem classificados como falha estrutural (`out_2px > 1.0%`) até correção definitiva;
  - `parity_css_probes_enforce_supported_and_unsupported_profile`: valida o contrato do Perfil CSS Suportado contra Chromium.

---

### 10.3 R3 — Limites da Amostra e Matriz Empírica "Perfil CSS Suportado" (`html-css-probes/`)

#### Limites Explícitos da Amostra Medida
- **Templates reais do app:** No repositório atual, **0/24** *starter templates* usam HTML (`100%` Canvas) e apenas **2 templates HTML `50×30 mm`** (`simple-50x30` e `default`, ambos Flexbox puro em `defaults.ts`) tiveram paridade de bitmap medida contra o Chromium (`double-30x15` e `cable-40x30` usam a mesma base Flexbox em outras dimensões e não foram rasterizados em R0).
- **Corpus e validação:** Os **16 modelos públicos** (`html-corpus/`) são templates externos adaptados para `400×240`; as **10 tabelas** (`html-validation/`) e os **12 probes CSS** (`html-css-probes/`) são casos sintéticos controlados desenhados para isolar recursos individuais sem viés de composição.

#### Testes Empíricos Individuais no Blitz (`html-css-probes/` vs Chromium Headless)

Todos os 12 probes (`400×240`, recorte `384×240`) foram medidos em `out-css-probes/` contra `html-css-probes/golden/` (com requisições externas `https://` abortadas nos dois motores) e inspecionados visualmente em `.diff.png` + código-fonte dos crates:

| Probe CSS | Recurso Testado | Warm (ms) | `out_1px` | `out_2px` | `ink_err` | `ink_iou` | Classificação | Observação Empírica & Código-Fonte |
|---|---|---:|---:|---:|---:|---:|---|---|
| `p01_remote_font_blocked` | `@import` / `@font-face` `https://` bloqueado por `NetProvider` | 4.06 | 0.00% | 0.00% | 8.45% | **0.918** | **Parcial (Seguro)** | `LocalNetProvider` bloqueia `http://`/`https://` sem travar e cai limpo para fonte local (`Arial`) |
| `p02_text_shadow` | `text-shadow` (hard offset `4px 4px 0` + `#444`) | 3.50 | 0.01% | **0.00%** | 9.86% | **0.908** | **Suportado** | `blitz-paint/src/text_decorations.rs:656` (`draw_line_text_shadows`) desenhou as sombras corretamente |
| `p03_css_filter` | `filter: invert(100%)` e `filter: blur(2px)` | 3.44 | 36.86% | 34.57% | 101.56% | **0.066** | **Não suportado** | `anyrender_vello_cpu 0.19` tem feature `filters` desligada por padrão (e ignora `ComponentTransfer`/multi-efeito mesmo ligada) |
| `p04_position_sticky` | `position: sticky; top: 8px` em container `overflow: hidden` | 5.31 | 5.38% | 4.58% | 51.72% | **0.589** | **Não suportado** | `stylo_taffy` mapeia `Sticky -> taffy::Position::Sticky`, aplicando `top: 8px` como deslocamento Y estático mesmo sem scroll |
| `p05_selectors_lvl3` | `:nth-child(odd)`, `:not(.skip)`, `>`, `+`, `~`, `[attr]` | 6.42 | 0.00% | **0.00%** | 2.97% | **0.971** | **Suportado** | `stylo` resolve todos os seletores CSS3 e combinadores com exatidão |
| `p06_pseudo_before_after` | `::before` / `::after` (`content:` texto e caixa `absolute`) | 4.93 | 0.00% | **0.00%** | 4.65% | **0.954** | **Suportado** | Pseudo-elementos inline e posicionados renderizam fielmente |
| `p07_selector_has` | Seletor relacional `:has(.urgent)` | 4.88 | 35.22% | 33.85% | 91.77% | **0.090** | **Não suportado** | Não casa no engine de seletores do `blitz-dom 0.3.0-beta.5` |
| `p08_calc_and_var` | `:root { --x }` + `var()` + `calc(360px - 40px)` / `calc(50% + 40px)` | 2.94 | 0.00% | **0.00%** | 1.85% | **0.982** | **Suportado** | Variáveis CSS e `calc()` misto `% + px` idênticos |
| `p09_box_shadow` | `box-shadow` (offset duro `6px 6px 0` + anel `0 0 0 5px`) | 2.64 | 0.00% | **0.00%** | 0.87% | **0.991** | **Suportado** | `blitz-paint/src/render/box_shadow.rs` (outset/inset) fiel |
| `p10_inline_flex_wrap` | `display: inline-flex; flex-wrap: wrap; gap: 8px` | 4.32 | 0.00% | **0.00%** | 3.58% | **0.965** | **Suportado** | Quebra de chips em múltiplas linhas igual ao Chromium |
| `p11_ellipsis_nowrap` | `white-space: nowrap; overflow: hidden` + `text-overflow: ellipsis` | 3.90 | 0.17% | 0.15% | 9.86% | 0.908 | **Parcial** | `nowrap` + `overflow: hidden` funcionam; **`text-overflow: ellipsis` é ignorado** (corta letras sem `"..."`) |
| `p12_writing_mode_zindex` | `z-index` (`1` vs `10`) + `text-decoration` vs `writing-mode: vertical-rl` | 4.14 | 2.18% | 2.13% | 23.34% | 0.795 | **Misto** | **`z-index`** e **`text-decoration: underline line-through`** funcionam; **`writing-mode: vertical-rl` falha** (renderiza horizontal) |

#### Contrato "Perfil CSS Suportado" (para Validação / Avisos na UI de Produção)

1. **Suportado nativamente (sem aviso):**
   - Layout: `display: block / inline-block / flex / inline-flex / grid`, `flex-wrap`, `gap`, `position: relative / absolute`, `z-index`, `float: left / right` + `clear` (com `blitz-dom/floats`).
   - Seletores e valores: classes/IDs/atributos, `>`, `+`, `~`, `:nth-child()`, `:not()`, `::before`/`::after` (`content:`), `var(--*)`, `calc()`.
   - Estética e tipografia: `border` (solid/dashed), `border-radius`, `box-shadow`, `text-shadow`, `text-decoration`, `linear-gradient`, `transform` 2D (`rotate`), `overflow: hidden`, `white-space: nowrap`, `letter-spacing`, `line-height`, `object-fit: contain`.
   - Mídia e fontes locais: `<img>` PNG/SVG (`data:` ou `file:///`, incluindo `@font-face` TTF e WOFF/WOFF2 decodificado por `wuff`, com `feature = "woff"` ativa por padrão em `blitz-dom`).
2. **Parcial / Com ressalva (exibir aviso discreto):**
   - `text-overflow: ellipsis` (recorta sem reticências `"..."`);
   - Fontes ou imagens via URL externa `http://`/`https://` (bloqueadas pelo `LocalNetProvider` offline; recomenda-se embutir como `data:` ou asset local).
3. **Não suportado / Fora do perfil garantido (exibir aviso explícito de incompatibilidade no editor HTML):**
   - **`<table>` em geral** (especialmente `<colgroup>`, `<tfoot>` antes de `<tbody>`, `rowspan` + `vertical-align`, `border-collapse: separate`, `tr:nth-child`, tabelas aninhadas ou `table-layout: auto` complexo — `0/10` na validação cega; recomenda-se Flexbox ou CSS Grid até `blitz#1370`/Plano C);
   - **`filter:`** (`invert`, `blur`, `grayscale`, `contrast`);
   - **`position: sticky`** (desloca em Y mesmo sem scroll);
   - **`:has(...)`** (seletor relacional não casa);
   - **`writing-mode: vertical-*`** (usar `transform: rotate(90deg)` no lugar).

---

### 10.4 R4 — Auditoria de Licenças do Corpus e Verificação `gh api` de `FONTES.md`

- Todos os **13 repositórios GitHub** referenciados em [`rust-spike/html-corpus/FONTES.md`](html-corpus/FONTES.md) foram verificados via `gh api repos/<owner>/<repo>` e `repos/<owner>/<repo>/license`:
  - **Correção de link quebrado:** O modelo `16` (`owenversteeg/businesscard`) tem branch padrão **`gh-pages`**, e `FONTES.md` apontava para `blob/main/index.html` (corrigido para [`blob/gh-pages/index.html`](https://github.com/owenversteeg/businesscard/blob/gh-pages/index.html)).
  - **Detentores de copyright completos:** Adicionados os nomes legais e anos extraídos dos arquivos `LICENSE` originais (`ReceiptNumber`, `3iDroid`, `Project Contributors`, `Aaron Goldstein`, `King Robert Kehinde`, `Owen Versteeg`, `Andrew Betts`).
  - **Conformidade MIT / Apache-2.0:** Os textos integrais das 13 licenças foram salvos em [`rust-spike/html-corpus/LICENSES/`](html-corpus/LICENSES/), e cada um dos **16 arquivos HTML** em `html-corpus/` recebeu o comentário de cabeçalho `<!-- Source: ... | Copyright ... | License: ... | Modified: ... -->` (atendendo inclusive a cláusula de modificação da Apache-2.0 §4 no modelo `13`). Re-execução de `r0-html-blitz --preprocess` após a inserção dos cabeçalhos confirmou **0 px de alteração** nas métricas e bitmaps dos 16 modelos em [`out-blitz-planb/`](out-blitz-planb/).

---

### 10.5 Reavaliação Final do Gate HTML após R0-D

- **No Perfil CSS Suportado (sem `<table>` arbitrária, `filter`, `sticky`, `:has()`, `writing-mode`):** **`PASSA COM RESSALVAS`** — **12/12 (100%)** dos modelos não-tabulares do corpus público, **2/2 (100%)** dos templates HTML reais do app e **7/12** probes isolados de CSS (os demais 5 mapeados e bloqueados/sinalizados pelo contrato do perfil), com **3–9 ms** em Rust puro e zero WebView.
- **Para `<table>` HTML arbitrária colada pelo usuário:** **`FALHA` no estado atual** (**0/10 PASS** na validação cega sob a política fixa, apesar de **15/16 PASS** no corpus de desenvolvimento). Caso `<table>` arbitrária passe a ser requisito de produto nas fases seguintes, deve-se executar o **Plano C** (§9.4) ou adotar o PR upstream `DioxusLabs/blitz#1370` + `taffy#1380`; enquanto isso, o editor HTML da produção deve instruir/alertar o usuário a preferir Flexbox/CSS Grid dentro do **Perfil CSS Suportado**.

