# G5 — Plano de execução

> Para agentes executores: siga as tarefas e gates na ordem indicada. Não inicie uma integração bloqueada por dependência ou aceite pendente.

**Objetivo:** concluir G5 com criação rápida, ajuste assistido de texto e galeria local, mantendo revisão humana antes de qualquer impressão.

**Fechamento de G5 (25/10/2026):** G5.0–G5.4 implementadas; usuário aprovou G5 como conjunto com “aprovado, salve esses templates”. Typecheck global e build PASS; suíte `npm test` PASS (67/67), incluindo 4 testes focados de `text-fit`. Revisão manual parcial PASS de ajuste assistido, galeria e rota `/print`. Os modelos Caixa e Cópia de Caixa ficam salvos no IndexedDB conforme pedido. G6.1 é a próxima fase planejada, mas ainda não foi iniciada. Consulte as evidências G5.2–G5.4.

**Tech Stack:** React, TypeScript, Vite, Konva, IndexedDB e renderização B1 existentes.

**Especificação:** NIIMBOT_B1_PADRAO_IA.md, requisitos E01–E04 e G5.0–G5.4 em docs/arquivo/ROADMAP_G5_G7.md.

## Estado de entrada

- **G5.0:** concluída e aceita explicitamente pelo usuário em 25/10/2026. O funcionamento offline foi confirmado textualmente pelo usuário. Capturas desktop e 390×844 foram inspecionadas anteriormente, mas seus arquivos e caminhos não foram confirmados localmente; não afirmar que estão arquivadas nem inventar caminhos. Nenhuma impressão física integra esse aceite.
- **G5.1:** o usuário confirmou “ficou bom pode avançar” em 25/10/2026; G5.1 aceita e G5.2 autorizada.
- **G5.2:** implementada e aceita como parte do G5 aprovado pelo usuário em 25/10/2026. Typecheck global/build PASS; `npm test` 67/67 PASS (4 focados para `text-fit`); QuickLabel e PropertiesPanel verificados manualmente, inclusive preservação do texto inviável.
- **G5.3:** galeria implementada e aceita como parte do G5; busca `caixa`, favorito após reload e duplicação verificados. Migração real v5 e preview HTML visual NOT_RUN.
- **G5.4:** `/print` abriu revisão do modelo selecionado e deixou Imprimir desabilitado sem impressora; aceita como parte do G5. Fluxo ponta a ponta completo e captura arquivada NOT_RUN; nenhuma impressão física.
- **Modelos mantidos:** `Caixa` (`36557bbd4b09`) e `Cópia de Caixa` (`031a12fe8ba4`) continuam salvos no IndexedDB por solicitação explícita do usuário.

## Restrições globais

- Preservar toda alteração preexistente e concorrente. Antes de cada tarefa, conferir a árvore suja e limitar as edições aos arquivos atribuídos.
- Não imprimir nem enviar jobs à impressora. A etapa final pode abrir e revisar a confirmação, mas não aciona envio físico.
- Não adicionar API, OAuth, geração de imagem no editor ou chamada externa. Recursos novos devem funcionar localmente.
- Não criar nem executar testes até pedido explícito do usuário. Typecheck, build e diff-check são permitidos. Enquanto os testes exigidos pela fase não forem autorizados e executados, registrar NOT_RUN e não declarar a fase integralmente aceita.
- Não fazer commit, push, publicação ou limpeza da árvore como parte deste plano.
- Guardar evidências reais em docs/evidencias/g5. Só registrar arquivos e caminhos que existam e tenham sido conferidos; não inventar evidências de G5.0.

## Dependências e ondas

