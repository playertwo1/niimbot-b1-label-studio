# A2 — Arquivos

**Estado:** Condicional a CPA1. **Checkpoint:** CPA2. **Índice:** [ANDROID](../ANDROID.md).

**Resultado:** backup JSON, PNG e imagens da galeria funcionam no Android, sem depender de download pelo navegador.

**Pré-requisito:** CPA1 aceito.

## Subfases

- [ ] A2.1 Importar o backup JSON do PC.
- [ ] A2.2 Salvar/compartilhar backup JSON pelo Android (hoje `json-file-save.ts` baixa por link do navegador, o que não funciona de forma garantida no WebView).
- [ ] A2.3 O mesmo para PNG (`png-file-save.ts`).
- [ ] A2.4 Importar imagem da galeria.
- [ ] A2.5 Backup ida e volta sem perda.

## Aceite (CPA2)

- Backup JSON do PC importado no Android abre sem erro e mostra o mesmo número de modelos do arquivo.
- Backup JSON exportado no Android e importado de volta restaura todos os modelos, com conteúdo idêntico ao original.
- PNG salvo pelo Android aparece no armazenamento do aparelho e abre num visualizador de imagens com as dimensões do modelo.
- Imagem escolhida na galeria entra no editor com a proporção original.
- Testes do frontend passam.
- Nenhuma impressão automática.
