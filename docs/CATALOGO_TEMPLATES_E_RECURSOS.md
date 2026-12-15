# Catálogo de Recursos, Templates, Molduras e Fontes para NIIMBOT B1

Guia de referências, materiais e templates curados para a impressora térmica **NIIMBOT B1** (203 DPI, 1-bit monocromático, janela útil de 384 pontos / ~48 mm de largura).

---

## 1. Diretrizes Técnicas para o B1 (Como escolher e adaptar)

Para qualquer material encontrado na internet (Canva, Pinterest, Etsy ou vetor livre) funcionar com máxima nitidez no NIIMBOT B1, observe:
1. **Contraste 100% Preto e Branco:** Sem tons de cinza, sombras suaves, gradientes ou efeitos de transparência intermediária. Cores escuras viram preto e claras viram branco.
2. **Espessura Mínima de Traço (Stroke):** Pelo menos **2 a 4 pixels** no canvas (≈ 0,25 a 0,5 mm reais). Linhas de 1 pixel ("hairline") podem falhar ou quebrar na impressão térmica.
3. **Tipografia:** Preferir fontes com hastes grossas (Bold/Black), sem serifas finas e com bom espaçamento interno (evitar que as letras 'e', 'a', 'o' se fechem em tamanhos pequenos).
4. **Área Segura:** Manter margem de segurança de pelo menos 16 pixels (2 mm) em relação às bordas físicas da etiqueta.

---

## 2. Molduras, Fundos e Bordas Vetoriais

> [!NOTE]
> **Já integrado no App:** o botão **Molduras** da barra lateral abre **32 molduras** e **20 fundos**, com busca e categorias. Eles entram atrás do conteúdo. Nas etiquetas duplas e de cabo, cada metade recebe a sua própria cópia. Escolher outro fundo substitui o atual.

Para usar uma borda própria, você pode salvar qualquer um dos blocos abaixo como arquivo `.svg` e importá-lo diretamente no editor através da aba **Meus Ícones** (compatível com o sanitizador de segurança offline de G10).

### 2.1 Moldura Simples com Cantos Arredondados (50×30 mm)
Ideal para etiquetas de identificação geral, potes e caixas.
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 240" width="384" height="240">
  <rect x="8" y="8" width="368" height="224" rx="14" ry="14" fill="none" stroke="#000000" stroke-width="4" />
</svg>
```

### 2.2 Moldura Dupla Clássica (Estilo Farmácia / Apothecary)
Borda externa espessa com filete interno fino, inspirada nos rótulos vintage do Pinterest.
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 240" width="384" height="240">
  <!-- Borda Externa -->
  <rect x="8" y="8" width="368" height="224" fill="none" stroke="#000000" stroke-width="4" />
  <!-- Filete Interno -->
  <rect x="16" y="16" width="352" height="208" fill="none" stroke="#000000" stroke-width="2" />
</svg>
```

### 2.3 Moldura Industrial / Alerta (Tarja Superior Sólida)
Tarja preta superior para inserir texto branco invertido (ex: "AVISO", "CUIDADO", "PATRIMÔNIO") e área inferior com borda para detalhes.
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 240" width="384" height="240">
  <!-- Tarja Superior Sólida -->
  <rect x="8" y="8" width="368" height="60" fill="#000000" stroke="none" />
  <!-- Moldura Inferior -->
  <rect x="8" y="68" width="368" height="164" fill="none" stroke="#000000" stroke-width="4" />
</svg>
```

### 2.4 Moldura Minimalista com Cantos Marcados (Corner Ticks)
Estilo moderno de arquitetura/design minimalista, deixando o centro aberto e limpo.
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 240" width="384" height="240">
  <g fill="none" stroke="#000000" stroke-width="4">
    <!-- Canto Superior Esquerdo -->
    <path d="M 12 40 L 12 12 L 40 12" />
    <!-- Canto Superior Direito -->
    <path d="M 344 12 L 372 12 L 372 40" />
    <!-- Canto Inferior Esquerdo -->
    <path d="M 12 200 L 12 228 L 40 228" />
    <!-- Canto Inferior Direito -->
    <path d="M 344 228 L 372 228 L 372 200" />
  </g>
</svg>
```

