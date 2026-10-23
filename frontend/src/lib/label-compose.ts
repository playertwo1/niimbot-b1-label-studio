export interface LabelCompositionDimensions {
  width: number
  height: number
}

export interface LabelCompositionPromptOptions extends LabelCompositionDimensions {
  description: string
  profileName: string
}

export interface LabelCompositionIcon {
  type: 'icon'
  description: string
  x: number
  y: number
  width: number
  height: number
}

export interface LabelCompositionText {
  type: 'text'
  x: number
  y: number
  width: number
  height: number
  text: string
  fontSize: number
  fontStyle: 'normal' | 'bold' | 'italic' | 'bold italic'
  align: 'left' | 'center' | 'right'
}

export type LabelCompositionObject = LabelCompositionIcon | LabelCompositionText

export interface LabelComposition {
  version: 1
  canvas: LabelCompositionDimensions
  objects: LabelCompositionObject[]
}

export type LabelCanvasNodeDraft =
  | {
      type: 'image'
      x: number
      y: number
      width: number
      height: number
      rotation: number
      src: string
      ditherAlgorithm: 'threshold'
      ditherThreshold: 128
      compositionIcon: true
    }
  | {
      type: 'text'
      x: number
      y: number
      width: number
      height: number
      rotation: number
      text: string
      fontSize: number
      fontStyle: string
      fontFamily: string
      align: string
      fill: string
      heightMode: 'manual'
    }

const MAX_DESCRIPTION_LENGTH = 500
const MAX_OBJECTS = 20
const MAX_ICONS = 8
const MAX_ICON_DESCRIPTION_LENGTH = 120
const MAX_TEXT_LENGTH = 160
const FONT_STYLES = ['normal', 'bold', 'italic', 'bold italic'] as const
const TEXT_ALIGNMENTS = ['left', 'center', 'right'] as const
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'

export function hasPngSignature(_bytes: Uint8Array): boolean {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  return _bytes.length >= signature.length
    && signature.every((byte, index) => _bytes[index] === byte)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  path: string,
): void {
  const unknown = Object.keys(value).find((key) => !expected.includes(key))
  if (unknown) throw new Error(`${path} contém o campo não permitido "${unknown}".`)
  const missing = expected.find((key) => !(key in value))
  if (missing) throw new Error(`${path}.${missing} é obrigatório.`)
}

function assertPositiveCanvasDimensions(dimensions: LabelCompositionDimensions): void {
  if (
    !Number.isInteger(dimensions.width) || dimensions.width <= 0
    || !Number.isInteger(dimensions.height) || dimensions.height <= 0
  ) {
    throw new Error('As dimensões do canvas ativo precisam ser inteiros positivos.')
  }
}

