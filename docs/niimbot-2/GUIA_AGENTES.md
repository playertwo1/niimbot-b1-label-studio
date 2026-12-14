# Guia de implementação para Codex, Claude Code e Antigravity
- Leia AGENTS.md, CLAUDE.md e NIIMBOT_B1_PADRAO_IA.md integralmente. Respeite delegação e aprovação local. O estudo/roadmap é complementar.
- Leia a PR, a spec N2 correspondente e o estudo upstream. Fixe commits das fontes e verifique código real, versão instalada e licenças; não assuma que recurso upstream é compatível.
- Antes de tocar código: baseline do git/CI, inventário de testes e arquivos, plano em até cinco passos, risco e rollback. Não mexer em outras PRs.
- Implemente menor delta; preserve arquitetura, dados e confirmação humana. Não execute firmware, contorno de RFID nem impressão automática. Use fixtures sintéticas.
- Rode gates do roadmap e evidências específicas da PR. Se houver hardware, somente usuário autoriza a impressão; não declare validação física fictícia.
- Entregue na PR: objetivo, mudanças, arquivos, testes PASS/FAIL/NOT_RUN, evidências, limitações e próximo passo. Commit/push na branch da PR. Só merge se aprovado e regras locais permitirem; não fechar se falhar. Se falhar, comentar motivo exato, tentativa e rollback.