### 2.5 Moldura Tracejada / Cupom (Dashed Ticket)
Ideal para etiquetas promocionais, vouchers, bilhetes ou etiquetas destacáveis.
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 240" width="384" height="240">
  <rect x="10" y="10" width="364" height="220" fill="none" stroke="#000000" stroke-width="4" stroke-dasharray="12 8" />
</svg>
```

### 2.6 Moldura Divisória Dupla para Cabos (Cable Flag Tag)
Desenho espelhado com linha central de dobra pontilhada para etiquetas enroladas em fios e cabos (perfil 40×30 mm ou 50×30 mm).
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 240" width="384" height="240">
  <!-- Borda Geral -->
  <rect x="8" y="8" width="368" height="224" rx="8" ry="8" fill="none" stroke="#000000" stroke-width="3" />
  <!-- Linha Central de Dobra -->
  <line x1="192" y1="8" x2="192" y2="232" stroke="#000000" stroke-width="2" stroke-dasharray="6 6" />
</svg>
```

---

## 3. Fontes Ideais para Impressão Térmica 203 DPI

Todas as fontes abaixo são gratuitas (Google Fonts / Open Source) e funcionam perfeitamente no editor quando instaladas no sistema operacional:

### 3.1 Sans-Serif Robustas (Máxima Legibilidade)
- **Inter (Bold / Extra Bold / Black):** Excelente clareza em qualquer tamanho. Altura-x generosa.
- **Roboto (Bold / Black):** Padrão moderno e muito nítido em 203 DPI.
- **Montserrat (Semi-Bold / Bold):** Letras geométricas largas, excelente para títulos de caixas e gavetas.
- **Arial / Helvetica (Bold):** Clássico de sistema com suporte garantido e proporções perfeitas.

### 3.2 Condensadas / Display (Para Textos Longos em Pouco Espaço)
- **Bebas Neue:** A fonte mais popular do Pinterest para rótulos de despensa em caixa alta. Letras altas e estreitas.
- **Oswald (Medium / Bold):** Adaptação moderna do estilo clássico industrial, cabe muitas palavras por linha.
- **Barlow Condensed (Semi-Bold / Bold):** Excelente densidade de caracteres sem perder legibilidade.
- **Anton:** Haste ultra-pesada para palavras de alerta de 1 linha (ex: `FRÁGIL`, `PERIGO`).

### 3.3 Monoespaçadas & Técnicas (Datas, Lotes, Códigos e Cabos)
- **Space Mono (Bold):** Estilo retrô-tecnológico muito estiloso para datas de validade e especificações.
- **Share Tech Mono:** Ótima para identificação de servidores, portas de rede e cabos elétricos.
- **JetBrains Mono (Bold):** Espaçamento claro, diferencia perfeitamente `0`, `O`, `1`, `l` e `I`.
- **Roboto Mono (Bold):** Sólida para dados tabulares e sequenciais (`E10`).

### 3.4 Retrô, Máquina de Escrever & Pixel Art
- **Special Elite:** Estilo clássico de máquina de escrever antiga com hastes grossas (estilo Dymo antigo).
- **Silkscreen / Press Start 2P:** Fontes em pixel puro que combinam naturalmente com o grid de pontos térmicos.
- **Black Ops One:** Estilo estêncil militar para ferramentas, caixas de oficina e peças automotivas.

> [!TIP]
> **Dica de Renderização:** No painel de propriedades do editor, sempre mantenha o estilo como **Negrito (Bold)** para fontes menores que 24 px. O traço ganha sustentação térmica e não quebra no papel.

---

## 4. Bibliotecas de Ícones Gratuitas Recomendadas (100% Compatíveis)

> [!NOTE]
> **Já integrado no App:** O estúdio agora possui **514 ícones curados e otimizados** diretamente na aba **★ Ícones Prontos (Lucide/Tabler)** do modal de ícones, divididos em 15 categorias com busca instantânea e inserção com 1 clique.

