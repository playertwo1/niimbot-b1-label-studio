# Relatório da Fase R2 — Crate `label-core` (NIIMBOT B1 Label Studio)

- **Branch:** `rust/r2-label-core` (base: `spike/rust-r0` / `a48ddbb`)
- **Workspace Cargo:** `rust/` (`crates/label-core`)
- **Origem dos requisitos e referência MIT:** `albznw/niimbot-label-designer` (MIT) e especificação/oráculo TS local.
- **Execução:** 100% offline (`--offline`), zero dependência de `rust-spike/` no build, sem rede, sem I/O de impressora ou UI, apenas fixtures sintéticas.

---

## 1. Arquitetura e API Pública Documentada

A crate `label-core` consolida a lógica de domínio e renderização 1-bit do editor em módulos coesos (`#![forbid(unsafe_code)]`, zero `.unwrap()`/`.expect()`/`panic!` em `src/`):

| Módulo | Responsabilidade | Principais símbolos públicos |
| --- | --- | --- |
| `error` | Erros tipados (`thiserror`) | `LabelError` (`LimitExceeded`, `MissingFont`, `InvalidBackup`, `InvalidSvg`, ...), `Result` |
| `limits` | Limites anti-DoS e validação pré-decode | `MAX_BACKUP_JSON_BYTES`, `MAX_CANVAS_NODES`, `MAX_FONT_SIZE`, `MAX_RASTER_DIM`, `validate_canvas_nodes`, `inspect_raster_dimensions_before_decode`, `validate_image_source_bounds` |
| `fonts` | Catálogo embarcado (25 Google Fonts / 49 TTFs), fontes de sistema Windows isoladas e política de fallback | `FontStore`, `MissingFontBehavior`, `FontSourceKind`, `FontResolutionReport`, `EMBEDDED_CURATED_FONTS`, `SYSTEM_PROPRIETARY_FAMILIES` |
| `model::types` | Schema completo de modelos, variáveis, ícones, versões, rascunhos, histórico, materiais e `CanvasNode` | `Template`, `Variable`, `CanvasNode`, `PersonalIcon`, `MaterialConfig`, `parse_canvas_json` |
| `model::backup` | Backup JSON v1 (`"niimbot-b1-backup"`) e sanitização SVG | `parse_backup`, `serialize_backup`, `serialize_backup_pretty`, `validate_backup_package`, `sanitize_svg_icon` |
| `model::restore` | Análise de conflitos, geração de snapshot de recuperação, deduplicação `(Cópia N)`, demote E15 e bounds de material | `validate_backup_for_restore`, `analyze_restore_conflicts`, `prepare_restore_payload`, `validate_material_config` |
| `geometry` | Contrato G0 `384×240` (`8 px/mm`), perfis, rotação, divisão `double-30x15` e binarização/dither por região | `LABEL_PROFILES`, `get_profile_by_id`, `get_canvas_dims`, `get_effective_print_direction`, `prepare_bitmap_for_b1`, `select_bitmap_half_for_b1`, `canvas_rgba_to_1bit_bitmap`, `rgba_to_1bit_bitmap`, `Bitmap1Bit` |
| `calibration` | Padrão de calibração NIIMBOT B1 `400×240` / `384×240` com régua mm, cruz central e amostras | `render_b1_calibration_full`, `render_b1_calibration_384` |
| `preflight` | Alertas pré-impressão (`< 16 px`, corte fora de 384 dots, heurística 1-dot, calibração 50×30) | `get_print_preflight_warnings`, `PrintPreflightOptions` |
| `text_fit` | Solver de ajuste de texto (`>= 16 px`, teto `512 px`, orçamento de iterações/tempo, offsets UTF-16, `CosmicTextMeasurer`) | `suggest_text_fit`, `layout_text_at_size`, `format_text_fit_preview`, `CosmicTextMeasurer`, `TextMeasure` |
| `barcode` | Code 128 Auto (conjuntos A/B/C + checksum módulo 103 compatível com `JsBarcode`) | `encode_code128_auto`, `render_code128_rgba`, `render_code128_svg` |
| `qr` | QR Code ECC `L/M/Q/H` sem padding artificial (`margin = 1`) | `QrEcLevel`, `generate_qr_modules`, `render_qr_rgba` |
| `icon_b1` | Processamento B1 de ícones (crop normalizado, box-filter, limiar, engrossamento `0/1/2` e diagnóstico BFS de cavidades) | `icon_to_b1_bitmap`, `process_icon_for_b1` |
| `render` | Renderizador Canvas -> RGBA -> 1-bit + diagnósticos de fontes (`RenderReport`) + extensão `HtmlRenderer` para R8 | `render_label`, `CanvasRenderer`, `RenderOptions`, `RenderReport`, `apply_variables`, `HtmlRenderer`, `UnimplementedHtmlRenderer` |
| `parity` | Métricas estruturais (`diff`, `ink_err`, `out_1px`, `out_2px`, `ink_iou`) e políticas de tolerância | `compare_bitmaps`, `save_diff_png`, `ParityMetrics`, `TolerancePolicy` |

