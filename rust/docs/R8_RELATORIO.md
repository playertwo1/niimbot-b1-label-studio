# Relatório da Fase R8 — Crate `label-html` (NIIMBOT B1 Label Studio)

- **Branch:** `rust/r8-label-html` (base: `rust/r2-label-core` @ `e3a22fc`)
- **Workspace Cargo:** `rust/` (`crates/label-core`, `crates/label-html`)
- **Dependência de `rust-spike/` no build de produção:** **zero** (`Cargo.toml` sem dependências de spike; `tests/parity.rs` lê apenas fixtures/goldens estáticos em `rust-spike/` para testes de regressão).
- **Execução:** 100% offline (`--offline`), `#![forbid(unsafe_code)]`, zero `.unwrap()`/`.expect()`/`panic!` em `src/`, sem rede, sem WebView e sem execução de JavaScript.

---

## 1. Arquitetura e API Pública Documentada

A crate `label-html` implementa a trait [`label_core::HtmlRenderer`](../crates/label-core/src/render.rs) usando **Blitz 0.3 (`0.3.0-beta.5`)** com feature **`floats`** ativa (`blitz-html`, `blitz-dom` + `floats`, `blitz-paint`, `blitz-traits`) e **`anyrender_vello_cpu 0.19`**, convertendo a saída RGBA pré-multiplicada `400×240` (composta sobre branco opaco) para bitmap 1-bit e recortando para a janela `384×240` do contrato G0 via `label_core::geometry::{rgba_to_1bit_bitmap, prepare_bitmap_for_b1}`:

| Módulo | Responsabilidade | Principais símbolos públicos |
| --- | --- | --- |
| `lib` | `#![forbid(unsafe_code)]`, docs do Perfil CSS Suportado e reexports | Reexports de todos os tipos e constantes públicos |
| `renderer` | Substituição `{{var}}` compatível com TS, pré-aquecimento de fontes, pipeline Blitz offscreen com deadline/timeout, composição branca e implementação `HtmlRenderer` | `BlitzHtmlRenderer`, `HtmlRenderOptions`, `HtmlRenderReport`, `escape_html`, `substitute_html_variables` |
| `profile` | Documentação programática do Perfil CSS e scanner não-bloqueante AST/CSS para avisos na UI | `validate_html_profile`, `HtmlValidationReport`, `HtmlProfileWarning`, `HtmlWarningCode`, `HtmlWarningSeverity`, `SUPPORTED_CSS_FEATURES`, `PARTIAL_CSS_FEATURES`, `UNSUPPORTED_CSS_FEATURES` |
| `net` | `NetProvider` estritamente offline com bloqueio total de rede (`http`/`https`/`ws`/`ftp`), política de `file://` e validação de orçamento pré-decode em `data:` | `StrictOfflineNetProvider`, `AssetAccessPolicy` (`StrictOffline` padrão, `SandboxedDir`), `path_to_file_url` |
| `limits` | Limites anti-DoS pré-parse e durante travessia DOM/CSS (HTML, nós, profundidade DOM, regras/chaves/parênteses CSS, SVG, pixels acumulados, timeout) | `HtmlLimits`, `validate_html_and_css_bounds`, `DEFAULT_RENDER_TIMEOUT`, `MAX_HTML_BYTES`, `MAX_HTML_NODES`, `MAX_CSS_PAREN_DEPTH`, ... |
| `preprocess` | Pré-processador experimental legado `<table> -> CSS Grid` (**desligado por padrão**; marcado como não confiável) | `experimental_preprocess_tables_to_grid` |

