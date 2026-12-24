import { stringToArray } from 'konva/lib/shapes/Text'

/**
 * Pure text-fit suggestion core for G5.2.
 *
 * Offsets are UTF-16 indexes into `text`, at which the renderer may add a
 * visual line break. The original string is always returned unchanged; manual
 * CR/LF breaks stay in it and are never counted as suggested breaks.
 *
 * `measure` must measure with the renderer's loaded font and matching style
 * (for example CanvasRenderingContext2D.measureText after setting its `font`).
 * The caller owns font readiness: it must wait for the real font or have the
 * callback throw/return a non-finite width. This module never substitutes a
 * fallback font. `lineHeightMultiplier` must match the renderer; Konva.Text
 * defaults to 1.
 */

export const TEXT_FIT_MIN_FONT_SIZE = 16

export interface TextFitRegion {
  width: number
  height: number
}

export interface TextFitTypography {
  fontSize: number
  fontFamily: string
  fontStyle: string
  /** Renderer line height as a multiple of fontSize, not CSS pixels. */
  lineHeightMultiplier: number
}

export type TextFitMeasure = (text: string, fontSize: number, typography: Readonly<TextFitTypography>) => number

export type TextFitResult =
  | {
      status: 'fit'
      originalText: string
      fontSize: number
      /** UTF-16 offsets before which the renderer should add soft breaks. */
      lineBreakOffsets: number[]
      lineCount: number
    }
  | {
      status: 'impossible'
      originalText: string
      minimumFontSize: number
      /** Best available break proposal at minimumFontSize, when measurement succeeded. */
      lineBreakOffsets: number[]
      lineCount: number
      reason: 'content-exceeds-region'
    }
  | {
      status: 'measurement-error'
      originalText: string
      message: string
    }
  | {
      status: 'invalid-input'
      originalText: string
      message: string
    }

interface WrappedParagraph {
  breaks: number[]
  lineCount: number
  fits: boolean
}

function wrapParagraph(
  text: string,
  paragraphStart: number,
  fontSize: number,
  maxWidth: number,
  measure: TextFitMeasure,
  typography: Readonly<TextFitTypography>
): WrappedParagraph {
  const breaks: number[] = []
  let remainder = text
  let sourceOffset = 0
  let lineCount = 0

  while (remainder.length > 0) {
    const width = measure(remainder, fontSize, typography)
    if (!Number.isFinite(width) || width < 0) throw new Error('A medição da fonte retornou uma largura inválida.')
    if (width <= maxWidth) return { breaks, lineCount: lineCount + 1, fits: true }

    const characters = stringToArray(remainder)
    let low = 0
    let high = characters.length
    let fitCount = 0
    while (low < high) {
      const middle = (low + high) >>> 1
      const prefix = characters.slice(0, middle + 1).join('')
      const prefixWidth = measure(prefix, fontSize, typography)
      if (!Number.isFinite(prefixWidth) || prefixWidth < 0) throw new Error('A medição da fonte retornou uma largura inválida.')
      if (prefixWidth <= maxWidth) {
        fitCount = middle + 1
        low = middle + 1
      } else {
        high = middle
      }
    }
    if (fitCount === 0) return { breaks, lineCount: lineCount + 1, fits: false }

    const nextCharacter = characters[fitCount]
    let wrapCount = fitCount
    if (nextCharacter !== ' ' && nextCharacter !== '-') {
      const prefixCharacters = characters.slice(0, fitCount)
      const lastSpace = prefixCharacters.lastIndexOf(' ')
      const lastDash = prefixCharacters.lastIndexOf('-')
      const wordBoundary = Math.max(lastSpace, lastDash) + 1
      if (wordBoundary > 0) wrapCount = wordBoundary
    }

    const line = characters.slice(0, wrapCount).join('')
    const rawRemainder = characters.slice(wrapCount).join('')
    const nextLine = rawRemainder.trimStart()
    lineCount += 1
    if (!nextLine) return { breaks, lineCount, fits: true }
    const skippedWhitespace = rawRemainder.length - nextLine.length
    sourceOffset += line.length + skippedWhitespace
    breaks.push(paragraphStart + sourceOffset)
    remainder = nextLine
  }

  return { breaks, lineCount: Math.max(1, lineCount), fits: true }
}