---

## 2. Segurança, Limites Anti-DoS e Ausência de `unsafe`/Panics (F1)

Todos os limites abaixo são validados **tanto no parse** (`parse_backup`, `validate_backup_package`, `parse_canvas_json`) **quanto no render/medição** (`CanvasRenderer`, `CosmicTextMeasurer`, `suggest_text_fit`, `layout_text_at_size`, `Bitmap1Bit::load_png`, `qr`, `barcode`, `icon_b1`), retornando `Err(LabelError::LimitExceeded(_))` ou `Err(LabelError::InvalidSvg(_))` rapidamente:

| Recurso | Limite | Validação |
| --- | --- | --- |
| Backup JSON | `MAX_BACKUP_JSON_BYTES = 32 MiB` | `parse_backup` |
| `canvas_json` | `MAX_CANVAS_JSON_BYTES = 8 MiB` | `parse_canvas_json` |
| Nós no canvas | `MAX_CANVAS_NODES = 512` | `parse_canvas_json` (pré e pós-deserialização) e `render_canvas_rgba_inner` |
| Canvas / scratch rotacionado | `MAX_CANVAS_DIM = 4096`, `MAX_CANVAS_PIXELS = 16_777_216` | `validate_canvas_dims` (inclui scratch de texto rotacionado, sem `.unwrap()`) |
| Dimensões / coords de nó | `MAX_NODE_DIM = 4096.0`, `MAX_COORD_ABS = 16_384.0`, `strokeWidth <= 512.0` | `validate_canvas_node` |
| `fontSize` (nó & `text_fit`) | `[MIN_FONT_SIZE = 1.0, MAX_FONT_SIZE = 512.0]` (finito) | `validate_canvas_node`, `draw_text_node`, `suggest_text_fit`, `layout_text_at_size`, `CosmicTextMeasurer` |
| Orçamento de layout `text_fit` | `MAX_TEXT_FIT_BYTES = 16 KiB`, `MAX_TEXT_FIT_MEASURE_CALLS = 50_000`, `MAX_TEXT_FIT_DURATION = 500 ms` | `LayoutBudget` + limites de região `4096×4096` |
| Polilinha (`line.points`) | `MAX_POLYLINE_POINTS = 4096` escalares finitos em `[-16384, 16384]` | `validate_canvas_node` |
| Texto de nó | `MAX_TEXT_BYTES = 64 KiB` | `validate_canvas_node` e `draw_text_node` (após expansão `{{var}}`) |
| Imagem raster (pré-decode) | `MAX_RASTER_DIM = 4096×4096`, `MAX_IMAGE_ENCODED_BYTES = 16 MiB`, `MAX_IMAGE_DATA_URI_BYTES = 24 MiB` | `inspect_raster_dimensions_before_decode` lê cabeçalho PNG/JPEG **antes** de alocar pixels |
| SVG embutido / data URI | `MAX_SVG_SIZE_BYTES = 2 MiB` + dimensões finitas `> 0` | `validate_svg_bytes`, `decode_image_source`, `draw_src_image` |
| Conteúdo QR / Barcode | `MAX_QR_CONTENT_BYTES = 4096`, `MAX_BARCODE_CONTENT_BYTES = 256` | `validate_canvas_node`, `qr.rs`, `barcode.rs` |
| Memória / JSON malformado | `#![forbid(unsafe_code)]`, **0 `.unwrap()` / `.expect()` / `panic!` em `src/`** | Validado por inspeção + teste `f1_security_limits_reject_dos_at_parse_and_render_without_panics` |

---

## 3. Política de Fontes: Sistema Windows vs Fontes Curadas Embutidas (F2)