### 1.1 Contrato de Substituição de Variáveis e Fontes
- **Variáveis `{{var}}`:** [`substitute_html_variables`](../crates/label-html/src/renderer.rs) escapa `&`, `<`, `>`, `"`, `'` via `escape_html` (idêntico a `frontend/src/lib/html-renderer.ts` e `canvas-utils.ts`) antes de delegar a `label_core::apply_variables`, preservando placeholders desconhecidos intactos.
- **Fontes:** `BlitzHtmlRenderer::new()` pré-aquece `parley::FontContext` uma única vez com todas as **25 famílias Google Fonts embutidas (49 TTFs)** de `label_core::FontStore::embedded_only()` mais fontes de sistema (`Arial`, `Courier New`, `Consolas`, etc.). `BlitzHtmlRenderer::embedded_only()` desabilita fontes do SO e configura fallbacks genéricos determinísticos (`SansSerif -> Inter`, `Monospace -> Courier Prime`, `Serif -> Lora`, `Cursive -> Caveat`). `@font-face` com `data:font/ttf|woff|woff2;base64,...` (e `SandboxedDir` quando habilitado explicitamente) funciona offline.

---

## 2. Perfil CSS Suportado e Validação Prévia Não-Bloqueante

### 2.1 Matriz do Perfil CSS Documentado (`profile.rs`)

| Categoria | Recursos | Comportamento / Aviso |
| --- | --- | --- |
| **Suportado nativamente** | `display: block / inline / inline-block / flex / inline-flex / grid`, `flex-wrap`, `gap`, `align-items`, `justify-content`, `position: relative / absolute`, `z-index`, `float: left / right` + `clear` (`blitz-dom/floats`), seletores CSS3 (`>`, `+`, `~`, `[attr]`, `:nth-child()`, `:not()`), `::before`/`::after`, `var(--*)`, `calc()`, `border` (`solid`/`dashed`/`dotted`), `border-radius`, `box-shadow`, `text-shadow`, `text-decoration`, `linear-gradient`, `transform: rotate(...)`, `overflow: hidden`, `white-space: nowrap`, `object-fit`, `<svg>` inline, `<img>` PNG/SVG `data:`, 25 fontes embutidas + `Arial`/`Courier` + `@font-face` local/base64 | Renderiza normalmente, `is_within_supported_profile() == true`, 0 avisos |
| **Parcial** | `text-overflow: ellipsis` | Renderiza e recorta texto na caixa sem desenhar `"..."` — emite `HtmlWarningCode::TextOverflowEllipsis` (`Info`) |
| **Fora do perfil / Bloqueado** | `<table>`, `filter:`, `position: sticky`, `:has(...)`, `writing-mode: vertical-*`, fontes remotas (`@font-face`/`@import`/`<link>`), recursos externos (`http://`/`https://`/`file://` fora do sandbox), `<script>` / `on*` / `javascript:`, `<iframe>`/`<object>`/`<embed>` | **Não bloqueia a renderização:** emite avisos estruturados (`Warning` ou `SecurityBlocked`) em `HtmlValidationReport`; `<script>` **nunca executa** e URLs externas são negadas pelo `StrictOfflineNetProvider` |

### 2.2 Política sobre `table -> grid` (`experimental_table_grid_preprocess`)
- O pré-processador `experimental_preprocess_tables_to_grid` está incluído **exclusivamente como opção `experimental_table_grid_preprocess: bool` desligada por padrão (`false`)** em `HtmlRenderOptions`.
- Conforme confirmado pela suíte de regressão (§4.3), tabelas arbitrárias inéditas tiveram **0/10 PASS** com o pré-processador ativado, provando sobreajuste às tabelas do corpus de treino. Em produção, `validate_html_profile` emite `HtmlWarningCode::TableElement` orientando o uso de Flexbox ou CSS Grid.

---

## 3. Segurança, Anti-DoS e Integridade de Memória

