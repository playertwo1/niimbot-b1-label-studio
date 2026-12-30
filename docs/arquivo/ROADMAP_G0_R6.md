> **Arquivado em 30/12/2026.** Histórico das fases G0–G10 (concluídas) e R0–R6 (R0–R2 concluídas, R3–R6 descartadas). Trabalho atual: [ROADMAP.md](../../ROADMAP.md).

# ROADMAP — NIIMBOT B1 Label Studio

Fonte de requisitos: [`NIIMBOT_B1_PADRAO_IA.md`](../../NIIMBOT_B1_PADRAO_IA.md). Este arquivo só ordena o trabalho e o critério de cada fase. Em conflito, a spec vence.

**Objetivo desta trilha:** imagens e ícones que sobrevivam à cabeça térmica do B1 (203 DPI, 1 bit, **384 pontos** na largura). Texto e QR ficam objetos do editor, não pixels da IA.

**Decisão de geometria (50 × 30 mm):** o canvas de edição continua **400 × 240** (8 px/mm). A saída para o B1 é uma **janela de 384 × 240** dentro desses 400, sem esticar. A medição G1.3 confirmou o ponto de partida: janela x=8..391 / y=0..239 (48×30 mm), 8 px (1 mm) nas laterais e offset adicional 0 mm. Não redimensionar 400 → 384 (deforma círculo e ícone).

**Como fazer uma imagem para o B1** (script, Codex ou importação):

- Um conceito, silhueta ou pictograma grosso; preto `#000000` e branco `#FFFFFF` no bitmap final.
- Sem foto, cinza, gradiente, textura, pelo fino, emoji como ícone, texto desenhado na imagem.
- Proporção preservada, centralizado na janela útil, margem segura (partida: 16 px ≈ 2 mm **dentro dos 384**).
- Limiar no fim; **sem dither** em ícone, letra e código. Reusar `frontend/src/lib/label-renderer.ts`.
- Traço e vazios: preferir 3–4 pontos. Preview 1:1 em pontos reais, não a prévia bonita.

Marcação: `[ ]` falta · `[x]` data + evidência (teste, comando ou foto) · `[-]` descartado com motivo. Não marcar impressão física sem papel.

---

## 1. Agora

| | |
|---|---|
| **Fase** | **Trilha de Evolução G0–G10 Completa:** Todas as 25 subfases (G0 a G10) implementadas no código, validadas por 169 testes automatizados, typecheck estrito e build de produção PASS. Aceite de software da fase G10 confirmado pelo usuário em 2026-10-26 (“beleza agora faca commit e push para o github”). Evidências em [G8–G10](ROADMAP_G8_G10.md) e [G10 Evidências](../evidencias/g10/). |
| **Feito** | G0–G10 implementadas e aceitas. G10 implementada e aceita: G10.1 (Configurações por material E15), G10.2 (Importação SVG local estrita E17), G10.3 (Persistência, versões e backup v1 das extensões) e G10.4 (Integração de ponta a ponta e testes de round-trip). Nenhuma impressão física foi feita sem ação explícita do usuário. |
| **Próximo** | Migração Rust **encerrada** (R3–R6 descartados em 2026-12-02). Entregue em 2026-12-02: pacote portátil do Windows (`NiimbotLabelStudio.exe`) que inicia o app, o daemon de impressão e abre o navegador. Testes físicos com rolos específicos de material permanecem como opção futura para o usuário quando o hardware estiver conectado. |
| **Pendências de evidência** | A folha de calibração G1 foi impressa e aprovada pelo usuário; foto e detalhes de corte/orientação não foram registrados. A legibilidade física do ícone de prova e os testes com rolos específicos de material seguem `NOT_RUN`, sob controle do usuário. Os modelos `Caixa` (`36557bbd4b09`) e `Cópia de Caixa` (`031a12fe8ba4`) seguem salvos no IndexedDB. |

---

## 2. Como trabalhar