### 3.1 Decisão de Arquitetura (Alvo Windows + Independência para Fontes Curadas)

O alvo de produção é **Windows**, onde o app TypeScript original usa `Arial` e `Courier New` (e fallback DirectWrite para `Cambria` / `Segoe UI Symbol` em símbolos técnicos como `⎓`, `⊝`, `⊕`, `⚠`). Em `label-core`:

1. **Fontes proprietárias de sistema (`SYSTEM_PROPRIETARY_FAMILIES`):** `Arial`, `Courier New`, `Consolas`, `Segoe UI`, `Segoe UI Symbol`, `Tahoma`, `Times New Roman` e `Cambria` **não são redistribuídas**; no Windows são carregadas diretamente de `C:\Windows\Fonts`.
2. **Fontes curadas do projeto embutidas (`EMBEDDED_CURATED_FONTS`):** todas as **25 famílias Google Fonts redistribuíveis** do catálogo do editor (`frontend/src/data/font-families.ts` + `Courier Prime` de `frontend/index.html`, totalizando **49 TTFs estáticos / 6,62 MB**) são embutidas via `include_bytes!` em `crates/label-core/assets/fonts/` com os **25 arquivos de licença completos** em `assets/fonts/licenses/` e índice `assets/fonts/manifest.json`.
3. **Isolamento de backends (`FontStore`):** `FontStore` mantém os backends `system` e `embedded` **separados**. Assim:
   - Renderizar qualquer uma das 25 fontes curadas usa exclusivamente o backend `embedded` (`FontSourceKind::EmbeddedCurated`), **100% independente da máquina**.
   - Renderizar modelos que pedem `Arial` / `Courier New` usa o backend `system` (`FontSourceKind::System`), preservando exatamente o fallback de símbolos do Windows sem ser interceptado por glifos de fontes Google embutidas.
4. **Falta de fonte explícita na API (`MissingFontBehavior`):**
   - `MissingFontBehavior::DeterministicFallback` (padrão): aplica mapeamento determinístico (`Arial -> Inter`, `Courier New / Consolas -> Courier Prime`, `Times New Roman -> Lora`, cursivas -> `Caveat`) e registra `warning` + `FontResolutionReport` em `RenderReport`.
   - `MissingFontBehavior::Error`: falha imediatamente com `Err(LabelError::MissingFont(_))`.

### 3.2 Inventário das 25 Fontes Curadas Embutidas e Licenças

| # | Família | Pesos/Estilos | Licença | Arquivo de Licença (`assets/fonts/`) |
| --- | --- | --- | --- | --- |
| 1 | `Anton` | `400` | `OFL-1.1` | `licenses/anton-OFL.txt` |
| 2 | `Barlow Condensed` | `400, 700` | `OFL-1.1` | `licenses/barlowcondensed-OFL.txt` |
| 3 | `Bebas Neue` | `400` | `OFL-1.1` | `licenses/bebasneue-OFL.txt` |
| 4 | `Bodoni Moda` | `400, 700, 700Italic` | `OFL-1.1` | `licenses/bodonimoda-OFL.txt` |
| 5 | `Caveat` | `400, 700` | `OFL-1.1` | `licenses/caveat-OFL.txt` |
| 6 | `Cinzel` | `400, 700` | `OFL-1.1` | `licenses/cinzel-OFL.txt` |
| 7 | `Comfortaa` | `400, 700` | `OFL-1.1` | `licenses/comfortaa-OFL.txt` |
| 8 | `Courier Prime` | `400, 700, 700Italic` | `OFL-1.1` | `licenses/courierprime-OFL.txt` |
| 9 | `Inter` | `400, 700` | `OFL-1.1` | `licenses/inter-OFL.txt` |
| 10 | `JetBrains Mono` | `400, 700` | `OFL-1.1` | `licenses/jetbrainsmono-OFL.txt` |
| 11 | `Lato` | `400, 700` | `OFL-1.1` | `licenses/lato-OFL.txt` |
| 12 | `Lora` | `400, 700, 700Italic` | `OFL-1.1` | `licenses/lora-OFL.txt` |
| 13 | `Merriweather` | `400, 700` | `OFL-1.1` | `licenses/merriweather-OFL.txt` |
| 14 | `Montserrat` | `400, 700` | `OFL-1.1` | `licenses/montserrat-OFL.txt` |
| 15 | `Open Sans` | `400, 700` | `OFL-1.1` | `licenses/opensans-OFL.txt` |
| 16 | `Oswald` | `400, 700` | `OFL-1.1` | `licenses/oswald-OFL.txt` |
| 17 | `Pacifico` | `400` | `OFL-1.1` | `licenses/pacifico-OFL.txt` |
| 18 | `Playfair Display` | `400, 700, 700Italic` | `OFL-1.1` | `licenses/playfairdisplay-OFL.txt` |
| 19 | `Poppins` | `400, 700` | `OFL-1.1` | `licenses/poppins-OFL.txt` |
| 20 | `Roboto` | `400, 700` | `OFL-1.1` | `licenses/roboto-OFL.txt` |
| 21 | `Roboto Mono` | `400, 700` | `OFL-1.1` | `licenses/robotomono-OFL.txt` |
| 22 | `Share Tech Mono` | `400` | `OFL-1.1` | `licenses/sharetechmono-OFL.txt` |
| 23 | `Silkscreen` | `400, 700` | `OFL-1.1` | `licenses/silkscreen-OFL.txt` |
| 24 | `Space Mono` | `400, 700` | `OFL-1.1` | `licenses/spacemono-OFL.txt` |
| 25 | `Special Elite` | `400` | `Apache-2.0` | `licenses/specialelite-LICENSE.txt` |

