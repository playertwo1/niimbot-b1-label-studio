# A4 — Conforto

**Estado:** Condicional a CPA1. **Checkpoint:** CPA4. **Índice:** [ANDROID](../ANDROID.md).

**Resultado:** uso confortável no celular: o gesto voltar, o teclado, a rotação e as barras do sistema não atrapalham a edição, as fontes funcionam sem internet e o app tem ícone e tela de abertura próprios.

**Pré-requisito:** CPA1 aceito.

## Subfases

- [ ] A4.1 Botão/gesto voltar fecha o modal antes de sair do app.
- [ ] A4.2 Teclado não cobre o campo em edição.
- [ ] A4.3 Rotação preserva a edição.
- [ ] A4.4 Barras do sistema não cobrem controles.
- [ ] A4.5 Fontes funcionam sem internet (hoje vêm do Google Fonts).
- [ ] A4.6 Ícone e tela de abertura próprios.

## Aceite (CPA4)

- Com um modal aberto, o gesto voltar fecha só o modal; o app só sai a partir da tela principal.
- Com o teclado aberto, o campo em edição continua visível em todas as telas com texto, verificado por captura de tela.
- Depois de girar o aparelho e voltar à orientação original, textos e posições dos objetos são idênticos aos de antes.
- Nenhum botão ou campo fica coberto pelas barras de status ou de navegação, verificado por captura de tela.
- Com o modo avião ligado, o editor abre e renderiza as fontes do modelo, e a prévia bate com a versão online.
- A instalação mostra ícone e tela de abertura próprios, sem o ícone padrão do Capacitor.
- Testes do frontend passam.
- Nenhuma impressão automática.