export function buildLabelCompositionPrompt(options: LabelCompositionPromptOptions): string {
  const description = options.description.trim()
  if (!description) throw new Error('Descreva a etiqueta antes de copiar o prompt.')
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw new Error(`A descrição deve ter no máximo ${MAX_DESCRIPTION_LENGTH} caracteres.`)
  }
  if (!options.profileName.trim()) throw new Error('O perfil ativo não foi informado.')
  assertPositiveCanvasDimensions(options)

  const example = {
    version: 1,
    canvas: { width: options.width, height: options.height },
    objects: [
      { type: 'icon', description: 'Raio', x: 16, y: 16, width: 64, height: 64 },
      {
        type: 'text', x: 96, y: 24, width: Math.max(1, options.width - 112),
        height: 48, text: 'TEXTO', fontSize: 28, fontStyle: 'bold', align: 'left',
      },
    ],
  }

  return [
    `Prepare uma composição editável de etiqueta para o perfil ${options.profileName}.`,
    `Descrição do usuário: ${JSON.stringify(description)}`,
    `O canvas ativo mede exatamente ${options.width} × ${options.height} px.`,
    'Entregue somente JSON válido, sem Markdown, com a estrutura do exemplo abaixo.',
    'Use coordenadas e dimensões em pixels inteiros, com origem (0, 0) no canto superior esquerdo.',
    `Inclua de 1 a ${MAX_OBJECTS} objetos e no máximo ${MAX_ICONS} ícones. Todos devem caber inteiramente no canvas.`,
    `Cada objeto type=icon deve ter description curta de 1 a ${MAX_ICON_DESCRIPTION_LENGTH} caracteres para identificar seu slot (ex.: "Raio"). O usuário escolherá um PNG separado para cada descrição; não inclua arquivo, URL, dados PNG ou texto desenhado no ícone.`,
    'Cada trecho escrito deve ser um objeto text independente e editável. Não gere uma imagem completa da etiqueta e não desenhe texto dentro ou sobre nenhum ícone. Não inclua outros tipos de objeto.',
    'Para objetos text, use fontStyle normal, bold, italic ou bold italic; align left, center ou right; fontSize inteiro entre 8 e a altura do canvas. O editor aplicará texto preto e fonte Arial.',
    'Não inclua IDs. O editor criará IDs novos e preservará os objetos que já existem.',
    'Estrutura e valores ilustrativos; substitua as posições e os textos para atender à descrição:',
    JSON.stringify(example, null, 2),
  ].join('\n\n')
}

export function parseLabelComposition(
  json: string,
  dimensions: LabelCompositionDimensions,
): LabelComposition {
  assertPositiveCanvasDimensions(dimensions)
  const source = json.trim()
  if (source.startsWith('```')) {
    throw new Error('Cole o JSON puro, sem cercas Markdown como ```json.')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(source)
  } catch {
    throw new Error('JSON inválido. Corrija a sintaxe ou copie novamente a resposta do ChatGPT.')
  }

  if (!isRecord(parsed)) throw new Error('A raiz do JSON precisa ser um objeto.')
  assertExactKeys(parsed, ['version', 'canvas', 'objects'], 'JSON')
  if (parsed.version !== 1) throw new Error('version deve ser o número 1.')

  if (!isRecord(parsed.canvas)) throw new Error('canvas precisa ser um objeto com width e height.')
  assertExactKeys(parsed.canvas, ['width', 'height'], 'canvas')
  if (!Number.isInteger(parsed.canvas.width) || !Number.isInteger(parsed.canvas.height)) {
    throw new Error('canvas.width e canvas.height precisam ser números inteiros.')
  }
  if (parsed.canvas.width !== dimensions.width || parsed.canvas.height !== dimensions.height) {
    throw new Error(`canvas deve corresponder ao perfil ativo: ${dimensions.width} × ${dimensions.height} px.`)
  }

  if (!Array.isArray(parsed.objects)) throw new Error('objects precisa ser uma lista de objetos.')
  if (parsed.objects.length < 1 || parsed.objects.length > MAX_OBJECTS) {
    throw new Error(`objects deve conter de 1 a ${MAX_OBJECTS} objetos.`)
  }

  let iconCount = 0
  const objects = parsed.objects.map((value, index): LabelCompositionObject => {
    const path = `objects[${index}]`
    if (!isRecord(value)) throw new Error(`${path} precisa ser um objeto.`)
    if (value.type !== 'icon' && value.type !== 'text') {
      throw new Error(`${path}.type deve ser "icon" ou "text".`)
    }

    const keys = value.type === 'icon'
      ? ['type', 'description', 'x', 'y', 'width', 'height']
      : ['type', 'x', 'y', 'width', 'height', 'text', 'fontSize', 'fontStyle', 'align']
    assertExactKeys(value, keys, path)

    for (const field of ['x', 'y', 'width', 'height'] as const) {
      if (!Number.isInteger(value[field])) {
        throw new Error(`${path}.${field} precisa ser um número inteiro em pixels.`)
      }
    }
    const x = value.x as number
    const y = value.y as number
    const width = value.width as number
    const height = value.height as number
    if (x < 0 || y < 0) throw new Error(`${path}.x e ${path}.y não podem ser negativos.`)
    if (width <= 0 || height <= 0) {
      throw new Error(`${path}.width e ${path}.height precisam ser maiores que zero.`)
    }
    if (x + width > dimensions.width || y + height > dimensions.height) {
      throw new Error(`${path} precisa ficar inteiramente dentro do canvas de ${dimensions.width} × ${dimensions.height} px.`)
    }

    if (value.type === 'icon') {
      iconCount += 1
      if (iconCount > MAX_ICONS) throw new Error(`A composição pode ter no máximo ${MAX_ICONS} ícones PNG.`)
      if (
        typeof value.description !== 'string'
        || !value.description.trim()
        || value.description.length > MAX_ICON_DESCRIPTION_LENGTH
      ) {
        throw new Error(`${path}.description precisa conter de 1 a ${MAX_ICON_DESCRIPTION_LENGTH} caracteres.`)
      }
      return { type: 'icon', description: value.description.trim(), x, y, width, height }
    }

    if (typeof value.text !== 'string' || !value.text.trim() || value.text.length > MAX_TEXT_LENGTH) {
      throw new Error(`${path}.text precisa conter de 1 a ${MAX_TEXT_LENGTH} caracteres.`)
    }
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value.text)) {
      throw new Error(`${path}.text contém caracteres de controle inválidos.`)
    }
    if (!Number.isInteger(value.fontSize) || (value.fontSize as number) < 8 || (value.fontSize as number) > dimensions.height) {
      throw new Error(`${path}.fontSize precisa ser um inteiro entre 8 e ${dimensions.height}.`)
    }
    if (!(FONT_STYLES as readonly unknown[]).includes(value.fontStyle)) {
      throw new Error(`${path}.fontStyle deve ser normal, bold, italic ou bold italic.`)
    }
    if (!(TEXT_ALIGNMENTS as readonly unknown[]).includes(value.align)) {
      throw new Error(`${path}.align deve ser left, center ou right.`)
    }
    return {
      type: 'text', x, y, width, height, text: value.text,
      fontSize: value.fontSize as number,
      fontStyle: value.fontStyle as LabelCompositionText['fontStyle'],
      align: value.align as LabelCompositionText['align'],
    }
  })

  return {
    version: 1,
    canvas: { width: dimensions.width, height: dimensions.height },
    objects,
  }
}