1. Ler `AGENTS.md`, `CLAUDE.md` e a spec. Não apagar o `CLAUDE.md`.
2. Só a fase atual, um item por vez. Não adiantar IA no editor (G3) antes de G0 e G2.
3. Diff pequeno. Reusar renderizador e encoder atuais.
4. No diretório `frontend`, executar `npx tsc -p tsconfig.app.json --noEmit`, testes pertinentes e `npm run build` no fechamento de código. A configuração TypeScript raiz vazia não prova a aplicação.
5. Nunca imprimir sozinho. Nunca afirmar “funciona no B1” sem foto da etiqueta.
6. Codex/Claude/Antigravity geram **arquivo de ícone**. Não são o botão do editor (isso é G3, depois).

---

## G0 — Contrato de pixels (sem papel)

Objetivo: o que a tela mostra e o que o B1 recebe são rastreáveis; a largura transversal **nunca** passa de 384.

- [x] G0.1 (2026-10-22) `frontend/tests/label-renderer.test.mjs`: fixture 400×240 → encoder `cols=384`; retrato 240×400 com direção `left` → `cols=384, rows=240`. Recorte central sem esticar (8 px de cada lado). `printer-client.ts` ainda recusa `cols > 384`. Evidência: `cd frontend && npm test` → 14 pass, 0 fail.
- [x] G0.2 (2026-10-22) `npm test`: tons de cinza viram só `{0,255}`; `bitmap length must match its declared dimensions` cobre o erro usado pela guarda. `BitmapPreview`, `PrintDialog` e `printer-client` usam o mesmo `prepareBitmapForB1` (preview = bitmap enviado, por construção). `App.tsx` recusa `queue:bitmap` cujo tamanho não bate com `width × height`; antes disso, o preview lançaria RangeError no render. Inspeção visual no navegador: NOT_RUN (nenhum navegador disponível na sessão).
- [x] G0.3 (2026-10-22) `npm test`: grade, círculo, silhueta, texto, QR pela lib `qrcode` e ocupação preta alta; fundo transparente→branco, proporção, offset de 8 px e rotação `left` cobertos. Evidência: 14 pass.
- [x] G0.4 (2026-10-22) `cd frontend && npx tsc --noEmit` → exit 0; `cd frontend && npm run build` → exit 0 (aviso de chunk > 500 kB já existia).

**Checkpoint G0:** G0.1–G0.4 `[x]`. A inspeção visual de UI e a validação física seguem pendentes; isto **não** é prova no papel.

**Pendências e correções fora do G0:**
- `backend/app/main.py` `/api/print/image` — corrigido em 2026-10-23: a rota agora envia 1 byte por pixel em ordem row-major (0 = preto, 255 = branco), no formato esperado pelo frontend. Evidências: smoke check anterior cobrindo padrão/payload, redimensionamento e resposta 503 PASS; `cd backend; .\.venv\Scripts\python.exe -m unittest discover -s tests -v` — `backend/tests/test_print_image.py`, 2/2 PASS; `cd backend; .\.venv\Scripts\ruff.exe check .` — PASS.
- [x] Histórico de impressão (2026-10-23): impressão única e em lote salvam a mesma janela B1 de 384 px e a metade selecionada via helpers compartilhados em `frontend/src/lib/label-renderer.ts`. Evidência: `frontend/tests/label-renderer.test.mjs` — quatro casos top/bottom nas direções top/left; `cd frontend && npm test` — 47/47 PASS; `cd frontend && npx tsc -p tsconfig.app.json --noEmit` — exit 0; `cd frontend && npm run build` — exit 0 (avisos de Browserslist desatualizado e chunks acima de 500 kB). Impressão física: NOT_RUN.

**Fora:** mudar o canvas de edição para 384; botão de IA; imprimir.

---

## G1 — Uma grade no papel

Objetivo: confirmar no papel a janela útil do B1. A medição informada em G1.3 confirmou o ponto de partida de 8 px nas laterais e offset adicional 0 mm. O usuário aprovou explicitamente o checkpoint G1 em 2026-10-24; foto e detalhes de corte/orientação não foram registrados, e a legibilidade física do ícone de prova permanece uma validação separada.

