/**
 * Catálogo curado de fontes tipográficas para etiquetas térmicas (NIIMBOT B1 - 203 DPI).
 * Selecionadas para máxima nitidez em preto e branco 1-bit, sem perda de traço ou fechamento de vazados.
 */

export interface FontOption {
  readonly name: string
  readonly family: string
  readonly category: 'Sans-Serif' | 'Condensada / Display' | 'Serif / Luxo' | 'Mono / Código' | 'Decorativa / Manuscrita'
  readonly description: string
}

export const CURATED_FONTS: readonly FontOption[] = Object.freeze([
  // 1. SANS-SERIF (Legibilidade universal)
  {
    name: 'Arial',
    family: 'Arial, sans-serif',
    category: 'Sans-Serif',
    description: 'Padrão neutro de alta legibilidade',
  },
  {
    name: 'Inter',
    family: "'Inter', sans-serif",
    category: 'Sans-Serif',
    description: 'Moderna, altura-x generosa',
  },
  {
    name: 'Roboto',
    family: "'Roboto', sans-serif",
    category: 'Sans-Serif',
    description: 'Geométrica equilibrada',
  },
  {
    name: 'Montserrat',
    family: "'Montserrat', sans-serif",
    category: 'Sans-Serif',
    description: 'Títulos fortes em caixa alta',
  },
  {
    name: 'Poppins',
    family: "'Poppins', sans-serif",
    category: 'Sans-Serif',
    description: 'Geométrica arredondada contemporânea',
  },
  {
    name: 'Open Sans',
    family: "'Open Sans', sans-serif",
    category: 'Sans-Serif',
    description: 'Excelente leitura em textos longos',
  },
  {
    name: 'Lato',
    family: "'Lato', sans-serif",
    category: 'Sans-Serif',
    description: 'Corporativa e elegante',
  },

  // 2. CONDENSADA / DISPLAY (Pinterest & Rótulos de Despensa / Frascos)
  {
    name: 'Bebas Neue',
    family: "'Bebas Neue', sans-serif",
    category: 'Condensada / Display',
    description: 'Top 1 do Pinterest para potes de despensa',
  },
  {
    name: 'Oswald',
    family: "'Oswald', sans-serif",
    category: 'Condensada / Display',
    description: 'Industrial, acomoda muitas letras',
  },
  {
    name: 'Barlow Condensed',
    family: "'Barlow Condensed', sans-serif",
    category: 'Condensada / Display',
    description: 'Técnica e sofisticada',
  },
  {
    name: 'Anton',
    family: "'Anton', sans-serif",
    category: 'Condensada / Display',
    description: 'Ultra bold para avisos e alertas',
  },

  // 3. SERIF / LUXO (Estilo Botica / Apothecary / Velas / Artesanal)
  {
    name: 'Playfair Display',
    family: "'Playfair Display', serif",
    category: 'Serif / Luxo',
    description: 'Elegância clássica para cosméticos e velas',
  },
  {
    name: 'Cinzel',
    family: "'Cinzel', serif",
    category: 'Serif / Luxo',
    description: 'Romana imperial para joias e presentes',
  },
  {
    name: 'Merriweather',
    family: "'Merriweather', serif",
    category: 'Serif / Luxo',
    description: 'Serifada aconchegante para alimentos',
  },
  {
    name: 'Lora',
    family: "'Lora', serif",
    category: 'Serif / Luxo',
    description: 'Editorial refinada',
  },
  {
    name: 'Bodoni Moda',
    family: "'Bodoni Moda', serif",
    category: 'Serif / Luxo',
    description: 'Alta moda e perfumaria artesanal',
  },

  // 4. MONO / CÓDIGO (Datas, Lotes, Validades, Cabos & Redes)
  {
    name: 'Space Mono',
    family: "'Space Mono', monospace",
    category: 'Mono / Código',
    description: 'Retrô tech para validades e lotes',
  },
  {
    name: 'JetBrains Mono',
    family: "'JetBrains Mono', monospace",
    category: 'Mono / Código',
    description: 'Diferencia claramente 0 e O, 1 e l',
  },
  {
    name: 'Roboto Mono',
    family: "'Roboto Mono', monospace",
    category: 'Mono / Código',
    description: 'Dados tabulares e números alinhados',
  },
  {
    name: 'Share Tech Mono',
    family: "'Share Tech Mono', monospace",
    category: 'Mono / Código',
    description: 'Cabos e identificação de servidores',
  },
  {
    name: 'Courier New',
    family: "'Courier New', monospace",
    category: 'Mono / Código',
    description: 'Máquina de escrever tradicional',
  },

  // 5. DECORATIVA & MANUSCRITA
  {
    name: 'Special Elite',
    family: "'Special Elite', cursive",
    category: 'Decorativa / Manuscrita',
    description: 'Máquina de escrever antiga / Estilo Dymo',
  },
  {
    name: 'Silkscreen',
    family: "'Silkscreen', cursive",
    category: 'Decorativa / Manuscrita',
    description: 'Pixel art retrô 8-bit gamer',
  },
  {
    name: 'Pacifico',
    family: "'Pacifico', cursive",
    category: 'Decorativa / Manuscrita',
    description: 'Manuscrita cheia para doces e confeitaria',
  },
  {
    name: 'Caveat',
    family: "'Caveat', cursive",
    category: 'Decorativa / Manuscrita',
    description: 'Casual afetuosa estilo feito à mão',
  },
  {
    name: 'Comfortaa',
    family: "'Comfortaa', cursive",
    category: 'Decorativa / Manuscrita',
    description: 'Arredondada suave para produtos infantis',
  },
])
