# ROADMAP — NIIMBOT B1 Label Studio

Os requisitos vêm de [NIIMBOT_B1_PADRAO_IA.md](NIIMBOT_B1_PADRAO_IA.md). Em caso de conflito, a especificação prevalece.

**Legenda:** `[ ]` falta · `[x]` feito, com data e evidência · `[-]` descartado. Impressão física nunca é marcada sem etiqueta impressa no papel.

## Etapas

| Etapa | Estado | Documento | Nota |
|---|---|---|---|
| Android (uso pessoal) | Em andamento | [docs/roadmap/ANDROID.md](docs/roadmap/ANDROID.md) | — |
| NIIMBOT B1 Studio 2.0 (N2) | Proposta | [docs/niimbot-2/ROADMAP.md](docs/niimbot-2/ROADMAP.md) | Parte pode já existir no código; conferir antes de iniciar. A N2-05 passa a ser executada pela etapa Android. |
| G0–G10 e R0–R6 | Arquivada | [docs/arquivo/ROADMAP_G0_R6.md](docs/arquivo/ROADMAP_G0_R6.md) | G0–G10 concluídas; R0–R2 concluídas, R3–R6 descartadas. |

## Pendências herdadas

- [ ] Legibilidade física do ícone de prova (`NOT_RUN`).
- [ ] Testes com rolos de material específicos (`NOT_RUN`).
- [ ] G1: foto, corte e orientação não registrados.
- [ ] Aviso de traço fino do ícone composto: nunca verificado visualmente.

## Regras fixas

- 203 DPI, 1 bit por pixel.
- Canvas 400×240 com janela de impressão 384×240; nunca escalar 400 → 384.
- Nenhuma impressão sem ação explícita do usuário.