| Proteção / Limite | Valor / Mecanismo | Ponto de Validação |
| --- | --- | --- |
| Memória insegura / Panics | `#![forbid(unsafe_code)]`, **0 `.unwrap()` / `.expect()` / `panic!` em `src/`** | Auditoria estática + `cargo clippy -- -D warnings` |
| HTML bruto & pós-`{{var}}` | `MAX_HTML_BYTES = 8 MiB` (`label_core::limits::MAX_CANVAS_JSON_BYTES`) | `BlitzHtmlRenderer::render_html_with_options` e `validate_html_and_css_bounds` |
| Nós & profundidade DOM | `MAX_HTML_NODES = 4096` (pré-scan linear em `4×` tags + travessia iterativa sem recursão), `MAX_HTML_DEPTH = 128` | `validate_html_and_css_bounds` |
| Complexidade CSS | `MAX_CSS_BYTES = 2 MiB`, `MAX_CSS_RULES = 4096`, `MAX_CSS_BRACE_DEPTH = 32`, `MAX_CSS_PAREN_DEPTH = 48` (rejeita `calc()` / `@media` recursivo) | `validate_css_complexity` (`<style>` e `style=""`) |
| SVG inline e `data:image/svg+xml` | `MAX_INLINE_SVG_BYTES = 2 MiB` + validação dimensional finita `label_core::limits::validate_svg_bytes` | `validate_html_and_css_bounds` e `StrictOfflineNetProvider` |
| Imagens raster (`<img>` e CSS `url()`) | `MAX_DATA_URI_BYTES = 24 MiB`, `MAX_ENCODED_IMAGE_BYTES = 16 MiB`, `MAX_IMAGE_DIM = 4096×4096`, `MAX_IMAGE_PIXELS = 16_777_216 px`, `MAX_DOCUMENT_IMAGE_PIXELS = 67_108_864 px` via `inspect_raster_dimensions_before_decode` **antes** da alocação de pixels | `validate_html_and_css_bounds` + `StrictOfflineNetProvider` |
| Fontes embutidas (`data:font/*`) | `MAX_FONT_DATA_BYTES = 16 MiB` | `StrictOfflineNetProvider` |
| Rede & Sistema de Arquivos | `AssetAccessPolicy::StrictOffline` (padrão) nega 100% de `http(s)://`, `ws://`, `ftp://` e `file://`; `SandboxedDir` exige `canonicalize()` dentro de `root` | `StrictOfflineNetProvider::fetch` |
| JavaScript | Nenhum engine JS embutido; `<script>` nunca executa | Blitz 0.3 sem JS + teste de regressão |
| Timeout de renderização | `DEFAULT_RENDER_TIMEOUT = 5 s` via worker channel `recv_timeout` + checagens de deadline | `BlitzHtmlRenderer::render_html_with_options` |

Todos os vetores negativos em `tests/unit_tests.rs` (`negative_dos_tests_reject_giant_html_recursive_css_and_huge_images_without_panic`) — HTML gigante, bomba de nós DOM, DOM profundo, `calc()` recursivo, `{}` aninhado, SVG gigante, PNG IHDR forjado `50_000×50_000` em `<img src="data:...">` e em `background-image: url(...)`, timeout de `1 ns` e HTML malformado — foram rejeitados com `Err(LabelError::LimitExceeded(_))` sem travar nem entrar em panic.

---

## 4. Paridade com Goldens Chromium (`TolerancePolicy::b1_html_derived()`)

Política estrita (sem afrouxamento): `raw_diff <= 5.00%`, `ink_err <= 20.00%`, `out_1px <= 1.00%`, `out_2px <= 0.10%`, `ink_iou >= 0.80`.

### 4.1 Templates HTML Reais do App (`2/2 PASS`)

| Template (`rust-spike/golden/inputs/`) | `raw_diff` | `ink_err` | `out1` | `out2` | `ink_iou` | Avisos | Status |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| `d_html_default_50x30` | `0.17%` | `7.15%` | `0.01%` | `0.00%` | `0.931` | `0` | **PASS** |
| `d_html_default_fallback` | `0.27%` | `11.09%` | `0.00%` | `0.00%` | `0.895` | `0` | **PASS** |

### 4.2 Corpus Público (`rust-spike/html-corpus/`, 16 Modelos)

- **Modo padrão nativo (`experimental_table_grid_preprocess: false`):** **12/12 não-tabulares PASS** (`05..16`), `0/4` tabulares (`01..04`) passam e todos os 4 emitem `HtmlWarningCode::TableElement`.
- **Modo experimental opt-in (`experimental_table_grid_preprocess: true`):** **15/16 PASS** (apenas `03_medical_copay_receipt` reprova em `ink_err = 20.19% > 20.00%`, reproduzindo o R0-C).

