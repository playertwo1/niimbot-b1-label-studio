# ROADMAP — NIIMBOT B1 Label Studio

Fonte de requisitos: [`NIIMBOT_B1_PADRAO_IA.md`](NIIMBOT_B1_PADRAO_IA.md). Este arquivo só ordena o trabalho e o critério de cada fase. Em conflito, a spec vence.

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
| **Fase** | **G1 — Uma grade no papel** (G1.2 aprovada e G1.3 implementada a partir da medição do usuário em 2026-10-24; checkpoint G1 permanece aberto) |
| **Feito** | G0, G2, G3.1–G3.4, G4.1 e G4.2 concluídas em código. G1.1: etiqueta em `calibration/b1-50x30-calibracao.png`. G1.2: impressão da folha confirmada e aprovada pelo usuário em 2026-10-24 (evidência detalhada abaixo). G1.3: medição do usuário para etiqueta 50×30 mm, margens 1/1/0/0 mm e offset adicional X/Y 0 mm; metadata no perfil `simple-50x30` registra a janela x=8..391 / y=0..239 (384×240 px, 48×30 mm), e o preflight removeu o aviso obsoleto de falta de calibração para esse perfil. Evidência: `cd frontend && node --test tests/print-preflight.test.mjs` → 7/7 PASS. O rolo 70×50 mm listado na página do produto é referência de outro material, não o usado na calibração. G2: pipeline e prova `icons/niimbot-caixa.png`. G3: prompt copiável, importação PNG com metadata persistida e avisos de pré-impressão. G4: composição manual por JSON em objetos editáveis e aviso heurístico para ícones compostos. Histórico de impressão única e em lote alinhado ao bitmap B1 (janela de 384 px e metade selecionada). Regressão persistente do backend: 2/2 testes PASS. Smokes visuais G3.2 e G3.4/PrintDialog PASS em 2026-10-24 (detalhes nos registros abaixo); o fixture `icons/niimbot-caixa.png` não foi gerado pelo ChatGPT e o aviso específico de traço fino para ícone composto não foi verificado visualmente. Foto, corte e orientação não foram informados; a validação física de legibilidade do ícone segue pendente. |
| **Próximo** | Completar o checkpoint G1: registrar foto e esclarecer corte/orientação da folha, e validar fisicamente a legibilidade do ícone. G1.3 está concluída com offset adicional zero; o checkpoint permanece aberto até essas evidências. |
| **Bloqueio** | G1.3 não está bloqueada: a medição do usuário corresponde ao ponto de partida do perfil. O checkpoint G1 continua aberto porque faltam foto, corte/orientação e validação física de legibilidade do ícone. |

---

## 2. Como trabalhar

1. Ler `AGENTS.md`, `CLAUDE.md` e a spec. Não apagar o `CLAUDE.md`.
2. Só a fase atual, um item por vez. Não adiantar IA no editor (G3) antes de G0 e G2.
3. Diff pequeno. Reusar renderizador e encoder atuais.
4. `cd frontend && npx tsc --noEmit` e `npm run build` no fechamento da fase de código.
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

Objetivo: confirmar no papel a janela útil do B1. A medição informada em G1.3 confirmou o ponto de partida de 8 px nas laterais e offset adicional 0 mm; foto, corte/orientação e legibilidade física do ícone ainda faltam para fechar o checkpoint.