export function toLabelCanvasNodeDrafts(
  composition: LabelComposition,
  iconPngDataUrls: readonly string[],
): LabelCanvasNodeDraft[] {
  const iconCount = composition.objects.filter((object) => object.type === 'icon').length
  if (iconPngDataUrls.length !== iconCount) {
    throw new Error(`Selecione exatamente ${iconCount} PNG${iconCount === 1 ? '' : 's'} para os slots de ícone.`)
  }

  let iconIndex = 0
  return composition.objects.map((object): LabelCanvasNodeDraft => {
    if (object.type === 'icon') {
      const src = iconPngDataUrls[iconIndex]
      if (typeof src !== 'string' || !src.startsWith(PNG_DATA_URL_PREFIX) || src.length <= PNG_DATA_URL_PREFIX.length) {
        throw new Error(`O PNG do ícone ${iconIndex + 1} não foi carregado. Selecione um arquivo PNG válido.`)
      }
      iconIndex += 1
      return {
        type: 'image', x: object.x, y: object.y, width: object.width, height: object.height,
        rotation: 0, src, ditherAlgorithm: 'threshold', ditherThreshold: 128,
        compositionIcon: true,
      }
    }

    return {
      type: 'text', x: object.x, y: object.y, width: object.width, height: object.height,
      rotation: 0, text: object.text, fontSize: object.fontSize,
      fontStyle: object.fontStyle, fontFamily: 'Arial', align: object.align,
      fill: '#000000', heightMode: 'manual',
    }
  })
}
