# NIIMBOT B1 — Padrão Mestre de IA, Design e Impressão

> **Versão:** 1.0 · **Data:** 17/10/2026 · **Status:** especificação e prompts; **nenhuma implementação realizada**.
> **Agentes-alvo:** OpenAI Codex, Claude Code e Google Antigravity.
> **Projeto-base:** https://github.com/albznw/niimbot-label-designer (licença MIT).
> **Objetivo:** evoluir o editor existente para criação de **ícones e etiquetas assistida por IA**, garantindo que o resultado realmente fique legível no **NIIMBOT B1**. Este documento é a fonte única de requisitos de produto e impressão.

---

## 1. Contrato de execução para qualquer agente

1. **Leia este documento integralmente** antes de planejar ou alterar arquivos. Faça primeiro uma inspeção do estado atual do repositório, das dependências, do fluxo canvas → bitmap → impressão e dos testes existentes. Não presuma que a aplicação está igual à versão pesquisada.
2. **Não reescreva o aplicativo.** Aproveite React, TypeScript, Vite, Konva, IndexedDB e `@mmote/niimbluelib`; backend FastAPI é opcional. Preserve funcionamento offline das funções que já existem.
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
Prepare uma etiqueta 50x30 mm para NIIMBOT B1 com:
- título exato: "[TEXTO]"
- símbolo: [OBJETO]
- complemento (se houver): "[TEXTO]"

Siga NIIMBOT_B1_PADRAO_IA.md. Proponha objetos separados editáveis
(texto + ícone), hierarquia forte, margens seguras e bitmap final 1-bit.
Não invente texto na imagem do ícone, não estique elementos e não encolha
fontes abaixo da faixa recomendada para encaixar conteúdo excessivo.
Mostre o preview real de impressão e explique cortes/alertas antes de imprimir.
```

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

## 9. Próxima ação definida

Executar **somente a Fase 0 — auditoria sem implementação**, usando o prompt pronto da seção 6 no clone do projeto-base. Após validar a geometria e o caminho de impressão, implementar a Fase 1 em uma alteração pequena e verificável.
