import { suggestTextFit, type TextFitRegion, type TextFitResult, type TextFitTypography } from './text-fit'

function fontSpec(fontSize: number, typography: Readonly<TextFitTypography>): string {
  return `${typography.fontStyle} ${fontSize}px ${typography.fontFamily}`
}

/** Measures through Canvas after the browser has resolved the same font used by Konva. */
export async function suggestCanvasTextFit(
  text: string,
  region: TextFitRegion,
  typography: TextFitTypography,
  availableFontFamilies?: readonly string[],
  minFontSize?: number
): Promise<TextFitResult> {
  if (!document.fonts || typeof document.fonts.load !== 'function') {
    return {
      status: 'measurement-error',
      originalText: text,
      message: 'Este navegador não permite confirmar o carregamento da fonte.',
    }
  }

  const familyNames = typography.fontFamily.split(',').map((family) =>
    family
      .trim()
      .replace(/^['"]|['"]$/gu, '')
      .toLocaleLowerCase()
  )
  const knownFamilies = new Set(['arial', 'serif', 'sans-serif', 'monospace', 'system-ui', 'cursive', 'fantasy'])
  if (
    !familyNames.some(
      (family) => knownFamilies.has(family) || availableFontFamilies?.some((available) => available.toLocaleLowerCase() === family)
    )
  ) {
    return {
      status: 'measurement-error',
      originalText: text,
      message: 'Não foi possível confirmar que a fonte selecionada está instalada. Escolha uma fonte disponível ou ajuste manualmente.',
    }
  }

  const initialFont = fontSpec(typography.fontSize, typography)
  try {
    await document.fonts.load(initialFont, text)
    if (!document.fonts.check(initialFont, text)) {
      throw new Error('A fonte selecionada ainda não está disponível.')
    }
    const context = document.createElement('canvas').getContext('2d')
    if (!context) throw new Error('Não foi possível medir o texto no navegador.')

    return suggestTextFit(
      text,
      region,
      typography,
      (value, fontSize, current) => {
        context.font = fontSpec(fontSize, current)
        return context.measureText(value).width
      },
      minFontSize
    )
  } catch (error) {
    return {
      status: 'measurement-error',
      originalText: text,
      message: error instanceof Error ? error.message : 'Não foi possível medir o texto com a fonte selecionada.',
    }
  }
}

/** Adds preview-only line breaks; the text stored in the model is never changed. */
export function formatTextFitPreview(text: string, offsets: readonly number[]): string {
  const breaks = new Set(offsets)
  let preview = ''
  for (let index = 0; index < text.length; index += 1) {
    if (breaks.has(index) && index > 0 && !/[\r\n]/u.test(text[index - 1] ?? '')) preview += '\n'
    preview += text[index]
  }
  return preview
}