Os ícones integrados vêm do **Lucide** (licença ISC) e do **Tabler Icons** (licença MIT).

Caso queira buscar ícones adicionais na internet, os conjuntos abaixo disponibilizam arquivos `.svg` limpos com licenças abertas (ISC, MIT, Apache 2.0 ou CC0):

1. **Lucide Icons** ([lucide.dev](https://lucide.dev)):
   - Mais de 1.450 ícones consistentes.
   - Traço padrão de 2px vetorial perfeito para a cabeça do B1.
   - Categorias: Dispositivos, ferramentas, cozinha, setas, arquivos, compras.
2. **Tabler Icons** ([tabler.io/icons](https://tabler.io/icons)):
   - Mais de 5.200 ícones vetoriais.
   - Permite ajustar a espessura do traço no próprio site antes de baixar o SVG (recomenda-se traço `2.5` ou `3.0`).
3. **Google Material Symbols** ([fonts.google.com/icons](https://fonts.google.com/icons)):
   - Milhares de símbolos universais.
   - Selecione o estilo **Rounded** ou **Sharp** e ative o botão **Fill** (preenchido) para ícones sólidos de alto contraste.
4. **Phosphor Icons** ([phosphoricons.com](https://phosphoricons.com)):
   - Família com estilos dedicados: use **Bold** ou **Fill** para etiquetas térmicas.
5. **Remix Icon** ([remixicon.com](https://remixicon.com)):
   - Mais de 2.800 ícones com versões `-line` e `-fill`.

---

## 5. Modelos de Etiquetas (Templates) por Categoria

O aplicativo inclui **60 modelos prontos de fábrica** organizados por categoria na galeria inicial: 48 para 50×30 mm, 6 para 2× 30×15 mm e 6 para cabo 40×30 mm. Há modelos de cozinha, comércio, eletrônicos, rede, oficina, organização, escola, escritório, festas, pets, beleza, plantas, saúde, limpeza e logística. Alguns exemplos:
- **Apothecary Pote Luxo (50x30)**: Moldura dupla fina, all-caps serifado, peso e lote (estilo mais vendido do Etsy/Pinterest).
- **Vela Aromática / Artesanal (50x30)**: Estilo minimalista com linhas divisórias, notas olfativas e tempo de queima.
- **Cupom / Ticket Retrô (50x30)**: Estilo bilhete antigo com serrilhado, selo promocional e cupom de desconto.
- **Identificador Duplo de Cabos (50x30)**: Diagramação espelhada frente/verso para organização de cabeamento e racks.

### Categoria A: Despensa & Cozinha (Aesthetic Pantry)
- **T-01: Pote de Mantimentos Minimalista**
  - *Layout:* Título em caixa alta (*Bebas Neue*, 34 px) centralizado, linha divisória horizontal (3 px), subtítulo com data de armazenamento e peso líquido (*Inter*, 20 px).
- **T-02: Frasco de Temperos Moderno**
  - *Layout:* Moldura com cantos arredondados, nome do tempero em destaque (*Montserrat Bold*), indicação de picância/origem na base.
- **T-03: Congelados & Marmitas com Validade**
  - *Layout:* Cabeçalho "CONGELADO", campo de conteúdo, linhas de data de preparo e data de consumo limite (*dd/MM/aaaa* via gerador `E11`).

### Categoria B: Organização & Casa
- **T-04: Caixa Organizadora de Guarda-Roupa**
  - *Layout:* Ícone de vestuário à esquerda, título em negrito ("ROUPAS DE INVERNO"), subtítulo com listagem rápida ("Casacos · Cachecóis · Luvas").
- **T-05: Gaveta de Escritório / Documentos**
  - *Layout:* Moldura dupla estilo vintage, texto "IMPOSTOS & COMPROVANTES", ano de referência em destaque.
- **T-06: Medicamentos & Primeiros Socorros**
  - *Layout:* Ícone de cruz médica, nome do fármaco, posologia em caixas de marcação `[ ] Manhã  [ ] Noite`.

### Categoria C: Pequenos Negócios & Varejo (Handmade & Retail)
- **T-07: Etiqueta de Preço com Código de Barras (EAN-13)**
  - *Layout:* Nome do produto (topo, 24 px), código de barras centralizado (renderizador nativo), preço em destaque grande à direita (`R$ 49,90`).
- **T-08: Rótulo de Vela Aromática / Cosmético Artesanal**
  - *Layout:* Moldura com cantos marcados (corner ticks), nome da fragrância ("LAVANDA & BAUNILHA"), "100% Cera Vegetal · 150g", lote e fabricação.
- **T-09: Agradecimento ao Cliente com QR Code**
  - *Layout:* "Feito com carinho para você!", ícone de coração sólido, QR code apontando para o Instagram da marca (`E12`).

### Categoria D: Eletrônicos & Rede (TI / Infraestrutura)
- **T-10: Identificação de Fonte / Carregador**
  - *Layout:* Especificações elétricas de segurança em moldura ("FONTE 19V · 3.42A", "Conector P4 · Positivo Central").
- **T-11: Etiqueta de Cabo de Rede / Áudio (Perfil 40×30 mm)**
  - *Layout:* Duas metades espelhadas com "ROTEADOR WAN" e numeração de porta, legível em ambos os lados ao dobrar.
- **T-12: Placa de Wi-Fi para Visitas**
  - *Layout:* Ícone de sinal Wi-Fi, QR Code gerado pelo assistente `E12` (conexão automática ao escanear com smartphone), nome da rede e senha em texto legível.

### Categoria E: Oficina & Logística
- **T-13: Gaveteiro de Peças & Parafusos**
  - *Layout:* Dimensões em destaque ("PARAFUSO M4 × 16 mm"), ícone de cabeça Philips/Sextavada, material ("Aço Inox").
- **T-14: Identificação Patrimonial (Ativo Fixo)**
  - *Layout:* Tarja superior invertida "CONTROLE PATRIMONIAL", número sequencial de série (`PAT-0001` gerado via `E10`), QR Code com link de inventário.
- **T-15: Caixa de Envio / Atenção Frágil**
  - *Layout:* Tarja preta "CUIDADO: FRÁGIL", ícone de taça quebrada ou mãos segurando caixa, setas indicando "ESTE LADO PARA CIMA".

---

## 6. Termos de Busca Estratégicos (Pinterest, Canva & Etsy)

Para encontrar inspirações de layouts prontas para recriar no NIIMBOT B1 Studio, copie e cole os termos exatos abaixo:

### No Pinterest
- `minimalist pantry label design monochrome`
- `aesthetic spice jar stickers black and white`
- `thermal printer stickers layout ideas`
- `modern apothecary label template`
- `cable wrap label template wire organizer`
- `candle label minimalist typography`
- `vintage monochrome label borders vector`
- `asset tag sticker layout barcode`

### No Canva
- `Minimalist Product Label 50x30mm`
- `Apothecary Jar Label Black White`
- `Monochrome Price Tag Barcode`
- `Cable Identification Tag Label`
- `Black and White Packaging Sticker Simple`

### No Etsy (para análise de tendências de mercado)
- `niimbot b1 templates canva bundle`
- `thermal label templates 50x30 minimalist`
- `pantry labels modern minimalist black white`

---

## 7. Prompts Otimizados para Criar Ícones no ChatGPT (Fluxo G3/G4)

Caso deseje criar novos ícones originais no ChatGPT para importar via PNG 1-bit:

```text
Crie um ícone monocromático estilo pictograma em vetor de alto contraste, representando [NOME DO OBJETO: ex. um pote de mel / uma chave de fenda / uma taça de frágil]. 
Regras obrigatórias:
- Linhas grossas e sólidas (pelo menos 3-4 pixels de espessura aparente).
- Fundo 100% branco (#FFFFFF) e desenho 100% preto sólido (#000000).
- Sem sombras, sem gradientes, sem cinza, sem texturas, sem traços finos ou detalhes delicados.
- Sem nenhum texto, palavra ou letra desenhada na imagem.
- Enquadrado centralizado com boa margem de respiro.
```
