import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  applyThermalContrast,
  clampNormalizedCropRect,
  classifyPdfImportError,
  computePdfCropProjection,
  computeSafePdfRenderScale,
  DEFAULT_CROP_RECT,
  isPdfFile,
  MAX_PDF_FILE_BYTES,
  MAX_PDF_RENDER_DIMENSION,
  MAX_PDF_RENDER_SCALE,
  nextPdfRotation,
  PdfImportError,
  validatePdfFile,
} from '../src/lib/pdf-import.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

test('isPdfFile detects PDFs by MIME type or .pdf file extension', () => {
  assert.equal(isPdfFile({ name: 'etiqueta.pdf', type: 'application/pdf' }), true)
  assert.equal(isPdfFile({ name: 'ETIQUETA.PDF', type: '' }), true)
  assert.equal(isPdfFile({ name: 'shipping', type: 'application/pdf' }), true)
  assert.equal(isPdfFile({ name: 'legacy.bin', type: 'application/x-pdf' }), true)
  assert.equal(isPdfFile({ name: 'foto.png', type: 'image/png' }), false)
  assert.equal(isPdfFile({ name: 'planilha.csv', type: 'text/csv' }), false)
  assert.equal(isPdfFile(null), false)
})

test('validatePdfFile rejects non-PDF, empty, and oversized files with Portuguese errors', () => {
  assert.throws(
    () => validatePdfFile({ name: 'foto.png', type: 'image/png', size: 1024 }),
    (err) => err instanceof PdfImportError && err.code === 'NOT_PDF' && err.message === ptBR.pdfImport.errors.notPdf
  )

  assert.throws(
    () => validatePdfFile({ name: 'vazio.pdf', type: 'application/pdf', size: 0 }),
    (err) => err instanceof PdfImportError && err.code === 'EMPTY_FILE' && err.message === ptBR.pdfImport.errors.emptyFile
  )

  assert.throws(
    () =>
      validatePdfFile({
        name: 'enorme.pdf',
        type: 'application/pdf',
        size: MAX_PDF_FILE_BYTES + 1,
      }),
    (err) => err instanceof PdfImportError && err.code === 'FILE_TOO_LARGE' && /MB/.test(err.message)
  )

  assert.doesNotThrow(() => validatePdfFile({ name: 'pedido.pdf', type: 'application/pdf', size: 1024 * 64 }))
})

test('nextPdfRotation cycles cleanly through 0, 90, 180, 270 degrees', () => {
  assert.equal(nextPdfRotation(0), 90)
  assert.equal(nextPdfRotation(90), 180)
  assert.equal(nextPdfRotation(180), 270)
  assert.equal(nextPdfRotation(270), 0)
})

test('computeSafePdfRenderScale caps rendered dimensions to prevent memory spikes on large pages', () => {
  // Typical A4 page (595x842 pt) onto 50x30 mm label (400x240 px)
  const a4Scale = computeSafePdfRenderScale(595, 842, 400, 240)
  assert.ok(a4Scale >= 1 && a4Scale <= MAX_PDF_RENDER_SCALE)
  assert.ok(595 * a4Scale <= MAX_PDF_RENDER_DIMENSION + 1)
  assert.ok(842 * a4Scale <= MAX_PDF_RENDER_DIMENSION + 1)

  // Huge blueprint page (4000x3000 pt) must be scaled down under MAX_PDF_RENDER_DIMENSION
  const hugeScale = computeSafePdfRenderScale(4000, 3000, 400, 240)
  assert.ok(4000 * hugeScale <= MAX_PDF_RENDER_DIMENSION + 1)
  assert.ok(3000 * hugeScale <= MAX_PDF_RENDER_DIMENSION + 1)

  // Tiny shipping label page (142x85 pt ~ 50x30 mm) gets capped at MAX_PDF_RENDER_SCALE
  const smallScale = computeSafePdfRenderScale(142, 85, 400, 240)
  assert.equal(smallScale, MAX_PDF_RENDER_SCALE)
})

test('computePdfCropProjection computes fit, fill, and free-crop geometry accurately', () => {
  // Fit: portrait A4-like page (600x800) into landscape label (400x240)
  const fit = computePdfCropProjection(600, 800, 400, 240, 'fit')
  assert.equal(fit.sx, 0)
  assert.equal(fit.sy, 0)
  assert.equal(fit.sw, 600)
  assert.equal(fit.sh, 800)
  assert.equal(fit.dh, 240)
  assert.equal(fit.dw, 180)
  assert.equal(fit.dx, 110)
  assert.equal(fit.dy, 0)

  // Fill: portrait page (600x800) covers landscape label (400x240) with vertical crop
  const fill = computePdfCropProjection(600, 800, 400, 240, 'fill')
  assert.equal(fill.dx, 0)
  assert.equal(fill.dy, 0)
  assert.equal(fill.dw, 400)
  assert.equal(fill.dh, 240)
  assert.equal(fill.sw, 600)
  assert.equal(Math.round(fill.sh), 360)
  assert.equal(Math.round(fill.sy), 220)

  // Free-crop: extract a 5:3 region (matching 400x240) from a 1000x1000 page
  const free = computePdfCropProjection(1000, 1000, 400, 240, 'free-crop', {
    x: 0.2,
    y: 0.1,
    width: 0.5,
    height: 0.3,
  })
  assert.equal(free.sx, 200)
  assert.equal(free.sy, 100)
  assert.equal(free.sw, 500)
  assert.equal(free.sh, 300)
  assert.equal(free.dw, 400)
  assert.equal(free.dh, 240)
  assert.equal(free.dx, 0)
  assert.equal(free.dy, 0)
})

