export type IconPromptStyle = 'silhueta' | 'contorno-grosso' | 'pictograma'
export type IconPromptSimplification = 'maxima' | 'alta' | 'moderada'
export type IconPromptVariation = 1 | 2 | 3

export interface IconPromptOptions {
  description: string
  style: IconPromptStyle
  simplification: IconPromptSimplification
  variation: IconPromptVariation
}

export interface IconGenerationMetadata extends IconPromptOptions {
  prompt: string
}

const STYLE_DESCRIPTIONS: Record<IconPromptStyle, string> = {
  silhueta: 'silhueta sólida, simples e imediatamente reconhecível',
  'contorno-grosso': 'contorno preto grosso, formas bem definidas e vazios internos amplos',
  pictograma: 'pictograma geométrico, direto e fácil de reconhecer',
}

const SIMPLIFICATION_DESCRIPTIONS: Record<IconPromptSimplification, string> = {
  maxima: 'simplificação máxima: use somente as formas essenciais, sem detalhes secundários',
  alta: 'alta simplificação: mantenha poucos detalhes grandes e essenciais',
  moderada: 'simplificação moderada: inclua apenas alguns detalhes amplos que ajudem a reconhecer o objeto',
}

const VARIATION_DIRECTIONS: Record<IconPromptVariation, string> = {
  1: 'mostre o objeto de frente, com composição compacta e equilibrada',
  2: 'mostre o mesmo objeto de perfil ou em ângulo de três quartos, com uma silhueta diferente',
  3: 'use uma composição geométrica vertical ou diagonal para o mesmo objeto, preservando seus traços mais reconhecíveis',
}

function replaceControlChars(input: string): string {
  let result = ''
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i)
    result += code <= 0x1f || code === 0x7f ? ' ' : input[i]
  }
  return result
}

function normalizeDescription(description: string): string {
  if (typeof description !== 'string') {
    throw new TypeError('A descrição do ícone precisa ser um texto.')
  }

  const normalized = replaceControlChars(description)
    .replace(/\s+/g, ' ')
    .trim()

  if (!normalized) {
    throw new RangeError('Descreva o objeto que deseja transformar em ícone.')
  }
  if (normalized.length > 120) {
    throw new RangeError('A descrição deve ter no máximo 120 caracteres.')
  }

  return normalized.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

export function buildIconPrompt(options: IconPromptOptions): string {
  const description = normalizeDescription(options.description)
  const style = STYLE_DESCRIPTIONS[options.style]
  const simplification = SIMPLIFICATION_DESCRIPTIONS[options.simplification]
  const variation = VARIATION_DIRECTIONS[options.variation]

  if (!style || !simplification || !variation) {
    throw new RangeError('Estilo, simplificação ou variação inválida.')
  }

  return [
    'Crie UMA única imagem contendo exatamente UM ícone de “' + description + '”.',
    `Direção de estilo: ${style}. ${simplification}.`,
    `Direção desta variação: ${variation}. Mantenha o mesmo objeto solicitado; varie somente a apresentação visual.`,
    'Centralize o ícone em um fundo branco puro e liso (#FFFFFF), usando somente formas em preto puro (#000000), com alto contraste.',
    'Faça o desenho funcionar como ícone para impressão térmica monocromática em 1-bit a 203 DPI: use traços grossos, formas simples e vazios amplos, sem detalhes finos que possam desaparecer ou se fechar.',
    'Não inclua texto, letras, palavras, números, emoji, cenário, moldura, borda, elementos decorativos ou objetos adicionais.',
    'Não use tons de cinza, outras cores, transparência, gradiente, sombra, textura, brilho, aparência fotográfica ou 3D.',
    'Mostre somente o ícone solicitado, inteiro e centralizado, com espaço branco ao redor. Não crie uma grade, colagem ou múltiplas opções.',
  ].join('\n\n')
}

export function createIconGenerationMetadata(
  options: IconPromptOptions,
): IconGenerationMetadata | undefined {
  if (typeof options.description !== 'string' || !options.description.trim()) return undefined

  const prompt = buildIconPrompt(options)
  if (!prompt.trim()) return undefined

  return { ...options, prompt }
}

export function attachIconGenerationMetadata<T extends { type: string }>(
  node: T,
  metadata?: IconGenerationMetadata,
): T & { iconGeneration?: IconGenerationMetadata } {
  if (node.type !== 'image' || !metadata) return node
  return { ...node, iconGeneration: metadata }
}