| Ordem | Trabalho | Pode ocorrer quando | Bloqueio |
|---|---|---|---|
| Gate 0 | Verificar correções P2/P3 e validar G5.1 manualmente | CONCLUÍDO — usuário confirmou que ficou bom e autorizou avançar em 25/10/2026 | G5.2 liberada |
| Onda 1A | Núcleo puro G5.2 em frontend/src/lib/text-fit.ts | Integrado com `text-fit-canvas.ts`; typecheck focado PASS | Incluída no aceite humano final do G5 |
| Onda 1B | Catálogo local G5.3 em frontend/src/data/starter-templates.ts | Integrado com os demais arquivos da galeria | Incluída no aceite humano final do G5 |
| Onda 2 | Integração e validação de G5.2 | Integração e verificações técnicas/visuais parciais concluídas | Aceita como parte do G5 em 25/10 |
| Onda 3 | Integração e validação de G5.3 | Integração concluída; busca/favorito/duplicação verificados manualmente | Aceita como parte do G5 em 25/10; migração real v5/HTML ainda NOT_RUN |
| Onda 4 | Integração final e aceite de G5.4 | Rota revisada; fluxo completo não executado | G5 aceita; G6.1 planejada, ainda não iniciada |

`text-fit.ts` e a galeria estão integrados. A verificação global atual passa. Migração de banco v5 e preview HTML não foram exercitados manualmente; veja evidências antes de tratar esses pontos como aceitos.

## Gate 0 — validação manual de G5.1

**Estado técnico:** G5.1 passou por revisão visual do usuário e foi aceita em 25/10/2026 (“ficou bom pode avançar”). A criação rápida não foi exercitada de ponta a ponta nesta retomada; sua validação adicional permanece `NOT_RUN`.

**Roteiro para o usuário:**

- Abrir o app em desktop e janela estreita e comparar as três composições: ícone à esquerda, ícone acima e somente texto.
- Usar título CARREGADOR e complemento USB-C · 65 W; voltar aos campos e confirmar que os valores continuam preenchidos.
- Aplicar uma composição, editar seus objetos, salvar e reabrir.
- Confirmar que a prévia das três composições se atualiza imediatamente ao editar título, complemento ou ícone; nenhuma prévia pode permanecer stale.
- Conferir que preview e render aplicado usam as mesmas métricas. O render aplicado usa o padrão Konva.Text lineHeight 1; a prévia deve corresponder a lineHeight 1. O valor 1.2 era a divergência da prévia, não o contrato final.
- Confirmar que o foco permanece contido no diálogo; Escape fecha sem aplicar nem apagar os valores e devolve o foco ao acionador.
- Abrir a ampliação de BitmapPreview e pressionar Escape: somente a ampliação fecha primeiro; a ação não aplica composição nem fecha o diálogo pai nessa primeira tecla.
- Confirmar que o modelo anterior e seu rascunho foram preservados e que a criação rápida usa o perfil 50×30 mm sem converter silenciosamente os demais perfis.
- Informar explicitamente se a etapa foi aceita. A ferramenta CUA/browser está indisponível nesta execução; o agente não deve declarar inspeção visual própria.

**Gate:** concluído para início de G5.2 pelo aceite visual do usuário em 25/10/2026. Validações extras de persistência/offline de G5.1 permanecem sem prova e não foram consideradas comprovadas. G5.2 foi integrada e depois incluída no aceite humano final de G5 em 25/10/2026.

## Onda 1A — núcleo puro de ajuste de texto (G5.2)

**Arquivos:** `frontend/src/lib/text-fit.ts` e `text-fit-canvas.ts`. Núcleo integrado e typecheck focado PASS; veja `docs/evidencias/g5/G5_2.md`.

**Interface esperada:** uma função pura recebe o texto original, a região disponível, propriedades tipográficas e uma função de medição que use as métricas do renderer. Retorna uma sugestão de tamanho/quebra ou um resultado explícito de impossível/falha; nunca grava nem altera o texto de origem.

**Entregas e critérios:**

- Medir com a fonte, estilo e métricas que o renderer realmente usa; a camada de UI aguarda a fonte ou apresenta falha clara.
- Sugerir tamanho e quebras por região, sem abreviar, truncar ou reescrever caracteres, acentos, números ou quebras manuais.
- Respeitar o piso automático de 16 px definido na especificação. Se não couber nesse piso, preservar o conteúdo e retornar aviso para simplificação.
- Não aplicar sugestão automaticamente. O uso da sugestão exige confirmação explícita e continua reversível pela edição/undo existente.
- Reutilizar os limites e avisos do preflight quando integrado; não gravar avisos visuais no bitmap final.

