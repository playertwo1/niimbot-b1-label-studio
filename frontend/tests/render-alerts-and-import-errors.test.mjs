import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { canPrintBatchReview } from '../src/lib/batch-render.ts'
import { createHtmlRenderController } from '../src/lib/editor-render-lifecycle.ts'

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('canPrintBatchReview allows printing when selected rows are ready and batchError is null, regardless of unselected carousel errors', () => {
  assert.equal(
    canPrintBatchReview({
      printerConnected: true,
      batchRowsReady: true,
      batchPreparing: false,
      batchError: null,
      printing: false,
    }),
    true
  )

  assert.equal(
    canPrintBatchReview({
      printerConnected: false,
      batchRowsReady: true,
      batchPreparing: false,
      batchError: null,
      printing: false,
    }),
    false
  )

  assert.equal(
    canPrintBatchReview({
      printerConnected: true,
      batchRowsReady: false,
      batchPreparing: false,
      batchError: null,
      printing: false,
    }),
    false
  )

  assert.equal(
    canPrintBatchReview({
      printerConnected: true,
      batchRowsReady: true,
      batchPreparing: true,
      batchError: null,
      printing: false,
    }),
    false
  )

  assert.equal(
    canPrintBatchReview({
      printerConnected: true,
      batchRowsReady: true,
      batchPreparing: false,
      batchError: 'Falha na linha selecionada',
      printing: false,
    }),
    false
  )

  assert.equal(
    canPrintBatchReview({
      printerConnected: true,
      batchRowsReady: true,
      batchPreparing: false,
      batchError: null,
      printing: true,
    }),
    false
  )
})

