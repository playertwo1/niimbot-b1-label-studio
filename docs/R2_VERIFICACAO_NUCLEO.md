# R2 — Verificação do núcleo Rust contra os oráculos

Data: 2026-12-02 · Subfase R2 do [ROADMAP §6](../ROADMAP.md#6-migração-completa-para-rust--r0-a-r6). Nenhuma impressão física. Nenhum código foi alterado; esta subfase só mediu o que já existe em `rust/`.

## Oráculo ainda é válido

Os 40 goldens de `rust/crates/label-core/tests/golden` foram gerados em 2026-11-25 pelo frontend TS (Konva + qrcode + JsBarcode + `canvasTo1BitBitmap` + `prepareBitmapForB1`, Chromium headless). Nenhum commit tocou `frontend/src` nem `frontend/scripts` desde essa data, então o oráculo TS não mudou. `cd frontend && npm test` → 173/173 PASS.

## Resultado Rust

`cargo test --locked -p label-core -p label-assets` → 0 falhas (inclui `parity_against_all_40_ts_goldens` e `self_contained_non_system_goldens_pass_without_os_fonts`). O workspace inteiro (`--workspace`) passa com 138 testes. A paridade é medida por faixas, não byte a byte:

| Faixa | Itens | Critério | Medido |
|---|---|---|---|
| exact | 3 | bitmap idêntico | 0 px de diferença, IoU 1.000 |
| prim (formas, SVG) | 3 | quase idêntico | até 0,11% dos pixels; IoU ≥ 0,985 |
| canvas (texto com fonte do sistema) | 31 | tolerância de serrilhado | até 2,6% dos pixels; erro de tinta até 22,7%; IoU mín. 0,798 |
| qr-struct | 3 | os dois bitmaps decodificam o mesmo payload | até 8,9% dos pixels; erro de tinta até 63,9%; IoU mín. 0,515 |

Resumo do teste: 40/40 passam a paridade por faixas; 36/40 também passam a comparação bruta R0.

## Conclusão: o checkpoint do R2 ainda não fecha

O checkpoint exige que o núcleo "reproduza os oráculos". Ele reproduz **3 de 40 itens exatamente**. O restante passa porque as tolerâncias foram definidas junto com o código. Duas lacunas pedem decisão:

1. **Texto (31 itens):** o Rust renderiza texto com outro rasterizador que o Chromium. A tinta difere até 22,7% (IoU 0,80 no pior caso, `c_accented_text`). Para etiqueta térmica de 1 bit isso pode mudar largura de traço e quebra de linha. Não há prova de que a diferença seja imperceptível no papel.
2. **QR (3 itens):** a verificação exige só que o QR decodifique. `c_qr_code` tem 64% de erro de tinta e IoU 0,52 contra o oráculo, ou seja, módulos em posições diferentes. Apenas o QR de ECC alto de `e_qr_ecc_var_rot` é comparado com máscara idêntica. A spec pede QR de qualidade de leitura, e o teste prova leitura, mas não igualdade com o TS.

Dependência de máquina: 31 itens dependem de fontes do sistema (`system_font_dependent`); os resultados valem para esta máquina e não foram repetidos em outra.

## Escopo do R2 não coberto aqui

- **Impressão (`label-printer`):** os testes de golden de pacotes e de sessão passaram na rodada completa do workspace; não foram revistos em detalhe nesta subfase. Sem B1 real.
- **Fontes embutidas e licenças:** a trilha das 25 fontes curadas está no relatório R2 do protótipo (`rust/docs/R2_RELATORIO.md`) e não foi reauditada.

## Decisão pedida

Aceitar as faixas como critério do R2, ou exigir paridade mais apertada (texto com a mesma fonte/rasterização; QR com a mesma matriz de módulos do TS), ou validar no papel com a B1 antes de aceitar.