Validação em `tests/unit_tests.rs`: `f2_embedded_curated_fonts_and_licenses_are_self_contained` renderiza todas as 25 famílias com `FontStore::embedded_only()` + `MissingFontBehavior::Error` (zero fontes do SO) com 0 avisos; `tests/parity.rs` identifica explicitamente `[sys-font]` (**31/31** dependentes de fonte de sistema Windows) vs `[self-cont]` (**9/9** autocontidos, validados adicionalmente sem fontes do SO em `self_contained_non_system_goldens_pass_without_os_fonts`).

---

## 4. Geometria G0 e Paridade com o Oráculo TypeScript (40 Goldens — F3, F4, F5)

### 4.1 Correção do Gerador e Regeneração do Golden `a_calibration_50x30` (F5)

- Corrigida a transposição `qr.get(x, y)` -> `qr.get(y, x)` em `rust-spike/oracle-gen/harness.ts` e no gerador versionado `rust-spike/oracle-gen/r2-harness.ts` + `generate-r2-golden.mjs` (sem caminhos `C:\Users\...`).
- O golden `tests/golden/a_calibration_50x30.png` e `tests/golden/manifest.json` (incluindo `system_font_dependent` por item) foram regenerados a partir do oráculo TS corrigido:
  - Antes da correção (módulos transpostos): `raw = 1.23% (1134px)`, `ink_err = 13.84%`, `out1 = 0.58%`, `out2 = 0.14%`, `IoU = 0.870`.
  - Após a correção (`qr.get(y, x)`): `raw = 0.62% (576px)`, `ink_err = 7.03%`, `out1 = 0.27% (245px)`, `out2 = 0.07% (60px)`, `IoU = 0.932` (diferença remanescente devida apenas à seleção de máscara ISO/IEC 18004 entre `node-qrcode` e `qrcode 0.14.1`; alimentando a matriz de módulos do golden produz **0 px diff / IoU 1.000**).

### 4.2 Derivação Estatística Transparente da Tolerância Escalonada (F3)

Distribuição observada por cluster (`cargo test --offline --test parity -- --nocapture`):