test('PrintDialog renders carouselError in a role="alert" banner with retry and does not gate batch printing on carouselError', async () => {
  const source = await readFile(
    new URL('../src/components/printer/PrintDialog.tsx', import.meta.url),
    'utf8'
  )

  // Renders carouselError inside role="alert" with Portuguese copy and retry button
  assert.match(
    source,
    /\{carouselError && isBatchMode && \(\s*<div role="alert"[\s\S]*?Não foi possível carregar a prévia da linha \{carouselIndex \+ 1\}: \{carouselError\}[\s\S]*?<button type="button" onClick=\{retryCarouselPreview\}[\s\S]*?>Tentar novamente<\/button>/
  )

  // Retry clears carouselError and increments carouselRetryNonce to re-run onRenderRow
  assert.match(source, /const retryCarouselPreview = \(\) => \{\s*setCarouselError\(null\)\s*setCarouselRetryNonce\(/)
  assert.match(source, /\[carouselIndex, isBatchMode, selectedRowIndices, carouselRetryNonce, renderProfileKey\]/)

  // Monotonic request guard on carousel render
  assert.match(source, /const requestId = \+\+carouselRenderRequestRef\.current/)
  assert.match(source, /if \(carouselRenderRequestRef\.current !== requestId\) return/)

  // canPrint in batch mode delegates to canPrintBatchReview without requiring carouselBitmaps/!carouselError/!carouselLoading
  const canPrintMatch = source.match(/const canPrint =[\s\S]*?:[^\n]+/)
  assert.ok(canPrintMatch, 'canPrint expression should exist in PrintDialog.tsx')
  assert.match(canPrintMatch[0], /canPrintBatchReview\(/)
  assert.doesNotMatch(canPrintMatch[0], /carouselError|carouselLoading|carouselBitmaps\.has\(carouselIndex\)/)
})

test('createHtmlRenderController reports errors, ignores stale rejections on retry, and recovers on subsequent success', async () => {
  const deferreds = []
  const errors = []
  const updates = []
  const renderingStates = []

  const controller = createHtmlRenderController({
    debounceMs: 5,
    getTemplateId: () => 'tpl-html',
    getProfileId: () => 'simple-50x30',
    getVariableValues: () => ({ NAME: 'Teste' }),
    getCanvasSize: () => ({ w: 8, h: 4 }),
    renderHtml: () => {
      const deferred = createDeferred()
      deferreds.push(deferred)
      return deferred.promise
    },
    onBitmapUpdate: (bitmap, w, h, ctx) => {
      updates.push({ bitmap, w, h, ctx })
    },
    onRenderingChange: (isRendering) => {
      renderingStates.push(isRendering)
    },
    onError: (error) => {
      errors.push(error)
    },
  })

  // 1. First render fails -> onError called
  controller.triggerRender('<div>broken</div>')
  await new Promise((r) => setTimeout(r, 15))
  assert.equal(deferreds.length, 1)
  deferreds[0].reject(new Error('iframe failed to load'))
  await Promise.resolve()
  await Promise.resolve()

  assert.equal(errors.length, 1)
  assert.equal(errors[0].message, 'iframe failed to load')
  assert.equal(updates.length, 0)

  // 2. Retry triggered, then superseded by a newer retry before first retry rejects
  controller.triggerRender('<div>retry-1</div>')
  await new Promise((r) => setTimeout(r, 15))
  assert.equal(deferreds.length, 2)

  controller.triggerRender('<div>retry-2</div>')
  await new Promise((r) => setTimeout(r, 15))
  assert.equal(deferreds.length, 3)

  // Stale retry-1 rejects -> must be ignored by monotonic generation guard
  deferreds[1].reject(new Error('stale retry failure'))
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(errors.length, 1, 'stale rejection must not fire onError')

  // Latest retry-2 succeeds -> onBitmapUpdate fires
  deferreds[2].resolve({ bitmap: new Uint8Array(32), width: 8, height: 4 })
  await Promise.resolve()
  await Promise.resolve()

  assert.equal(updates.length, 1)
  assert.equal(updates[0].w, 8)
  assert.equal(updates[0].h, 4)
  assert.equal(renderingStates.at(-1), false)

  controller.dispose()
})

test('HtmlEditor surfaces persistent role="alert" banner with retry and notifies App to disable + Cesta and Imprimir', async () => {
  const [htmlEditorSrc, appSrc] = await Promise.all([
    readFile(new URL('../src/components/designer/HtmlEditor.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
  ])

  // HtmlEditor stores renderError state, sets it onError, clears onBitmapUpdate, and notifies onRenderError
  assert.match(htmlEditorSrc, /const \[renderError, setRenderError\] = useState<string \| null>\(null\)/)
  assert.match(htmlEditorSrc, /setRenderError\(message\)/)
  assert.match(htmlEditorSrc, /onRenderErrorRef\.current\?\.\(message/)
  assert.match(htmlEditorSrc, /setRenderError\(null\)\s*onRenderErrorRef\.current\?\.\(null/)

  // HtmlEditor renders persistent role="alert" banner with Tentar novamente wired to triggerRender
  assert.match(
    htmlEditorSrc,
    /\{renderError && \(\s*<div[\s\S]*?role="alert"[\s\S]*?Não foi possível renderizar o HTML: \{renderError\}[\s\S]*?onClick=\{handleRetryRender\}[\s\S]*?>\s*Tentar novamente\s*<\/button>/
  )
  assert.match(
    htmlEditorSrc,
    /const handleRetryRender = \(\) => \{[\s\S]*?setRenderError\(null\)[\s\S]*?renderControllerRef\.current\?\.triggerRender\(value\)/
  )

  // App wires onRenderError to invalidate bitmap so + Cesta and Imprimir stay disabled (!bitmap)
  assert.match(appSrc, /onRenderError=\{handleHtmlRenderError\}/)
  assert.match(
    appSrc,
    /const handleHtmlRenderError = useCallback\([\s\S]*?if \(renderError\) \{\s*setBitmap\(null\)\s*\}/
  )
  assert.match(appSrc, /onClick=\{handleAddToBasket\}\s*disabled=\{!bitmap \|\| addingToBasket\}/)
  assert.match(appSrc, /onClick=\{handleOpenPrintDialog\}\s*disabled=\{!bitmap\}/)
})

test('LabelCanvas reports decode and FileReader errors for both general images and manual PNG icons, routed to persistent FeedbackOverlay alert', async () => {
  const [labelCanvasSrc, appSrc, feedbackSrc] = await Promise.all([
    readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/ui/FeedbackOverlay.tsx', import.meta.url), 'utf8'),
  ])

  // App routes LabelCanvas onImageImportError to setError (persistent alert), not showToast
  assert.match(appSrc, /onImageImportError=\{setError\}/)
  assert.doesNotMatch(appSrc, /onImageImportError=\{showToast\}/)

  // FeedbackOverlay renders error inside persistent role="alert" container with dismiss button
  assert.match(feedbackSrc, /<div[\s\S]*?role="alert"[\s\S]*?\{error && \([\s\S]*?onClick=\{onDismissError\}/)

  // LabelCanvas removes `if (isManualIconUpload)` guard on addImageAt catch and reader.onerror
  const readImageMatch = labelCanvasSrc.match(/const readImage = \(\) => \{[\s\S]*?reader\.readAsDataURL\(file\)\s*\}/)
  assert.ok(readImageMatch, 'readImage helper should exist in LabelCanvas.tsx')
  assert.doesNotMatch(readImageMatch[0], /if\s*\(isManualIconUpload\)\s*onImageImportError/)
  assert.match(readImageMatch[0], /O arquivo selecionado não é um PNG válido\./)
  assert.match(readImageMatch[0], /Não foi possível decodificar a imagem selecionada/)
  assert.match(readImageMatch[0], /Não foi possível ler o PNG selecionado\./)
  assert.match(readImageMatch[0], /Não foi possível ler a imagem selecionada\./)
})
