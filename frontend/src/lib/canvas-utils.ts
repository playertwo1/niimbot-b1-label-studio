import type Konva from 'konva'
import QRCode from 'qrcode'
import JsBarcode from 'jsbarcode'
import { resolveDynamicDateTokens } from './label-dates'

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function applyVariables(
  text: string,
  vars: Record<string, string>,
  referenceDate?: Date,
): string {
  const withVars = text.replace(/\{\{(\w+)\}\}/g, (_, name) =>
    vars[name] !== undefined ? vars[name] : `{{${name}}}`,
  )
  return resolveDynamicDateTokens(withVars, referenceDate)
}

export async function konvaStageToCanvas(
  stage: Konva.Stage,
  w: number,
  h: number,
  offsetX = 0,
  offsetY = 0
): Promise<HTMLCanvasElement> {
  const prevScale = { x: stage.scaleX(), y: stage.scaleY() }
  const prevPos = { x: stage.x(), y: stage.y() }
  stage.scale({ x: 1, y: 1 })
  stage.position({ x: 0, y: 0 })
  try {
    return stage.toCanvas({ x: offsetX, y: offsetY, width: w, height: h, pixelRatio: 1 }) as HTMLCanvasElement
  } finally {
    stage.scale(prevScale)
    stage.position(prevPos)
  }
}

export async function generateQRDataURL(
  content: string,
  size: number,
  errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H' = 'M'
): Promise<string> {
  // Generate at 4x to ensure downscaling (sharper than upscaling)
  const renderSize = Math.max(size * 4, 400)
  return QRCode.toDataURL(content, {
    width: renderSize,
    margin: 1,
    errorCorrectionLevel,
    color: { dark: '#000000', light: '#ffffff' },
  })
}

export const BARCODE_FORMATS = [
  { value: 'CODE128', label: 'Code 128 (Auto)' },
  { value: 'CODE128A', label: 'Code 128A' },
  { value: 'CODE128B', label: 'Code 128B' },
  { value: 'CODE128C', label: 'Code 128C' },
  { value: 'CODE39', label: 'Code 39' },
  { value: 'CODE93', label: 'Code 93' },
  { value: 'EAN13', label: 'EAN-13' },
  { value: 'EAN8', label: 'EAN-8' },
  { value: 'EAN5', label: 'EAN-5' },
  { value: 'EAN2', label: 'EAN-2' },
  { value: 'UPC', label: 'UPC-A' },
  { value: 'UPCE', label: 'UPC-E' },
  { value: 'ITF14', label: 'ITF-14' },
  { value: 'ITF', label: 'ITF' },
  { value: 'MSI', label: 'MSI' },
  { value: 'MSI10', label: 'MSI 10' },
  { value: 'MSI11', label: 'MSI 11' },
  { value: 'MSI1010', label: 'MSI 1010' },
  { value: 'MSI1110', label: 'MSI 1110' },
  { value: 'pharmacode', label: 'Pharmacode' },
  { value: 'codabar', label: 'Codabar' },
] as const

export type BarcodeFormat = (typeof BARCODE_FORMATS)[number]['value']

export const DEFAULT_BARCODE_FORMAT: BarcodeFormat = 'CODE128'
export const DEFAULT_BARCODE_DISPLAY_VALUE = false
export const DEFAULT_BARCODE_FONT_SIZE = 12
export const MIN_BARCODE_FONT_SIZE = 8
export const MAX_BARCODE_FONT_SIZE = 32

const BARCODE_FORMAT_SET = new Set<string>(BARCODE_FORMATS.map((f) => f.value))

export interface BarcodeGenerationOptions {
  format?: BarcodeFormat
  displayValue?: boolean
  fontSize?: number
}

export type BarcodeValidationResult =
  | { valid: true }
  | { valid: false; reason: 'empty' | 'invalid'; message: string }

export function normalizeBarcodeFormat(format?: unknown): BarcodeFormat {
  if (typeof format === 'string' && BARCODE_FORMAT_SET.has(format)) {
    return format as BarcodeFormat
  }
  return DEFAULT_BARCODE_FORMAT
}

export function clampBarcodeFontSize(fontSize?: unknown): number {
  if (typeof fontSize !== 'number' || !Number.isFinite(fontSize)) {
    return DEFAULT_BARCODE_FONT_SIZE
  }
  return Math.min(MAX_BARCODE_FONT_SIZE, Math.max(MIN_BARCODE_FONT_SIZE, Math.round(fontSize)))
}

export function hasTemplatePlaceholder(content: string): boolean {
  return /\{\{[^}]+\}\}/.test(content)
}

export function validateBarcodeContent(
  content: string,
  format: BarcodeFormat = DEFAULT_BARCODE_FORMAT,
  options?: { allowPlaceholders?: boolean }
): BarcodeValidationResult {
  const normalizedFormat = normalizeBarcodeFormat(format)
  if (!content) {
    return {
      valid: false,
      reason: 'empty',
      message: 'Informe um conteúdo para o código de barras.',
    }
  }
  if (options?.allowPlaceholders && hasTemplatePlaceholder(content)) {
    return { valid: true }
  }
  let isValid = true
  try {
    JsBarcode({} as unknown as SVGElement, content, {
      format: normalizedFormat,
      valid: (v) => {
        isValid = v
      },
    })
  } catch {
    isValid = false
  }
  if (!isValid) {
    return {
      valid: false,
      reason: 'invalid',
      message: `Conteúdo inválido para o formato ${normalizedFormat}.`,
    }
  }
  return { valid: true }
}

export async function generateBarcodeDataURLAsync(
  content: string,
  _width: number,
  height: number,
  options?: BarcodeGenerationOptions
): Promise<string> {
  const format = normalizeBarcodeFormat(options?.format)
  const displayValue = options?.displayValue ?? DEFAULT_BARCODE_DISPLAY_VALUE
  const fontSize = clampBarcodeFontSize(options?.fontSize)

  const validation = validateBarcodeContent(content, format)
  if (!validation.valid) {
    throw new Error(validation.message)
  }

  const svgNode = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  try {
    JsBarcode(svgNode, content, {
      format,
      width: 2,
      height,
      displayValue,
      fontSize,
      background: '#ffffff',
      lineColor: '#000000',
    })
  } catch (error) {
    throw error instanceof Error
      ? error
      : new Error(`Conteúdo inválido para o formato ${format}.`)
  }
  svgNode.setAttribute('shape-rendering', 'crispEdges')
  const serializer = new XMLSerializer()
  const svgStr = serializer.serializeToString(svgNode)
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr)
}