**Estado da onda:** núcleo integrado ao QuickLabel e PropertiesPanel. Typecheck global/build e suíte automatizada PASS (67/67; 4 testes focados). Revisão manual visual QuickLabel/PropertiesPanel PASS parcial; texto inviável permaneceu intacto com aviso. O usuário aceitou G5 como conjunto em 25/10; demais cenários permanecem como pendências de evidência, sem revogar o aceite.

## Onda 1B — catálogo local (G5.3)

**Arquivos relacionados:** `frontend/src/data/starter-templates.ts` e a galeria integrada em `TemplateGallery.tsx`, `TemplateDropdown.tsx`, `db.ts` e `types/project.ts`.

**Interface esperada:** exportar definições locais somente de leitura, com chave estável, nome, categoria e conteúdo-base compatível com o tipo Template existente. Os exemplos não criam IDs persistentes na importação do módulo; a cópia aplicada ganha ID novo na camada de persistência.

**Entregas e critérios:**

- Preparar cinco exemplos locais editáveis: carregador, cabo, caixa, ferramenta e documento, no perfil 50×30 mm.
- Manter conteúdo, arte e miniaturas locais. Conferir licença/atribuição de qualquer recurso incluído; preferir formas e texto originais sem dependência remota ou personagem protegido.
- Manter o catálogo original imutável. Usar ou duplicar um exemplo deve produzir cópia independente.
- Não editar ainda TemplateGallery, TemplateDropdown, db.ts ou types/project.ts; a integração e migração pertencem à Onda 3.

**Estado da onda:** integração feita e aceita como parte do G5 em 25/10. Busca por `caixa`, persistência de favorito após reload e criação de cópia observadas; migração real v5, prévia HTML e outros cenários permanecem como pendências de evidência.

## Onda 2 — integração e validação de G5.2

**Arquivos integrados:** QuickLabelModal, PropertiesPanel, QuickLabel/App e módulos text-fit. `print-preflight.ts` não foi alterado porque a integração não exigiu esse caminho.

**Tarefas:**

- Conectar o módulo de ajuste ao formulário e à edição manual sem alterar texto antes de uma ação explícita do usuário.
- Mostrar sugestão, região/tamanho resultante e ação para aplicar ou cancelar; manter edição posterior e undo.
- Reutilizar o preflight para avisos de texto pequeno, corte e transbordamento.
- Validar os casos de foco, teclado, fonte indisponível, palavra sem espaços, múltiplas linhas, acentos, região estreita e texto inviável.
- Confirmar que texto inviável permanece íntegro e recebe aviso; não reduzir abaixo de 16 px nem produzir bitmap com destaque temporário.

**Aceite G5.2:** conteúdo que cabe recebe sugestão viável; conteúdo que não cabe permanece integral e apresenta aviso; nenhuma sugestão é aplicada sem confirmação. G5.1 deve estar aceita antes do início. G5.3 não integra até G5.2 passar pelo gate da fase.

## Onda 3 — integração e validação de G5.3

**Arquivos previstos:** novo TemplateGallery.tsx; integração controlada em TemplateDropdown.tsx, App.tsx, db.ts e types/project.ts; catálogo da Onda 1B.

**Tarefas:**

- Acrescentar acesso à galeria sem remover a navegação, seleção, importação ou exportação atuais de modelos.
- Exibir miniaturas, busca por nome/categoria, favoritos e ações abrir/duplicar. Tratar galeria vazia, busca sem resultado, miniatura ausente e erro de gravação com mensagem e recuperação.
- Persistir categorias e favoritos de forma compatível com registros antigos. Inspecionar a versão/esquema atual do IndexedDB; dar defaults neutros aos modelos preexistentes e preservar os campos existentes numa falha de migração.
- Ao usar exemplo ou duplicar, criar ID novo e cópia dos recursos; nunca editar o catálogo de origem. Preservar os fluxos de modelo canvas e HTML.
- Validar nomes repetidos, atualização de favoritos, recarga, uso offline após carregar o app e importação/exportação individual. Não usar imagem ou serviço externo.

