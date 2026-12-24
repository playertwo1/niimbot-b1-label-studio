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
  isPdfImportAbortError,
  loadPdfDocumentFromBytes,
  MAX_PDF_FILE_BYTES,
  MAX_PDF_RENDER_DIMENSION,
  MAX_PDF_RENDER_SCALE,
  nextPdfRotation,
  PdfImportAbortError,
  PdfImportError,
  renderPdfPageToCanvas,
  validatePdfFile,
} from '../src/lib/pdf-import.ts'
import { createPdfImportSessionController } from '../src/lib/pdf-import-session.ts'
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

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createFakePdfFile(name = 'etiqueta.pdf', bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46])) {
  return {
    name,
    type: 'application/pdf',
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }
}

function createFakeCanvas() {
  const ctx = {
    fillStyle: '',
    fillRect: () => {},
  }
  return {
    width: 0,
    height: 0,
    getContext: () => ctx,
  }
}

function wrapSignalWithListenerSpy(controller) {
  const signal = controller.signal
  let addCount = 0
  let removeCount = 0
  const spySignal = {
    get aborted() {
      return signal.aborted
    },
    addEventListener(type, listener, options) {
      addCount += 1
      return signal.addEventListener(type, listener, options)
    },
    removeEventListener(type, listener, options) {
      removeCount += 1
      return signal.removeEventListener(type, listener, options)
    },
  }
  return {
    signal: spySignal,
    getCounts: () => ({ addCount, removeCount }),
  }
}

test('loadPdfDocumentFromBytes destroys loadingTask when loadingTask.promise rejects and preserves classified PdfImportError', async () => {
  const bytes = new Uint8Array([1, 2, 3, 4]).buffer
  let destroyCalls = 0

  await assert.rejects(
    () =>
      loadPdfDocumentFromBytes(bytes, {
        loadPdfJs: async () => ({
          getDocument: () => ({
            promise: Promise.reject({ name: 'PasswordException', message: 'No password given' }),
            destroy: async () => {
              destroyCalls += 1
              throw new Error('destroy failed')
            },
          }),
        }),
      }),
    (err) => {
      assert.equal(destroyCalls, 1, 'loadingTask.destroy() must be called before throwing')
      return (
        err instanceof PdfImportError &&
        err.code === 'PASSWORD_PROTECTED' &&
        err.message === ptBR.pdfImport.errors.passwordProtected
      )
    },
  )
})

test('loadPdfDocumentFromBytes destroys loadingTask on zero-page PDF and on AbortSignal cancellation', async () => {
  const bytes = new Uint8Array([1, 2, 3, 4]).buffer

  // Zero-page document
  let zeroPageDestroyCalls = 0
  await assert.rejects(
    () =>
      loadPdfDocumentFromBytes(bytes, {
        loadPdfJs: async () => ({
          getDocument: () => ({
            promise: Promise.resolve({ numPages: 0, getPage: async () => ({}) }),
            destroy: async () => {
              zeroPageDestroyCalls += 1
            },
          }),
        }),
      }),
    (err) => err instanceof PdfImportError && err.code === 'NO_PAGES' && err.message === ptBR.pdfImport.errors.noPages,
  )
  assert.equal(zeroPageDestroyCalls, 1)

  // AbortSignal cancellation
  const deferred = createDeferred()
  const abortController = new AbortController()
  const { signal, getCounts } = wrapSignalWithListenerSpy(abortController)
  let abortDestroyCalls = 0

  const loadPromise = loadPdfDocumentFromBytes(bytes, {
    signal,
    loadPdfJs: async () => ({
      getDocument: () => ({
        promise: deferred.promise,
        destroy: async () => {
          abortDestroyCalls += 1
        },
      }),
    }),
  })

  await Promise.resolve()
  abortController.abort()
  assert.equal(abortDestroyCalls, 1, 'loadingTask.destroy() must be invoked immediately on abort')

  await assert.rejects(
    () => loadPromise,
    (err) => err instanceof PdfImportAbortError && isPdfImportAbortError(err),
  )

  const counts = getCounts()
  assert.equal(counts.addCount, 1)
  assert.equal(counts.removeCount, 1, 'abort listener must be removed in finally')
})