| Modelo | Tipo | Nativo (`experimental=false`) | Opt-in (`experimental=true`) `raw` / `ink_err` / `out1` / `out2` / `iou` | Status Nativo / Opt-in |
| --- | --- | --- | --- | --- |
| `01_thermal_receipt` | `<table>` | FAIL + aviso `TableElement` | `1.15% / 19.11% / 0.11% / 0.01% / 0.815` | FAIL / **PASS (margem)** |
| `02_rent_grid_receipt` | `<table>` | FAIL + aviso `TableElement` | `1.04% / 11.64% / 0.05% / 0.01% / 0.890` | FAIL / **PASS** |
| `03_medical_copay_receipt` | `<table>` | FAIL + aviso `TableElement` | `1.88% / 20.19% / 0.28% / 0.08% / 0.816` | FAIL / **FAIL (`ink_err > 20%`)** |
| `04_taxi_receipt` | `<table>` | FAIL + aviso `TableElement` | `0.94% / 15.51% / 0.09% / 0.01% / 0.850` | FAIL / **PASS** |
| `05_recibo_es` | Flex | `0.92% / 9.23% / 0.05% / 0.01% / 0.911` | Idêntico | **PASS** / **PASS** |
| `06_cash_receipt_simple` | Flex | `0.83% / 11.43% / 0.05% / 0.01% / 0.891` | Idêntico | **PASS** / **PASS** |
| `07_bill_vertical_png` | `float` + PNG | `0.65% / 9.03% / 0.00% / 0.00% / 0.913` | Idêntico | **PASS** / **PASS** |
| `08_lot_label_abs_svg` | Abs + SVG | `0.82% / 8.34% / 0.00% / 0.00% / 0.920` | Idêntico | **PASS** / **PASS** |
| `09_mcm_qr_png_label` | Flex + PNG/SVG | `0.61% / 4.05% / 0.00% / 0.00% / 0.960` | Idêntico | **PASS** / **PASS** |
| `10_id_card_badge` | Radius + SVG | `1.09% / 6.90% / 0.00% / 0.00% / 0.933` | Idêntico | **PASS** / **PASS** |
| `11_product_card_rotate` | Rotate + PNG | `0.33% / 3.85% / 0.00% / 0.00% / 0.962` | Idêntico | **PASS** / **PASS** |
| `12_product_detail_radius` | Radius + PNG | `0.73% / 1.27% / 0.00% / 0.00% / 0.987` | Idêntico | **PASS** / **PASS** |
| `13_pricing_grid_cards` | Grid + PNG | `0.85% / 2.84% / 0.03% / 0.01% / 0.972` | Idêntico | **PASS** / **PASS** |
| `14_coupon_stitches` | `@font-face` b64 | `3.51% / 4.88% / 0.91% / 0.00% / 0.953` | Idêntico | **PASS** / **PASS** |
| `15_fancy_coupon_gradient` | Gradient + `@font-face` | `1.32% / 1.82% / 0.00% / 0.00% / 0.982` | Idêntico | **PASS** / **PASS** |
| `16_business_card_fontface` | `float` + `file://` font | `1.30% / 15.64% / 0.09% / 0.02% / 0.853` | Idêntico | **PASS** / **PASS** |

### 4.3 Validação Cega em Tabelas Inéditas (`rust-spike/html-validation/`, 10 Modelos)

