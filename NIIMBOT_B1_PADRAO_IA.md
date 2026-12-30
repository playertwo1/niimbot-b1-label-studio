# NIIMBOT B1 — Padrão Mestre de IA, Design e Impressão

> **Versão:** 3.2 · **Data:** 02/12/2026 · **Status:** Migração para Rust encerrada (§12); entrega do pacote portátil do Windows com daemon. Anterior: Trilha completa G0–G10 implementada em código e aceita pelo usuário no software (169 testes PASS, typecheck/build PASS). Impressão física permanece sob controle e demanda do usuário ao operar a impressora real. Os modelos `Caixa` e `Cópia de Caixa` permanecem no IndexedDB conforme pedido. Evidências e limites em ROADMAP.md e docs/arquivo/ROADMAP_G8_G10.md.
> **Agentes-alvo:** OpenAI Codex, Claude Code e Google Antigravity.
> **Projeto-base:** https://github.com/albznw/niimbot-label-designer (licença MIT).
> **Objetivo:** evoluir o editor existente para criação de **ícones e etiquetas assistida por IA**, garantindo que o resultado realmente fique legível no **NIIMBOT B1**. Este documento é a fonte única de requisitos de produto e impressão.

---

## 1. Contrato de execução para qualquer agente

1. **Leia este documento integralmente** antes de planejar ou alterar arquivos. Faça primeiro uma inspeção do estado atual do repositório, das dependências, do fluxo canvas → bitmap → impressão e dos testes existentes. Não presuma que a aplicação está igual à versão pesquisada.
2. **Não reescreva o aplicativo, exceto pela migração para Rust autorizada na [§12](#12-migração-para-rust--r0-a-r6).** Para G0–G10 e qualquer trabalho fora da §12, aproveite React, TypeScript, Vite, Konva, IndexedDB e `@mmote/niimbluelib`; backend FastAPI é opcional. A reescrita em Rust só ocorre pelas subfases R1–R6, uma por pedido, e o runtime antigo permanece intocado até o aceite de R6. Preserve funcionamento offline das funções que já existem.
3. **Respeite as instruções existentes.** O projeto original já possui `CLAUDE.md` com regras próprias, inclusive uso de subagentes. Não apague nem substitua esse arquivo. Se houver conflito entre regras do repositório, documento técnico e pedido atual, aponte-o e solicite decisão antes de mudança destrutiva.
4. **Trabalhe em etapas pequenas**, com um objetivo verificável por etapa, diff delimitado e testes. Não inclua funcionalidades fora do escopo sem justificativa e aprovação.
5. **Nunca invente suporte ou resultados.** Diferencie: confirmado pela documentação, confirmado pelo código, simulado em preview e verificado em impressão física. Não diga “funciona no B1” sem teste na impressora real.
6. **Nunca execute impressão sem ação explícita do usuário.** Não mude firmware ou contorne restrições do papel/RFID. Não transmita documentos, imagens ou dados pessoais a serviços de IA sem consentimento claro.
7. **Chaves de API devem permanecer secretas:** não expor no navegador, IndexedDB, logs ou Git; preferir um endpoint protegido no servidor quando usar um serviço externo de geração.
8. **Interface:** preservar o modo escuro do editor; etiquetas e prévias representam o papel em branco e a impressão somente em preto.
9. **Entrega de cada etapa:** resumo do que mudou, arquivos, testes executados e resultados, pendências, evidências visuais e próximo menor passo possível.

### Formato obrigatório de resposta dos agentes

```text
ETAPA: <nome e objetivo>
ESTADO ATUAL: <fatos observados no repositório>
HIPÓTESES/RISCOS: <o que ainda não foi verificado>
PLANO: <até 5 ações, na ordem>
ALTERAÇÕES: <arquivos modificados e razão>
VALIDAÇÃO: <comandos, testes, prévias, limites>
RESULTADO: <concluído / parcialmente concluído / bloqueado>
PRÓXIMA AÇÃO: <uma ação específica>
```

---

## 2. Fonte de verdade: hardware e geometria

| Item | Regra para o B1 |
|---|---|
| Tecnologia | Impressão térmica direta, sem cartucho de tinta |
| Resolução | **203 DPI**, aproximadamente **8 pontos/mm** |
| Cores da matriz de impressão | **1 bit** por pixel: preto ou branco; sem cinza real |
| Cabeça de impressão | **384 pontos ≈ 48 mm úteis** |
| Etiqueta inicial do MVP | **50 × 30 mm** (perfil existente do projeto) |
| Canvas físico lógico existente | **400 × 240 px** (50 × 30 mm a 8 px/mm) |
| Matriz de saída-alvo para o B1 | **384 × 240 px** (48 × 30 mm úteis), respeitando orientação |
| Margem segura inicial | **16 pontos ≈ 2 mm dentro da área efetivamente imprimível**, ajustável por calibração |
| Outras etiquetas | Somente depois de confirmar dimensões físicas do rolo, perfil e orientação |

### ⚠️ Ponto crítico identificado no código do projeto-base

Em `frontend/src/types/label.ts`, o perfil `simple-50x30` declara **400 × 240 px**. Em dispositivos B1, a cabeça comporta **384 pontos transversalmente**. Isso **não prova, sozinho, que a aplicação atual falha**: é preciso rastrear o encode, a orientação, eventual recorte e o comportamento real.

**Regra técnica de correção:** não simplesmente redimensionar 400 → 384, pois isso pode alterar a escala horizontal e distorcer círculos, ícones e letras. Manter o sistema de coordenadas em **8 px/mm**; escolher e documentar uma janela imprimível de 384 pontos dentro dos 400 pontos físicos (como ponto de partida, 8 px de cada lado), com deslocamento calibrável após teste. Alternativamente, trabalhar diretamente em 384 × 240 na etapa final sem esticar a arte. O mapeamento **visualização → saída → papel** deve ser rastreável e testado.

**Orientação:** a dimensão que atravessa a cabeça de impressão nunca pode exceder 384 pontos. Verificar `printDirection`, rotação e recorte antes de enviar ao encoder. Etiquetas especiais/duplas não devem herdar cegamente a estratégia de 50 × 30 mm.

**Calibração inicial:** imprimir UMA grade de teste com bordas, marcas centrais, escalas em milímetros e textos pequenos; medir corte, deslocamento e espessura. Salvar offset/configurações por perfil. Os valores 16 px de margem e janela central são **pontos de partida de projeto, não garantias do fabricante**.

---

## 3. Padrão de qualidade visual: ícones que sobrevivem à impressão

### 3.1 Estilo-padrão `B1-CLEAN`

- Ícone **preto puro `#000000`** sobre **branco puro `#FFFFFF`**, sem transparências intermediárias no bitmap final.
- Composição flat, alto contraste, fundo liso, de preferência **silhueta ou line art simplificada**.
- **Um conceito visual por ícone.** Eliminar cabelo/pelos finos, olhos minúsculos, texturas, brilhos, sombras, gradientes, 3D, fotografias e decoração excessiva.
- Linhas importantes: **mínimo inicial de 2 pontos físicos**, **preferir 3–4 pontos** quando o ícone ficar pequeno. Espaços internos e aberturas: **preferir pelo menos 3–4 pontos** para não se fecharem com calor/bleed. São metas de design **a validar fisicamente**, não limites universais do hardware.
- Priorizar **formas preenchidas sólidas** com vazios amplos quando outline ficar frágil; cantos e curvas precisam continuar identificáveis na visualização a 100% dos pixels reais.
- Evitar mais de três camadas visuais ou muitos detalhes simultâneos. Se o assunto for complexo, oferecer uma versão simbólica mais simples.
- Não usar emojis como substitutos de ícones: a aparência depende da fonte, da plataforma e do processo de rasterização.
- Vetores SVG são bem-vindos como **fonte editável**, mas a impressora recebe **bitmap monocromático no tamanho exato da saída**. SVG sozinho não é instrução para a impressora.

### 3.2 Texto e hierarquia

- **Não pedir à IA de imagem que desenhe o texto final da etiqueta.** Gere apenas o ícone; texto deve continuar como objeto de texto **editável** no editor, para não perder nitidez nem criar erros ortográficos.
- Usar fontes sem serifa, corpo normal/semibold/bold, que mantenham boa separação entre caracteres. Evitar light, thin, condensadas extremas, script e ornamentos.
- Metas iniciais para 50 × 30 mm: **título 24–36 px; texto principal 18–24 px; texto secundário preferencialmente ≥16 px** na matriz final. Testar a altura real de glifos após rasterização; tamanho CSS/fonte não equivale automaticamente à altura impressa.
- Priorizar 1–2 linhas curtas, espaçamento generoso e palavras-chave. Reduzir conteúdo antes de reduzir fonte.
- Alinhar em coordenadas inteiras quando possível; evitar contornos ou fontes que gerem traços de 1 ponto no bitmap final.
- **Não produzir etiquetas com informação crítica minúscula.** Se não couber, propor etiqueta maior ou simplificar o conteúdo.

### 3.3 Rasterização obrigatória

1. Receber SVG/PNG em boa resolução, ou ícone existente de biblioteca permissiva, mantendo proporções.
2. Converter/adequar ao tamanho físico final **sem alongamento não proporcional**; posicionar em coordenadas alinhadas à grade de pontos.
3. Compor fundo branco; converter para luminância; **binarizar apenas no fim** (preto/branco). Evitar múltiplos ciclos de redimensionamento e compressão com perdas (JPG/JPEG).
4. Para **ícones, textos, QR Codes e códigos de barras**, usar limiar (`threshold`) ou vetor rasterizado com bordas limpas. **Não aplicar dithering em códigos ou tipografia.**
5. Para imagens fotográficas importadas, oferecer opcionais `Atkinson`, `Floyd–Steinberg` e `ordered`, com comparação lado a lado; informar que meio-tom por pontos geralmente piora ícones pequenos.
6. Exibir **preview 1:1 em pontos reais** e preview ampliado com interpolação *nearest-neighbor*; a prévia bonita em alta resolução NÃO é prova da qualidade impressa.
7. Validar dimensões, proporção, orientação, margem e conjunto exato de valores de saída `{0,255}`. Somente então habilitar a ação de impressão.

> O projeto-base **já implementa** conversão para bitmap e algoritmos `threshold`, Floyd–Steinberg, Atkinson e ordered em `frontend/src/lib/label-renderer.ts`. **Reutilize-os antes de criar outro pipeline.** Verifique o comportamento do threshold e a máscara por região em testes.

### 3.4 QR Code e código de barras

- Criar códigos por biblioteca especializada, nunca por gerador de imagem artística.
- QR Code: fundo branco, módulos pretos, sem distorção e **zona livre de 4 módulos em cada lado**, conforme DENSO WAVE. Começar com **≥3 pontos de impressora por módulo** como *meta conservadora de teste*, ampliando se leitura falhar; esse valor é uma escolha nossa, não especificação universal.
- Usar payload curto quando possível. Validar leitura por celular e por múltiplas tentativas após impressão real.
- Em código de barras, manter barras e espaços com largura inteira em dots; validar leitor, quiet zones e simbologia conforme biblioteca/especificação escolhida.

---

## 4. MVP do editor com IA — escopo estrito

**A IA auxilia o desenho; nunca deve ser obrigatória para editar ou imprimir.** Começar com biblioteca de ícones gratuitos (quando adequados) e suporte de importação manual para garantir um fluxo funcional mesmo sem API.

**Fase 0 — Diagnóstico e qualidade, antes da IA:**
- Mapear arquivos existentes e demonstrar fluxo de render/impressão.
- Testar diferença 400/384, alinhamento, rotação, corte, margens e preview 1-bit.
- Criar fixtures de teste: texto, silhueta, contorno, círculo, grade, QR Code, alta ocupação preta.

**Fase 1 — Ícone assistido por IA (primeiro MVP funcional):**
- Nova área discreta **“Criar ícone com IA”** no editor.
- Campo de descrição em português, escolha de estilo (`silhueta`, `contorno grosso`, `pictograma`), nível de simplificação e **3 variações**.
- Pipeline de adequação para B1: proporção → fundo branco → monocromático → remoção de pontos isolados quando seguro → preview real.
- Ao escolher variante: inserir imagem **como objeto editável de posição e tamanho** no canvas, sem substituir texto existente. Guardar o prompt e parâmetros associados ao projeto; oferecer importação local como fallback.
- Provedor de imagem intercambiável, **sem acoplar o projeto a Codex, Claude ou Antigravity**; esses são agentes de desenvolvimento, não necessariamente serviços de geração de imagens.

**Fase 2 — Compor etiqueta com IA (apenas depois da Fase 1 testada):**
- Usuário digita “Etiqueta para carregador USB-C, com ícone de raio e texto CARREGADOR”.
- IA propõe layout como **objetos estruturados** do editor (ícone, texto, coordenadas, dimensões), não como imagem inteira contendo letras.
- Salvar template, permitir edição manual e apresentar alertas de legibilidade antes de imprimir.

**Fora do escopo inicial:** contas de usuário, assinatura, marketplace, geração em massa, impressão automática, refazer backend inteiro, mudar firmware, suporte irrestrito a todos os modelos NIIMBOT.

---

## 5. Critérios objetivos de aceite (Definition of Done)

- [ ] Agente inspecionou o `CLAUDE.md` e os arquivos reais antes de alterar o código; não sobrescreveu regras existentes.
- [ ] Para 50 × 30 mm, saída B1 tem **largura transversal ≤384 pontos**, geometria preservada e orientação correta.
- [ ] Não há pixels cinzentos na saída monocromática; preview pixel-perfect coincide com bitmap enviado à impressora.
- [ ] Testes cobrem composição de fundo transparente sobre branco, proporção, crop/offset, pixels críticos, rotação e 1-bit.
- [ ] Ícones de teste continuam reconhecíveis em tamanho final: gato, caixa, cabo USB, ferramenta e documento; versão complexa é simplificada automaticamente ou alertada.
- [ ] Títulos/legendas não ultrapassam área segura; a ferramenta sinaliza texto muito pequeno ou transbordando.
- [ ] QR Code é criado por biblioteca, preserva quiet zone e tem caso de teste de leitura física.
- [ ] Interface continua editável sem IA e nenhum segredo de API é exposto no frontend.
- [ ] `cd frontend && npx tsc --noEmit` passa; `cd frontend && npm run build` passa; testes existentes e novos passam.
- [ ] Agente relata separadamente testes **simulados** e impressão **real** no B1. Se não tiver acesso à impressora, marcar validação física como **PENDENTE**, nunca **PASS**.

**Protocolo de teste físico:** começar com 1 folha de calibração em densidade padrão do dispositivo; comparar contorno 1/2/3/4 dots, negativo branco sobre preto, 3 tamanhos de letra, QR e 3 ícones. Anotar rolo utilizado, perfil, densidade, corte, orientação e fotos; alterar uma variável de cada vez. Densidade não substitui bom desenho e depende do papel.

---

## 6. PROMPT MESTRE — copiar para Codex, Claude ou Antigravity

```text
Você vai trabalhar no projeto “NIIMBOT B1 AI Label Studio”, derivado de:
https://github.com/albznw/niimbot-label-designer

Leia integralmente NIIMBOT_B1_PADRAO_IA.md. Ele é a especificação única de
produto, geometria, qualidade de impressão e critérios de aceite. Leia também
as instruções já existentes no repositório (incluindo CLAUDE.md e AGENTS.md,
quando houver). Não as sobrescreva.

OBJETIVO DESTA SESSÃO: [COLOCAR UMA ÚNICA TAREFA OU FASE AQUI]

Regras inegociáveis:
- B1: 203 DPI, 8 dots/mm, cabeça 384 dots/48 mm, impressão 1-bit.
- Etiqueta 50x30: diferenciar canvas físico lógico 400x240 de saída útil
  384x240; investigar pipeline real e preservar escala, orientação e margens.
- Priorizar legibilidade e silhuetas/traços robustos a 203 DPI.
- Usar tecnologia e renderizador atuais sempre que possível.
- Textos separados de imagens geradas; QR/barcode por biblioteca.
- Nenhuma impressão automática, nenhuma API key exposta e nenhum redesign geral.
- Não afirmar teste físico sem impressão física.

MODO DE TRABALHO:
1. Inspecione repositório e estado do git; liste observações verificadas.
2. Faça plano curto e delimite arquivos; aponte qualquer conflito de instruções.
3. Execute apenas a fase autorizada, em passos pequenos e reversíveis.
4. Rode typecheck, build e testes pertinentes; confira os diffs.
5. Entregue resultado no formato de resposta obrigatório do documento.

Se faltar acesso ao hardware ou provedor de IA, deixe interface mockável,
valide com fixtures e reporte explicitamente o que ficou pendente.
```

### Tarefa recomendada para a primeira sessão (igual para os três agentes)

```text
OBJETIVO DESTA SESSÃO: FASE 0 — AUDITORIA SEM IMPLEMENTAÇÃO.
Mapeie a arquitetura do projeto-base, leia instruções e examine o caminho
canvas → renderização 1-bit → codificação → impressão. Investigue o perfil
50x30 que declara 400x240 frente à cabeça B1 de 384 dots. Entregue um
plano de correção com menor impacto, estratégia de calibração e testes,
sem modificar código nem iniciar integração de IA nesta sessão.
```

### Prompts curtos para uso futuro

**Solicitar um ícone à IA generativa de imagem:**

```text
Crie APENAS UM ÍCONE de [OBJETO] para etiqueta NIIMBOT B1, impressora
térmica monocromática 203 DPI. Pictograma minimalista e imediatamente
reconhecível, preto #000000 em fundo branco #FFFFFF, silhueta simples
ou contorno bem espesso, poucos elementos, formas fechadas e vazios amplos.
Sem texto, letras, números, degradê, cinza, cor, sombra, 3D, textura,
fotografia, cenário, moldura ou decoração. Centralize o símbolo com respiro.
Desenhe para continuar legível depois de reduzir e binarizar a aproximadamente
8 pontos/mm. Entregue imagem de alto contraste e mantenha o vetor como fonte
se esse formato for realmente suportado pela ferramenta.
```

**Solicitar composição de etiqueta (depois da Fase 2):**

```text
Prepare uma composição editável para etiqueta NIIMBOT B1, usando o perfil e as dimensões do canvas informados pelo editor, com:
- título exato: "[TEXTO]"
- símbolo: [OBJETO]
- complemento (se houver): "[TEXTO]"

Siga NIIMBOT_B1_PADRAO_IA.md. Planeje objetos de texto editáveis e slots de
ícone separados, com hierarquia forte e margens seguras. Cada slot de ícone
deve ter uma descrição curta e dimensões próprias. Não desenhe texto nos
ícones e não crie a etiqueta como imagem completa.
Use em `canvas.width` e `canvas.height` as dimensões exatas informadas pelo editor; os números abaixo são apenas ilustrativos.

Na mesma resposta, entregue dois resultados independentes:
1. Um bloco JSON puro e válido com o layout, seguindo a estrutura abaixo. O usuário copiará somente esse bloco para o editor; não inclua imagens, anexos, URLs, base64 ou dados PNG dentro do JSON.
2. Para cada objeto `type=icon` descrito nesse JSON, gere de verdade e anexe um arquivo PNG separado, identificado claramente pela ordem e pela descrição do slot. Não substitua a geração da imagem por uma descrição textual. Se não conseguir gerar ou anexar algum PNG, informe qual slot ficou sem imagem; o usuário poderá usar o prompt alternativo individual do app.

A NIIMBOT B1 é térmica, 203 DPI (aproximadamente 8 dots/mm), e recebe bitmap 1-bit preto/branco; a área útil pode chegar a 384 × 240 dots. Para cada PNG, respeite as dimensões e a proporção do respectivo slot e simplifique a forma para que seja legível no tamanho final. Use alto contraste, símbolo preto puro sobre fundo branco puro, centralize-o com margem branca e mantenha traços importantes e vazios internos de pelo menos 3–4 dots quando possível. Não use dithering, cinza, sombra, gradiente, transparência ou detalhes finos. Cada PNG é somente o ícone, nunca a etiqueta completa, e não deve conter texto.

Entregue primeiro o objeto JSON cru e independente, sem cercas Markdown nem texto ao redor; em seguida, anexe os PNGs separados, na ordem dos slots. Identifique cada anexo somente fora do objeto JSON, pela ordem e pela descrição do slot. Nunca embuta os PNGs ou suas identificações dentro do JSON. Use JSON válido nesta estrutura:
{"version":1,"canvas":{"width":400,"height":240},"objects":[{"type":"icon","description":"[OBJETO]","x":16,"y":16,"width":64,"height":64},{"type":"text","x":96,"y":24,"width":288,"height":48,"text":"[TEXTO]","fontSize":28,"fontStyle":"bold","align":"left"}]}
```

**Fluxo manual G4 — layout JSON e PNGs por slot na mesma interação:**

1. No modal de composição, descreva a etiqueta e copie o prompt completo. `buildLabelCompositionPrompt` solicita, na mesma interação externa do ChatGPT, um bloco JSON independente e um PNG real anexado para cada objeto `type=icon`; o bloco JSON não contém os PNGs.
2. Cole o prompt no ChatGPT externo. Copie somente o bloco JSON puro de layout, sem cercas Markdown ou texto ao redor, e cole-o no modal para validação e identificação dos slots.
3. Salve manualmente cada PNG anexado na resposta e importe-o no slot correspondente, conferindo a ordem e a descrição. Cada imagem deve ser um único ícone original, adequado à conversão B1: térmica 203 DPI (~8 dots/mm), bitmap 1-bit preto/branco, área útil até 384 × 240 dots, proporção e dimensões do slot, forma legível em tamanho final, alto contraste, centralização, margem branca e traços/vazios de pelo menos 3–4 dots quando possível. Sem dithering, cinza, sombra, texto, detalhes finos ou etiqueta completa.
4. Se o ChatGPT não gerar ou anexar uma imagem para algum slot, use o prompt individual de PNG disponível no modal como alternativa manual; gere/salve o PNG no ChatGPT externo e importe-o no slot correspondente.

O prompt principal pede JSON e anexos de imagem na mesma resposta, mas cada PNG permanece separado do bloco JSON para que o parser receba somente o layout. A geração, os anexos e o salvamento são manuais no ChatGPT externo; o editor não chama serviços de imagem e não usa API/OAuth. Este fluxo não comprova geração/importação real, legibilidade física ou impressão.

---

## 7. Como aplicar o mesmo padrão em cada agente

- **Codex:** manter este arquivo na raiz ou em `docs/` do clone; no começo da sessão colar o **Prompt Mestre** e referenciar seu caminho. `AGENTS.md` pode conter, futuramente, apenas um ponteiro para este documento.
- **Claude Code:** o repositório-base já inclui um `CLAUDE.md` detalhado. **Não substituir.** Referenciar este padrão na tarefa; se futuramente for necessário incluir um ponteiro, revisar o arquivo existente e acrescentar uma única linha compatível.
- **Google Antigravity:** usar o **Prompt Mestre** e apontar para o documento no projeto. Regras persistentes podem ficar em `AGENTS.md`/`GEMINI.md`, mas evitar três cópias independentes do conteúdo; todas devem encaminhar a esta única especificação.

**Política de sincronização:** qualquer alteração de dimensão, algoritmo, qualidade ou aceite é feita **primeiro neste arquivo**, com versão/data; os três agentes seguem a mesma regra. Anotar evidências e decisões, não reescrever especificações com base em memória da conversa.

---

## 8. Fontes e evidências consultadas (17/10/2026)

**Hardware e protocolo**
1. NIIMBOT Brasil, especificação B1 (203 DPI, térmica, até 50 mm de etiqueta): https://www.niimbot.com.br/produto/impressora-niimbot-b1-bluetooth-1-rolo.html
2. NIIMBOT Community Wiki, modelos (B1 203 DPI, cabeça 48 mm/384 px): https://printers.niim.blue/hardware/models/
3. `JeisonSDC/niimbot`, exemplo B1/50×30 de 384×240, limiar 1-bit, offset: https://github.com/JeisonSDC/niimbot
4. `slastra/nblib`, observações detalhadas de largura, alinhamento e direção: https://github.com/slastra/nblib
5. `MultiMote/niimblue-node`, exemplo `--label-width 384 --label-height 240`: https://github.com/MultiMote/niimblue-node

**Código-base, previsualização e imagem**
6. Projeto-base e README: https://github.com/albznw/niimbot-label-designer
7. Perfil 50×30 = 400×240: https://github.com/albznw/niimbot-label-designer/blob/main/frontend/src/types/label.ts
8. Algoritmos de conversão 1-bit: https://github.com/albznw/niimbot-label-designer/blob/main/frontend/src/lib/label-renderer.ts
9. Instruções existentes do projeto: https://github.com/albznw/niimbot-label-designer/blob/main/CLAUDE.md
10. `Keralots/LabelDesk`, exemplo independente de preview 1-bit, ajuste de threshold/dither e exportação: https://github.com/Keralots/LabelDesk

**Comunidade / boas práticas**
11. Reddit r/niimbot — relato real de imagem ruim em B1 e sugestão 384×240 P&B: https://www.reddit.com/r/niimbot/comments/1t4fts0/quality_sucks_and_i_dont_know_what_to_do/
12. Reddit r/thermalprinting — curvas, traços grossos, textos pequenos e 203 DPI: https://www.reddit.com/r/thermalprinting/comments/1sgt3i6/why_is_it_so_low_qualitypixelated/
13. Reddit r/printers — espessura de detalhes, contraste e problemas de dithering: https://www.reddit.com/r/printers/comments/1td3yj7/can_a_thermal_printer_do_this/
14. DENSO WAVE, área livre de QR = 4 módulos: https://www.qrcode.com/en/howto/code.html/index.html
15. Google Material Design Icons, tamanhos e desenho de pictogramas: https://developers.google.com/fonts/docs/material_icons

**Persistência de instruções por agente**
16. OpenAI Codex, AGENTS.md: https://github.com/openai/codex/blob/main/docs/agents_md.md
17. Anthropic, CLAUDE.md: https://support.claude.com/en/articles/14553240-give-claude-context-claude-md-and-better-prompts
18. Google Antigravity, Rules e GEMINI.md: https://www.antigravity.google/docs/commands/learn/

**Interpretação:** fatos de hardware, código e requisitos oficiais têm precedência sobre relatos de usuários. As medidas de **margem segura, espessura, fontes e tamanho de módulo** neste documento são **parâmetros de partida a confirmar na sua unidade e no seu papel**, não especificações do fabricante.

---

## 9. Próxima ação original — registro de 17/10/2026

Executar **somente a Fase 0 — auditoria sem implementação**, usando o prompt pronto da seção 6 no clone do projeto-base. Após validar a geometria e o caminho de impressão, implementar a Fase 1 em uma alteração pequena e verificável.

Esta seção preserva a orientação inicial. Para retomar o projeto, consultar o estado atual e a próxima subfase no [ROADMAP.md](ROADMAP.md).

---

## 10. Evolução de uso diário — G5 a G7

**Origem:** em 24/10/2026, o usuário pediu um roadmap com fases, subfases e checklists para as seis melhorias propostas e a correção da rota de impressão. O pedido autoriza o planejamento documental. A implementação de cada subfase e qualquer impressão física dependem de pedido próprio. Ordem e provas: [roadmap detalhado G5–G7](docs/arquivo/ROADMAP_G5_G7.md).

### 10.1 Requisitos de produto

| ID | Requisito |
|---|---|
| E01 — Impressão por ação humana | Abrir `/print`, receber uma solicitação remota, conectar/reconectar a impressora ou restaurar dados prepara a revisão. O envio físico ocorre pelo botão de impressão, com arte, quantidade, densidade e perfil visíveis. O clique para um lote vale somente para as linhas e quantidades revisadas. Falha ou reconexão exige nova ação; não repetir envio automaticamente. |
| E02 — Criação rápida | No perfil `simple-50x30`, preencher título, complemento opcional e ícone opcional; comparar três composições locais: ícone à esquerda, ícone acima e somente texto. Criar objetos separados e editáveis. A prévia não altera o modelo aberto; aplicar requer ação explícita e respeita o rascunho existente. |
| E03 — Texto assistido | Sugerir quebra de linha e tamanho segundo §3.2, medindo a fonte efetivamente carregada. Preservar o texto exato, acentos e intenção do usuário. Nas sugestões automáticas, o piso é 16 px; se não couber, avisar e pedir simplificação. Alterações sugeridas só entram ao aplicar. A edição manual e o aviso de tamanho pequeno continuam disponíveis. |
| E04 — Galeria de etiquetas | Miniaturas, busca por nome/categoria, favoritos e duplicação. Catálogo inicial com carregador, cabo, caixa, ferramenta e documento; modelos locais, editáveis e com recursos de licença compatível e atribuição quando necessária. Selecionar um exemplo cria cópia independente; atualizar o catálogo não sobrescreve modelos do usuário. |
| E05 — Meus ícones | Biblioteca local persistente de PNGs importados: nome, categorias, favoritos, original, parâmetros de tratamento e prompt/metadados quando fornecidos. Buscar e inserir em qualquer modelo compatível como objeto editável. Ícones usados permanecem incorporados ao modelo; excluir o item da biblioteca não apaga imagens de etiquetas existentes. Não declarar que um PNG foi gerado pelo ChatGPT sem essa informação. |
| E06 — Preparação de PNG | Comparar original e resultado B1 no tamanho final do objeto. Oferecer recorte, enquadramento proporcional, limiar existente e engrossamento opcional de 0, 1 ou 2 pontos de saída, com original preservado e opção de restaurar ajustes. Reprocessar sempre a partir do original: fundo branco → escala proporcional → limiar único → engrossamento opcional na máscara binária. Engrossar apenas o ícone selecionado; não aplicar a texto, QR ou código de barras. Mostrar quando vazios se fecham ou conteúdo alcança o limite. Reusar o renderizador e o contrato G0/G2, sem dither para ícones. Preview 1:1 significa pontos da saída, não tamanho físico garantido na tela. |
| E07 — Backup completo | Exportar um pacote local JSON versionado com modelos canvas/HTML, PNGs originais e tratados, rascunhos, biblioteca pessoal, metadados, versões e configurações locais elegíveis. Histórico de impressão e endereço do relay são opções explícitas. Não exportar segredos nem permissões de dispositivo. A exportação individual de modelos continua disponível. |
| E08 — Restauração | Validar integralmente o pacote antes da gravação, mostrar conteúdo e conflitos e permitir cancelar. Padrão: adicionar cópias com remapeamento consistente de IDs e referências; substituir exige escolha explícita com cópia de recuperação. Usar transação atômica para evitar restauração parcial. Versão desconhecida, recurso ausente, perfil não suportado ou falta de espaço resulta em erro explicado e preservação dos dados atuais. Importar configuração não conecta relay ou impressora nem imprime. A calibração importada preserva origem e estado, sem receber aceite físico novo. |
| E09 — Versões de modelos | Criar uma versão na gravação explícita e antes de restaurar/substituir um modelo. Guardar objetos, imagens e parâmetros necessários à reabertura; comparar por data, miniatura e nome. Restaurar cria uma nova versão e preserva a anterior. Rascunhos não geram uma versão por tecla. Retenção e limites de armazenamento precisam ser definidos e exibidos em G7.3 antes de qualquer descarte automático. |

### 10.2 Limites e aceite

- Aplicam-se a geometria do §2, a qualidade do §3 e os critérios do §5. A nova trilha inicia no perfil 50×30 mm; demais perfis existentes devem continuar abrindo sem regressão, mas não recebem novas alegações de calibração.
- Os recursos novos funcionam localmente e offline após carregar a aplicação. O fluxo ChatGPT permanece externo e manual: copiar prompt, gerar no ChatGPT e importar PNG. Composição rápida e texto assistido não chamam IA ou serviços externos.
- A interface preserva o tema escuro. Novos textos de interface são em português; papel e bitmap final permanecem branco/preto. Cada formulário mostra estados vazio, inválido, em processamento, falha e sucesso, com operação por teclado e foco nos diálogos.
- Aprovação G1 permanece registrada como foi fornecida. Legibilidade física de ícones, fotos e verificações ainda ausentes continuam com seu estado real; uma nova fase não as marca como realizadas.
- Cada subfase só fecha com checklist, provas automatizadas pertinentes, revisão do diff e evidência visual da interface alterada. Testes no papel são separados e controlados pelo usuário.
- Contas, nuvem, API/OAuth de imagem, impressão automática, alteração de firmware/RFID, novos tamanhos de rolo e redesenho geral ficam fora de G5–G7.

### 10.3 Registro de revisão

| Versão | Data | Alteração |
|---|---|---|
| 1.0 | 17/10/2026 | Contrato original de hardware, desenho, rasterização e MVP. |
| 1.1 | 24/10/2026 | Requisitos E01–E09 para criação rápida, galeria, texto, biblioteca pessoal, preparação PNG, backup, restauração e versões. Atualização do status documental; nenhuma implementação nova nesta revisão. |
| 1.2 | 24/10/2026 | Requisitos E10–E17 e roadmap G8–G10 para as oito ideias adicionais solicitadas pelo usuário; planejamento, sem implementação. |
| 1.3 | 24/10/2026 | Registro de G5.0 implementada: `/print` e solicitações remotas abrem revisão, cujo envio depende de ação humana. Testes de código concluídos; validação offline e captura local arquivada permanecem `NOT_RUN`. Capturas visuais foram inspecionadas, mas não arquivadas. Nenhum critério técnico de E01–E09 foi alterado. |
| 1.4 | 25/10/2026 | O usuário confirmou literalmente “funcinou mesmo offline” após abrir o app e ativar Offline no navegador. Estado offline atualizado para confirmado pelo usuário; não há captura independente. As capturas visuais desktop e 390×844 continuam sem arquivo/caminho persistente, e são o próximo passo antes de G5.1. Nenhum critério técnico foi alterado. |
| 1.5 | 25/10/2026 | Esclarecido o fluxo manual G4: prompt de composição retorna somente JSON puro; depois do parse, cada slot recebe prompt separado para gerar e importar manualmente um PNG original no ChatGPT externo. Sem API/OAuth, sem alegação de geração/importação comprovada ou impressão física. |
| 1.6 | 25/10/2026 | Corrigido o prompt principal G4 para pedir, na mesma resposta externa, JSON puro independente e um PNG real anexado por slot de ícone. O modal orienta a copiar somente JSON, salvar/importar os anexos na ordem/descrição correspondente e usar o prompt individual como fallback; sem comprovação de geração/importação real, inspeção visual ou impressão. |
| 1.7 | 25/10/2026 | Registrado o aceite explícito do usuário para G5.0 (“já fizemos essa etapa pode dar o aceite”). Capturas desktop e 390×844 foram inspecionadas anteriormente; arquivos/caminhos não foram confirmados localmente e não se afirma que estejam arquivados. G5.1 passa a ser o próximo item. Nenhum critério técnico foi alterado. |
| 1.8 | 25/10/2026 | Registrada a implementação em código de G5.1 — criação rápida — e os resultados typecheck/build/diff-check PASS. Testes não foram adicionados nem executados; inspeção visual NOT_RUN por bloqueio CUA/Firefox; geração/prévia manual e aceite humano seguem pendentes. G5.2 não começa até validação e aceite de G5.1. G5.0 permanece aceita; os caminhos das capturas anteriores não foram confirmados localmente. Nenhum critério técnico foi alterado. |
| 1.9 | 25/10/2026 | Registrado aceite visual de G5.1 pelo usuário (“ficou bom pode avançar”) e implementação da G5.2. Typecheck focado PASS; typecheck global bloqueado por campo `name` ausente na preparação concorrente G5.3; QuickLabel visual PASS; PropertiesPanel visual/build/testes/offline NOT_RUN; aceite G5.2 pendente. Evidência em `docs/evidencias/g5/G5_2.md`. Nenhum requisito técnico foi alterado. |
| 2.0 | 25/10/2026 | Fechamento de implementação G5.2–G5.4: typecheck global e build PASS; propriedades, galeria, favorito após reload e rota `/print` revisados manualmente. Migração real v5, preview HTML visual, captura arquivada, offline adicional e impressão física não comprovados. Aceite humano do G5 como conjunto permanece pendente. Dois modelos de demonstração de validação permanecem no IndexedDB; não removidos. Nenhum requisito técnico foi alterado. |
| 2.1 | 25/10/2026 | Atualizada evidência de G5: `npm test` PASS 67/67, incluindo 4 testes focados de `text-fit`; typecheck/build e `git diff --check` PASS (avisos LF/CRLF e bundle existentes). Mantidos NOT_RUN para migração real v5, preview HTML visual, fluxo completo QuickLabel, capturas arquivadas, validação offline adicional e impressão física. Aceite humano do checkpoint G5 pendente; modelos de demonstração continuam no IndexedDB. Nenhum requisito técnico foi alterado. |
| 2.2 | 25/10/2026 | Registrado o aceite explícito do usuário para o G5 completo (“aprovado, salve esses templates”) e a decisão de manter os modelos `Caixa` e `Cópia de Caixa` no IndexedDB. Pendências de evidência e limites físicos seguem NOT_RUN, sem invalidar o aceite; G6.1 é próxima, ainda não iniciada. Nenhum requisito técnico foi alterado. |
| 2.3 | 25/10/2026 | Registrada a implementação de G6.1 com validação parcial: `npm test` 72/72, typecheck/build/diff-check PASS e inspeção funcional isolada documentada no roadmap. Migração v6→v7, falha transacional, estado de erro do armazenamento, metadata ChatGPT salva, viewport estreito, offline e captura arquivada permanecem não comprovados; aceite humano PENDING_HUMAN. G6.2 não iniciada. Nenhum requisito técnico foi alterado. |
| 2.4 | 25/10/2026 | Complementada a evidência de G6.1: o fluxo manual “Criar ícone com ChatGPT” → “Salvar PNG na biblioteca” → importar fixture exibiu corretamente a origem no cartão. A inspeção independente da persistência de prompt, estilo, simplificação e variação após reload segue NOT_RUN. Nenhum requisito técnico foi alterado. |
| 2.5 | 25/10/2026 | Registrado o aceite humano explícito de G6.1 pelo usuário (“aprovado”). Validação parcial e pendências técnicas, offline, captura e impressão física permanecem como antes; G6.2 passa a ser a próxima subfase planejada, ainda não iniciada. Nenhum requisito técnico foi alterado. |
| 2.6 | 25/10/2026 | O usuário confirmou que as validações pendentes de G6.1 foram feitas e funcionaram, e autorizou avançar. A confirmação é textual e não é apresentada como inspeção independente; nenhuma captura foi inventada. Impressão física permanece `NOT_RUN`. G6.2 passa a `EM ANDAMENTO`, sem item técnico concluído; requisitos mantidos. |
| 2.7 | 25/10/2026 | Registrado o fechamento da implementação de G6.2: `npm test` 78/78 (helpers cobrem transparência/área, recorte proporcional com borda, threshold sem dithering e engrossamento 0/1/2 a partir do original), typecheck/build/diff-check PASS; CUA em origem isolada exibiu dimensões 60×38 e zoom 2×, controles e sobreposições, cancelamento (129/2 reabriu em 128/0), aplicação 129/1, diagnóstico de fechamento de 292 pixels vazios e persistência após reload com recorte 100%. Proporção de círculo no pipeline novo, reset/reprocessamento repetidos pela UI, isolamento de vizinhos, overlays fora do bitmap integrado e caminho final preview/envio permanecem NOT_RUN. Sem captura arquivada, viewport móvel estreito, offline ou impressão física. G6.2 segue EM ANDAMENTO e PENDING_HUMAN para aceite; G6.3 PLANEJADO. Nenhum requisito técnico foi alterado. |
| 2.8 | 26/10/2026 | Complementadas as evidências automatizadas de G6.2: 81/81 testes PASS (proporção circular 1:1 no novo pipeline, reprocessamento não-cumulativo partindo do original e isolamento estrito de dimensões). Aceite humano de G6.2 confirmado pelo usuário (“APROVADO TUDO FUNCINOANDO”). G6.3 passa a EM ANDAMENTO. |
| 2.9 | 26/10/2026 | Implementação de G6.3 — reutilização no editor e QuickLabel: seleção de ícone de Meus ícones no editor, formulário rápido e slots de composição ChatGPT; persistência autônoma de parâmetros B1 (`b1Preparation`) e metadados (`iconGeneration`) nos nós do modelo sem acoplamento a ID da biblioteca; metadados ChatGPT exibidos no PropertiesPanel; preflight atualizado para avaliar traço fino em bitmap tratado no tamanho final. Suíte 83/83 PASS, typecheck e build PASS; PENDING_HUMAN para aceite. |
| 3.0 | 26/10/2026 | Conclusão das fases G7 a G10 e encerramento da trilha completa G0–G10: implementadas proteções de dados G7 (backup/restore/versões E07–E09), produção em lote G8 (sequências, datas bissextas, QR assistido, cesta E10–E13), localização pt-BR e edição touch G9 (E14, E16) e configurações por material com SVG local estrito G10 (E15, E17). Suíte com 169 testes PASS, typecheck e build PASS. Aceite de software consolidado pelo usuário (“beleza agora faca commit e push para o github”). Nenhum requisito técnico foi alterado. |
| 3.1 | 01/12/2026 | Autorizada a migração completa para Rust a pedido explícito do usuário: §1 item 2 ajustado e §12 criada (arquitetura alvo, regras, definição de “completa”). Requisitos de produto e impressão (§2–§11) inalterados. Nada da migração foi executado ou provado; impressão física segue NOT_RUN. |
| 3.2 | 02/12/2026 | Migração para Rust encerrada a pedido do usuário; §1 item 2 volta a valer sem exceção. Pacote portátil do Windows passa a incluir o daemon de impressão (backend FastAPI empacotado). Requisitos de produto e impressão inalterados. |

---

## 11. Ampliação planejada — G8 a G10

**Origem:** em 24/10/2026, após receber as oito ideias adicionais, o usuário pediu que todas fossem acrescentadas ao roadmap. O pedido amplia o planejamento; execução de código e impressão seguem as regras dos §§1 e 10. Ordem, subfases e provas: [roadmap detalhado G8–G10](docs/arquivo/ROADMAP_G8_G10.md). Aplicam-se os limites do §10.2, com as extensões explícitas abaixo.

| ID | Requisito |
|---|---|
| E10 — Numeração sequencial | Formulário local com prefixo, sufixo, início, incremento positivo, quantidade e mínimo de dígitos; produzir linhas de variáveis para o lote existente. Aceitar inteiros não negativos seguros para início e inteiros positivos seguros para incremento/quantidade; rejeitar overflow. Limite inicial do gerador: 1.000 linhas por geração, sem impor esse novo limite aos CSVs existentes. Mostrar primeira/última linha e total antes de aplicar. Substituir linhas existentes exige confirmação. A sequência fica congelada na revisão e não avança por impressão, erro ou reconexão. |
| E11 — Datas | Campos de fabricação, validade e revisão; data-base e prazo inicial em dias corridos. Mostrar datas em `dd/MM/aaaa`, preservando valores de calendário sem deslocamento por conversão UTC. “Hoje” usa o fuso local exibido ao usuário; calcular e fixar os valores antes da revisão de impressão. Mudança da data-base ou do dia local pede nova revisão, sem atualizar silenciosamente um lote já revisado. Dados antigos não são recalculados ao reabrir ou restaurar. |
| E12 — QR guiado | Formulários locais para URL, Wi-Fi e contato; produzir payload por formato documentado e usar a biblioteca QR existente. Escapar delimitadores, validar campos e mostrar conteúdo e tamanho final. Respeitar §3.4; se módulos/quiet zone não couberem, avisar e impedir a aplicação daquele QR inviável, sem reduzir silenciosamente. Senha Wi-Fi mascarada por padrão, sem logs ou envio externo; indicar que salvar/exportar a etiqueta pode guardar credenciais. Compatibilidade de leitura exige prova separada com celular e no papel. |
| E13 — Cesta de impressão | Agrupar cópias revisáveis de modelos diferentes com o mesmo perfil, orientação e material carregado, informando quantidade e densidade por item. Guardar snapshot de objetos, variáveis, parâmetros e bitmap revisado para evitar alterações durante o envio. Um clique explícito autoriza apenas a cesta exibida. Permitir ordenar/remover/cancelar pendentes; falha interrompe o envio e exibe itens concluídos, pendentes e resultado incerto, sem reenvio automático. A cesta é temporária de sessão e não é retomada por reload, backup, restore ou reconexão. |
| E14 — Edição móvel | Adaptar os fluxos existentes ao toque: alvos interativos de pelo menos 44×44 CSS px, painéis recolhíveis, seleção/arraste e zoom com gestos, mantendo coordenadas da etiqueta. Preservar edição por teclado/mouse, desktop, tema escuro e objetos editáveis. Iniciar a validação em viewport de 360×800 CSS px e desktop de 1366×768; registrar testes de toque em dispositivo real separadamente da emulação. Edição móvel não implica suporte a transporte de impressão em todo navegador. |
| E15 — Configuração por material | Salvar nome/referência do material, perfil existente, densidade, ajustes de alinhamento e observações; indicar quais valores foram informados/testados pelo usuário. Iniciar no perfil 50×30, preservando a janela máxima de 384 pontos e escala de 8 pontos/mm. Ativar configuração requer escolha explícita e nova revisão. Troca de material não herda automaticamente o aceite físico de outro. Guardar configurações elegíveis no backup com sua origem; não introduzir novos tamanhos, firmware ou RFID. |
| E16 — Interface em português | Traduzir menus, propriedades, diálogos, mensagens e erros apresentados pela aplicação, incluindo os fluxos novos e existentes. Centralizar textos de interface e formatação de data/número. Preservar nomes/conteúdo do usuário, payloads QR, dados CSV, IDs e contratos de importação/API. Tratar erros conhecidos em português e deixar detalhe técnico disponível quando útil, sem prometer tradução de mensagens arbitrárias de terceiros. |
| E17 — Ícones SVG locais | Estender a biblioteca de G6 com fonte SVG e PNG derivado, preservando ambos. Validar um subconjunto documentado de formas/atributos geométricos, cores e transformações; rejeitar scripts, eventos, animação, texto, `foreignObject`, imagens embutidas e referências externas. Não inserir SVG bruto no DOM. Rasterizar localmente o conteúdo validado e encaminhar ao pipeline B1 existente; o resultado incorporado ao modelo é PNG. Arquivos incompatíveis recebem motivo claro e alternativa de importar PNG. Extensões de backup incluem o SVG como dado inerte e validado, sem execução ao restaurar. |

**Dependências:** G7.4 → G8.1–G8.5 → G9.1–G9.3 → G10.1–G10.4. Os recursos seguem offline, sem API/OAuth de imagem e sem impressão automática. Todas as etapas começam como PLANEJADAS; a aprovação G1 permanece como registrada.

---

## 12. Migração para Rust — R0 a R6

> **Encerrada em 02/12/2026 (v3.2):** o usuário desistiu da migração. O app em produção continua React/TypeScript + FastAPI, empacotado como pacote portátil do Windows com o daemon incluído. A autorização abaixo vale só como histórico; a proibição de reescrever o app (§1 item 2) volta a valer integralmente.

**Autorização (R0, 01/12/2026):** o usuário pediu explicitamente a atualização desta spec para autorizar a migração completa para Rust. A proibição de reescrever o app (§1, item 2) deixa de valer **somente** para as subfases R1–R6 abaixo; continua valendo para todo o resto. Um pedido por subfase, na ordem R1 → R6.

**Arquitetura alvo (decisão de R0, baseada nos protótipos locais; revisável em R1 com registro aqui):**

| Camada | Alvo |
|---|---|
| UI | App desktop nativo Rust (`egui`/`eframe`), Windows primeiro; sem navegador no runtime de produção |
| Núcleo | `label-core`: domínio, geometria, render/bitmap 1 bit, janela 384, QR/códigos |
| Impressão | `label-printer`: Bluetooth (`btleplug`) e Serial (`serialport`); sempre com ação explícita do usuário |
| Dados | `label-store`: SQLite local (`rusqlite`), backup/versões e importação dos dados atuais (IndexedDB/backup v1) |
| Relay opcional | `label-relay`: `axum` (HTTP + WebSocket), substitui o backend FastAPI |
| Assets/HTML | `label-assets` (ícones, SVG via `resvg`), `label-html` |

Os protótipos em `niimbot-b1-label-studio-r6-m2/`, `niimbot-r10-packaging/`, `niimbot-r10-rust-ci/` e `niimbot-r10-uat/` são **candidatos**, não aceitos: R1 os avalia contra os oráculos de paridade.

**Regras da migração:**

1. Todos os requisitos de produto e impressão das §2–§11 continuam valendo, inclusive: janela 384, 1 bit, sem dither em ícone/letra/código, offline, sem API/OAuth de imagem, nada de impressão automática.
2. **Paridade antes de retirada:** o runtime atual (React/TypeScript, FastAPI, launcher C#) não é removido nem alterado até o aceite explícito do usuário em R6.
3. **Dados do usuário:** nenhuma migração destrói os dados originais; trabalhar sobre cópias e verificar round-trip (R3). Os modelos `Caixa` e `Cópia de Caixa` são preservados.
4. **“Completa”:** app de produção sem código runtime autorado em TypeScript/JavaScript, Python ou C#. Toolchain, scripts de build e testes podem ser exceções, documentadas e fora do runtime de produção.
5. Chaves e segredos nunca no Git ou nos logs; evidências seguem a legenda do ROADMAP (`[x]` só com data e prova; físico = `NOT_RUN` até o usuário imprimir e confirmar).