**Aceite G5.3:** localizar “caixa”, criar e editar uma cópia, salvar e reabrir sem alterar o exemplo original; categorias e favoritos persistem após reload.

## Onda 4 — G5.4 integração final e aceite

**Estado:** Aceite humano do G5 como conjunto recebido em 25/10/2026 (“aprovado, salve esses templates”). Os limites de evidência abaixo permanecem explícitos; G6.1 ainda não começou.

**Fluxo ponta a ponta sem imprimir:** criar → comparar as três composições → aplicar → editar → salvar → localizar na galeria → duplicar → abrir a revisão de impressão. No diálogo, conferir conteúdo e opções; parar antes de qualquer envio.

**Validações de fechamento:**

- Repetir o fluxo com texto excessivo; confirmar preservação do original, sugestão explícita e correção manual antes da revisão.
- Conferir contratos G0/G2: canvas existente, janela de saída B1 de 384 × 240 quando aplicável, bitmap preto/branco de 1 bit, preview correspondente e sem alegação de calibração nova para outros perfis.
- Inspecionar desktop e janela estreita, tema escuro, foco/teclado, estados vazios e falhas de gravação/recursos.
- Executar typecheck e build; registrar avisos existentes sem tratá-los como novos erros.
- Nesta execução o usuário autorizou avançar o G5 completo; a suíte foi executada e passou 67/67, incluindo 4 testes focados `text-fit`. Para tarefas futuras, só adicionar ou executar testes após pedido explícito.
- Guardar capturas, comandos, resultados e notas de aceite em docs/evidencias/g5, usando apenas evidências realmente salvas. Atualizar o estado canônico depois da revisão humana, sem alterar G6 nem declarar impressão física.

**Aceite G5.4:** PASS — o usuário aceitou explicitamente G5 em 25/10/2026. G5.0 mantém a confirmação humana antes de qualquer envio; texto inviável permanece íntegro; revisão da rota abriu sem imprimir. O fluxo integrado completo, visual HTML, migração v5, offline adicional, janela estreita, capturas arquivadas e impressão física continuam `NOT_RUN`. Não imprimir.

## Validações permitidas e registro

Executar cada comando separadamente dentro de frontend, apenas durante a implementação autorizada:

- npm run typecheck — deve terminar com exit 0.
- npm run build — deve terminar com exit 0; anotar avisos conhecidos de caniuse-lite e chunks.
- git diff --check — deve terminar sem erros de whitespace; preservar e reportar avisos de fim de linha existentes.
- Testes automatizados nesta execução — `cd frontend; npm test`: PASS 67/67. A suíte não comprova os casos manuais pendentes, integração com impressora real ou migração v5.

Para cada onda, anotar em docs/evidencias/g5 o escopo, arquivos alterados, resultado de typecheck/build/diff-check, estado de inspeção visual, limitações e aceite. Não transformar “código implementado” em “aceito” sem o gate correspondente.

## Review Focus

- Fonte ainda não carregada ou indisponível: esperar ou apresentar falha clara; não medir com fonte substituta silenciosamente.
- Texto maior que a região no piso de 16 px: preservar conteúdo e alertar; não truncar ou aplicar automaticamente.
- Acentos, números e quebras manuais: preservar texto e ordem ao sugerir tamanho/linhas.
- Palavra longa sem espaços e área estreita: manter texto íntegro, oferecer aviso se não couber.
- Galeria vazia, pesquisa sem resultado, miniatura ausente, erro de armazenamento e registros antigos: permitir recuperação e preservar os modelos existentes.

Quando testes forem autorizados, cobrir esses casos nos módulos e fluxos que os possuem. Até lá, manter qualquer cobertura automatizada como NÃO EXECUTADA.
