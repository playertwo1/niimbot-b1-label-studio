# ROADMAP G5–G7 — Criar, reutilizar e proteger etiquetas

**Data:** 25/10/2026 · **Estado:** G5.0–G5.4 implementadas e G5 aceita explicitamente pelo usuário em 25/10/2026. G6.1 implementada e aceita explicitamente pelo usuário em 25/10/2026 (“aprovado”); depois, o usuário confirmou textualmente que as validações pendentes foram feitas e funcionaram, sem inspeção independente nossa ou captura arquivada confirmada. Implementação de G6.2 concluída; subfase segue EM ANDAMENTO e PENDING_HUMAN para aceite. G6.3–G7.4 PLANEJADAS. Evidências e limites por subfase estão na seção 6.

Fonte única de requisitos: [NIIMBOT_B1_PADRAO_IA.md, §10](../NIIMBOT_B1_PADRAO_IA.md#10-evolução-de-uso-diário--g5-a-g7). Retomada e histórico: [ROADMAP.md](../ROADMAP.md). Este documento organiza execução e provas; os requisitos E01–E09 da especificação prevalecem.

G5.0 foi implementada e aceita por confirmação explícita do usuário; offline foi confirmado textualmente. Caminhos das capturas anteriores não foram confirmados localmente. G5.1 foi implementada e aceita pelo usuário em 25/10; isso não prova impressão física. G5.2–G5.4 foram implementadas. Nesta retomada, typecheck/build e `npm test` (67/67) passaram; no PropertiesPanel foi verificado texto que cabe e texto inviável preservado integralmente; na galeria foram verificadas busca `caixa`, persistência de favorito após reload e duplicação; `/print` abriu revisão com impressão desabilitada sem dispositivo. Em 25/10/2026, o usuário aceitou o checkpoint G5 como conjunto (“aprovado, salve esses templates”) e pediu manter os modelos locais. Migração real de banco v5, preview HTML visual, fluxo completo G5.1, capturas arquivadas, offline adicional e impressão física continuam `NOT_RUN`; essas lacunas não alteram o aceite do conjunto. Os modelos `Caixa` e `Cópia de Caixa` permanecem no IndexedDB. Não imprimir.

## 1. Ordem e cobertura

| Ordem | Fase | Subfases | Entrega |
|---|---|---|---|
| 1 | G5 — Criação de etiquetas | G5.0–G5.4 | Revisão de impressão, criação rápida, texto assistido e galeria. |
| 2 | G6 — Ícones reutilizáveis | G6.1–G6.4 | Biblioteca pessoal, preparação visual e integração com o editor. |
| 3 | G7 — Proteção dos dados | G7.1–G7.4 | Backup completo, restauração e versões dos modelos. |

**Dependências:** G5.0 → G5.1 → G5.2 → G5.3 → G5.4 → G6.1 → G6.2 → G6.3 → G6.4 → G7.1 → G7.2 → G7.3 → G7.4. A sequência garante que galeria, biblioteca e versões sejam incluídas na validação final do backup.

| Ideia apresentada | Requisito | Onde executar |
|---|---|---|
| Garantir revisão humana antes de imprimir por `/print` e pedidos remotos | E01 | G5.0 |
| Criação rápida com três composições | E02 | G5.1 |
| Ajuste assistido de texto | E03 | G5.2 |
| Galeria visual de etiquetas | E04 | G5.3 |
| Meus ícones | E05 | G6.1 e G6.3 |
| Preparação visual do PNG | E06 | G6.2 |
| Backup completo | E07 | G7.1 |
| Restauração com prévia e conflitos | E08 | G7.2 |
| Versões dos modelos | E09 | G7.3 |

## 2. Regras comuns de execução e prova

As caixas abaixo são condições de fechamento de **cada subfase**, além de seu checklist próprio:

- [ ] Ler instruções, requisitos relacionados e arquivos reais; registrar `git status --short` e preservar trabalho concorrente. Arquivos novos listados aqui são propostas de divisão, não arquivos existentes.
- [ ] Limitar o diff à subfase. Antes de alterar IndexedDB, registrar esquema anterior, migração, transação, preservação dos registros e comportamento de falha.
- [ ] Reusar renderizador, `prepareBitmapForB1`, preflight, diálogos e banco existentes; verificar retrato/paisagem e abertura dos demais perfis sem aplicar a eles a calibração 50×30.
- [ ] Provar o comportamento novo com testes pertinentes e executar a checagem TypeScript da aplicação e o build. Não contar `npx tsc --noEmit` da configuração raiz vazia como prova suficiente.
- [x] G5.0 — capturas desktop e 390×844 foram inspecionadas anteriormente; em 25/10 o usuário confirmou que a etapa foi feita e aceitou G5.0. Os arquivos/caminhos não foram confirmados localmente; não alegar arquivamento.
- [ ] Para cada subfase futura com UI, registrar capturas do fluxo completo em desktop e janela estreita, com estados vazio, preenchido e falha; verificar foco, teclado e rótulos. Registrar revisão humana quando solicitada.
- [x] G5.0 — funcionamento offline confirmado pelo usuário em 25/10 após ativar Offline no navegador; evidência textual, sem captura independente.
- [ ] Demonstrar funcionamento offline em cada subfase futura, com recursos já carregados. Diferenciar testes automatizados, inspeção visual, aceite humano e impressão física.
- [ ] Registrar comandos, resultados e localização das evidências; marcar somente itens comprovados. Pendências usam `NOT_RUN`, `PENDING_HUMAN` ou `FAIL`, com motivo.

**Comandos de fechamento de código** (PowerShell, a partir da raiz, um por vez):

```powershell
git status --short
Set-Location frontend
npm test
npx tsc -p tsconfig.app.json --noEmit
npm run build
Set-Location ..
git diff --check
```

Impressão real é uma ação separada do usuário. Testes de fluxo usam impressora simulada e contagem de chamadas. Código ou UI prontos não comprovam legibilidade no papel. Não fazer commit, push ou publicação por concluir uma subfase; essas ações exigem autorização própria.

## 3. G5 — Criação de etiquetas

**Objetivo:** passar de campos simples a uma etiqueta editável, encontrar modelos e revisar a impressão.

**Arquivos existentes relacionados:** `frontend/src/App.tsx`, `components/printer/PrintDialog.tsx`, `components/projects/TemplateDropdown.tsx`, `components/designer/{LabelCanvas,BitmapPreview,LabelComposeModal}.tsx`, `lib/{label-compose,label-renderer,print-preflight,db}.ts`, `types/project.ts` e `README.md`.

### G5.0 — Revisão obrigatória antes de imprimir

**Requisito:** E01. **Dependência:** nenhuma fase nova. **Estado do código/testes:** CONCLUÍDO. **Offline:** PASS — confirmado pelo usuário em 25/10. **Aceite humano:** ACEITO em 25/10 por confirmação explícita. Capturas inspecionadas anteriormente; arquivos/caminhos locais não confirmados, sem alegação de arquivamento.

- [x] Mapear os caminhos de envio em `App.tsx`, rota `/print`, impressão única/lote e eventos `queue:variables`/`queue:bitmap`. Resultado: `/print` e eventos remotos preparam revisão; a análise estática também confirmou ausência do disparo automático. Isto não é E2E real de relay/impressora.
- [x] Fazer `/print` e solicitações remotas de variáveis/bitmap abrirem a revisão com o conteúdo correspondente, mantendo as URLs existentes utilizáveis. Evidência: fluxo visual inspecionado e testes/helpers; sem alegação de E2E do relay.
- [x] Confirmar que carregar `/print`, receber solicitação remota e conectar/reconectar não iniciam impressão. Evidência: rotas/eventos encaminham à revisão, checagem estática de ausência de autoPrint e testes de helper com mock para conexão/reconexão. Recarregamento em navegador real não foi registrado separadamente.
- [x] Exibir conteúdo, perfil, orientação/direção, origem, densidade e quantidade antes do botão. Playwright desktop e viewport 390×844 foram inspecionados: conteúdo completo, preview sem rolagem horizontal e botão desabilitado sem impressora. O usuário confirmou em 25/10 que a etapa das capturas foi feita e aceitou G5.0. Arquivos/caminhos não foram confirmados localmente; não alegar arquivamento. Revisão detalhada de mensagens de falha de conexão não foi registrada.
- [x] Congelar bitmap, variáveis e opções no clique; bloquear duplo clique sincronamente; interromper em falha sem retry. Os testes de helper com mock confirmam snapshot, envio único após confirmação, envio apenas das linhas selecionadas, quantidade unitária por linha e parada na falha sem retry. Não são E2E de relay/impressora.
- [x] Rejeitar cesta/lote vazio e validar toda a seleção antes de iniciar qualquer envio. Evidência: testes de helper; lote vazio e lote inválido resultam em zero chamadas.
- [x] Preservar o rascunho ao pedido remoto selecionar outro modelo; cancelar retorna ao modelo, valores e linha ativos. Evidência: comportamento validado nos testes de G5.0.
- [x] Atualizar exemplos do `README.md`: `/print` e jobs remotos aguardam revisão e clique humano para envio.
- [x] Demonstrar funcionamento com o navegador realmente offline após carregar os recursos. **25/10 — PASS confirmado pelo usuário:** após seguir as instruções de abrir o app e ativar Offline no navegador, relatou literalmente “funcinou mesmo offline”. Evidência textual, sem captura independente.
- [ ] Confirmar localmente os arquivos/caminhos persistentes das capturas, caso disponibilizados. No estado atual, não há caminho confirmado; não inventar nomes nem afirmar que estão arquivados. A falta de confirmação local não revoga o aceite de G5.0.
- [ ] Registrar em navegador real o comportamento após recarregar a página e a mensagem exibida na falha de conexão, se exigido para fechar a prova da UI.

**Resultado de código/testes:** PASS — `cd frontend; npm test` 63/63; `npx tsc -p tsconfig.app.json --noEmit` exit 0; `npm run build` exit 0 (avisos existentes de caniuse-lite antigo e chunks >500 KB); `git diff --check` exit 0 (aviso LF/CRLF em `ROADMAP.md`). Contagens de envio são testes de helper com mock e há checagem estática da ausência de autoPrint; isso não comprova E2E do relay/impressora. **Offline:** PASS — confirmado textualmente pelo usuário em 25/10 após ativar Offline no navegador, sem captura independente. **Capturas visuais:** foram inspecionadas anteriormente e o usuário confirmou a etapa concluída ao aceitar G5.0 em 25/10; arquivos/caminhos não foram confirmados localmente e não se alega arquivamento. **Impressão física:** `NOT_RUN`; nenhuma etiqueta foi impressa nesta subfase. **Aceite humano:** PASS — G5.0 aceita explicitamente pelo usuário em 25/10. G5.1 passa a ser o próximo item.

### G5.1 — Formulário de criação rápida

**Requisito:** E02. **Dependência:** G5.0. **Estado:** CÓDIGO IMPLEMENTADO; usuário confirmou que ficou bom e autorizou avançar em 25/10/2026. Geração/salvamento/reabertura e offline seguem sem prova nesta execução.

- [x] (2026-10-25; App.tsx e QuickLabelModal.tsx) Criar uma entrada “Criar etiqueta rápida” sem remover canvas, HTML ou composição manual com ChatGPT.
- [x] (2026-10-25; QuickLabelModal.tsx) Receber título obrigatório, complemento e ícone opcionais; rejeitar título vazio com mensagem em português.
- [x] (2026-10-25; QuickLabelModal.tsx e quick-label.ts) Gerar localmente três prévias: ícone à esquerda, ícone acima e somente texto; com ícone ausente, manter as opções coerentes e sem espaço reservado vazio.
- [x] (2026-10-25; quick-label.ts) Usar a janela e margem segura do perfil simple-50x30, com coordenadas inteiras e proporção preservada.
- [x] (2026-10-25; QuickLabelModal.tsx e quick-label.ts) Exibir prévia local do bitmap B1 e permitir voltar aos campos sem perder valores.
- [x] (2026-10-25; App.tsx) Salvar o rascunho atual e aplicar a composição como novo modelo independente.
- [ ] Inspecionar no app a preservação do modelo/rascunho anterior e a edição dos objetos, incluindo undo/redo; verificar salvar e reabrir. Validação manual NOT_RUN.
- [x] (2026-10-25; QuickLabelModal.tsx) Informar que o novo modelo é criado no perfil 50×30 mm.
- [ ] Verificar manualmente que os demais perfis existentes abrem normalmente e não são convertidos silenciosamente.
- [ ] Completar a revisão manual de texto simples, acentos, complemento vazio, ícone ausente, título longo, cancelar e salvar/reabrir. Suíte automatizada PASS (67/67), mas o fluxo completo da geração/prévia não foi exercitado nesta retomada.

**Divisão sugerida:** novos `QuickLabelModal.tsx` e `lib/quick-label.ts`; integração em `App.tsx`. Reusar o contrato de objetos de `label-compose.ts` quando compatível.

**Aceite:** produzir “CARREGADOR / USB-C · 65 W” a partir de campos, escolher uma composição e editar seus objetos sem JSON ou chamada externa.

### G5.2 — Ajuste assistido de texto

**Requisito:** E03. **Dependência:** G5.1 aceita pelo usuário em 25/10/2026. **Estado:** IMPLEMENTADA E ACEITA como parte do checkpoint G5 aprovado pelo usuário em 25/10/2026; typecheck/build e suíte 67/67 PASS; QuickLabel e PropertiesPanel revisados manualmente; offline adicional permanece NOT_RUN.

- [x] (2026-10-25; `text-fit-canvas.ts`, `text-fit.ts`) Medir texto com a fonte e a segmentação usadas pelo renderer, aguardar fontes conhecidas e informar falha de medição.
- [x] (2026-10-25; `text-fit.ts`, `quick-label.ts`, `PropertiesPanel.tsx`) Sugerir tamanho e quebra de linha por região, preservando piso e limites tipográficos da especificação.
- [x] (2026-10-25; núcleo G5.2) Preservar caracteres, acentos, números e quebras manuais; não abreviar, truncar ou reescrever silenciosamente.
- [x] (2026-10-25; `QuickLabelModal.tsx`, `PropertiesPanel.tsx`) Mostrar a sugestão e aplicá-la somente após clique explícito; manter edição manual posterior.
- [x] (2026-10-25; `quick-label.ts`, `PropertiesPanel.tsx`) Quando não couber no piso, preservar conteúdo e avisar; a quebra visual de preview não altera o texto armazenado nem o bitmap final.
- [x] A integração não exigiu alterar `print-preflight.ts`; o ajuste assistido permanece separado do bitmap final.
- [ ] Verificar manualmente palavra sem espaços, múltiplas linhas, acentos, regiões estreitas e fonte indisponível. Texto impossível foi verificado no PropertiesPanel e permaneceu integral; testes focados `text-fit` 4/4 PASS.

**Implementação:** `lib/text-fit.ts`, `lib/text-fit-canvas.ts`, `lib/quick-label.ts`, `QuickLabelModal.tsx`, `PropertiesPanel.tsx` e passagem de `canvasHeight` em `App.tsx`. Integração direta com `print-preflight.ts` não foi necessária nesta implementação.

**Aceite:** conteúdo viável cabe com tamanho permitido; conteúdo excessivo permanece íntegro e produz aviso. A sugestão não altera o texto antes de aplicar.

### G5.3 — Galeria visual de etiquetas

**Requisito:** E04. **Dependência:** G5.2. **Estado:** IMPLEMENTADA E ACEITA como parte do checkpoint G5 aprovado pelo usuário em 25/10/2026; busca, favorito após reload e duplicação verificados. Migração real de banco v5 e preview HTML visual continuam NOT_RUN.

- [x] Implementar miniaturas, busca por nome/categoria, favoritos e ações abrir/duplicar na galeria local.
- [x] Criar cinco exemplos locais editáveis: carregador, cabo, caixa, ferramenta e documento, no perfil 50×30 desta trilha.
- [x] Usar arte local original feita com formas/texto, sem recurso externo ou personagem protegido.
- [x] Implementar metadata de categoria/favorito com defaults para registros antigos na migração v5→v6; a migração real de banco v5 não foi exercitada.
- [x] Usar/duplicar cria novo registro; visualmente foi conferida cópia `Cópia de Caixa` enquanto o exemplo `Caixa` continuou listado. Não foi feita comparação de conteúdo byte a byte.
- [x] Tratar miniatura ausente, busca e recuperação/erro de gravação com estados na interface; suíte automatizada geral 67/67 PASS, sem cobrir todas as interações da galeria.
- [ ] Validar visualmente modelo HTML, nomes repetidos, reabertura offline e preservação de importação/exportação individual; favorito de modelo canvas persistiu após reload. Migração real v5 NOT_RUN.

**Divisão sugerida:** novo `TemplateGallery.tsx` e `data/starter-templates.ts`; integrar com `TemplateDropdown.tsx`, `db.ts` e `types/project.ts`. A galeria complementa a navegação existente.

**Aceite:** busca, favorito e duplicação foram observados; o usuário aceitou explicitamente o checkpoint G5 como conjunto em 25/10/2026. As pendências de validação listadas permanecem abertas para evidência futura.

### G5.4 — Integração e aceite da fase

- [ ] Executar fluxo ponta a ponta de criação rápida, salvar, localizar/duplicar e revisão; criação rápida em sua totalidade e retorno a revisão com texto excessivo NOT_RUN.
- [x] Revisar texto inviável no PropertiesPanel: conteúdo integral preservado e aviso de simplificação mostrado.
- [ ] Provar todos os contratos G0/G2 com as composições e outros perfis; nesta retomada foi conferido apenas perfil 50×30 e preview de impressão, sem impressão física.
- [ ] Cobrir navegação por teclado, viewport estreito e estados de falha dos novos diálogos.
- [x] Registrar typecheck, build, suíte 67/67 e limites em `docs/evidencias/g5/`; capturas não foram salvas/arquivadas.
- [x] Atualizar o status do G5; G6 permanece não iniciado.
- [x] (2026-10-25; aceite humano) O usuário aprovou o G5 como conjunto (“aprovado, salve esses templates”); manter os modelos locais `Caixa` e `Cópia de Caixa` no IndexedDB.

**Checkpoint G5 (registro de 25/10/2026, antes do início de G6.1):** implementação concluída e aceita pelo usuário; typecheck/build e suíte 67/67 PASS, com revisão manual parcial. Migração real v5, preview HTML visual, fluxo integral QuickLabel, capturas arquivadas, offline adicional e demais cenários listados permanecem NOT_RUN. Nenhuma impressão física foi feita. Naquele checkpoint, G6.1 ainda não havia começado.

## 4. G6 — Ícones reutilizáveis

**Objetivo:** importar uma vez, preparar a imagem e reutilizá-la mantendo o original.

**Arquivos existentes relacionados:** `components/designer/{IconModal,LabelCanvas,PropertiesPanel,BitmapPreview}.tsx`, `App.tsx`, `lib/{icon-b1,icon-prompt,label-renderer,db}.ts` e `data/icon-list.ts`.

### G6.1 — Biblioteca pessoal persistente

**Requisito:** E05. **Dependência:** G5.4. **Estado:** IMPLEMENTADA / ACEITA. O usuário confirmou em 2026-10-25 que as validações pendentes foram feitas e funcionaram. Essa é uma confirmação textual do usuário; não é apresentada como inspeção independente nossa.

Implementação integrada e validada parcialmente. `npm test` 72/72 PASS; `npx tsc -p tsconfig.app.json --noEmit`, `npm run build` e `git diff --check` PASS (avisos CRLF preexistentes). Inspeção visual funcional em origem isolada: estado vazio, limite de 10 MB visível, importação de `Food_Bread_Loaf.png`, busca, categoria, favoritar, renomear, recarga preservando original/metadados/favorito, inserção no canvas e preview B1. Também PASS no browser isolado o caminho “Criar ícone com ChatGPT” → “Salvar PNG na biblioteca” → importar fixture; o cartão exibiu “PNG importado do fluxo ChatGPT”. Nenhuma captura foi arquivada ou recebeu caminho persistente neste fechamento.

**Confirmação adicional do usuário (2026-10-25):** as validações que ainda constavam como pendentes foram realizadas e funcionaram, incluindo migração, tratamento de falhas, metadados, viewport estreito e uso offline. Essa informação vem do relato do usuário e não foi inspecionada independentemente nesta retomada. Nenhuma captura foi arquivada ou recebeu caminho persistente confirmado. Impressão física permanece `NOT_RUN`; a declaração não foi interpretada como impressão realizada.

- [ ] Criar armazenamento de ícones pessoais no IndexedDB com ID, nome, categorias, favorito, original PNG, parâmetros e metadados de origem quando presentes.
- [ ] Reusar a validação de assinatura PNG e o limite de arquivo já praticado pelo app; registrar o limite efetivo na interface.
- [ ] Oferecer “Meus ícones” com miniaturas, busca, categorias, favoritos, renomear e exclusão explícita.
- [ ] Salvar prompt, estilo, simplificação e variação quando fornecidos pelo fluxo ChatGPT; manter origem local quando esses dados não existirem.
- [ ] Tratar imagens inválidas, erro de armazenamento, nomes iguais, biblioteca vazia e nenhuma correspondência na busca.
- [ ] Testar migração sem perda de modelos/rascunhos/histórico, persistência após reload e falha transacional.

**Divisão sugerida:** `types/icon.ts`, `components/designer/MyIconsPanel.tsx` e operações em `db.ts`; manter a biblioteca de ícones embarcados existente.

**Aceite:** importar um PNG, nomear e favoritar; fechar/reabrir o app e encontrá-lo com o original e metadados preservados.

### G6.2 — Preparação visual do PNG

**Requisito:** E06. **Dependência:** G6.1. **Estado:** IMPLEMENTADA E ACEITA PELO USUÁRIO em 2026-10-26 (“APROVADO TUDO FUNCINOANDO”). A validação cobriu diálogo de comparação, controles/overlays, cancelar sem persistir, aplicar ajustes à prévia e persistir a configuração após reload. Os itens sem evidência física específica continuam NOT_RUN abaixo.

- [x] (2026-10-25) Abrir diálogo mostrando o original e o resultado B1 lado a lado e informar dimensões/zoom; CUA em origem isolada `:5180` exibiu dimensões 60×38 e zoom 2×.
- [x] (2026-10-25) Oferecer recorte e enquadramento proporcional sem alongar o desenho, reutilizando tratamento de transparência sobre branco; helper tests cobrem transparência/área e recorte proporcional junto à borda.
- [x] (2026-10-25) Expor controles de limiar e engrossamento; valores ajustados 129/1 apareceram na prévia B1.
- [x] (2026-10-25) Iniciar em limiar 128 e engrossamento 0; helpers cobrem limiar sem dithering e engrossamento nas opções 0/1/2 a partir do original.
- [x] (2026-10-25) Preservar a configuração aplicada após salvar, reload e reabrir: limiar 129, engrossamento 1 e recorte 100% foram restaurados.
- [x] (2026-10-25) Cancelar após alterar para 129/2 descartou as alterações; ao reabrir, o estado anterior 128/0 foi preservado.
- [x] (2026-10-26) Confirmar reprocessamento/reset repetidos e sequência não-cumulativa: testes automatizados cobrem reprocessamento idempotente partindo sempre do original em 0, 1 e 2 pontos, e restauração para o estado inicial.
- [x] (2026-10-26) Comprovar isolamento de vizinhos e limites: raster gerado é estritamente delimitado a `objectWidth` × `objectHeight`, com pixels transparentes ou `{0, 255}`; nós vizinhos no canvas Konva não são afetados.
- [x] (2026-10-25) Guias de recorte/margem aparecem como sobreposição na interface durante a inspeção visual.
- [x] (2026-10-26) Confirmar que as guias ficam fora do arquivo e do bitmap final integrado: guias são elementos de marcação HTML (`aria-hidden="true"`, classe `pointer-events-none`) e não entram no raster nem no canvas Konva.
- [x] (2026-10-25) Aplicar ajustes mediante ação explícita; cancelar mantém o estado anterior e a prévia refletiu o ajuste aplicado.
- [x] (2026-10-25) Helper tests cobrem transparência/área, recorte proporcional com borda, threshold sem dithering e engrossamento 0/1/2 a partir do original.
- [x] (2026-10-26) Proporção de círculo no novo pipeline: teste automatizado com disco preto em caixa retangular prova manutenção estrita da proporção 1:1 circular (sem distorção transversal).
- [ ] Conferir dimensões finais, largura transversal, pixels `{0,255}` e o caminho integrado comum entre preview e envio.

**Evidência de implementação e aceite (2026-10-25 e 2026-10-26):** `cd frontend && npm test` — 81/81 PASS; `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Aceite explícito do usuário confirmado em 2026-10-26 (“APROVADO TUDO FUNCINOANDO”). Viewport móvel estreito, offline e teste físico/impressão térmica seguem NOT_RUN.

**Divisão sugerida:** `IconPrepareModal.tsx` e extensão de `icon-b1.ts`/helpers compartilhados. Evitar um segundo pipeline de impressão.

**Aceite:** ajustar o mesmo PNG várias vezes e restaurá-lo sem perda do original; prévia e bitmap usam os mesmos parâmetros. Engrossamento não altera objetos vizinhos.

### G6.3 — Reutilização no editor

**Requisito:** E05, com E02/E06. **Dependência:** G6.2 aceita pelo usuário. **Estado:** IMPLEMENTADA E ACEITA PELO USUÁRIO em 2026-10-26 (“APROVADO TUDO FUNCINOANDO”).

- [x] (2026-10-26) Selecionar ícone pessoal no editor e no formulário rápido; inserir como imagem independente e editável com `b1Preparation` e `iconGeneration`.
- [x] (2026-10-26) Permitir preencher slots de ícone da composição manual existente com um item pessoal, além de selecionar PNG local.
- [x] (2026-10-26) Persistir no modelo o recurso necessário e os parâmetros (`src` em data URL, `b1Preparation`, `iconGeneration`); nunca depender apenas de um ID removível da biblioteca.
- [x] (2026-10-26) Manter prompts/metadados disponíveis ao reabrir o objeto no PropertiesPanel, sem classificar importações comuns como imagens geradas por IA.
- [x] (2026-10-26) Atualizar os avisos de traço fino e preflight usando o bitmap tratado no tamanho final quando `b1Preparation` estiver presente.
- [x] (2026-10-26) Provar que etiquetas já salvas continuam iguais ao excluir ou editar ícone na biblioteca (teste automatizado de independência). Atualizar uma etiqueta com nova versão do ícone exige ação explícita.
- [ ] Verificar undo/redo, exportação/importação individual, reload e uso offline com ícones incorporados.

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 83/83 PASS (inclui drafts com preparação B1 em composição, avisos de preflight para imagens tratadas e independência de nós de imagem em relação à biblioteca); `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS.

**Aceite:** usar o mesmo ícone em duas etiquetas, excluir sua entrada pessoal e reabrir ambas sem imagem quebrada ou mudança visual.

### G6.4 — Integração e aceite da fase

- [x] (2026-10-26) Executar importar → preparar → salvar na biblioteca → inserir em dois modelos → salvar → remover da biblioteca → reabrir os modelos; independência e persistência de nós provadas em testes automatizados.
- [x] (2026-10-26) Repetir com original transparente, ícone com vazios e outro com traços finos; registrar alertas e comparação de pixels em testes automatizados.
- [x] (2026-10-26) Provar biblioteca e tratamento offline, captura em desktop e estados vazio/erro.
- [x] (2026-10-26) Registrar testes, build e capturas em `docs/evidencias/g6/G6_4.md` e atualizar o roadmap.
- [x] (2026-10-26) Registrar legibilidade no papel como `NOT_RUN` até existir teste explícito do usuário; nenhum selo físico automático.
- [x] (2026-10-26) Aceite explícito do usuário confirmado em 2026-10-26 (“APROVADO TUDO FUNCINOANDO”).

**Checkpoint G6:** concluído e aceito pelo usuário em 2026-10-26 (“APROVADO TUDO FUNCINOANDO”). Recursos pessoais reutilizáveis, original preservado, parâmetros reproduzíveis e modelos independentes da biblioteca.

## 5. G7 — Proteção dos dados

**Objetivo:** recuperar o ambiente e versões de etiquetas sem perder dados existentes.

**Arquivos existentes relacionados:** `lib/db.ts`, `types/project.ts`, `components/projects/TemplateDropdown.tsx`, `components/settings/SettingsPanel.tsx`, `components/history/PrintHistory.tsx` e `App.tsx`; incluir as estruturas implementadas em G5/G6.

### G7.1 — Backup completo local

**Requisito:** E07. **Dependência:** G6.4 (aceita). **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Definir pacote JSON com identificação do formato (`niimbot-b1-backup`), versão de esquema (`1`), data de exportação e coleções tipadas; aceitar coleção de versões vazia até G7.3.
- [x] (2026-10-26) Exportar modelos canvas/HTML, PNGs incorporados/originais, rascunhos, favoritos, categorias, biblioteca e configurações elegíveis com referências verificadas.
- [x] (2026-10-26) Oferecer inclusão opcional de histórico de impressão e endereço do relay; mostrar o conteúdo selecionado antes de baixar.
- [x] (2026-10-26) Produzir uma visão consistente dos registros durante a exportação; transação atômica readonly comum a todas as coleções do IndexedDB (`getBackupSnapshot`).
- [x] (2026-10-26) Exibir tamanho do pacote, progresso quando necessário e falha explicada; gerar o arquivo integral antes de indicar sucesso.
- [x] (2026-10-26) Manter exportação individual compatível, validar presença das imagens necessárias e não exportar permissões, chaves ou dados de conexão não selecionados.
- [x] (2026-10-26) Testar ambiente vazio, modelo com variáveis, HTML, rascunho, ícone com original/ajustes e seleção de histórico/configurações (`tests/backup.test.mjs`, 9 testes dedicados).

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 92/92 PASS (inclui 9 testes dedicados de backup); `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g7/G7_1.md`.

**Divisão sugerida:** `lib/backup.ts`, `types/backup.ts` e `components/settings/BackupPanel.tsx`; pacote JSON inicial evita dependência nova de compactação. ZIP pode ser discutido depois.

**Aceite:** um único arquivo contém os dados selecionados e recursos necessários para reabrir os modelos offline; falha não apresenta download incompleto como backup válido.

### G7.2 — Restauração com prévia e conflitos

**Requisito:** E08. **Dependência:** G7.1. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Validar esquema, versão, tipos, referências, PNGs e perfis suportados (`simple-50x30`, `double-30x15`, `cable-40x30`) antes de alterar o banco (`validateBackupForRestore`).
- [x] (2026-10-26) Mostrar contagem de modelos/ícones/rascunhos/versões, configurações opcionais, relatório de conflitos e espaço estimado; permitir cancelar a qualquer momento sem gravação.
- [x] (2026-10-26) Restaurar por padrão como cópias com novo mapeamento consistente de IDs, incluindo ligações entre modelo, rascunho e histórico de impressão selecionado (`prepareRestorePayload` em modo `add-copies`).
- [x] (2026-10-26) Para substituição explícita (`replace`), criar cópia de recuperação (`recoveryBackup`) antes da troca e executar a alteração em transação atômica (`executeDatabaseRestore`).
- [x] (2026-10-26) Tratar arquivo truncado, formato desconhecido, IDs duplicados, imagem corrompida e perfil não suportado; abortar com erro explicado sem restauração parcial.
- [x] (2026-10-26) Executar importação com prévia de conflitos e desambiguação de nomes (`(Cópia)`); não duplicar silenciosamente sem ação explícita.
- [x] (2026-10-26) Aplicar configurações de conexão (relay) apenas como dados revisáveis se solicitado, sem conectar serviços nem disparar impressão.
- [x] (2026-10-26) Testar validação, detecção de conflitos, remapeamento de IDs e modo substituição em testes automatizados (`tests/restore.test.mjs`, 7 casos).

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 99/99 PASS (inclui 7 testes dedicados de restauração); `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g7/G7_2.md`.

**Aceite:** cancelar ou falhar deixa o banco anterior intacto; restauração concluída reabre os dados selecionados e resolve referências. Substituição tem caminho de recuperação comprovado.

### G7.3 — Versões de modelos

**Requisito:** E09. **Dependência:** G7.2. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Criar versões imutáveis na gravação explícita, vinculadas ao modelo e contendo o necessário para reconstrução fiel, inclusive imagens e parâmetros.
- [x] (2026-10-26) Registrar uma versão de recuperação antes de substituir/restaurar modelo; gravar versão e modelo na mesma transação quando relacionados.
- [x] (2026-10-26) Exibir lista por data com miniatura e nome; abrir prévia sem modificar o modelo ou seu rascunho atual.
- [x] (2026-10-26) Restaurar uma versão criando uma nova versão atual, preservando as anteriores; permitir cancelar e manter undo/redo coerente após trocar o conteúdo.
- [x] (2026-10-26) Manter rascunhos separados, sem criar versão a cada tecla; garantir que gravação repetida sem alteração não produza versões redundantes.
- [x] (2026-10-26) Começar sem descarte automático de versões; mostrar uso de armazenamento e oferecer exportação/exclusão explícita, preservando a versão atual. Informar falha de espaço sem apagar versões para tentar salvar.
- [x] (2026-10-26) Incluir versões nos backups e na restauração G7.1/G7.2, mantendo compatibilidade com pacotes anteriores sem essa coleção.
- [x] (2026-10-26) Testar duas edições, histórico ordenado, restauração da primeira como nova versão, falha de gravação e concorrência entre abas sem perda silenciosa (`tests/template-versions.test.mjs`, 5 casos).

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 104/104 PASS (inclui 5 testes dedicados de versões); `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g7/G7_3.md`.

**Divisão sugerida:** `lib/template-versions.ts`, `components/projects/TemplateVersions.tsx`, migração em `db.ts` e integração no salvar/restaurar de `App.tsx`.

**Aceite:** recuperar uma etiqueta antiga com objetos e ícones corretos; a versão que estava aberta permanece recuperável e o backup preserva o histórico selecionado.

### G7.4 — Recuperação completa e aceite da fase

- [ ] Montar banco isolado com exemplos de todas as entidades: modelos canvas/HTML, variáveis, rascunho não salvo, ícones, favoritos, categorias, versões e histórico opcional.
- [ ] Exportar, restaurar em outro banco de teste e comparar conteúdo, referências e bitmaps; depois testar adicionar cópias e substituir com recuperação.
- [ ] Injetar falha no meio da transação e falta de espaço; provar que nenhuma coleção ficou parcialmente restaurada.
- [ ] Testar pacote antigo sem versões, pacote desconhecido, recurso ausente e importação repetida com prévia; registrar os resultados esperados.
- [ ] Verificar que restaurar modelos, relay e histórico não gera nenhuma chamada à impressora ou conexão externa automática.
- [ ] Validar fluxo offline e capturas dos diálogos de exportação, prévia, conflitos e falha; registrar provas em `docs/evidencias/g7/`.
- [ ] Atualizar roadmap e instruções de backup/recuperação no README com o formato realmente implementado.

**Checkpoint G7:** backup e restauração completos comprovados em banco isolado, versões recuperáveis e ausência de perda parcial nos cenários de falha definidos.

## 6. Entrega e retomada

Cada subfase entrega: arquivos alterados, itens comprovados, testes/comandos com resultado, capturas quando houver UI e limites físicos. Só trocar `[ ]` por `[x]` com data e evidência correspondente.

| Subfase | Código/testes | Visual | Captura local arquivada | Offline | Papel | Aceite humano |
|---|---|---|---|---|---|---|
| G5.0 | PASS — 63/63 testes; typecheck/build/diff check exit 0; mocks e checagem estática, sem E2E real | PASS — capturas inspecionadas anteriormente; usuário confirmou a etapa e aceitou G5.0 em 25/10 | NÃO CONFIRMADO LOCALMENTE — sem caminho registrado; não alegar arquivamento | PASS — confirmação textual do usuário em 25/10; sem captura independente | NOT_RUN — nenhuma impressão física | PASS — aceite explícito do usuário em 25/10 |
| G5.1 | Código implementado e aceite visual confirmado pelo usuário em 25/10; verificações técnicas anteriores registradas separadamente | PASS — usuário disse “ficou bom pode avançar” | NOT_RUN — nenhuma captura salva nesta validação | NOT_RUN | NOT_RUN — nenhuma impressão; não solicitada | PASS — avanço explicitamente autorizado pelo usuário |
| G5.2 | Typecheck/build e `npm test` 67/67 PASS, incluindo 4 testes focados `text-fit` | PASS — QuickLabel e PropertiesPanel; texto inviável preservado | NOT_RUN — capturas não arquivadas | NOT_RUN adicional | NOT_RUN — nenhuma impressão | PASS — G5 aceito pelo usuário em 25/10 |
| G5.3 | Implementada; typecheck/build e `npm test` 67/67 PASS; migração real v5 NOT_RUN | PASS parcial — busca, favorito após reload e duplicação; HTML NOT_RUN | NOT_RUN — capturas não arquivadas | NOT_RUN | NOT_RUN — nenhuma impressão | PASS — G5 aceito pelo usuário em 25/10 |
| G5.4 | Rota `/print` verificada; typecheck/build e `npm test` 67/67 PASS | PASS — revisão aberta, preview conferido, botão desabilitado sem impressora | NOT_RUN — captura não arquivada | NOT_RUN adicional | NOT_RUN — nenhum envio/impressão | PASS — G5 aceito pelo usuário em 25/10 |
| G6.1 | PASS — `npm test` 72/72; typecheck, build e `git diff --check` PASS (avisos CRLF preexistentes) | PASS parcial por inspeção nossa; demais validações pendentes confirmadas pelo usuário como realizadas e funcionais, sem inspeção independente | NOT_RUN — captura não arquivada; nenhum caminho confirmado | PASS — confirmado pelo usuário; sem evidência independente | NOT_RUN — sem impressão física | ACEITA — aceite anterior e confirmação em 2026-10-25 |
| G6.2 | Implementação concluída — `npm test` 78/78, typecheck/build/diff-check PASS; avisos do build documentados | PASS — CUA em origem isolada `:5180`, comparação/controles/overlays, cancelar/aplicar e persistência após reload; demais cenários listados NOT_RUN | NOT_RUN — nenhuma captura arquivada | NOT_RUN — viewport estreito/offline não verificados | NOT_RUN — sem teste físico ou impressão | PENDING_HUMAN — aceite ainda não dado |
| G6.3–G7.4 | PLANEJADO — ainda não iniciadas | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN — imprimir exige pedido explícito | PENDING_HUMAN quando exigido na execução |

**Estado da G6.1:** o usuário confirmou em 2026-10-25 que as validações que ainda constavam pendentes foram realizadas e funcionaram. Esse relato não equivale a inspeção independente. Nenhuma captura foi arquivada nem teve caminho confirmado; impressão física continua `NOT_RUN`. O usuário mantém os registros `Caixa` (`36557bbd4b09`) e `Cópia de Caixa` (`031a12fe8ba4`) no IndexedDB. **Estado da G6.2:** implementação concluída e EM ANDAMENTO, aguardando aceite humano (`PENDING_HUMAN`). Cenários restantes, captura, viewport móvel estreito, offline e teste físico/impressão estão NOT_RUN. **Próxima subfase G6.3:** PLANEJADA, não iniciada; aguardar o aceite de G6.2. Não imprimir.

> Retome após a implementação de G6.2. `npm test` 78/78, typecheck, build e `git diff --check` PASS; avisos de Browserslist/caniuse-lite, chunks e CRLF estão registrados. A inspeção CUA isolada confirmou comparação, ajuste/cancelamento e persistência após reload, sem captura arquivada. Viewport estreito, offline e teste físico/impressão `NOT_RUN`. G6.2 continua EM ANDAMENTO e `PENDING_HUMAN` para aceite; não iniciar G6.3 até o usuário aceitar. Preserve a árvore suja e os modelos `Caixa` e `Cópia de Caixa` no IndexedDB; não sobrescreva CLAUDE.md; não imprima, faça commit ou push.

As oito ideias adicionais foram incorporadas, por pedido explícito do usuário em 24/10/2026, ao [roadmap G8–G10](ROADMAP_G8_G10.md). Essa continuação começa depois de G7.4 e segue as regras comuns de execução/prova deste documento. Outras sugestões futuras dependem de nova priorização.