| Cluster (`n`) | Métrica | Mín | P25 | Mediana | P75 | P90 | Máx | Limite da Política |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `exact` (`3`) | `raw%` / `ink_err%` / `out2%` | `0.000` | `0.000` | `0.000` | `0.000` | `0.000` | `0.000` | `0.00%` / `0.00%` / `0.00%` (`IoU = 1.000`) |
| `prim` (`3`) | `raw%` | `0.041` | `0.041` | `0.041` | `0.075` | `0.095` | `0.109` | `<= 0.50%` |
| `prim` (`3`) | `ink_err%` | `0.786` | `0.841` | `0.896` | `1.188` | `1.363` | `1.480` | `<= 3.00%` |
| `prim` (`3`) | `out1%` / `out2%` | `0.000` | `0.000` | `0.000` | `0.000` | `0.000` | `0.000` | `<= 0.05%` / `0.00%` |
| `prim` (`3`) | `ink_iou` | `0.985` | `0.988` | `0.991` | `0.992` | `0.992` | `0.992` | `>= 0.970` |
| `canvas` (`31`) | `raw%` | `0.218` | `0.596` | `1.183` | `1.457` | `1.732` | `2.589` | `<= 3.50%` |
| `canvas` (`31`) | `ink_err%` | `1.399` | `5.711` | `9.574` | `14.714` | `18.381` | `22.728` | `<= 25.00%` |
| `canvas` (`31`) | `out1%` | `0.000` | `0.000` | `0.000` | `0.006` | `0.026` | `0.280` | `<= 0.50%` |
| `canvas` (`31`) | `out2%` | `0.000` | `0.000` | `0.000` | `0.000` | `0.000` | `0.003` | `<= 0.02%` (máx `3 px`; `0 px` em 29/31) |
| `canvas` (`31`) | `ink_iou` | `0.798` | `0.862` | `0.907` | `0.945` | `0.964` | `0.986` | `>= 0.780` |
| `qr-struct` (`3`) | `raw%` / `ink_err%` / `IoU` | `0.625 / 7.031 / 0.515` | `2.247 / 21.148 / 0.604` | `3.868 / 35.266 / 0.692` | `6.377 / 49.575 / 0.812` | `7.883 / 58.161 / 0.884` | `8.887 / 63.885 / 0.932` | Estrutural + decodificação `rqrr` |

**Casos negativos sob `b1_canvas_derived()` (`b1_canvas_derived_rejects_broken_renders_and_layout_shifts`):**

| Caso negativo | `raw%` | `ink_err%` | `out1%` | `out2%` | `IoU` | Rejeitado? | Motivo da separação |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `wrong_glyph` (`BATCH-B1` vs `BATCH-81`) | `0.22%` | `25.85%` | `0.11% (105px)` | `0.04% (33px)` | `0.766` | **Sim** | `ink_err > 25%`, `out2 > 0.02%`, `IoU < 0.78` |
| `wrong_weight` (`normal` vs `bold`) | `1.31%` | `152.21%` | `0.73% (674px)` | `0.33% (307px)` | `0.265` | **Sim** | Todos os eixos exceto `raw%` |
| `wrong_font` (`Arial` vs `Georgia`) | `0.61%` | `70.87%` | `0.16% (152px)` | `0.06% (51px)` | `0.457` | **Sim** | `ink_err`, `out2`, `IoU` |
| `wrong_size_28_to_22` | `1.10%` | `127.99%` | `0.79% (732px)` | `0.54% (494px)` | `0.139` | **Sim** | Todos os eixos exceto `raw%` |
| `shifted_3x2` (`+3,+2 px`) | `1.42%` | `165.45%` | `0.90% (829px)` | `0.26% (238px)` | `0.095` | **Sim** | Todos os eixos exceto `raw%` |
| `shifted_0x3` (`+0,+3 px`) | `0.90%` | `104.16%` | `0.52% (479px)` | `0.18% (164px)` | `0.315` | **Sim** | Todos os eixos exceto `raw%` |

**Conclusão de separação:** Existe folga clara entre o pior caso válido em `canvas` (`out2 = 0.003%` = 3 px, `ink_err = 22.73%`, `IoU = 0.798`) e o negativo mais sutil (`wrong_glyph`: `out2 = 0.04%` = 33 px [11× maior], `ink_err = 25.85%`, `IoU = 0.766`). Os casos `b_starter_spice` (`ink_err = 20.93%`, `out2 = 0 px`) e `c_accented_text` (`ink_err = 22.73%`, `out2 = 0 px`) diferem apenas por arredondamento de 1 px em traço fino / diacríticos sem deslocamento de layout (`out1 <= 0.01%`).

### 4.3 Verificação Real de QR via `rqrr` (F4)

Todos os **5 QR codes** presentes nos 3 itens `qr-struct` foram decodificados via `rqrr 0.9.3` (`PreparedImage::prepare_from_greyscale`) **tanto no PNG golden TS quanto no bitmap renderizado pelo Rust**:

1. `a_calibration_50x30` (`[292..379, 148..235]`): TS golden == Rust candidate == **`"B1 50x30 CAL"`**
2. `c_qr_code` (`[24..184, 40..200]`): TS golden == Rust candidate == **`"https://niimbot.example/b1?id=42"`** (mais 3 finders `out1=0, out2=0, IoU>=0.94` e metade texto aprovada em `b1_canvas_derived`)
3. `e_qr_ecc_var_rot`:
   - `qr-l` (ECC `L`): TS golden == Rust candidate == **`"LOW ECC ITEM-77"`**
   - `qr-h` (ECC `H`): TS golden == Rust candidate == **`"HIGH ECC ITEM-77"`** (máscara idêntica, `out1=0, out2=0, IoU>=0.85`)
   - `qr-r` (ECC `Q`, **rotacionado 20°**): TS golden == Rust candidate == **`"ROT-QR"`**
4. Teste negativo `rqrr_rejects_corrupted_qr_payload`: mascarar o finder superior esquerdo de `c_qr_code` falha a decodificação `rqrr`.

### 4.4 Tabela Completa dos 40 Goldens (`cargo test --offline --test parity -- --nocapture`)

- **40 / 40 aprovados** na política escalonada (`sys-font = 31/31`, `self-cont = 9/9`; **36 / 40** passam também em `b1_html_derived()` do R0).