test('clampNormalizedCropRect enforces valid bounds and minimum crop size', () => {
  const clamped = clampNormalizedCropRect({ x: -0.5, y: 0.99, width: 0.01, height: 0.5 })
  assert.ok(clamped.x >= 0)
  assert.ok(clamped.y >= 0)
  assert.ok(clamped.x + clamped.width <= 1.0001)
  assert.ok(clamped.y + clamped.height <= 1.0001)
  assert.ok(clamped.width >= 0.08)

  const defaultClamped = clampNormalizedCropRect(DEFAULT_CROP_RECT)
  assert.deepEqual(defaultClamped, DEFAULT_CROP_RECT)
})

test('applyThermalContrast binarizes cleanly in text-barcode mode and dithers gradients in photo-halftone mode', () => {
  // 4x1 row: dark bar, mid-gray, light gray, transparent pixel
  const textRgba = new Uint8ClampedArray([30, 30, 30, 255, 120, 120, 120, 255, 220, 220, 220, 255, 0, 0, 0, 0])
  applyThermalContrast(textRgba, 4, 1, 'text-barcode', 176)
  // Dark and mid-gray become black (0), light gray and transparent (composited over white) become white (255)
  assert.equal(textRgba[0], 0)
  assert.equal(textRgba[4], 0)
  assert.equal(textRgba[8], 255)
  assert.equal(textRgba[12], 255)
  assert.equal(textRgba[15], 255)

  // 8x2 uniform 50% gray patch in photo-halftone mode must contain both black and white dithered pixels
  const halftoneRgba = new Uint8ClampedArray(8 * 2 * 4)
  for (let i = 0; i < 8 * 2; i++) {
    halftoneRgba[i * 4] = 128
    halftoneRgba[i * 4 + 1] = 128
    halftoneRgba[i * 4 + 2] = 128
    halftoneRgba[i * 4 + 3] = 255
  }
  applyThermalContrast(halftoneRgba, 8, 2, 'photo-halftone')
  let blackCount = 0
  let whiteCount = 0
  for (let i = 0; i < 8 * 2; i++) {
    const v = halftoneRgba[i * 4]
    assert.ok(v === 0 || v === 255)
    if (v === 0) blackCount++
    else whiteCount++
  }
  assert.ok(blackCount > 0 && whiteCount > 0, 'Floyd-Steinberg dithering should mix black and white pixels for 50% gray')
})

test('classifyPdfImportError maps pdfjs-dist parser exceptions to Portuguese user messages', () => {
  const pwErr = classifyPdfImportError({ name: 'PasswordException', message: 'No password given' })
  assert.equal(pwErr.code, 'PASSWORD_PROTECTED')
  assert.equal(pwErr.message, ptBR.pdfImport.errors.passwordProtected)

  const invalidErr = classifyPdfImportError({
    name: 'InvalidPDFException',
    message: 'Invalid PDF structure',
  })
  assert.equal(invalidErr.code, 'INVALID_PDF')
  assert.equal(invalidErr.message, ptBR.pdfImport.errors.invalidPdf)

  const genericErr = classifyPdfImportError(new Error('Unexpected failure'))
  assert.equal(genericErr.code, 'UNKNOWN')
  assert.equal(genericErr.message, ptBR.pdfImport.errors.unknown)
})

test('ToolSidebar, LabelCanvas, and App wire PDF import entry points and lazy PdfImportModal', async () => {
  const [sidebarSrc, canvasSrc, appSrc] = await Promise.all([
    readFile(new URL('../src/components/designer/ToolSidebar.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
  ])

  assert.match(sidebarSrc, /'pdf'/, 'ToolSidebar must include pdf in Tool union and TOOL_OPTIONS')
  assert.match(sidebarSrc, /ptBR\.tools\.pdf\.label/)

  assert.match(canvasSrc, /application\/pdf/, 'LabelCanvas GENERAL_IMAGE_ACCEPT must include PDF')
  assert.match(canvasSrc, /isPdfFile\(file\)/, 'LabelCanvas must detect dropped and selected PDF files')
  assert.match(canvasSrc, /addFullSizeImage\(/, 'LabelCanvas must expose addFullSizeImage without 100px cap')

  assert.match(appSrc, /const PdfImportModal = retryableLazy\(/, 'App.tsx must load PdfImportModal via retryableLazy')
  assert.match(appSrc, /onRetry=\{PdfImportModal\.reset\}/, 'App.tsx must wrap PdfImportModal in LazyModalBoundary with reset')
  assert.match(appSrc, /ptBR\.pdfImport\.loadingModal/)
})