test('renderPdfPageToCanvas calls renderTask.cancel() and page.cleanup() on abort, removes listener in finally, and separates cancellation from render errors', async () => {
  const renderDeferred = createDeferred()
  const abortController = new AbortController()
  const { signal, getCounts } = wrapSignalWithListenerSpy(abortController)

  let cancelCalls = 0
  let cleanupCalls = 0

  const fakeDoc = {
    numPages: 2,
    getPage: async () => ({
      getViewport: ({ scale }) => ({ width: 200 * scale, height: 120 * scale }),
      render: () => ({
        promise: renderDeferred.promise,
        cancel: () => {
          cancelCalls += 1
          renderDeferred.reject({ name: 'RenderingCancelledException', message: 'Cancelled' })
          throw new Error('cancel threw synchronously')
        },
      }),
      cleanup: () => {
        cleanupCalls += 1
      },
    }),
    destroy: async () => {},
  }

  const renderPromise = renderPdfPageToCanvas(fakeDoc, 1, 0, 400, 240, {
    signal,
    createCanvas: createFakeCanvas,
  })

  // Yield so getPage resolves and page.render starts
  await new Promise((r) => setTimeout(r, 0))
  abortController.abort()

  await assert.rejects(
    () => renderPromise,
    (err) => err instanceof PdfImportAbortError && !(err instanceof PdfImportError),
  )

  assert.equal(cancelCalls, 1, 'renderTask.cancel() must be called on abort')
  assert.equal(cleanupCalls, 1, 'page.cleanup() must be called on abort')
  const counts = getCounts()
  assert.equal(counts.addCount, 1)
  assert.equal(counts.removeCount, 1, 'abort listener must be removed in finally')

  // Non-abort render failure still produces PdfImportError('RENDER_FAILED')
  const failingDoc = {
    numPages: 1,
    getPage: async () => ({
      getViewport: ({ scale }) => ({ width: 200 * scale, height: 120 * scale }),
      render: () => ({
        promise: Promise.reject(new Error('canvas blew up')),
        cancel: () => {},
      }),
      cleanup: () => {},
    }),
    destroy: async () => {},
  }

  await assert.rejects(
    () => renderPdfPageToCanvas(failingDoc, 1, 0, 400, 240, { createCanvas: createFakeCanvas }),
    (err) => err instanceof PdfImportError && err.code === 'RENDER_FAILED' && err.message === ptBR.pdfImport.errors.renderFailed,
  )
})

test('session controller destroys late-resolving document A when load B starts before load A settles', async () => {
  const deferredA = createDeferred()
  const deferredB = createDeferred()
  const signals = []
  let loadCallCount = 0

  let docADestroyed = 0
  let docBDestroyed = 0
  const docA = {
    numPages: 3,
    getPage: async () => ({}),
    destroy: async () => {
      docADestroyed += 1
    },
  }
  const docB = {
    numPages: 5,
    getPage: async () => ({}),
    destroy: async () => {
      docBDestroyed += 1
    },
  }

  const state = {
    isLoadingDoc: false,
    numPages: 0,
    docVersion: 0,
    errorMessage: '',
    successCount: 0,
  }

  const session = createPdfImportSessionController({
    callbacks: {
      onLoadStart: () => {
        state.isLoadingDoc = true
        state.errorMessage = ''
        state.numPages = 0
      },
      onLoadSuccess: ({ numPages, docVersion }) => {
        state.numPages = numPages
        state.docVersion = docVersion
        state.successCount += 1
      },
      onLoadError: (message) => {
        state.errorMessage = message
      },
      onLoadSettled: () => {
        state.isLoadingDoc = false
      },
    },
    dependencies: {
      loadDocument: async (_bytes, signal) => {
        signals.push(signal)
        loadCallCount += 1
        return loadCallCount === 1 ? deferredA.promise : deferredB.promise
      },
    },
  })

  const loadAPromise = session.loadFile(createFakePdfFile('a.pdf'))
  await Promise.resolve()
  const loadBPromise = session.loadFile(createFakePdfFile('b.pdf'))
  await Promise.resolve()

  assert.equal(signals[0]?.aborted, true, 'load A signal must be aborted when load B starts')
  assert.equal(signals[1]?.aborted, false, 'load B signal must remain active')

  // Load B resolves first
  deferredB.resolve(docB)
  assert.equal(await loadBPromise, true)
  assert.equal(state.numPages, 5)
  assert.equal(state.isLoadingDoc, false)

  // Load A resolves late (e.g. worker ignored abort) -> must be destroyed without overwriting state
  deferredA.resolve(docA)
  assert.equal(await loadAPromise, false)
  assert.equal(docADestroyed, 1, 'late-resolved document A must be destroyed')
  assert.equal(docBDestroyed, 0, 'active document B must remain intact')
  assert.equal(state.numPages, 5)
  assert.equal(state.successCount, 1)
  assert.equal(session.hasDocument(), true)

  session.dispose()
  assert.equal(docBDestroyed, 1, 'disposing session must destroy active document B')
})