- **Nativo (`experimental=false`):** **0/10 PASS** (10/10 emitem `HtmlWarningCode::TableElement`).
- **Opt-in (`experimental=true`):** **0/10 PASS** (confirmando que o pré-processador `table->grid` é não confiável em tabelas arbitrárias e deve permanecer desligado por padrão):
  - `v01_colspan_invoice`: `raw=2.78%, ink_err=20.26%, out1=0.30%, out2=0.03%, iou=0.818` (**FAIL**)
  - `v02_rowspan_categories`: `raw=1.85%, ink_err=14.96%, out1=0.39%, out2=0.39%, iou=0.861` (**FAIL**)
  - `v03_colgroup_fixed_pct`: `raw=8.43%, ink_err=138.10%, out1=7.43%, out2=6.73%, iou=0.184` (**FAIL**)
  - `v04_long_wrapping_text`: `raw=1.41%, ink_err=25.57%, out1=0.21%, out2=0.08%, iou=0.769` (**FAIL**)
  - `v05_collapse_zebra_grid`: `raw=10.52%, ink_err=79.28%, out1=7.14%, out2=5.67%, iou=0.295` (**FAIL**)
  - `v06_separate_spacing_cards`: `raw=11.51%, ink_err=94.37%, out1=6.95%, out2=4.88%, iou=0.365` (**FAIL**)
  - `v07_nutrition_50x30_label`: `raw=1.13%, ink_err=10.23%, out1=0.36%, out2=0.25%, iou=0.903` (**FAIL**)
  - `v08_nested_table`: `raw=8.44%, ink_err=60.29%, out1=7.18%, out2=6.97%, iou=0.453` (**FAIL**)
  - `v09_tfoot_dashed_empty`: `raw=4.69%, ink_err=116.36%, out1=2.20%, out2=2.15%, iou=0.232` (**FAIL**)
  - `v10_headerless_kv_ptbr`: `raw=2.25%, ink_err=39.18%, out1=0.26%, out2=0.19%, iou=0.667` (**FAIL**)

### 4.4 Probes CSS (`rust-spike/html-css-probes/`, 12 Probes)

| Probe | Resultado vs Chromium (`raw` / `ink_err` / `out1` / `out2` / `iou`) | Aviso / Bloqueio | Status |
| --- | --- | --- | --- |
| `p01_remote_font_blocked` | `0.43% / 8.51% / 0.00% / 0.00% / 0.918` | `RemoteFontUrl` + URL bloqueada | **PASS** (fallback seguro) |
| `p02_text_shadow` | `0.50% / 9.84% / 0.01% / 0.00% / 0.908` | — | **PASS** |
| `p05_selectors_lvl3` | `0.44% / 2.94% / 0.00% / 0.00% / 0.971` | — | **PASS** |
| `p06_pseudo_before_after` | `0.23% / 4.67% / 0.00% / 0.00% / 0.954` | — | **PASS** |
| `p08_calc_and_var` | `0.21% / 1.81% / 0.00% / 0.00% / 0.982` | — | **PASS** |
| `p09_box_shadow` | `0.23% / 0.87% / 0.00% / 0.00% / 0.991` | — | **PASS** |
| `p10_inline_flex_wrap` | `0.27% / 3.14% / 0.00% / 0.00% / 0.969` | — | **PASS** |
| `p03_css_filter` | `39.99% / 101.56% / 36.86% / 34.57% / 0.066` | `CssFilter` | **FAIL (avisado)** |
| `p04_position_sticky` | `7.75% / 51.70% / 5.38% / 4.58% / 0.589` | `PositionSticky` | **FAIL (avisado)** |
| `p07_selector_has` | `36.75% / 91.77% / 35.22% / 33.86% / 0.090` | `SelectorHas` | **FAIL (avisado)** |
| `p12_writing_mode_zindex` | `2.88% / 23.33% / 2.18% / 2.13% / 0.795` | `WritingMode` | **FAIL (avisado)** |
| `p11_ellipsis_nowrap` | `0.44% / 9.86% / 0.17% / 0.15% / 0.908` | `TextOverflowEllipsis` (`Info`) | **Parcial (avisado)** |

---

## 5. Licenças, Dependências e Tamanho de Binário

### 5.1 Auditoria de Licenças (`cargo tree -p label-html -e normal --offline`)

- **Dependências diretas de produção de `label-html` (`MIT`):**
  - `blitz-dom`, `blitz-html`, `blitz-paint`, `blitz-traits` (`0.3.0-beta.5`): `MIT OR Apache-2.0`
  - `anyrender` (`0.15.1`), `anyrender_vello_cpu` (`0.19.0`), `parley` (`0.13.0`), `data-url` (`0.3.2`), `url` (`2.5.9`), `serde` (`1.0.229`): `MIT OR Apache-2.0`
  - `scraper` (`0.29.0`): `ISC` (transitiva `ego-tree 0.11.1`: `ISC`)
  - `label-core` (`0.1.0`): `MIT`