- [x] G1.1 (2026-10-22) `frontend/src/lib/b1-calibration.ts` + `frontend/scripts/export-b1-calibration.mjs` → `calibration/b1-50x30-calibracao.png` (400×240, 8 bits, só 0/255). Bordas da janela 8..391, cruz centrada, ticks a cada 1 mm (o de 48 mm cai na borda direita), traços 1/2/3/4 px, negativo, letras em escala 2/3/4, QR de 29 módulos a 3 px. Evidência: `frontend/tests/b1-calibration.test.mjs` 5/5; `npm test` 19/19; `npm run build` exit 0; PNG inspecionado visualmente. Impressão da folha confirmada pelo usuário em G1.2 abaixo.
- [x] G1.2 (2026-10-24, aprovado pelo usuário) Folha de calibração enviada após selecionar `B1 LABEL PRINTER - B1 COM (COM3)`, densidade 3, quantidade 1. O template impresso usou o perfil 50×30 mm. O app registrou `Printed 1x on Serial (VID:3513 PID:2)`. O usuário confirmou: “saiu e ficou perfeito” e pediu: “pode colocar como aprovado por mim”. Foto, corte e orientação da impressão não foram fornecidos; aquela evidência de aprovação ainda não incluía uma medição numérica de offset, registrada depois em G1.3.
- [x] G1.3 (2026-10-24) Registrar no perfil 50×30 mm o offset adicional zero e manter a janela útil x=8..391 / y=0..239 (384×240 px, 48×30 mm), correspondente ao ponto de partida de 1 mm nas laterais e 0 mm no eixo vertical. Evidência da medição: “medição informada pelo usuário: 50×30 mm, margens 1/1/0/0 mm; ajuste adicional de offset 0 mm”. Implementação: metadata de calibração tipada em `frontend/src/types/label.ts` para `simple-50x30`; `frontend/src/lib/print-preflight.ts` não exibe mais o aviso obsoleto de falta de calibração para esse perfil. Teste focado: `cd frontend && node --test tests/print-preflight.test.mjs` → 7/7 PASS.