| Categoria | ID | Política | Fonte | `raw_diff` | `ink_err` | `out1` | `out2` | `IoU` | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| calibration | `a_calibration_50x30` | `qr-struct` | `self-cont` | 0.62% (576px) | 7.03% | 0.27% (245px) | 0.07% (60px) | 0.932 | PASS (`rqrr` OK) |
| calibration | `a_calibration_no_qr` | `exact` | `self-cont` | **0.00% (0px)** | **0.00%** | **0.00% (0px)** | **0.00% (0px)** | **1.000** | PASS |
| canvas-starter | `b_starter_pantry` | `canvas` | `sys-font` | 1.52% (1402px) | 13.65% | 0.00% (0px) | 0.00% (0px) | 0.868 | PASS |
| canvas-starter | `b_starter_spice` | `canvas` | `sys-font` | 2.59% (2386px) | 20.93% | 0.01% (9px) | 0.00% (0px) | 0.800 | PASS |
| canvas-starter | `b_starter_frozen` | `canvas` | `sys-font` | 0.80% (741px) | 3.64% | 0.00% (1px) | 0.00% (0px) | 0.964 | PASS |
| canvas-starter | `b_starter_box` | `canvas` | `sys-font` | 0.51% (473px) | 15.27% | 0.00% (0px) | 0.00% (0px) | 0.857 | PASS |
| canvas-starter | `b_starter_storage` | `canvas` | `sys-font` | 0.49% (456px) | 4.95% | 0.00% (0px) | 0.00% (0px) | 0.951 | PASS |
| canvas-starter | `b_starter_asset` | `canvas` | `sys-font` | 1.98% (1829px) | 8.50% | 0.28% (258px) | 0.00% (3px) | 0.919 | PASS |
| canvas-starter | `b_starter_price` | `canvas` | `sys-font` | 1.24% (1143px) | 12.72% | 0.00% (0px) | 0.00% (0px) | 0.882 | PASS |
| canvas-starter | `b_starter_candle` | `canvas` | `sys-font` | 0.41% (374px) | 4.50% | 0.00% (0px) | 0.00% (0px) | 0.956 | PASS |
| canvas-starter | `b_starter_thankyou` | `canvas` | `sys-font` | 1.18% (1090px) | 11.52% | 0.00% (0px) | 0.00% (0px) | 0.888 | PASS |
| canvas-starter | `b_starter_charger` | `canvas` | `sys-font` | 1.00% (920px) | 18.53% | 0.00% (0px) | 0.00% (0px) | 0.831 | PASS |
| canvas-starter | `b_starter_cable` | `canvas` | `sys-font` | 0.22% (201px) | 5.40% | 0.00% (0px) | 0.00% (0px) | 0.947 | PASS |
| canvas-starter | `b_starter_cable_flag` | `canvas` | `sys-font` | 1.24% (1142px) | 13.92% | 0.00% (0px) | 0.00% (0px) | 0.867 | PASS |
| canvas-starter | `b_starter_power_supply` | `canvas` | `sys-font` | 1.56% (1440px) | 6.12% | 0.02% (23px) | 0.00% (0px) | 0.941 | PASS |
| canvas-starter | `b_starter_document` | `canvas` | `sys-font` | 0.49% (447px) | 9.96% | 0.00% (0px) | 0.00% (0px) | 0.904 | PASS |
| canvas-starter | `b_starter_archive` | `canvas` | `sys-font` | 2.41% (2218px) | 17.73% | 0.00% (0px) | 0.00% (0px) | 0.833 | PASS |
| canvas-starter | `b_starter_wifi` | `canvas` | `sys-font` | 1.73% (1596px) | 18.22% | 0.00% (0px) | 0.00% (0px) | 0.829 | PASS |
| canvas-starter | `b_starter_tool` | `canvas` | `sys-font` | 0.24% (219px) | 5.64% | 0.00% (0px) | 0.00% (0px) | 0.945 | PASS |
| canvas-starter | `b_starter_screw` | `canvas` | `sys-font` | 1.50% (1387px) | 6.48% | 0.00% (2px) | 0.00% (0px) | 0.938 | PASS |
| canvas-starter | `b_starter_fragile` | `canvas` | `sys-font` | 1.41% (1299px) | 5.85% | 0.02% (23px) | 0.00% (2px) | 0.944 | PASS |
| canvas-starter | `b_starter_medication` | `canvas` | `sys-font` | 1.22% (1123px) | 9.57% | 0.00% (0px) | 0.00% (0px) | 0.907 | PASS |
| canvas-starter | `b_starter_apothecary_luxury` | `canvas` | `sys-font` | 1.52% (1400px) | 13.17% | 0.00% (0px) | 0.00% (0px) | 0.872 | PASS |
| canvas-starter | `b_starter_artisan_candle` | `canvas` | `sys-font` | 0.82% (758px) | 9.09% | 0.01% (9px) | 0.00% (0px) | 0.915 | PASS |
| canvas-starter | `b_starter_vintage_ticket` | `canvas` | `sys-font` | 0.94% (868px) | 5.79% | 0.00% (1px) | 0.00% (0px) | 0.945 | PASS |
| canvas-starter | `b_starter_cable_flag_dual` | `canvas` | `sys-font` | 0.68% (626px) | 3.51% | 0.03% (28px) | 0.00% (0px) | 0.966 | PASS |
| primitive-qr | `c_qr_code` | `qr-struct` | `sys-font` | 8.89% (8190px) | 63.88% | 5.56% (5120px) | 2.82% (2603px) | 0.515 | PASS (`rqrr` OK) |
| primitive-text | `c_accented_text` | `canvas` | `sys-font` | 1.40% (1293px) | 22.73% | 0.00% (0px) | 0.00% (0px) | 0.798 | PASS |
| primitive-svg | `c_icon_svg_food_coffee` | `prim` | `self-cont` | 0.04% (38px) | 0.90% | 0.00% (0px) | 0.00% (0px) | 0.991 | PASS |
| primitive-svg | `c_icon_svg_org_box` | `prim` | `self-cont` | 0.04% (38px) | 0.79% | 0.00% (0px) | 0.00% (0px) | 0.992 | PASS |
| primitive-png | `c_icon_png_caixa` | `exact` | `self-cont` | **0.00% (0px)** | **0.00%** | **0.00% (0px)** | **0.00% (0px)** | **1.000** | PASS |
| edge-case | `e_barcode_code128` | `canvas` | `self-cont` | 1.07% (984px) | 7.71% | 0.23% (210px) | 0.00% (0px) | 0.926 | PASS |
| edge-case | `e_qr_ecc_var_rot` | `qr-struct` | `self-cont` | 3.87% (3565px) | 35.27% | 1.29% (1187px) | 0.31% (286px) | 0.692 | PASS (`rqrr` 3/3 OK) |
| edge-case | `e_shapes_geometry` | `prim` | `self-cont` | 0.11% (100px) | 1.48% | 0.00% (0px) | 0.00% (0px) | 0.985 | PASS |
| edge-case | `e_text_variants` | `canvas` | `sys-font` | 0.40% (371px) | 14.15% | 0.00% (0px) | 0.00% (0px) | 0.872 | PASS |
| edge-case | `e_dither_algorithms` | `canvas` | `sys-font` | 0.23% (208px) | 1.40% | 0.00% (0px) | 0.00% (0px) | 0.986 | PASS |
| edge-case | `e_b1_preparation` | `exact` | `self-cont` | **0.00% (0px)** | **0.00%** | **0.00% (0px)** | **0.00% (0px)** | **1.000** | PASS |
| edge-case | `e_profile_double_30x15` | `canvas` | `sys-font` | 1.27% (729px) | 3.18% | 0.03% (15px) | 0.00% (0px) | 0.969 | PASS |
| edge-case | `e_profile_cable_40x30_left` | `canvas` | `sys-font` | 1.13% (1732px) | 16.81% | 0.00% (0px) | 0.00% (0px) | 0.837 | PASS |
| edge-case | `e_profile_simple_portrait_left` | `canvas` | `sys-font` | 1.35% (1242px) | 18.38% | 0.00% (1px) | 0.00% (0px) | 0.828 | PASS |

