# A5 — Entrega

**Estado:** Condicional a CPA2, CPA3 e CPA4. **Checkpoint:** CPA5. **Índice:** [ANDROID](../ANDROID.md).

**Resultado:** APK release assinado e com versão, atualizável por cima sem perder modelos, com instruções curtas no README e compilação no CI.

**Pré-requisito:** CPA2, CPA3 e CPA4 aceitos.

## Subfases

- [ ] A5.1 Decidir onde guardar a chave de assinatura fixa (sem ela no Git).
- [ ] A5.2 APK release assinado e com versão.
- [ ] A5.3 Atualizar por cima sem perder modelos.
- [ ] A5.4 Instruções curtas de instalação e atualização no README.
- [ ] A5.5 Compilação do APK no CI.

## Aceite (CPA5)

- Busca no repositório, incluindo o histórico do Git, não encontra keystore nem senha de assinatura.
- APK release instalado no Galaxy S25 Ultra mostra o número de versão esperado e tem a mesma assinatura das versões anteriores.
- Instalação por cima de versão anterior mantém todos os modelos, com contagem e conteúdo iguais aos de antes.
- Seguir o README do zero reproduz a instalação e a atualização.
- Job do CI gera o APK release e falha se a compilação falhar.
- Testes do frontend passam.
- Nenhuma impressão automática.