**Contexto de material para G1.3 (informação fornecida pelo usuário):** a [página da Niimbot Brasil para o rolo de etiquetas 70×50 mm, 110 unidades](https://www.niimbot.com.br/produto/1-rolo-papel-etiqueta-niimbot-b1b21-70x50mm-110un.html) lista compatibilidade com B1/B21/B203/B3S e não informa as dimensões físicas do carretel. O material usado na calibração foi etiqueta 50×30 mm; o rolo 70×50 mm da página é referência de outro material e não foi usado nessa medição.

**Checkpoint G1:** impressão G1.2 aprovada pelo usuário e G1.3 registrada com offset adicional de 0 mm. O perfil 50×30 mm mantém a janela x=8..391 / y=0..239 (48×30 mm). O checkpoint permanece aberto até haver foto, confirmação de corte/orientação e validação física da legibilidade do ícone.

---

## G2 — Pipeline de ícone (o que importa para imagem)

Objetivo: PNG/SVG grande vira bitmap B1 sem mentir na prévia.

- [x] G2.1 (2026-10-22) Script ou função única (reusa `label-renderer`): entrada PNG/SVG → saída `niimbot-<nome>.png`, área útil 384×240 (canvas 400×240 com 8 px laterais vazios, ou PNG 384×240 — documentar qual), só dois tons, centralizado, margem da G1 (ou 16 px se G1 ainda não rodou), limiar, sem dither.
- [x] G2.2 (2026-10-22) Teste de arquivo: dimensões, paleta `{#000,#FFF}`, margem vazia, proporção (círculo continua redondo).
- [x] G2.3 (2026-10-22) Um ícone de prova **sem imprimir** (gato ou caixa). Origem fotográfica/complexa: simplificar ou recusar; não “melhorar” com dither.
- [x] G2.4 (2026-10-22) Instrução curta no `AGENTS.md`: pedido “faz um gato” gera rascunho, roda G2.1, **para**. Não imprime. Sem personagem protegido. Sem texto no desenho.

**Checkpoint G2:** teste verde + PNG de prova. Uso: arrastar no editor, olhar preview 1:1, Imprimir só se você pedir.

**Evidência G2 (2026-10-22):** `frontend/src/lib/icon-b1.ts`: entrada RGBA → 400×240, conteúdo em colunas 24..375 e linhas 16..223 (margem de 16 px dentro da janela 8..391), contain com proporção, média de área, limiar 128 (igual ao `label-renderer`), sem dither. Decisão: saída 400×240 com 8 px laterais vazios, para encaixar no editor e na convenção da G1. CLI: `frontend/scripts/icon-to-b1.mjs <entrada.png> <nome>` → `icons/niimbot-<nome>.png`; só PNG. Testes: `frontend/tests/icon-b1.test.mjs` 11/11; `npm test` 30/30; `npx tsc -p tsconfig.app.json --noEmit` exit 0; `npm run build` exit 0. O PNG da G1 não mudou (sha256 igual após mover o encoder para `frontend/scripts/png.mjs`). Prova: `icons/niimbot-caixa.png` (caixa, não impressa; gato não feito). Pendências: SVG (precisa de rasterizador, dependência a decidir); traço fino pode sumir ao reduzir, e G3.4 mostra um aviso heurístico para ícones manuais, sem garantir legibilidade física. Smokes visuais G3.2 e G3.4/PrintDialog PASS em 2026-10-24 (detalhes nos registros G3 abaixo); aviso específico de traço fino para ícone composto NOT_RUN; ícone de prova ainda não impresso/fotografado para validar legibilidade no papel. A folha de calibração foi impressa e aprovada em G1.2; G1.3 foi registrada com offset adicional 0 mm, mas o checkpoint G1 segue aberto.

---

## G3 — Ícone no editor (opcional, depois de G0+G2)

Só começa com G0 `[x]` e G2 `[x]`. G1 pode continuar pendente pelas evidências físicas; o perfil 50×30 tem medição registrada em G1.3 e não exibe mais o aviso obsoleto de falta de calibração no preflight.

- [x] G3.1 (2026-10-23) `frontend/src/components/designer/IconModal.tsx` + `frontend/src/lib/icon-prompt.ts`: aba manual para descrever o objeto em PT, escolher estilo/simplificação e copiar três prompts de variação para o ChatGPT externo. Importa o PNG local pelo seletor existente; sem API, OAuth ou chave no navegador. Evidência: `frontend/tests/icon-prompt.test.mjs` 3/3; `cd frontend && npm test` 33/33; `cd frontend && npx tsc -p tsconfig.app.json --noEmit` exit 0; `cd frontend && npm run build` exit 0. Smoke visual local da aba/prompt em 2026-10-23: PASS — aba “Criar ícone com ChatGPT” aberta, texto explicativo e controles confirmados; “caixa de ferramentas” gerou prompt em português e habilitou a cópia. Não clicou em copiar, não importou PNG e não imprimiu.
- [x] G3.2 (2026-10-23) PNG manual validado pela assinatura e importado pelo renderer 1-bit existente como nó editável; prompt, descrição, estilo, simplificação e variação são anexados ao nó e persistidos em `canvas_json`. Adiciona sem remover texto/outros objetos; importação comum e biblioteca não recebem metadata. Evidência: `frontend/tests/icon-prompt.test.mjs` 5/5 (inclui round-trip JSON e ausência em imports comuns); `cd frontend && npm test` 35/35; `cd frontend && npx tsc -p tsconfig.app.json --noEmit` exit 0; `cd frontend && npm run build` exit 0. Smoke visual de importação (2026-10-24): PASS — no template local isolado `Codex G3 Smoke 2026-10-24`, a descrição foi preenchida e o fixture existente `icons/niimbot-caixa.png` foi importado pela aba “Criar ícone com ChatGPT”; apareceu no canvas, foi salvo e permaneceu após reload. O fixture não foi gerado pelo ChatGPT.
- [-] G3.3 (2026-10-23) Provedor remoto descartado neste fluxo: o usuário cria a imagem no ChatGPT fora do app e importa o PNG. A rota OAuth do plano ChatGPT não oferece a ferramenta de geração de imagens para este caso; a app não faz chamadas externas.
- [x] G3.4 (2026-10-23) `frontend/src/lib/print-preflight.ts` + `frontend/src/components/printer/PrintDialog.tsx`: avisos não bloqueantes para pixels que serão cortados fora da janela 384 (top/left), texto abaixo de 16 px, possíveis traços de 1 ponto em ícones manuais (heurística) e perfil 50×30 sem medição registrada à época. Evidência: `frontend/tests/print-preflight.test.mjs` 6/6; `cd frontend && npm test` 41/41; `cd frontend && npx tsc -p tsconfig.app.json --noEmit` exit 0; `cd frontend && npm run build` exit 0. Smoke visual do PrintDialog (2026-10-24): PASS — após deslocar a imagem de prova, os avisos de pixels fora da janela 384 e perfil 50×30 sem medição registrada naquele momento ficaram visíveis; o botão de impressão estava desabilitado sem impressora e nenhuma impressão foi tentada. Aviso específico de traço fino para ícone composto: visual NOT_RUN.

**Fora de G3:** layout inteiro gerado como uma foto com letras; impressão automática; contas; marketplace.

---

## G4 — Compor etiqueta com IA (código avançado por orientação do usuário em 2026-10-23; validação física pendente)

- [x] G4.1 (2026-10-23) Composição manual: o usuário descreve a etiqueta, usa fora do app o prompt copiável no ChatGPT, cola JSON estrito e seleciona um PNG separado para cada slot de ícone. A importação cria objetos de imagem e texto editáveis com coordenadas/dimensões, preserva os nós existentes e não usa API/OAuth. Evidências: `frontend/tests/label-compose.test.mjs` 9/9; `cd frontend && npm test` 56/56; `cd frontend && npx tsc --noEmit` exit 0; `cd frontend && npm run build` exit 0. Smoke local em 2026-10-23: modal aberto, prompt habilitado após descrição e JSON validado com 2 objetos e 1 slot PNG. Não selecionamos PNG nem inserimos objetos pela UI.
- [x] G4.2 (2026-10-23) O preflight aplica o aviso heurístico de traço fino a imagens com marcador de ícone composto e mantém imagens comuns sem esse aviso; o template segue editável. Evidências: `frontend/tests/print-preflight.test.mjs` 6/6 e `frontend/tests/label-compose.test.mjs` 9/9. Smoke visual do PrintDialog (2026-10-24): PASS para a abertura e os avisos gerais de janela 384/perfil sem calibração que apareceram naquele smoke, antes do registro da medição G1.3; aviso específico de traço fino para ícone composto não verificado visualmente (NOT_RUN).

**Evidências e limites de G4 (2026-10-23; smoke visual atualizado em 2026-10-24):** `npm run build` concluiu com avisos existentes de dados `caniuse-lite` desatualizados e chunks grandes. Não houve API/OAuth nem impressão durante a implementação de G4. Smokes visuais G3.2 e G3.4/PrintDialog: PASS em 2026-10-24; o fixture importado não foi gerado pelo ChatGPT e o aviso específico de traço fino para ícone composto não foi verificado visualmente. G1.2 foi impressa e aprovada pelo usuário em 2026-10-24; G1.3 foi concluída com medição informada pelo usuário e offset adicional 0 mm. O checkpoint G1 segue aberto enquanto faltam foto, corte/orientação e validação física de legibilidade do ícone.

---

## 3. Fora desta trilha

Firmware, RFID, medidas de etiqueta além do perfil 50×30 mm (trilha própria), redesenhar o app, impressão sozinha, chave de API no Git.

---

## 4. Pronto

| Nível | Critério |
|---|---|
| Código | G0: envio ≤ 384, sem cinza, testes e build |
| Imagem | G2: PNG no padrão, círculo redondo, um ícone reconhecível no preview 1:1 |
| Papel | G1 + um ícone impresso legível. Só você marca |

Ícones de aceite da spec (gato, caixa, cabo, ferramenta, documento) só valem no papel depois da G1.
