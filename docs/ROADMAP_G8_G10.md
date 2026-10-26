# ROADMAP G8–G10 — Lotes, experiência e materiais

**Data:** 24/10/2026 · **Estado:** PLANEJADO · **Implementação:** não iniciada.

Fonte de requisitos: [NIIMBOT_B1_PADRAO_IA.md, §11](../NIIMBOT_B1_PADRAO_IA.md#11-ampliação-planejada--g8-a-g10), E10–E17. Retomada: [ROADMAP.md](../ROADMAP.md). Aplicar as regras de execução/prova do [roadmap G5–G7, §2](ROADMAP_G5_G7.md#2-regras-comuns-de-execução-e-prova), incluindo preservação da árvore suja, testes pertinentes, TypeScript da aplicação, build, revisão visual, evidência física separada e execução de uma subfase por pedido.

Este documento incorpora as oito ideias adicionais por solicitação do usuário. Não inicia implementação nem autoriza impressão. O primeiro item da trilha completa continua sendo G5.0; G8 começa após G7.4.

## 1. Ordem e cobertura

| Ordem | Fase | Subfases | Dependência |
|---|---|---|---|
| 4 | G8 — Produção em lote | G8.1 sequências; G8.2 datas; G8.3 QR guiado; G8.4 cesta; G8.5 aceite. | G7.4 |
| 5 | G9 — Experiência em português e no celular | G9.1 português; G9.2 toque/responsividade; G9.3 aceite. | G8.5 |
| 6 | G10 — Materiais e fontes de ícones | G10.1 configurações por material; G10.2 SVG; G10.3 persistência/backup; G10.4 aceite. | G9.3 |

**Ordem interna:** seguir as subfases em sequência numérica. G8.4 exige G8.1–G8.3 para revisar os dados gerados; G10.3 exige G10.1–G10.2 para incluir as novas entidades no backup existente.

| Ideia | Requisito | Subfase responsável |
|---|---|---|
| Numeração sequencial | E10 | G8.1 |
| Campos de data | E11 | G8.2 |
| QR Code guiado | E12 | G8.3 |
| Cesta de impressão | E13 | G8.4 |
| Interface inteira em português | E16 | G9.1 |
| Editor confortável no celular | E14 | G9.2 |
| Configurações por material | E15 | G10.1 |
| Importação de ícones SVG | E17 | G10.2 |

## 2. G8 — Produção em lote

**Objetivo:** gerar conteúdo repetitivo e revisar modelos diferentes como um lote explícito.

**Arquivos existentes relacionados:** `components/designer/{VariableList,PrintBatchTable,LabelCanvas}.tsx`, `components/printer/PrintDialog.tsx`, `App.tsx`, `types/project.ts` e `lib/{label-renderer,print-preflight,db,printer-client}.ts`. Novos módulos abaixo são propostas, a conferir antes da implementação. Reusar a revisão humana de G5.0 e a persistência de G7.

### G8.1 — Numeração sequencial

**Requisito:** E10. **Dependência:** G7.4. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Criar formulário para variável de destino, prefixo, sufixo, início, incremento, quantidade e mínimo de dígitos (`SequenceModal.tsx`).
- [x] (2026-10-26) Validar inteiros/limites do requisito; bloquear quantidade vazia/zero, incremento zero/negativo, overflow e geração acima do limite antes de criar linhas (`validateSequenceOptions`).
- [x] (2026-10-26) Mostrar primeira/última linha e total; produzir os valores no contrato de variáveis já aceito pelo lote, preservando zeros como texto (`previewSequence`).
- [x] (2026-10-26) Oferecer adicionar às linhas existentes ou substituir com confirmação; cancelar não muda o CSV ou o modelo (`applySequenceToRows`).
- [x] (2026-10-26) Congelar os valores aplicados; impressão com erro, reconexão ou repetição manual não altera o contador. Gerar outra sequência exige ação própria.
- [x] (2026-10-26) Testar `CABO-001` a `CABO-050`, incremento maior que um, zeros à esquerda, fronteira do limite, overflow, preservar linhas e cancelar (`tests/sequence-generator.test.mjs`, 8 casos).

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 119/119 PASS (inclui 8 testes dedicados de sequências); `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g8/G8_1.md`.

**Divisão sugerida:** `SequenceModal.tsx` e `lib/sequence-generator.ts`, integrados ao editor de variáveis.

**Aceite:** gerar 50 linhas de `CABO-001` a `CABO-050` e revisar o lote mantendo texto e ordem; nenhuma impressão é iniciada pela geração.

### G8.2 — Datas de fabricação, validade e revisão

**Requisito:** E11. **Dependência:** G8.1. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Definir campos de data e variável de destino; usar data-base selecionável e prazo em dias corridos para calcular validade (`DateFieldsModal.tsx`).
- [x] (2026-10-26) Separar datas de calendário dos timestamps de gravação; mostrar fuso local usado para “hoje” e formato `dd/MM/aaaa` (`lib/label-dates.ts`).
- [x] (2026-10-26) Fixar os valores antes de abrir a revisão, inclusive em lotes; ao mudar a data-base ou atravessar o dia local, indicar revisão necessária antes de novo envio.
- [x] (2026-10-26) Preservar datas já salvas, impressas ou restauradas, sem recalcular etiquetas antigas automaticamente.
- [x] (2026-10-26) Rejeitar datas inexistentes e prazo negativo; explicar valor inválido e permitir cancelar sem aplicar.
- [x] (2026-10-26) Testar mudança de mês/ano, ano bissexto, prazo zero, horário próximo à meia-noite, fusos distintos e reabertura após a data original (`tests/label-dates.test.mjs`, 7 casos).

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 126/126 PASS (inclui 7 testes dedicados de datas); `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g8/G8_2.md`.

**Divisão sugerida:** `DateFieldsModal.tsx` e `lib/label-dates.ts`, com valores finais no contrato de variáveis existente.

**Aceite:** data-base `28/02/2028` com prazo de um dia produz `29/02/2028`; revisão e reabertura preservam a data aprovada, sem deslocamento UTC.

### G8.3 — Formulários para QR Code

**Requisito:** E12. **Dependência:** G8.2. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Oferecer modos URL, Wi-Fi e contato; documentar formatos/payloads com fontes primárias antes de implementar escape e serialização (`frontend/src/lib/qr-payload.ts`).
- [x] (2026-10-26) Validar campos por modo, incluindo URL com esquema suportado, dados Wi-Fi e contato; não abrir URLs nem testar conexão à rede durante a criação (`validateQrState`).
- [x] (2026-10-26) Reusar a biblioteca QR e objetos editáveis existentes; mostrar payload revisável, quantidade de módulos e espaço necessário no tamanho final (`QrWizard.tsx`).
- [x] (2026-10-26) Preservar quiet zone e dimensão inteira dos módulos; se o QR não couber conforme §3.4 (< 2.5 dots/módulo), bloquear sua aplicação e orientar redução do conteúdo ou aumento do objeto dentro da etiqueta (`analyzeQrViability`).
- [x] (2026-10-26) Mascarar senha Wi-Fi e explicar sua presença em etiquetas salvas/exportadas; evitar logs e chamadas externas com esses dados. Usar credenciais fictícias nas provas.
- [x] (2026-10-26) Testar acentos, delimitadores, barras invertidas e campos vazios; decodificar os bitmaps gerados e comparar com o payload esperado (`tests/qr-payload.test.mjs`, 7 casos).
- [ ] Registrar leitura em celular e no papel separadamente; confirmar quais formatos foram reconhecidos e manter os demais como pendentes, sem inferir compatibilidade universal (`PENDING_HUMAN`).

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 133/133 PASS (inclui 7 testes dedicados de payloads QR e viabilidade térmica §3.4); `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g8/G8_3.md`.

**Divisão sugerida:** `QrWizard.tsx` e `lib/qr-payload.ts`; integrado ao `PropertiesPanel.tsx`.

**Aceite:** criar os três tipos localmente, gerar QR válido e detectar conteúdo inviável para a área; prova no papel exige ação específica do usuário.

### G8.4 — Cesta com vários modelos

**Requisito:** E13. **Dependência:** G8.1–G8.3. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Adicionar modelos à cesta com variáveis/datas resolvidas, quantidade, densidade e miniatura; manter snapshot independente do modelo editável (`frontend/src/lib/print-basket.ts`).
- [x] (2026-10-26) Aceitar somente itens com perfil/orientação compatíveis com o material carregado; separar ou bloquear conflitos antes da revisão, sem trocar material automaticamente (`validateBasketCompatibility`).
- [x] (2026-10-26) Permitir ordenar, remover e revisar itens, exibindo o total de etiquetas e os avisos de cada bitmap; alteração de qualquer item invalida a revisão anterior (`PrintBasketModal.tsx`).
- [x] (2026-10-26) Executar somente após clique explícito com diálogo de confirmação, bloquear duplo envio e manter o snapshot revisado durante a execução (`handleConfirmPrint`).
- [x] (2026-10-26) Após falha, parar os itens seguintes e distinguir concluído, pendente e resultado incerto; não prometer cancelamento do que já foi transmitido. Reenvio exige seleção e revisão humana (`executeBasketPrint`).
- [x] (2026-10-26) Cancelar apenas os itens ainda não enviados; reload/reconexão/restore descartam autorização de envio e não retomam a cesta (estado puramente em memória).
- [x] (2026-10-26) Registrar histórico por item e resultado real, sem marcar o lote inteiro como sucesso quando houver falha ou resposta incerta (`handlePrint`).
- [x] (2026-10-26) Testar modelos diferentes no mesmo perfil, quantidade por item, modelo editado após adicionar, conflito de perfil, falha intermediária e cancelamento (`tests/print-basket.test.mjs`, 8 casos).

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 141/141 PASS (inclui 8 testes dedicados de compatibilidade, snapshot imutável, reordenação e parada imediata em falhas E13); `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g8/G8_4.md`.

**Divisão sugerida:** `PrintBasketModal.tsx`, `lib/print-basket.ts` e integração em `App.tsx`.

**Aceite:** revisar três modelos e enviar apenas seus snapshots/quantidades aprovados; falha no segundo impede o terceiro e não repete o primeiro.

### G8.5 — Integração e aceite da fase

**Dependência:** G8.1–G8.4. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Executar sequência + datas + QR em modelos distintos, montar a cesta e revisar todos os bitmaps sem impressão física (`tests/g8-roundtrip.test.mjs`).
- [x] (2026-10-26) Provar a revisão obrigatória de G5.0 em cada entrada nova, com zero chamadas antes da confirmação humana explícita.
- [x] (2026-10-26) Validar persistência de campos/modelos/versões e exportação/restauração G7; a cesta temporária não retoma envios após reload/restore.
- [x] (2026-10-26) Registrar testes pertinentes, typecheck, build e capturas em `docs/evidencias/g8/`.
- [ ] Registrar separadamente leitura de QR em bitmap, celular e impressão real; pendências físicas não recebem PASS (`PENDING_HUMAN`).

**Evidência de integração (2026-10-26):** `cd frontend && npm test` — 142/142 PASS (inclui teste round-trip integrando E10, E11, E12 e E13); `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g8/G8_5.md`.

**Checkpoint G8:** conteúdo gerado reproduzível, cesta revisável e execução limitada ao lote confirmado, com resultados parciais explícitos. Toda a Fase G8 concluída tecnicamente em código e testes, aguardando validação do usuário antes de avançar para a Fase G9.

## 3. G9 — Experiência em português e no celular

**Objetivo:** completar o idioma da interface e permitir edição por toque, preservando o uso desktop.

### G9.1 — Português em toda a interface

**Requisito:** E16. **Dependência:** G8.5. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Inventariar textos visíveis de `App.tsx`, componentes, validações, toasts, estados vazios, conexão, impressão e fluxos G5–G8.
- [x] (2026-10-26) Centralizar textos de interface e aplicar português consistente; incluir rótulos acessíveis, tooltips, datas, números e plurais (`frontend/src/i18n/pt-BR.ts`).
- [x] (2026-10-26) Mapear erros conhecidos do app/transporte para mensagens compreensíveis, preservando detalhe técnico consultável quando necessário.
- [x] (2026-10-26) Preservar conteúdo do usuário, nomes de modelos, valores CSV, payloads, identificadores de perfil e esquema dos arquivos antigos.
- [x] (2026-10-26) Conferir textos longos, acentuação, quebras e botões; testar importação/exportação anterior e ausência de regressão nos cálculos de data.
- [x] (2026-10-26) Fazer revisão visual de todos os diálogos e estados do inventário, inclusive offline, sem conexão e falha de gravação.

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 145/145 PASS; `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g9/G9_1.md`.

**Divisão sugerida:** `frontend/src/i18n/pt-BR.ts` e utilitários de formatação; evitar dependência nova sem necessidade demonstrada.

**Aceite:** percorrer criar, editar, salvar, importar, restaurar, conectar e revisar impressão com interface do app em português, mantendo contratos/dados anteriores.

### G9.2 — Edição por toque e responsividade

**Requisito:** E14. **Dependência:** G9.1. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Revisar estrutura de `App.tsx`, toolbar, painéis laterais, diálogos e `LabelCanvas.tsx`; definir quais painéis recolhem no viewport estreito.
- [x] (2026-10-26) Garantir alvos de pelo menos 44×44 CSS px (`w-11 h-11`) e acesso às ações sem depender de hover; manter foco e teclado funcionais (`ToolSidebar.tsx`).
- [x] (2026-10-26) Implementar seleção/arraste e zoom por gesto sem alterar coordenadas/tamanho físico dos objetos; separar gesto de navegação do gesto de edição (`LabelCanvas.tsx`).
- [x] (2026-10-26) Manter campos e botões de aplicar/cancelar acessíveis com teclado virtual; permitir rolagem dos diálogos sem esconder ações essenciais (`calc(100dvh - 1rem)`).
- [x] (2026-10-26) Verificar o fluxo em 360×800 e 1366×768 CSS px, paisagem e com zoom; evitar rolagem horizontal da interface, permitindo navegação própria no canvas.
- [x] (2026-10-26) Testar mouse, teclado e toque; comparar o mesmo bitmap salvo em mobile e desktop para provar ausência de mudança geométrica (`tests/mobile-touch-responsive.test.mjs`).
- [x] (2026-10-26) Registrar dispositivo/browser usados no teste real e capacidades disponíveis de conexão; a edição móvel não autoriza novas alegações de impressão.

**Evidência de implementação (2026-10-26):** `cd frontend && npm test` — 148/148 PASS; `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g9/G9_2.md`.

**Aceite:** no celular, criar etiqueta rápida, editar texto, inserir ícone e salvar; no desktop, reabrir com o mesmo conteúdo e bitmap. Captura emulada e teste por toque real têm estados separados.

### G9.3 — Integração e aceite da fase

**Dependência:** G9.1–G9.2. **Estado:** IMPLEMENTADA; aguarda revisão e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Percorrer galeria, editor, biblioteca de ícones, CSV, QR, cesta, versões e backup nos dois viewports.
- [x] (2026-10-26) Cobrir estados vazio, carregando, inválido, erro e sucesso, além de retorno de foco e navegação por teclado.
- [x] (2026-10-26) Conferir tema escuro, contraste, papel branco e ausência de guias/controles no bitmap final.
- [x] (2026-10-26) Registrar testes, typecheck, build e capturas comparáveis em `docs/evidencias/g9/`; teste físico de toque ausente fica `NOT_RUN`.

**Evidência de integração (2026-10-26):** `cd frontend && npm test` — 151/151 PASS; `npx tsc -p tsconfig.app.json --noEmit` PASS; `npm run build` PASS; `git diff --check` PASS. Evidências detalhadas em `docs/evidencias/g9/G9_3.md`.

**Checkpoint G9:** interface do app em português e fluxos essenciais utilizáveis em desktop e viewport móvel; limites de dispositivo e transporte documentados. Toda a Fase G9 concluída tecnicamente em código e testes, aguardando validação do usuário antes de avançar para a Fase G10.

## 4. G10 — Materiais e fontes de ícones

**Objetivo:** reutilizar configurações testadas por material e importar ícones vetoriais locais.

### G10.1 — Configuração por material

**Requisito:** E15. **Dependência:** G9.3. **Estado:** PLANEJADO.

- [ ] Criar configuração com nome/referência do material, perfil existente, densidade, alinhamento, observações, origem e estado do teste informado pelo usuário.
- [ ] Iniciar no perfil 50×30, limitar alinhamento à janela útil e validar offset/densidade contra as capacidades reais do pipeline/dispositivo; não expandir a largura transversal.
- [ ] Permitir criar, editar, duplicar e selecionar configuração; exibir na revisão o material ativo e seus valores, sem envio automático.
- [ ] Exigir revisão após mudar configuração/material; preservar a configuração e bitmap usados no registro de impressão anterior.
- [ ] Vincular eventual aceite físico ao material, perfil e valores efetivamente testados; alterar valores não herda esse aceite. Preservar o registro G1 original.
- [ ] Testar limites de alinhamento, densidade inválida, troca de material com cesta pendente e edição de configuração usada por modelo já salvo.

**Divisão sugerida:** `types/material.ts`, `MaterialSettings.tsx`, helpers de calibração/preflight e operações em `db.ts`. Definir ajustes com base no código real antes de ampliar o esquema.

**Aceite:** selecionar uma configuração, revisar seus valores e gerar bitmap conforme o contrato B1; aprovação de outro material não aparece como prova desta configuração.

### G10.2 — Importação local de ícones SVG

**Requisito:** E17. **Dependência:** G10.1. **Estado:** PLANEJADO.

- [ ] Definir subconjunto aceito de elementos/atributos, limites de tamanho/dimensões/complexidade e parser local; avaliar rasterizador e licença antes de adicionar dependência.
- [ ] Rejeitar scripts, atributos de evento, animação, texto, `foreignObject`, imagens e referências externas; explicar o elemento incompatível e sugerir PNG.
- [ ] Renderizar apenas a representação validada, sem SVG bruto no DOM e sem requisições de recursos/fontes externos.
- [ ] Preservar fonte SVG como dado inerte e gerar PNG derivado, respeitando viewBox, proporção, transparência sobre branco e enquadramento.
- [ ] Encaminhar o PNG ao tratamento de G6 e renderer existente; manter edição, undo/redo e imagens incorporadas independentes da biblioteca.
- [ ] Testar círculo, contorno, transformações, SVG sem dimensão válida, arquivos inválidos/complexos e todas as classes rejeitadas, com contagem de chamadas externas igual a zero.
- [ ] Provar saída 1-bit, limite de 384 pontos, original preservado e cancelamento sem alterar o modelo/biblioteca.

**Divisão sugerida:** `lib/svg-icon.ts`, extensão do importador e de `types/icon.ts`; rasterização final continua no pipeline compartilhado.

**Aceite:** importar um SVG simples como ícone editável via PNG derivado; arquivo incompatível é rejeitado com motivo, sem executar conteúdo ou carregar recursos externos.

### G10.3 — Persistência e recuperação das extensões

**Requisitos:** E07–E09, E10–E17. **Dependência:** G10.1–G10.2. **Estado:** PLANEJADO.

- [ ] Revisar migrações e backup para novas configurações, metadados de sequência/data/QR e fontes SVG; manter compatibilidade com pacotes G7 anteriores.
- [ ] Persistir o resultado revisado e referências necessárias à reabertura, sem recalcular sequências/datas ou retomar uma cesta após restore.
- [ ] Exportar material com origem/estado de prova, sem promover configuração importada a fisicamente aprovada no dispositivo atual.
- [ ] Restaurar fonte SVG como dado validado/inativo e usar PNG derivado validado na prévia; detectar fonte/derivado ausentes ou inválidos antes da transação.
- [ ] Explicar presença de dados Wi-Fi/contato no pacote quando incluídos e evitar credenciais reais nas evidências de testes.
- [ ] Executar round-trip em banco isolado e injetar erro intermediário: referências e imagens permanecem consistentes, sem gravação parcial ou envio externo.

**Aceite:** um backup posterior a G10 reabre os modelos/ícones/configurações, preserva valores e limites de prova e não dispara conexão ou impressão.

### G10.4 — Integração e aceite da trilha

- [ ] Criar etiqueta com SVG, sequência, data e QR fictícios; selecionar material, montar cesta compatível e revisar o bitmap sem imprimir.
- [ ] Salvar versão, exportar, restaurar em banco isolado e comparar objetos, metadados, parâmetros e pixels; manter versões anteriores recuperáveis.
- [ ] Verificar contratos G0/G2, todos os perfis existentes sem regressão, offline, português, teclado e edição por toque conforme G9.
- [ ] Registrar testes, typecheck, build e capturas em `docs/evidencias/g10/`; registrar testes físicos/leituras humanas separadamente.
- [ ] Atualizar o roadmap principal e README com comportamento e formatos implementados; não marcar etapas ou evidências ausentes como concluídas.

**Checkpoint G10:** materiais e SVG integrados ao editor/backup, com comportamento reproduzível e contratos de impressão preservados.

## 5. Estados e retomada

| Subfases | Código/testes | Visual | Dispositivo/papel |
|---|---|---|---|
| G8.1–G10.4 | NOT_RUN — planejamento | NOT_RUN — planejamento | NOT_RUN; teste real depende de ação específica |

Entregar checklist com data/prova por item, arquivos alterados, resultados e pendências, segundo as regras comuns G5–G7. Os diretórios de evidência citados serão criados na execução, com dados fictícios. Nenhuma fase nova está concluída por constar neste documento.
