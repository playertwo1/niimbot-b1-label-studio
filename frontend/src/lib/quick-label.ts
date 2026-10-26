import type { LabelCanvasNodeDraft } from './label-compose'
import type { ImageB1Preparation } from '../types/icon'
import type { IconGenerationMetadata } from './icon-prompt'
import { canvasTo1BitBitmap } from './label-renderer'
import { suggestCanvasTextFit } from './text-fit-canvas'
import { layoutTextAtSize } from './text-fit'
import type { TextFitResult } from './text-fit'

export const QUICK_LABEL_PROFILE_ID = 'simple-50x30'
export const QUICK_LABEL_WIDTH = 400
export const QUICK_LABEL_HEIGHT = 240

export type QuickLabelLayoutId = 'icon-left' | 'icon-above' | 'text-only'

export interface QuickLabelIcon {
  src: string
  width: number
  height: number
  b1Preparation?: ImageB1Preparation
  iconGeneration?: IconGenerationMetadata
}

export interface QuickLabelFields {
  title: string
  complement: string
  icon: QuickLabelIcon | null
}

export interface QuickLabelOption {
  id: QuickLabelLayoutId
  label: string
  description: string
  nodes: LabelCanvasNodeDraft[]
  bitmap: Uint8Array
  width: number
  height: number
  textOverflow: boolean
  textFitSuggestions: Array<{ nodeIndex: number; sourceFontSize: number; result: TextFitResult }>
}

export const QUICK_LABEL_LAYOUTS: ReadonlyArray<Pick<QuickLabelOption, 'id' | 'label' | 'description'>> = [
  { id: 'icon-left', label: 'Ícone à esquerda', description: 'Ícone ao lado dos textos.' },
  { id: 'icon-above', label: 'Ícone acima', description: 'Ícone acima dos textos.' },
  { id: 'text-only', label: 'Somente texto', description: 'Título e complemento sem ícone.' },
]

const SAFE = { left: 8, right: 392, top: 0, bottom: 240 }

function assertValidFields(fields: QuickLabelFields): void {
  if (!fields.title.trim()) throw new Error('Digite um título para continuar.')
  if (fields.title.length > 160) throw new Error('O título deve ter no máximo 160 caracteres.')
  if (fields.complement.length > 160) throw new Error('O complemento deve ter no máximo 160 caracteres.')
  if (fields.icon && (
    !Number.isInteger(fields.icon.width) || !Number.isInteger(fields.icon.height) ||
    fields.icon.width <= 0 || fields.icon.height <= 0
  )) {
    throw new Error('A imagem do ícone não tem dimensões válidas. Selecione outro PNG.')
  }
}

function textNode(
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  fontSize: number,
  fontStyle: string,
  align: 'left' | 'center',
): LabelCanvasNodeDraft | null {
  if (!text.trim()) return null
  return {
    type: 'text',
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    rotation: 0,
    text,
    fontSize,
    fontStyle,
    fontFamily: 'Arial',
    align,
    fill: '#000000',
    heightMode: 'manual',
  }
}

function fittedImageNode(icon: QuickLabelIcon, box: { x: number; y: number; width: number; height: number }): LabelCanvasNodeDraft {
  const scale = Math.min(box.width / icon.width, box.height / icon.height)
  const width = Math.max(1, Math.round(icon.width * scale))
  const height = Math.max(1, Math.round(icon.height * scale))
  const x = Math.round(box.x + (box.width - width) / 2)
  const y = Math.round(box.y + (box.height - height) / 2)
  return {
    type: 'image',
    x,
    y,
    width,
    height,
    rotation: 0,
    src: icon.src,
    ditherAlgorithm: 'threshold',
    ditherThreshold: 128,
    compositionIcon: true,
    ...(icon.b1Preparation ? { b1Preparation: icon.b1Preparation } : {}),
    ...(icon.iconGeneration ? { iconGeneration: icon.iconGeneration } : {}),
  }
}

export function buildQuickLabelNodeDrafts(
  fields: QuickLabelFields,
  layout: QuickLabelLayoutId,
): LabelCanvasNodeDraft[] {
  assertValidFields(fields)
  const { title, complement } = fields
  const hasIcon = !!fields.icon && layout !== 'text-only'
  const nodes: LabelCanvasNodeDraft[] = []

  if (hasIcon && fields.icon) {
    const box = layout === 'icon-left'
      ? { x: SAFE.left + 12, y: 68, width: 100, height: 104 }
      : { x: 104, y: 12, width: 192, height: 78 }
    nodes.push(fittedImageNode(fields.icon, box))
  }

  if (layout === 'icon-left') {
    if (hasIcon) {
      nodes.push(textNode(title, 132, complement ? 72 : 94, 248, 56, 30, 'bold', 'left')!)
      const subtitle = textNode(complement, 132, 138, 248, 52, 22, 'normal', 'left')
      if (subtitle) nodes.push(subtitle)
    } else {
      // Without an icon, use the full safe width instead of leaving an empty icon column.
      nodes.push(textNode(title, 24, complement ? 76 : 96, 352, 56, 32, 'bold', 'left')!)
      const subtitle = textNode(complement, 24, 138, 352, 48, 22, 'normal', 'left')
      if (subtitle) nodes.push(subtitle)
    }
  } else if (layout === 'icon-above') {
    nodes.push(textNode(title, 24, hasIcon ? 106 : complement ? 78 : 96, 352, 52, 31, 'bold', 'center')!)
    const subtitle = textNode(complement, 24, hasIcon ? 162 : 138, 352, 46, 22, 'normal', 'center')
    if (subtitle) nodes.push(subtitle)
  } else {
    nodes.push(textNode(title, 20, complement ? 72 : 94, 360, 60, 36, 'bold', 'center')!)
    const subtitle = textNode(complement, 20, 140, 360, 48, 24, 'normal', 'center')
    if (subtitle) nodes.push(subtitle)
  }

  for (const node of nodes) {
    if (!Number.isInteger(node.x) || !Number.isInteger(node.y) ||
      !Number.isInteger(node.width) || !Number.isInteger(node.height)) {
      throw new Error('Não foi possível posicionar o conteúdo em coordenadas inteiras.')
    }
    if (node.x < SAFE.left || node.y < SAFE.top || node.x + node.width > SAFE.right || node.y + node.height > SAFE.bottom) {
      throw new Error('A composição ultrapassa a área segura da etiqueta 50×30 mm.')
    }
  }
  return nodes
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Não foi possível carregar o PNG do ícone. Selecione outro arquivo.'))
    image.src = src
  })
}