- [x] G1.1 (2026-10-22) `frontend/src/lib/b1-calibration.ts` + `frontend/scripts/export-b1-calibration.mjs` → `calibration/b1-50x30-calibracao.png` (400×240, 8 bits, só 0/255). Bordas da janela 8..391, cruz centrada, ticks a cada 1 mm (o de 48 mm cai na borda direita), traços 1/2/3/4 px, negativo, letras em escala 2/3/4, QR de 29 módulos a 3 px. Evidência: `frontend/tests/b1-calibration.test.mjs` 5/5; `npm test` 19/19; `npm run build` exit 0; PNG inspecionado visualmente. Impressão da folha confirmada pelo usuário em G1.2 abaixo.
- [x] G1.2 (2026-10-24, aprovado pelo usuário) Folha de calibração enviada após selecionar `B1 LABEL PRINTER - B1 COM (COM3)`, densidade 3, quantidade 1. O template impresso usou o perfil 50×30 mm. O app registrou `Printed 1x on Serial (VID:3513 PID:2)`. O usuário confirmou: “saiu e ficou perfeito” e pediu: “pode colocar como aprovado por mim”. Foto, corte e orientação da impressão não foram fornecidos; aquela evidência de aprovação ainda não incluía uma medição numérica de offset, registrada depois em G1.3.
- [x] G1.3 (2026-10-24) Registrar no perfil 50×30 mm o offset adicional zero e manter a janela útil x=8..391 / y=0..239 (384×240 px, 48×30 mm), correspondente ao ponto de partida de 1 mm nas laterais e 0 mm no eixo vertical. Evidência da medição: “medição informada pelo usuário: 50×30 mm, margens 1/1/0/0 mm; ajuste adicional de offset 0 mm”. Implementação: metadata de calibração tipada em `frontend/src/types/label.ts` para `simple-50x30`; `frontend/src/lib/print-preflight.ts` não exibe mais o aviso obsoleto de falta de calibração para esse perfil. Teste focado: `cd frontend && node --test tests/print-preflight.test.mjs` → 7/7 PASS.
- [x] G1.4 (2026-10-24, aceite do usuário) O usuário declarou: “Aprovado o g1 por mim”. Essa decisão aprova o checkpoint G1. Foto e detalhes de corte/orientação não foram fornecidos e continuam sem registro; esta aprovação não é evidência visual independente. A legibilidade física do ícone de prova segue como validação separada.

