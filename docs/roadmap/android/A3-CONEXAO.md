# A3 — Conexão

**Estado:** Condicional a CPA1. **Checkpoint:** CPA3. **Índice:** [ANDROID](../ANDROID.md).

**Resultado:** a conexão Bluetooth trata permissão negada, Bluetooth desligado, queda no meio da impressão e segundo plano, sem reenvio automático.

**Pré-requisito:** CPA1 aceito.

## Subfases

- [ ] A3.1 Permissão de Bluetooth negada e revogada: mensagem em português, sem travar.
- [ ] A3.2 Bluetooth desligado: aviso e oferta para ligar.
- [ ] A3.3 Lista de aparelhos mostrando só impressoras Niimbot.
- [ ] A3.4 Queda de conexão no meio da impressão, sem reenvio automático.
- [ ] A3.5 App em segundo plano e retorno, com estado da conexão e da edição preservado.
- [ ] A3.6 Lote de 10 etiquetas com confirmação do usuário.

## Aceite (CPA3)

- Cada cenário A3.1 a A3.5 foi reproduzido no Galaxy S25 Ultra, com mensagem em português exibida e sem travamento.
- Queda durante a impressão: nenhuma etiqueta é reenviada sem nova confirmação do usuário.
- Lista de aparelhos não exibe dispositivos que não sejam impressoras Niimbot.
- Lote de 10 etiquetas impresso somente após confirmação do usuário, com contagem final igual a 10.
- Testes do frontend passam.
- Nenhuma impressão automática.