function layoutAtSize(
  text: string,
  fontSize: number,
  region: TextFitRegion,
  typography: Readonly<TextFitTypography>,
  measure: TextFitMeasure
): WrappedParagraph {
  const paragraphs = /\r\n|\r|\n/gu
  let start = 0
  let lineCount = 1
  const breaks: number[] = []
  let match: RegExpExecArray | null

  while ((match = paragraphs.exec(text)) !== null) {
    const result = wrapParagraph(text.slice(start, match.index), start, fontSize, region.width, measure, typography)
    breaks.push(...result.breaks)
    lineCount += result.lineCount - 1
    if (!result.fits) return { breaks, lineCount, fits: false }
    start = match.index + match[0].length
    // Every explicit newline starts another line, including consecutive ones.
    lineCount += 1
  }

  const result = wrapParagraph(text.slice(start), start, fontSize, region.width, measure, typography)
  breaks.push(...result.breaks)
  lineCount += result.lineCount - 1
  if (!result.fits) return { breaks, lineCount, fits: false }

  const lineHeight = fontSize * typography.lineHeightMultiplier
  return { breaks, lineCount, fits: lineCount * lineHeight <= region.height }
}

export function layoutTextAtSize(
  text: string,
  region: TextFitRegion,
  typography: TextFitTypography,
  measure: TextFitMeasure
): { lineBreakOffsets: number[]; lineCount: number; fits: boolean } {
  if (!Number.isFinite(region.width) || region.width <= 0 || !Number.isFinite(region.height) || region.height <= 0) {
    return { lineBreakOffsets: [], lineCount: 0, fits: false }
  }
  const layout = layoutAtSize(text, typography.fontSize, region, typography, measure)
  return { lineBreakOffsets: layout.breaks, lineCount: layout.lineCount, fits: layout.fits }
}

/** Suggest a font size and soft-wrap offsets without changing the source text. */
export function suggestTextFit(
  text: string,
  region: TextFitRegion,
  typography: TextFitTypography,
  measure: TextFitMeasure,
  minFontSize: number = TEXT_FIT_MIN_FONT_SIZE
): TextFitResult {
  const invalid = (message: string): TextFitResult => ({
    status: 'invalid-input',
    originalText: text,
    message,
  })
  if (!Number.isFinite(region.width) || region.width <= 0 || !Number.isFinite(region.height) || region.height <= 0) {
    return invalid('A região deve ter largura e altura positivas.')
  }
  if (
    !Number.isFinite(typography.fontSize) ||
    typography.fontSize <= 0 ||
    !Number.isFinite(typography.lineHeightMultiplier) ||
    typography.lineHeightMultiplier <= 0 ||
    !typography.fontFamily.trim() ||
    !typography.fontStyle.trim()
  ) {
    return invalid('As propriedades tipográficas são inválidas.')
  }
  if (!Number.isFinite(minFontSize) || minFontSize <= 0) {
    return invalid('O tamanho mínimo de fonte é inválido.')
  }

  const floorSize = Math.max(1, Math.floor(minFontSize))
  const largestSize = Math.max(floorSize, Math.floor(typography.fontSize))
  const resolvedTypography = { ...typography }
  let minimumLayout: WrappedParagraph | undefined

  try {
    const largestLayout = layoutAtSize(text, largestSize, region, resolvedTypography, measure)
    if (largestLayout.fits) {
      return {
        status: 'fit',
        originalText: text,
        fontSize: largestSize,
        lineBreakOffsets: largestLayout.breaks,
        lineCount: largestLayout.lineCount,
      }
    }
    if (largestSize === floorSize) {
      minimumLayout = largestLayout
    } else {
      let low = floorSize
      let high = largestSize - 1
      let bestFit: { fontSize: number; layout: WrappedParagraph } | null = null
      while (low <= high) {
        const mid = Math.floor((low + high) / 2)
        const layout = layoutAtSize(text, mid, region, resolvedTypography, measure)
        if (mid === floorSize) minimumLayout = layout
        if (layout.fits) {
          bestFit = { fontSize: mid, layout }
          low = mid + 1
        } else {
          high = mid - 1
        }
      }
      if (bestFit) {
        return {
          status: 'fit',
          originalText: text,
          fontSize: bestFit.fontSize,
          lineBreakOffsets: bestFit.layout.breaks,
          lineCount: bestFit.layout.lineCount,
        }
      }
      if (!minimumLayout) {
        minimumLayout = layoutAtSize(text, floorSize, region, resolvedTypography, measure)
      }
    }
  } catch (error) {
    return {
      status: 'measurement-error',
      originalText: text,
      message: error instanceof Error ? error.message : 'Não foi possível medir o texto com a fonte do renderer.',
    }
  }

  return {
    status: 'impossible',
    originalText: text,
    minimumFontSize: floorSize,
    lineBreakOffsets: minimumLayout?.breaks ?? [],
    lineCount: minimumLayout?.lineCount ?? 1,
    reason: 'content-exceeds-region',
  }
}