**Contexto de material para G1.3 (informação fornecida pelo usuário):** a [página da Niimbot Brasil para o rolo de etiquetas 70×50 mm, 110 unidades](https://www.niimbot.com.br/produto/1-rolo-papel-etiqueta-niimbot-b1b21-70x50mm-110un.html) lista compatibilidade com B1/B21/B203/B3S e não informa as dimensões físicas do carretel. O material usado na calibração foi etiqueta 50×30 mm; o rolo 70×50 mm da página é referência de outro material e não foi usado nessa medição.

**Checkpoint G1:** aprovado pelo usuário em 2026-10-24. G1.2 registra a impressão da grade e G1.3 a medição com offset adicional de 0 mm. O perfil 50×30 mm mantém a janela x=8..391 / y=0..239 (48×30 mm). Foto e detalhes de corte/orientação não foram registrados; a aprovação é a decisão explícita do usuário, não evidência visual independente. A legibilidade física do ícone de prova continua sem validação separada.

---

## G2 — Pipeline de ícone (o que importa para imagem)

Objetivo: PNG/SVG grande vira bitmap B1 sem mentir na prévia.

- [x] G2.1 (2026-10-22) Script ou função única (reusa `label-renderer`): entrada PNG/SVG → saída `niimbot-<nome>.png`, área útil 384×240 (canvas 400×240 com 8 px laterais vazios, ou PNG 384×240 — documentar qual), só dois tons, centralizado, margem da G1 (ou 16 px se G1 ainda não rodou), limiar, sem dither.
- [x] G2.2 (2026-10-22) Teste de arquivo: dimensões, paleta `{#000,#FFF}`, margem vazia, proporção (círculo continua redondo).
- [x] G2.3 (2026-10-22) Um ícone de prova **sem imprimir** (gato ou caixa). Origem fotográfica/complexa: simplificar ou recusar; não “melhorar” com dither.
- [x] G2.4 (2026-10-22) Instrução curta no `AGENTS.md`: pedido “faz um gato” gera rascunho, roda G2.1, **para**. Não imprime. Sem personagem protegido. Sem texto no desenho.

**Checkpoint G2:** teste verde + PNG de prova. Uso: arrastar no editor, olhar preview 1:1, Imprimir só se você pedir.

**Evidência G2 (2026-10-22):** `frontend/src/lib/icon-b1.ts`: entrada RGBA → 400×240, conteúdo em colunas 24..375 e linhas 16..223 (margem de 16 px dentro da janela 8..391), contain com proporção, média de área, limiar 128 (igual ao `label-renderer`), sem dither. Decisão: saída 400×240 com 8 px laterais vazios, para encaixar no editor e na convenção da G1. CLI: `frontend/scripts/icon-to-b1.mjs <entrada.png> <nome>` → `icons/niimbot-<nome>.png`; só PNG. Testes: `frontend/tests/icon-b1.test.mjs` 11/11; `npm test` 30/30; `npx tsc -p tsconfig.app.json --noEmit` exit 0; `npm run build` exit 0. O PNG da G1 não mudou (sha256 igual após mover o encoder para `frontend/scripts/png.mjs`). Prova: `icons/niimbot-caixa.png` (caixa, não impressa; gato não feito). Pendências: SVG (precisa de rasterizador, dependência a decidir); traço fino pode sumir ao reduzir, e G3.4 mostra um aviso heurístico para ícones manuais, sem garantir legibilidade física. Smokes visuais G3.2 e G3.4/PrintDialog PASS em 2026-10-24 (detalhes nos registros G3 abaixo); aviso específico de traço fino para ícone composto NOT_RUN; ícone de prova ainda não impresso/fotografado para validar legibilidade no papel. A folha de calibração foi impressa e aprovada em G1.2; G1.3 foi registrada com offset adicional 0 mm; o usuário aprovou o checkpoint G1 em 2026-10-24. A legibilidade física do ícone ainda não foi validada separadamente.

---

## G3 — Ícone no editor (opcional, depois de G0+G2)

Só começa com G0 `[x]` e G2 `[x]`. G3 foi executada enquanto G1 ainda estava em validação física; o checkpoint G1 foi aprovado posteriormente pelo usuário em 2026-10-24. O perfil 50×30 tem medição registrada em G1.3 e não exibe mais o aviso obsoleto de falta de calibração no preflight.

- [x] G3.1 (2026-10-23) `frontend/src/components/designer/IconModal.tsx` + `frontend/src/lib/icon-prompt.ts`: aba manual para descrever o objeto em PT, escolher estilo/simplificação e copiar três prompts de variação para o ChatGPT externo. Importa o PNG local pelo seletor existente; sem API, OAuth ou chave no navegador. Evidência: `frontend/tests/icon-prompt.test.mjs` 3/3; `cd frontend && npm test` 33/33; `cd frontend && npx tsc -p tsconfig.app.json --noEmit` exit 0; `cd frontend && npm run build` exit 0. Smoke visual local da aba/prompt em 2026-10-23: PASS — aba “Criar ícone com ChatGPT” aberta, texto explicativo e controles confirmados; “caixa de ferramentas” gerou prompt em português e habilitou a cópia. Não clicou em copiar, não importou PNG e não imprimiu.
- [x] G3.2 (2026-10-23) PNG manual validado pela assinatura e importado pelo renderer 1-bit existente como nó editável; prompt, descrição, estilo, simplificação e variação são anexados ao nó e persistidos em `canvas_json`. Adiciona sem remover texto/outros objetos; importação comum e biblioteca não recebem metadata. Evidência: `frontend/tests/icon-prompt.test.mjs` 5/5 (inclui round-trip JSON e ausência em imports comuns); `cd frontend && npm test` 35/35; `cd frontend && npx tsc -p tsconfig.app.json --noEmit` exit 0; `cd frontend && npm run build` exit 0. Smoke visual de importação (2026-10-24): PASS — no template local isolado `Codex G3 Smoke 2026-10-24`, a descrição foi preenchida e o fixture existente `icons/niimbot-caixa.png` foi importado pela aba “Criar ícone com ChatGPT”; apareceu no canvas, foi salvo e permaneceu após reload. O fixture não foi gerado pelo ChatGPT.
- [-] G3.3 (2026-10-23) Provedor remoto descartado neste fluxo: o usuário cria a imagem no ChatGPT fora do app e importa o PNG. A rota OAuth do plano ChatGPT não oferece a ferramenta de geração de imagens para este caso; a app não faz chamadas externas.
- [x] G3.4 (2026-10-23) `frontend/src/lib/print-preflight.ts` + `frontend/src/components/printer/PrintDialog.tsx`: avisos não bloqueantes para pixels que serão cortados fora da janela 384 (top/left), texto abaixo de 16 px, possíveis traços de 1 ponto em ícones manuais (heurística) e perfil 50×30 sem medição registrada à época. Evidência: `frontend/tests/print-preflight.test.mjs` 6/6; `cd frontend && npm test` 41/41; `cd frontend && npx tsc -p tsconfig.app.json --noEmit` exit 0; `cd frontend && npm run build` exit 0. Smoke visual do PrintDialog (2026-10-24): PASS — após deslocar a imagem de prova, os avisos de pixels fora da janela 384 e perfil 50×30 sem medição registrada naquele momento ficaram visíveis; o botão de impressão estava desabilitado sem impressora e nenhuma impressão foi tentada. Aviso específico de traço fino para ícone composto: visual NOT_RUN.

**Fora de G3:** layout inteiro gerado como uma foto com letras; impressão automática; contas; marketplace.

---

## G4 — Compor etiqueta com IA (código avançado por orientação do usuário em 2026-10-23; validação física pendente)

- [x] G4.1 (2026-10-23; fluxo combinado JSON + PNG corrigido em 2026-10-25) O prompt principal (`buildLabelCompositionPrompt`) solicita, na mesma interação manual no ChatGPT externo, dois resultados: primeiro, um objeto JSON cru e independente, sem cercas Markdown ou texto ao redor, que o usuário copia sozinho para o parser; depois, um PNG real anexado para cada objeto `type=icon`, identificado pela ordem e descrição do slot somente fora do JSON. Os PNGs nunca são embutidos no JSON. O prompt pede ícones legíveis no tamanho final para NIIMBOT B1 térmica 203 DPI (~8 dots/mm), bitmap 1-bit preto/branco, área útil até 384 × 240 dots, proporção/dimensões do slot, traços e vazios internos de 3–4 dots quando possível, alto contraste e margem branca; sem dithering, cinza, sombras, texto ou etiqueta completa. O modal orienta salvar/importar cada anexo no slot correspondente; se faltar imagem gerada/anexada, há prompt individual por slot como alternativa. A importação cria objetos de imagem e texto editáveis com coordenadas/dimensões e preserva os nós existentes. Sem API/OAuth ou geração no editor. Evidências anteriores: `frontend/tests/label-compose.test.mjs` 9/9; `cd frontend && npm test` 56/56; `cd frontend && npx tsc --noEmit` exit 0; `cd frontend && npm run build` exit 0. Smoke local em 2026-10-23: modal aberto, prompt habilitado após descrição e JSON validado com 2 objetos e 1 slot PNG. Não selecionamos PNG nem inserimos objetos pela UI; a correção atual não registra geração/importação real, captura visual nova ou impressão física.
- [x] G4.2 (2026-10-23) O preflight aplica o aviso heurístico de traço fino a imagens com marcador de ícone composto e mantém imagens comuns sem esse aviso; o template segue editável. Evidências: `frontend/tests/print-preflight.test.mjs` 6/6 e `frontend/tests/label-compose.test.mjs` 9/9. Smoke visual do PrintDialog (2026-10-24): PASS para a abertura e os avisos gerais de janela 384/perfil sem calibração que apareceram naquele smoke, antes do registro da medição G1.3; aviso específico de traço fino para ícone composto não verificado visualmente (NOT_RUN).

**Evidências e limites de G4 (2026-10-23; smoke visual atualizado em 2026-10-24):** `npm run build` concluiu com avisos existentes de dados `caniuse-lite` desatualizados e chunks grandes. Não houve API/OAuth nem impressão durante a implementação de G4. Smokes visuais G3.2 e G3.4/PrintDialog: PASS em 2026-10-24; o fixture importado não foi gerado pelo ChatGPT e o aviso específico de traço fino para ícone composto não foi verificado visualmente. G1.2 foi impressa e aprovada pelo usuário em 2026-10-24; G1.3 foi concluída com medição informada pelo usuário e offset adicional 0 mm. O usuário aprovou explicitamente o checkpoint G1 em 2026-10-24. Foto e detalhes de corte/orientação não foram registrados, e a legibilidade física do ícone de prova continua sem validação separada.

---

## 3. Fora desta trilha

Firmware, RFID, medidas de etiqueta além do perfil 50×30 mm (trilha própria), redesenhar o app (exceto a migração Rust autorizada, §6), impressão sozinha, chave de API no Git.

---

## 4. Pronto

| Nível | Critério |
|---|---|
| Código | G0: envio ≤ 384, sem cinza, testes e build |
| Imagem | G2: PNG no padrão, círculo redondo, um ícone reconhecível no preview 1:1 |
| Papel | G1 + um ícone impresso legível. Só você marca |

Ícones de aceite da spec (gato, caixa, cabo, ferramenta, documento) só valem no papel depois da G1.

---

## 5. Evolução planejada — G5 a G10

Planejamento solicitado pelo usuário em 24/10/2026 para todas as melhorias apresentadas, incluindo as oito ideias adicionais. Requisitos na especificação [§10, E01–E09](../../NIIMBOT_B1_PADRAO_IA.md#10-evolução-de-uso-diário--g5-a-g7) e [§11, E10–E17](../../NIIMBOT_B1_PADRAO_IA.md#11-ampliação-planejada--g8-a-g10). A trilha tem **6 fases e 25 subfases**, com checklists, arquivos relacionados, dependências e critérios de aceite nos documentos [G5–G7](ROADMAP_G5_G7.md) e [G8–G10](ROADMAP_G8_G10.md).

| Fase | Escopo | Estado |
|---|---|---|
| [G5 — Criação de etiquetas](ROADMAP_G5_G7.md#3-g5--criação-de-etiquetas) | G5.0 impressão por confirmação; G5.1 criação rápida; G5.2 texto assistido; G5.3 galeria; G5.4 integração e aceite. | G5.0–G5.4 implementadas e G5 aceita explicitamente pelo usuário em 25/10/2026. Typecheck/build PASS; suíte automatizada 67/67 PASS; evidências parciais e cenários `NOT_RUN` estão detalhados no checklist. |
| [G6 — Ícones reutilizáveis](ROADMAP_G5_G7.md#4-g6--ícones-reutilizáveis) | G6.1 biblioteca pessoal; G6.2 preparação PNG; G6.3 integração no editor; G6.4 validação. | G6.1–G6.4 implementadas e aceitas pelo usuário em 2026-10-26 (“APROVADO TUDO FUNCINOANDO”). 83/83 testes, typecheck e build PASS. |
| [G7 — Proteção dos dados](ROADMAP_G5_G7.md#5-g7--proteção-dos-dados) | G7.1 backup; G7.2 restauração; G7.3 versões; G7.4 recuperação completa e aceite. | G7.1–G7.4 implementadas e aceitas pelo usuário em 2026-10-26 (“faca commit e avance”). 111/111 testes, typecheck e build PASS. |
| [G8 — Produção em lote](ROADMAP_G8_G10.md#2-g8--produção-em-lote) | G8.1 sequências; G8.2 datas; G8.3 QR guiado; G8.4 cesta de impressão; G8.5 integração e aceite. | G8.1–G8.5 implementadas e aceitas pelo usuário em 2026-10-26 (“aprovado o g8 e pode ir para o g9”). 142/142 testes, typecheck e build PASS. |
| [G9 — Português e celular](ROADMAP_G8_G10.md#3-g9--experiência-em-português-e-no-celular) | G9.1 tradução da interface; G9.2 toque e responsividade; G9.3 integração e aceite. | G9.1–G9.3 implementadas e aceitas pelo usuário em 2026-10-26 (“faca commit e avance para proxima fase”). 151/151 testes, typecheck e build PASS. |
| [G10 — Materiais e SVG](ROADMAP_G8_G10.md#4-g10--materiais-e-fontes-de-ícones) | G10.1 configurações por material; G10.2 importação SVG; G10.3 persistência/backup; G10.4 integração e aceite. | G10.1–G10.4 implementadas e aceitas pelo usuário em 2026-10-26 (“beleza agora faca commit e push para o github”). 169/169 testes, typecheck e build PASS. |

Executar uma subfase por pedido, na ordem G5 → G6 → G7 → G8 → G9 → G10. A aprovação de G1 e seus limites de evidência permanecem no histórico acima. G8–G10 foram incorporadas por pedido explícito do usuário e estão completas. A trilha priorizada agora é a migração completa para Rust (R0–R6, [§6](#6-migração-completa-para-rust--r0-a-r6)), autorizada (R0 concluído) e com R1–R6 não iniciadas; outras ideias futuras ficam fora desta fila até nova priorização.

---

## 6. Migração completa para Rust — R0 a R6

**Trilha encerrada em 2026-12-02:** o usuário desistiu da migração para Rust ("vamos desistir desse negócio de rust"). R0–R2 ficam registrados como feitos; R3–R6 descartados. As pastas `rust/` e `rust-spike/` foram removidas do repositório em 2026-12-02 (ficam no histórico do Git até o commit `5f96ac9`); referências a elas abaixo são históricas. O app em produção é o original (React/TypeScript + FastAPI), distribuído como pacote portátil do Windows com o daemon incluído (`scripts/package-portable.ps1`). Histórico: pedida pelo usuário em 2026-12-01. **Estado: autorizada em 2026-12-01 (R0 concluído); R1–R6 não iniciadas.** Uma subfase por pedido, na ordem.

**Autorização:** a spec [`NIIMBOT_B1_PADRAO_IA.md`](../../NIIMBOT_B1_PADRAO_IA.md) v3.1 (§1 item 2 e §12) autoriza a migração a pedido explícito do usuário em 2026-12-01, com a arquitetura alvo e as regras registradas na §12. O runtime atual (React/TypeScript, FastAPI, launcher C#) não é alterado nem retirado até o aceite de R6.

**Definição de “completa”:** app de produção sem código runtime autorado em TypeScript/JavaScript, Python ou C#. Toolchain, scripts de build e testes gerados podem ser exceções, desde que documentadas e fora do runtime de produção.

**Limites:** nenhum item abaixo afirma teste executado, paridade comprovada ou suporte físico ao B1. Não imprimir; impressão física segue `NOT_RUN` e sob controle do usuário. Marcação segue a legenda do topo; todos os itens abaixo estão `[ ]`.

- [x] **R0 — Revisão da spec e decisão de arquitetura.** (2026-12-01, pedido explícito do usuário) Spec atualizada para v3.1: §1 item 2 ressalva a migração, §12 nova com arquitetura alvo (desktop nativo `egui`/`eframe`, `label-core`/`label-printer`/`label-store` SQLite/`label-relay` axum/`label-assets`/`label-html`) e regras. A arquitetura vem dos protótipos locais e é revisável em R1. Evidência: diff de `NIIMBOT_B1_PADRAO_IA.md` e `ROADMAP.md`; nenhum código, teste ou build executado.
- [x] **R1 — Inventário e oráculos de paridade.** Inventariar todas as funcionalidades atuais (G0–G10, backend/relay, launcher) e definir contratos e oráculos de paridade (bitmaps, formatos de dados, backup, protocolo). Avaliar os protótipos Rust locais (`niimbot-b1-label-studio-r6-m2/`, `niimbot-r10-packaging/`, `niimbot-r10-rust-ci/`, `niimbot-r10-uat/`) como candidatos, sem presumir que foram aceitos. Checkpoint: inventário e oráculos aprovados. **Estado real (2026-12-02):** inventário e oráculos entregues em [docs/R1_INVENTARIO_PARIDADE.md](R1_INVENTARIO_PARIDADE.md), aceito pelo usuário em 2026-12-02 ("aprovado o R1"). Os protótipos Rust foram adotados como base e incorporados à `main` (`rust/`, `rust-spike/`); os clones locais foram removidos. Lacunas abertas: celular/PWA (G9.2) e paridade do editor de canvas.
- [x] **R2 — Núcleo portado.** Portar domínio, geometria, render/bitmap (1 bit, janela 384, sem dither em ícone/letra/código), QR/códigos, assets e impressão, verificados contra os oráculos de R1. Checkpoint: núcleo reproduz os oráculos; nenhuma impressão física. **Estado real:** workspace `rust/` com `label-core` (render, calibração, ícone, preflight, QR, text_fit), `label-assets`, `label-html`; 40 goldens. `cargo test --workspace --locked` → 138 testes, 0 falhas (2026-12-02). Paridade e aceite pendentes (R6). **Fechado em 2026-12-02 a pedido do usuário** ("aperta o QR e o texto, depois fecha o R2"). Evidência: [docs/R2_VERIFICACAO_NUCLEO.md](R2_VERIFICACAO_NUCLEO.md). QR igual ao node-qrcode (1040/1040 matrizes), Code 128 igual ao JsBarcode (400/400), calibração e `c_qr_code` com 0 px, `cargo test --workspace --locked` 37 suítes/140 testes sem falhas. Limite conhecido: texto ainda com até 22,7% de tinta divergente nas bordas (rasterizador diferente do Chromium; tolerância apertada ao pior caso medido) e reamostragem de QR/barcode rotacionados.
- [-] **R3 — Dados e migração.** Persistência, backup/versões e migração segura dos dados atuais (templates, biblioteca de ícones, configurações, histórico, backup v1) sem perda, com restauração verificável e cópia dos dados originais preservada. Checkpoint: round-trip sem perda sobre cópias dos dados reais. **Estado real:** `label-store` (SQLite, backup v1, versões, cesta) com fixtures sintéticas e `import-check` 3/3. Backup real do usuário e migração sobre cópia `NÃO RODADO` (`rust/docs/R10_BACKUP.md`). **Descartado em 2026-12-02:** o usuário desistiu da migração para Rust e pediu só um executável empacotado do projeto original.
- [-] **R4 — UI e integrações completas.** Interface completa, incluindo impressão Bluetooth/Serial **com confirmação humana** (nunca automática), funcionamento offline e relay opcional. Checkpoint: todas as funções do inventário R1 presentes. **Estado real:** `label-app` (egui/eframe) com paridade R7 e relay opcional desligado por padrão; impressão só em mock com confirmação. Canvas, histórico e UI de material `a verificar`; celular sem alvo. UAT em `rust/docs/R10_UAT.md`: `NÃO RODADO`. **Descartado em 2026-12-02:** o usuário desistiu da migração para Rust e pediu só um executável empacotado do projeto original.
- [-] **R5 — Launcher, empacotamento e release.** Launcher Windows, empacotamento e release sem dependência de runtime TypeScript/JavaScript, Python ou C# em produção. Checkpoint: pacote de produção sem esses runtimes; exceções de toolchain/testes documentadas. **Estado real:** scripts de build reprodutível, `installer.iss` (Inno Setup) e 44 textos de licença em `rust/packaging`; workflow `rust-windows-ci.yml` na `main`. Release e instalador **não executados**; o launcher C# segue em uso. **Descartado em 2026-12-02:** o usuário desistiu da migração para Rust e pediu só um executável empacotado do projeto original.
- [-] **R6 — Paridade, aceite e retirada.** Paridade, e2e, migração/restauração verificadas, documentação e evidências registradas, aceite explícito do usuário. O runtime antigo (React/TypeScript, backend Python, launcher C#) só é retirado **depois** desse aceite. A validação física da versão Rust permanece `NOT_RUN` e só ocorre com impressão e confirmação explícitas do usuário; esta trilha não autoriza imprimir. **Estado real:** não iniciado. Depende de UAT com dono e B1 (`rust/docs/R10_UAT.md`, `R10_CUTOVER.md`). **Descartado em 2026-12-02:** o usuário desistiu da migração para Rust e pediu só um executável empacotado do projeto original.
