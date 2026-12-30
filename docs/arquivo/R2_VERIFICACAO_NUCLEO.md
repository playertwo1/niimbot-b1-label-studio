# R2 — Verificação do núcleo Rust contra os oráculos

Datas: 2026-12-02 (medição) e 2026-12-02 (aperto de QR, código de barras e tolerância de texto, e fechamento a pedido do usuário). Subfase R2 do [ROADMAP §6](ROADMAP_G0_R6.md#6-migração-completa-para-rust--r0-a-r6). Nenhuma impressão física.

## Oráculo

Os 40 goldens de `rust/crates/label-core/tests/golden` foram gerados em 2026-11-25 pelo frontend TS (Konva + qrcode + JsBarcode + `canvasTo1BitBitmap` + `prepareBitmapForB1`, Chromium headless). Nenhum commit tocou `frontend/src` nem `frontend/scripts` desde então. `cd frontend && npm test` → 173/173 PASS.

## O que foi corrigido neste fechamento

1. **QR idêntico ao `node-qrcode`.** A medição inicial mostrou 297 de 841 módulos diferentes no QR de `c_qr_code`. Causas encontradas e corrigidas em `label-core/src/qr.rs`:
   - **Máscara:** a crate `qrcode` escolhe a máscara com outra regra de penalidade. Agora as 8 máscaras são avaliadas com as regras N1–N4 do node-qrcode (primeira de menor penalidade).
   - **Segmentação:** a crate usa um otimizador que escolhe, em alguns textos, 108 bits quando o node-qrcode usa 106 (Byte + Alfanumérico). Foi portado o `buildNodes`/`buildGraph` do node-qrcode e o Dijkstra do `dijkstrajs`, com o mesmo desempate, além da estimativa de versão em duas passagens.
   - **Imagem:** o mapeamento de pixels agora usa a escala fracionária e o `floor` do renderer de canvas do node-qrcode.
   - **Prova:** `tests/qr_vectors.rs` compara 1040 matrizes (260 textos × 4 níveis ECC, gerados pelo node-qrcode real com `rust-spike/oracle-gen/generate-qr-vectors.mjs`): 1040/1040 idênticas. A imagem de 640×640 do `c_qr_code` é idêntica pixel a pixel ao PNG que o TS embute no golden.
2. **Code 128 idêntico ao JsBarcode.** O encoder automático do Rust divergia do JsBarcode em 95 de 400 textos (troca de subconjunto A/B/C, por exemplo `LOT-90`). Foi substituído por porte fiel de `auto.js` e `CODE128.next` (`label-core/src/barcode.rs`). `tests/code128_vectors.rs` compara 400 codificações do JsBarcode real (`generate-code128-vectors.mjs`): 400/400 idênticas.
3. **Código de barras rasterizado como o Chromium.** O TS entrega o SVG do JsBarcode (`crispEdges`) ao canvas, que rasteriza o vetor no tamanho final. O Rust rasterizava no tamanho natural e reamostrava. Agora usa o SVG com `resvg` no tamanho de destino.

## Resultado (cargo test --workspace --locked: 37 suítes, 140 testes, 0 falhas)

Paridade com os 40 goldens, por faixa:

| Faixa | Itens | Antes | Agora |
|---|---|---|---|
| exato | 4 (inclui `a_calibration_50x30`, que tem QR) | 3 | 0 px de diferença, IoU 1.000 |
| código de barras | 1 | 984 px de diferença | 36 px (só o barcode rotacionado de 15°); os 3 sem rotação com 0 px |
| formas e SVG | 3 | iguais | até 0,11% dos pixels, IoU ≥ 0,985 |
| QR | 2 | até 63,9% de tinta divergente | `c_qr_code`: QR de 160×160 com 0 px de diferença; `e_qr_ecc_var_rot`: ver abaixo |
| texto/canvas | 30 | até 2,6% dos pixels | até 2,59% dos pixels, até 22,7% de tinta, IoU ≥ 0,798 (inalterado) |

`e_qr_ecc_var_rot` (QR em 3 níveis ECC): as matrizes são idênticas ao TS; sobra só o contorno da reamostragem do Chromium quando a razão de escala não é inteira (4,76× e 4,17×): QR-L 208 px (IoU 0,936), QR-H 42 px (0,990), QR rotacionado 161 px (0,941). Os limites no teste são esses valores com folga pequena.

## O que não foi possível apertar (aceito ao fechar)

- **Texto (30 itens):** continua com até 22,7% de tinta divergente. Os diffs ficam todos a ≤ 1 px das bordas dos traços (`out2` ≤ 0,003%), com layout, quebra de linha e fonte iguais. Foram testados e **descartados**: curva de cobertura (gamma 0,7–1,15: ganho ≤ 1,6%), alinhar glifos ao pixel (piora de 32 mil para 38–60 mil px) e deslocamentos de baseline (melhor caso −5,6%, instável e sem justificativa física). Só uma rasterização igual à do Chromium (DirectWrite/Skia) zeraria isso. A tolerância foi apertada para o pior caso medido (raw 2,75%, tinta 23,5%, out1 0,35%, out2 0,01%, IoU 0,79; antes 3,5% / 25% / 0,5% / 0,02% / 0,78).
- **Reamostragem de QR em escala não inteira e rotação:** nenhum filtro testado (bilinear, caixa, mipmap, trilinear) reproduziu o resultado do Chromium com 0 px.
- Os 31 itens com fonte do sistema (`system_font_dependent`) valem para esta máquina; não foram repetidos em outra.

## Escopo do R2 não reauditado

- **Impressão (`label-printer`):** testes de golden de pacotes e de sessão passam; sem B1 real.
- **Fontes curadas (25) e licenças:** a trilha está em `rust/docs/R2_RELATORIO.md`.

## Decisão

O usuário pediu apertar QR e texto e fechar o R2 (2026-12-02). O R2 foi fechado com o resíduo de texto e de reamostragem acima registrado como limite conhecido. A validação no papel com a B1 continua `NÃO RODADO` e é a prova final de legibilidade.