export async function createQuickLabelOption(
  fields: QuickLabelFields,
  layout: QuickLabelLayoutId,
  fontSizesByNodeIndex: Readonly<Record<number, number>> = {},
): Promise<QuickLabelOption> {
  const nodes = buildQuickLabelNodeDrafts(fields, layout).map((node, nodeIndex) =>
    node.type === 'text' && Number.isFinite(fontSizesByNodeIndex[nodeIndex])
      ? { ...node, fontSize: fontSizesByNodeIndex[nodeIndex] }
      : node
  )
  const canvas = document.createElement('canvas')
  canvas.width = QUICK_LABEL_WIDTH
  canvas.height = QUICK_LABEL_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Não foi possível criar a prévia local da etiqueta.')

  context.fillStyle = '#FFFFFF'
  context.fillRect(0, 0, QUICK_LABEL_WIDTH, QUICK_LABEL_HEIGHT)
  let textOverflow = false
  const textFitSuggestions: QuickLabelOption['textFitSuggestions'] = []

  for (const [nodeIndex, node] of nodes.entries()) {
    if (node.type === 'text') {
      const style = node.fontStyle === 'normal' ? 'normal' : node.fontStyle
      context.font = `${style} ${node.fontSize}px ${node.fontFamily}`
      const fit = await suggestCanvasTextFit(node.text, { width: node.width, height: node.height }, {
        fontSize: node.fontSize,
        fontFamily: node.fontFamily,
        fontStyle: node.fontStyle,
        lineHeightMultiplier: 1,
      })
      textFitSuggestions.push({ nodeIndex, sourceFontSize: node.fontSize, result: fit })
      const layout = layoutTextAtSize(node.text, { width: node.width, height: node.height }, {
        fontSize: node.fontSize,
        fontFamily: node.fontFamily,
        fontStyle: node.fontStyle,
        lineHeightMultiplier: 1,
      }, (value, fontSize, typography) => {
        context.font = `${typography.fontStyle} ${fontSize}px ${typography.fontFamily}`
        return context.measureText(value).width
      })
      if (!layout.fits || fit.status !== 'fit' || fit.fontSize !== node.fontSize) textOverflow = true
      context.fillStyle = node.fill
      context.textAlign = node.align as CanvasTextAlign
      context.textBaseline = 'top'
      const softBreaks = new Set(layout.lineBreakOffsets)
      const lines: string[] = []
      let line = ''
      for (let index = 0; index < node.text.length; index += 1) {
        if (softBreaks.has(index)) {
          lines.push(line.trimEnd())
          line = ''
        }
        const character = node.text[index]
        if (character === '\r' || character === '\n') {
          lines.push(line)
          line = ''
          if (character === '\r' && node.text[index + 1] === '\n') index += 1
        } else {
          line += character
        }
      }
      lines.push(line)
      const lineHeight = node.fontSize
      const textX = node.align === 'center' ? node.x + node.width / 2 : node.x
      context.save()
      context.beginPath()
      context.rect(node.x, node.y, node.width, node.height)
      context.clip()
      lines.forEach((line, index) => context.fillText(line, textX, node.y + index * lineHeight))
      context.restore()
    } else {
      const image = await loadImage(node.src)
      context.drawImage(image, node.x, node.y, node.width, node.height)
    }
  }

  const rendered = canvasTo1BitBitmap(canvas, QUICK_LABEL_WIDTH, QUICK_LABEL_HEIGHT)
  const metadata = QUICK_LABEL_LAYOUTS.find((option) => option.id === layout)!
  return {
    ...metadata,
    nodes,
    bitmap: rendered.bitmap,
    width: rendered.width,
    height: rendered.height,
    textOverflow,
    textFitSuggestions,
  }
}

export async function readQuickLabelIcon(file: File): Promise<{ icon: QuickLabelIcon; name: string }> {
  if (file.type !== 'image/png' && !file.name.toLowerCase().endsWith('.png')) {
    throw new Error('O ícone deve ser um arquivo PNG local.')
  }
  if (file.size > 10 * 1024 * 1024) throw new Error('O PNG do ícone deve ter no máximo 10 MB.')
  const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  const expected = [137, 80, 78, 71, 13, 10, 26, 10]
  if (signature.length !== expected.length || !expected.every((value, index) => signature[index] === value)) {
    throw new Error('O arquivo selecionado não tem uma assinatura PNG válida.')
  }

  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Não foi possível ler o PNG do ícone.'))
    reader.onload = () => typeof reader.result === 'string'
      ? resolve(reader.result)
      : reject(new Error('Não foi possível carregar o PNG do ícone.'))
    reader.readAsDataURL(file)
  })
  const image = await loadImage(src)
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('O PNG do ícone não tem dimensões válidas.')
  return { icon: { src, width: image.naturalWidth, height: image.naturalHeight }, name: file.name }
}