test('session controller suppresses late errors from superseded loads without overwriting errorMessage or clearing isLoadingDoc', async () => {
  const deferredA = createDeferred()
  const deferredB = createDeferred()
  let loadCallCount = 0

  const state = {
    isLoadingDoc: false,
    errorMessage: '',
    numPages: 0,
    settledCalls: 0,
    errorCalls: 0,
  }

  const session = createPdfImportSessionController({
    callbacks: {
      onLoadStart: () => {
        state.isLoadingDoc = true
        state.errorMessage = ''
      },
      onLoadSuccess: ({ numPages }) => {
        state.numPages = numPages
      },
      onLoadError: (message) => {
        state.errorMessage = message
        state.errorCalls += 1
      },
      onLoadSettled: () => {
        state.isLoadingDoc = false
        state.settledCalls += 1
      },
    },
    dependencies: {
      loadDocument: async () => {
        loadCallCount += 1
        return loadCallCount === 1 ? deferredA.promise : deferredB.promise
      },
    },
  })

  const loadAPromise = session.loadFile(createFakePdfFile('corrupt-a.pdf'))
  await Promise.resolve()
  const loadBPromise = session.loadFile(createFakePdfFile('valid-b.pdf'))
  await Promise.resolve()

  // Load A fails while load B is still in flight
  deferredA.reject({ name: 'InvalidPDFException', message: 'Invalid PDF' })
  assert.equal(await loadAPromise, false)
  assert.equal(state.errorMessage, '', 'stale load A error must not set errorMessage')
  assert.equal(state.errorCalls, 0)
  assert.equal(state.isLoadingDoc, true, 'stale load A failure must not clear isLoadingDoc')
  assert.equal(state.settledCalls, 0)

  // Load B completes normally
  deferredB.resolve({ numPages: 2, getPage: async () => ({}), destroy: async () => {} })
  assert.equal(await loadBPromise, true)
  assert.equal(state.isLoadingDoc, false)
  assert.equal(state.errorMessage, '')
  assert.equal(state.numPages, 2)
  assert.equal(state.settledCalls, 1)
})

test('session controller dispose() during in-flight load destroys late document and emits no state callbacks', async () => {
  const deferred = createDeferred()
  let loadSignal = null
  let docDestroyed = 0
  const eventsAfterDispose = []

  let disposed = false
  const recordIfDisposed = (event) => {
    if (disposed) eventsAfterDispose.push(event)
  }

  const session = createPdfImportSessionController({
    callbacks: {
      onLoadStart: () => recordIfDisposed('onLoadStart'),
      onLoadSuccess: () => recordIfDisposed('onLoadSuccess'),
      onLoadError: () => recordIfDisposed('onLoadError'),
      onLoadSettled: () => recordIfDisposed('onLoadSettled'),
      onRenderStart: () => recordIfDisposed('onRenderStart'),
      onRenderSuccess: () => recordIfDisposed('onRenderSuccess'),
      onRenderError: () => recordIfDisposed('onRenderError'),
      onRenderSettled: () => recordIfDisposed('onRenderSettled'),
    },
    dependencies: {
      loadDocument: async (_bytes, signal) => {
        loadSignal = signal
        return deferred.promise
      },
    },
  })

  const loadPromise = session.loadFile(createFakePdfFile('inflight.pdf'))
  await Promise.resolve()

  disposed = true
  session.dispose()
  assert.equal(session.isDisposed(), true)
  assert.equal(loadSignal?.aborted, true, 'dispose() must abort in-flight load signal')

  // Simulate late resolution after unmount/dispose (with a rejecting destroy to ensure no unhandled rejection)
  deferred.resolve({
    numPages: 4,
    getPage: async () => ({}),
    destroy: async () => {
      docDestroyed += 1
      throw new Error('destroy failed after dispose')
    },
  })

  assert.equal(await loadPromise, false)
  assert.equal(docDestroyed, 1, 'late-resolved document after dispose() must be destroyed')
  assert.deepEqual(eventsAfterDispose, [], 'dispose() must prevent any subsequent state callbacks')
})

