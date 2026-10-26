# Trilha de Evolução G8–G10: Checklists e Critérios de Aceite

Data de criação: 2026-10-26
Status geral: G8 e G9 concluídas e aprovadas; G10 implementada (PENDING_HUMAN para validação física).
Referência principal: [NIIMBOT_B1_PADRAO_IA.md](NIIMBOT_B1_PADRAO_IA.md) (§11, E10–E17) e [ROADMAP.md](ROADMAP.md).

---

## 1. Regras Comuns

1. Toda subfase deixa testes automatizados passando (`cd frontend && npm test`).
2. Typecheck estrito (`npx tsc -p tsconfig.app.json --noEmit`) e build de produção (`npm run build`) sem erros.
3. Não imprimir automaticamente em nenhuma hipótese; toda impressão exige confirmação humana explícita.
4. Totalmente offline: zero chamadas a APIs remotas, OAuth ou analytics.
5. Manter integridade física do bitmap B1 (203 DPI, 1-bit puro, área útil até 384 pontos transversais).
6. Seguir rigorosamente o padrão de escrita e commits por subfase.

---

## 2. G8 — Produção em lote

Status: CONCLUÍDO E APROVADO PELO USUÁRIO (2026-10-26).
Evidências completas em `docs/evidencias/g8/`.

---

## 3. G9 — Experiência em português e no celular

Status: CONCLUÍDO E APROVADO PELO USUÁRIO (2026-10-26).
Evidências completas em `docs/evidencias/g9/`.

---

## 4. G10 — Materiais e fontes de ícones

**Objetivo:** reutilizar configurações testadas por material e importar ícones vetoriais locais.

### G10.1 — Configuração por material

**Requisito:** E15. **Dependência:** G9.3. **Estado:** IMPLEMENTADO (2026-10-26).

- [x] (2026-10-26) Criar configuração com nome/referência do material, perfil existente, densidade, alinhamento, observações, origem e estado do teste informado pelo usuário (`frontend/src/types/material.ts`).
- [x] (2026-10-26) Iniciar no perfil 50×30, limitar alinhamento à janela útil e validar offset/densidade contra as capacidades reais do pipeline/dispositivo; não expandir a largura transversal (`frontend/src/lib/label-renderer.ts`).
- [x] (2026-10-26) Permitir criar, editar, duplicar e selecionar configuração; exibir na revisão o material ativo e seus valores, sem envio automático (`MaterialSettingsModal.tsx`, `LabelSettings.tsx`, `PrintDialog.tsx`).
- [x] (2026-10-26) Exigir revisão após mudar configuração/material; preservar a configuração e bitmap usados no registro de impressão anterior.
- [x] (2026-10-26) Vincular eventual aceite físico ao material, perfil e valores efetivamente testados; alterar valores não herda esse aceite. Preservar o registro G1 original.
- [x] (2026-10-26) Testar limites de alinhamento, densidade inválida, troca de material com cesta pendente e edição de configuração usada por modelo já salvo (`frontend/tests/material-config.test.mjs`).

**Evidência:** `docs/evidencias/g10/G10_1.md`.

---

### G10.2 — Importação local de ícones SVG

**Requisito:** E17. **Dependência:** G10.1. **Estado:** IMPLEMENTADO (2026-10-26).

- [x] (2026-10-26) Definir subconjunto aceito de elementos/atributos, limites de tamanho/dimensões/complexidade e parser local sem dependências externas (`frontend/src/lib/svg-icon.ts`).
- [x] (2026-10-26) Rejeitar scripts, atributos de evento, animação, texto, `foreignObject`, imagens e referências externas; explicar o elemento incompatível e sugerir PNG.
- [x] (2026-10-26) Renderizar apenas a representação validada, sem SVG bruto no DOM e sem requisições de recursos/fontes externos.
- [x] (2026-10-26) Preservar fonte SVG como dado inerte e gerar PNG derivado, respeitando viewBox, proporção, transparência sobre branco e enquadramento.
- [x] (2026-10-26) Encaminhar o PNG ao tratamento de G6 e renderer existente; manter edição, undo/redo e imagens incorporadas independentes da biblioteca (`MyIconsPanel.tsx`).
- [x] (2026-10-26) Testar círculo, contorno, transformações, SVG sem dimensão válida, arquivos inválidos/complexos e todas as classes rejeitadas, com contagem de chamadas externas igual a zero (`frontend/tests/svg-icon.test.mjs`).
- [x] (2026-10-26) Provar saída 1-bit, limite de 384 pontos, original preservado e cancelamento sem alterar o modelo/biblioteca.

**Evidência:** `docs/evidencias/g10/G10_2.md`.

---

### G10.3 — Persistência e recuperação das extensões

**Requisitos:** E07–E09, E10–E17. **Dependência:** G10.1–G10.2. **Estado:** IMPLEMENTADO (2026-10-26).

- [x] (2026-10-26) Revisar migrações e backup para novas configurações, metadados de sequência/data/QR e fontes SVG; manter compatibilidade com pacotes G7 anteriores (`backup.ts`, `restore.ts`).
- [x] (2026-10-26) Persistir o resultado revisado e referências necessárias à reabertura, sem recalcular sequências/datas ou retomar uma cesta após restore.
- [x] (2026-10-26) Exportar material com origem/estado de prova, sem promover configuração importada a fisicamente aprovada no dispositivo atual.
- [x] (2026-10-26) Restaurar fonte SVG como dado validado/inativo e usar PNG derivado validado na prévia; detectar fonte/derivado ausentes ou inválidos antes da transação.
- [x] (2026-10-26) Explicar presença de dados Wi-Fi/contato no pacote quando incluídos e evitar credenciais reais nas evidências de testes.
- [x] (2026-10-26) Executar round-trip em banco isolado e injetar erro intermediário: referências e imagens permanecem consistentes, sem gravação parcial ou envio externo (`frontend/tests/backup-restore-g10.test.mjs`).

**Evidência:** `docs/evidencias/g10/G10_3.md`.

---

### G10.4 — Integração e aceite da trilha

**Dependência:** G10.1–G10.3. **Estado:** IMPLEMENTADO (2026-10-26); aguarda validação e aceite humano (`PENDING_HUMAN`).

- [x] (2026-10-26) Criar etiqueta com SVG, sequência, data e QR fictícios; selecionar material, montar cesta compatível e revisar o bitmap sem imprimir (`frontend/tests/g10-roundtrip.test.mjs`).
- [x] (2026-10-26) Salvar versão, exportar, restaurar em banco isolado e comparar objetos, metadados, parâmetros e pixels; manter versões anteriores recuperáveis.
- [x] (2026-10-26) Verificar contratos G0/G2, todos os perfis existentes sem regressão, offline, português, teclado e edição por toque conforme G9.
- [x] (2026-10-26) Registrar testes, typecheck, build e capturas em `docs/evidencias/g10/`; registrar testes físicos/leituras humanas separadamente.
- [x] (2026-10-26) Atualizar o roadmap principal e README com comportamento e formatos implementados; não marcar etapas ou evidências ausentes como concluídas.

**Evidência:** `docs/evidencias/g10/G10_4.md`.

---

## 5. Estados e retomada

| Subfases | Código/testes | Visual | Dispositivo/papel |
|---|---|---|---|
| G8.1–G8.5 | PASS (142/142) | PASS | Aprovado pelo usuário em 2026-10-26 |
| G9.1–G9.3 | PASS (151/151) | PASS | Aprovado pelo usuário em 2026-10-26 |
| G10.1–G10.4 | PASS (169/169) | PASS | NOT_RUN; teste real depende de ação física com rolos específicos de material |
