# Roadmap complementar — NIIMBOT B1 Studio 2.0
Data: 2026-12-14 | Status: PROPOSTA / não implementado.
Ler AGENTS.md, CLAUDE.md, NIIMBOT_B1_PADRAO_IA.md, ROADMAP.md e ESTUDO_UPSTREAM.md desta pasta. Este roadmap não altera nem substitui a fonte única de requisitos. Em conflito, bloquear e reportar. Preservar regras atuais, G0–G10 e Windows portátil.

N2-05 é executada pela etapa Android: ver [docs/roadmap/ANDROID.md](../roadmap/ANDROID.md).

| Etapa | Prioridade | Depende | Entregável |
|---|---|---|---|
| N2-01 | P0 | baseline | auditoria e adaptação NiimBlueLib |
| N2-02 | P0 | N2-01 | telemetria, RFID somente leitura, central de controle |
| N2-03 | P0 | N2-01; integrar N2-02 | sessão de impressão, progresso, recuperação segura, lotes |
| N2-04 | P1 | N2-01/03 | spike transporte Python local opcional |
| N2-05 | P1 | N2-01/03 | Android Capacitor, BLE e offline |
| N2-06 | P2 | baseline; integrar N2-03 | PDF local, ZPL avaliado, imagens e editor |
| N2-07 | estudo bloqueado | nenhuma para leitura | decisão documentada sobre firmware, sem executar |
 
## Ordem e isolamento
1. Baseline e estudo; N2-01 primeiro.
2. N2-02 e N2-03 podem estudar em paralelo, integrar sequencialmente. N2-04/N2-05 só após contrato de impressão estável. N2-06 pode estudar em paralelo, integrar depois.
3. N2-07 é pesquisa exclusivamente documental; não é autorização para mudar firmware/RFID.
4. Cada PR começa em branch própria a partir de main atualizada após dependências. Não fazer merge de especificação vazia como entrega de implementação. Se depender de outra PR, registrar BLOCKED e retomar após merge, sem alterar outras branches.
5. Não criar release, deploy, impressão ou ações físicas automáticas.

## Gates gerais PASS/FAIL
- P0: npm ci, npm run typecheck, npm test, npm run build no frontend; backend uv sync --frozen, uv run ruff check ., uv run mypy app tests daemon.py, uv run python -m unittest discover -s tests -v. Comparar baseline e executar CI real. Não declarar PASS se não executado.
- G0 invariantes: 203 DPI, 1 bit, 384 pontos transversais, 400x240 -> recorte 384x240 sem escala; testar orientação, perfil duplo/cabo, offsets e bitmap revisado igual ao enviado. Preservar backup, IndexedDB, modelos e configurações.
- Segurança: confirmação humana para cada trabalho/lote, nunca reenvio automático incerto, nenhuma impressão ao abrir/parear/reconectar. Dados locais, sem segredos ou clientes em logs, nenhum upload externo por padrão. Hardware ausente = NOT_RUN.
- UX: PT-BR, modo escuro, acessibilidade, preview fiel e testes visuais; preservar fluxo antigo.
- Evidências por etapa em docs/niimbot-2/evidencias/N2-XX.md: SHA baseline/final, fontes fixadas, arquivos, comandos, saída resumida, PASS/FAIL/NOT_RUN/BLOCKED, screenshots quando UI, teste físico separado, riscos e rollback.

## Protocolo para agentes
Ler a PR e sua especificação; estudar arquivos upstream e locais; identificar delta real e riscos; planejar; implementar somente o escopo; testar; revisar diff e segurança. Fazer commits pequenos, push na mesma branch, atualizar a PR com o que mudou e evidências. Se FAIL/BLOCKED, comentar a causa, logs sanitizados, tentativa e próximo passo, manter PR aberta. Merge apenas quando gates aplicáveis e revisão/autorização/regras do projeto permitirem; hardware NOT_RUN não equivale a aprovação física. Após merge confirmado, verificar main e fechamento automático da PR. Não fechar manualmente PR falha.