test('session controller cancels superseded PDF.js render tasks on rapid page/rotation changes', async () => {
  const renderDeferred1 = createDeferred()
  const renderDeferred2 = createDeferred()
  let renderCall = 0
  let cancel1Calls = 0
  let cancel2Calls = 0

  const fakeDoc = {
    numPages: 3,
    getPage: async (pageNumber) => ({
      getViewport: ({ scale }) => ({ width: 200 * scale, height: 120 * scale }),
      render: () => {
        renderCall += 1
        if (renderCall === 1) {
          return {
            promise: renderDeferred1.promise,
            cancel: () => {
              cancel1Calls += 1
              renderDeferred1.reject({ name: 'RenderingCancelledException', message: 'Cancelled' })
            },
          }
        }
        return {
          promise: renderDeferred2.promise,
          cancel: () => {
            cancel2Calls += 1
          },
        }
      },
      cleanup: () => {},
      pageNumber,
    }),
    destroy: async () => {},
  }

  const state = {
    isRenderingPage: false,
    errorMessage: '',
    renderedCanvases: [],
    renderErrors: 0,
  }

  const session = createPdfImportSessionController({
    callbacks: {
      onRenderStart: () => {
        state.isRenderingPage = true
        state.errorMessage = ''
      },
      onRenderSuccess: (canvas) => {
        state.renderedCanvases.push(canvas)
      },
      onRenderError: (message) => {
        state.errorMessage = message
        state.renderErrors += 1
      },
      onRenderSettled: () => {
        state.isRenderingPage = false
      },
    },
    dependencies: {
      loadDocument: async () => fakeDoc,
      renderPage: (doc, pageNumber, rotation, targetWidth, targetHeight, signal) =>
        renderPdfPageToCanvas(doc, pageNumber, rotation, targetWidth, targetHeight, {
          signal,
          createCanvas: createFakeCanvas,
        }),
    },
  })

  await session.loadFile(createFakePdfFile('multi.pdf'))

  const render1Promise = session.renderPage({
    pageNumber: 1,
    rotation: 0,
    targetWidth: 400,
    targetHeight: 240,
  })
  await new Promise((r) => setTimeout(r, 0))

  // User clicks next page before page 1 finishes rendering
  const render2Promise = session.renderPage({
    pageNumber: 2,
    rotation: 90,
    targetWidth: 400,
    targetHeight: 240,
  })
  await new Promise((r) => setTimeout(r, 0))

  assert.equal(cancel1Calls, 1, 'superseded page 1 renderTask.cancel() must be called')
  assert.equal(cancel2Calls, 0)
  assert.equal(await render1Promise, null)
  assert.equal(state.renderErrors, 0, 'cancelled render must not emit onRenderError')
  assert.equal(state.isRenderingPage, true, 'cancelled render must not clear isRenderingPage while page 2 is active')

  renderDeferred2.resolve()
  const canvas2 = await render2Promise
  assert.ok(canvas2 !== null)
  assert.equal(state.renderedCanvases.length, 1)
  assert.equal(state.isRenderingPage, false)
  assert.equal(state.errorMessage, '')
})

test('PdfImportModal delegates document loading, page rendering, and unmount cleanup to the session controller', async () => {
  const modalSrc = await readFile(
    new URL('../src/components/designer/PdfImportModal.tsx', import.meta.url),
    'utf8',
  )
  assert.match(modalSrc, /createPdfImportSessionController/)
  assert.match(modalSrc, /session\.dispose\(\)/)
  assert.match(modalSrc, /session\.renderPage\(/)
  assert.match(modalSrc, /session\.cancelRender\(\)/)
  assert.doesNotMatch(modalSrc, /pdfDocRef/, 'PdfImportModal must not track pdfDocRef directly')
})