---

## 5. Auditoria de Licenças e Dependências

### 5.1 Dependências diretas e dev de `label-core` (`MIT`)

| Crate | Versão | Licença | Escopo | Uso |
| --- | --- | --- | --- | --- |
| `base64` | `0.22.1` | `MIT OR Apache-2.0` | `dependencies` | Decodificação de `data:image/png;base64,...` |
| `cosmic-text` | `0.19.0` | `MIT OR Apache-2.0` | `dependencies` | Shaping, wrapping e rasterização de fontes offline |
| `image` | `0.25.10` | `MIT OR Apache-2.0` | `dependencies` | Inspeção de cabeçalho e decodificação PNG/JPEG (`default-features = false`) |
| `qrcode` | `0.14.1` | `MIT OR Apache-2.0` | `dependencies` | Matriz e renderização QR Code ECC `L/M/Q/H` |
| `regex` | `1.13.2` | `MIT OR Apache-2.0` | `dependencies` | Variáveis `{{var}}`, validação SVG e timestamps ISO |
| `resvg` | `0.50.0` | `Apache-2.0 OR MIT` | `dependencies` | Renderização vetorial de ícones SVG |
| `serde` | `1.0.229` | `MIT OR Apache-2.0` | `dependencies` | Serialização/deserialização JSON schema v1 |
| `serde_json` | `1.0.154` | `MIT OR Apache-2.0` | `dependencies` | Parser e serializador JSON |
| `thiserror` | `2.0.21` | `MIT OR Apache-2.0` | `dependencies` | Erros estruturados (`LabelError`) |
| `tiny-skia` | `0.12.0` | `BSD-3-Clause` | `dependencies` | Rasterização 2D (formas, linhas, composição RGBA) |
| `rqrr` | `0.9.3` | `MIT OR Apache-2.0` | `dev-dependencies` | Decodificação e validação real dos QR codes em testes de paridade |

### 5.2 Dependências transitivas e ativos de fonte

- Dependências transitivas sob licenças permissivas (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `Zlib`, `Unlicense`, `0BSD`, `Unicode-3.0`); `self_cell v1.3.0` consumida sob `Apache-2.0`.
- **25 fontes Google curadas embutidas:** 24 famílias sob **`SIL Open Font License 1.1`** e 1 família (`Special Elite`) sob **`Apache License 2.0`**, com todos os textos de licença completos em `crates/label-core/assets/fonts/licenses/`.

---

## 6. Validações Executadas e `NOT_RUN`

### Executado e aprovado (0 warnings)
- `cargo clippy --manifest-path rust/Cargo.toml --all-targets --offline -- -D warnings` — **PASS**
- `cargo doc --manifest-path rust/Cargo.toml --no-deps --offline` — **PASS**
- `cargo test --manifest-path rust/Cargo.toml --offline -- --nocapture` — **16/16 testes aprovados** (`tests/parity.rs`: 4/4 incluindo 40 goldens TS, `rqrr` nos 5 QRs + teste negativo `rqrr`, 9 goldens autocontidos sem fontes do SO, e 6 casos negativos de layout/fonte; `tests/unit_tests.rs`: 12/12 incluindo suítes F1 anti-DoS/no-panic e F2 25 fontes embutidas + fallback/erro).
- Auditoria estática em `crates/label-core/src/`: **0 ocorrências** de `unsafe`, `.unwrap()`, `.expect(`, `panic!(` ou caminhos locais pessoais (`C:\Users`).

### `NOT_RUN` (fora de escopo da Fase R2)
- Renderização de etiquetas `mode = "html"` via Blitz/Servo (planejada para a Fase **R8**; interface `HtmlRenderer` e `LabelError::HtmlRendererNotImplemented` já expostos).
- Impressão física em hardware NIIMBOT B1 (USB/BLE) — fora de escopo do `label-core`.