- **Dependências transitivas com copyleft fraco / recíprocas / duais:**
  - **Motor CSS `stylo` / Servo (via `blitz-dom`):** `stylo v0.24.0`, `stylo_atoms v0.24.0`, `stylo_derive v0.24.0`, `stylo_dom v0.24.0`, `stylo_static_prefs v0.24.0`, `stylo_traits v0.24.0`, `selectors v0.41.0 / v0.43.0`, `cssparser v0.38.0`, `cssparser-macros v0.7.1`, `app_units v0.7.8`, `dtoa-short v0.3.5`, `to_shmem v0.8.0`, `to_shmem_derive v0.3.0`, `uluru v3.1.0` — **`MPL-2.0`** (copyleft fraco por arquivo).
  - `stylo_taffy v0.3.0-beta.5`: **`MIT OR Apache-2.0 OR MPL-2.0`** (trilicenciado; compatível sob `MIT`/`Apache-2.0`).
  - `self_cell v1.3.0`: `Apache-2.0 OR GPL-2.0-only` (disjunção `OR`: consumida sob **`Apache-2.0`**).
  - Demais transitivas: `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `Zlib`, `0BSD`, `Unlicense`, `Unicode-3.0`.
- **Unificação de versão SVG:** `label-core` e `blitz-dom` (`anyrender_svg 0.16.0`) compartilham **`usvg v0.50.0` + `resvg v0.50.0`** sem duplicidade.
- **Fontes:** 25 famílias Google Fonts embutidas via `label-core` (24 `OFL-1.1`, 1 `Apache-2.0`).

### 5.2 Pegada em Release (`x86_64-pc-windows-msvc`, `cargo build --release --offline`)

| Artefato | Tamanho (bytes) | Tamanho (MiB) | Observação |
| --- | ---: | ---: | --- |
| `liblabel_html.rlib` | `3,139,604` | `2.99 MiB` | Objeto compilado da crate `label-html` |
| `unit_tests` (`label-core` base) | `16,381,952` | `15.62 MiB` | Inclui 6,62 MB de fontes TTF embutidas + `cosmic-text` + `resvg` |
| `unit_tests` (`label-html` + `label-core`) | `28,826,112` | `27.49 MiB` | Binário de teste linkado não-strippado (`parity`: `28,961,792` B = `27.62 MiB`) |
| **Delta líquido `label-html` sobre `label-core`** | **`+12,444,160`** | **`+11.87 MiB`** | Custo de `blitz-*` + `stylo` + `parley` + `anyrender_vello_cpu` (não-strippado) |

Tempo de execução da suíte completa de paridade em `--release` (`tests/parity.rs`, 4 testes cobrindo ~44 renderizações HTML completas): **`0.31 s`**.

---

## 6. Validações Executadas e `NOT_RUN`

### Executado e aprovado (0 warnings)
- `cargo test --manifest-path rust/Cargo.toml --offline` — **27/27 testes PASS** (`16/16` `label-core`, `11/11` `label-html`: 7 unit/segurança/anti-DoS + 4 paridade).
- `cargo test --manifest-path rust/Cargo.toml --release -p label-html --offline -- --nocapture` — **11/11 PASS** (`0.31 s` paridade + `0.05 s` unitários).
- `cargo clippy --manifest-path rust/Cargo.toml --all-targets --offline -- -D warnings` — **PASS (0 warnings)**.
- `cargo doc --manifest-path rust/Cargo.toml --no-deps --offline` — **PASS (0 warnings)**.
- Auditoria estática em `rust/crates/label-html/src/` e `Cargo.toml`: **0 ocorrências** de `.unwrap()`, `.expect(`, `panic!(` ou `rust-spike`; única menção a `unsafe` é `#![forbid(unsafe_code)]`.

### `NOT_RUN` (fora de escopo da Fase R8)
- Integração com a UI nativa `egui` (`eframe`), backend HTTP/desktop ou impressão física na NIIMBOT B1.
