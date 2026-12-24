import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import Icon from '@mdi/react'
import { mdiFilePdfBox, mdiRotateRight, mdiUpload } from '@mdi/js'
import { ptBR } from '../../i18n/pt-BR'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import {
  clampNormalizedCropRect,
  DEFAULT_CROP_RECT,
  MIN_CROP_FRACTION,
  nextPdfRotation,
  PdfImportError,
  rasterizeRenderedPdfCanvasForLabel,
  type NormalizedCropRect,
  type PdfFitMode,
  type PdfRasterizedResult,
  type PdfRotation,
  type PdfThermalContrastMode,
} from '../../lib/pdf-import'
import {
  createPdfImportSessionController,
  type PdfImportSessionController,
} from '../../lib/pdf-import-session'

export interface PdfImportModalProps {
  initialFile?: File | null
  targetWidth: number
  targetHeight: number
  onInsert: (result: PdfRasterizedResult) => void
  onClose: () => void
}

type CropDragMode = 'move' | 'resize-se'

interface CropDragState {
  mode: CropDragMode
  startClientX: number
  startClientY: number
  startRect: NormalizedCropRect
  containerWidth: number
  containerHeight: number
}

export function PdfImportModal({
  initialFile = null,
  targetWidth,
  targetHeight,
  onInsert,
  onClose,
}: PdfImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewCanvasRef = useRef<HTMLCanvasElement>(null)
  const cropContainerRef = useRef<HTMLDivElement>(null)
  const cropDragRef = useRef<CropDragState | null>(null)
  const sessionRef = useRef<PdfImportSessionController<HTMLCanvasElement> | null>(null)

  const [selectedFileName, setSelectedFileName] = useState<string>(initialFile?.name ?? '')
  const [numPages, setNumPages] = useState<number>(0)
  const [currentPage, setCurrentPage] = useState<number>(1)
  const [rotation, setRotation] = useState<PdfRotation>(0)
  const [fitMode, setFitMode] = useState<PdfFitMode>('fit')
  const [contrastMode, setContrastMode] = useState<PdfThermalContrastMode>('text-barcode')
  const [cropRect, setCropRect] = useState<NormalizedCropRect>(DEFAULT_CROP_RECT)

  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(false)
  const [isRenderingPage, setIsRenderingPage] = useState<boolean>(false)
  const [isInserting, setIsInserting] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [docVersion, setDocVersion] = useState<number>(0)
  const [renderedPageCanvas, setRenderedPageCanvas] = useState<HTMLCanvasElement | null>(null)

  const createSession = useCallback(
    () =>
      createPdfImportSessionController<HTMLCanvasElement>({
        callbacks: {
          onLoadStart: (fileName) => {
            setErrorMessage('')
            setSelectedFileName(fileName)
            setRenderedPageCanvas(null)
            setNumPages(0)
            setCurrentPage(1)
            setRotation(0)
            setCropRect(DEFAULT_CROP_RECT)
            setIsRenderingPage(false)
            setIsLoadingDoc(true)
          },
          onLoadSuccess: ({ numPages: nextNumPages, docVersion: nextDocVersion }) => {
            setNumPages(nextNumPages)
            setCurrentPage(1)
            setDocVersion(nextDocVersion)
          },
          onLoadError: (message) => {
            setErrorMessage(message)
          },
          onLoadSettled: () => {
            setIsLoadingDoc(false)
          },
          onRenderStart: () => {
            setIsRenderingPage(true)
            setErrorMessage('')
          },
          onRenderSuccess: (canvas) => {
            setRenderedPageCanvas(canvas)
          },
          onRenderError: (message) => {
            setRenderedPageCanvas(null)
            setErrorMessage(message)
          },
          onRenderSettled: () => {
            setIsRenderingPage(false)
          },
        },
      }),
    [],
  )

  const getActiveSession = useCallback(() => {
    if (!sessionRef.current || sessionRef.current.isDisposed()) {
      sessionRef.current = createSession()
    }
    return sessionRef.current
  }, [createSession])

  const loadFile = useCallback(
    (file: File) => {
      void getActiveSession().loadFile(file)
    },
    [getActiveSession],
  )

  useEffect(() => {
    const session = getActiveSession()
    return () => {
      session.dispose()
    }
  }, [getActiveSession])

  useEffect(() => {
    if (initialFile) {
      loadFile(initialFile)
    }
  }, [initialFile, loadFile])

  // Render the active page whenever document, page number, rotation, or target dims change
  useEffect(() => {
    const session = sessionRef.current
    if (!session || !session.hasDocument() || numPages < 1) {
      setRenderedPageCanvas(null)
      return
    }

    void session.renderPage({
      pageNumber: currentPage,
      rotation,
      targetWidth,
      targetHeight,
    })

    return () => {
      session.cancelRender()
    }
  }, [docVersion, numPages, currentPage, rotation, targetWidth, targetHeight])

  // Compute live rasterized preview for 'fit' / 'fill', or draw raw page for 'free-crop'
  const livePreviewResult = useMemo<PdfRasterizedResult | null>(() => {
    if (!renderedPageCanvas || fitMode === 'free-crop') {
      return null
    }
    try {
      return rasterizeRenderedPdfCanvasForLabel(renderedPageCanvas, {
        targetWidth,
        targetHeight,
        fitMode,
        contrastMode,
        crop: cropRect,
      })
    } catch {
      return null
    }
  }, [renderedPageCanvas, targetWidth, targetHeight, fitMode, contrastMode, cropRect])

  useEffect(() => {
    const previewCanvas = previewCanvasRef.current
    if (!previewCanvas || !renderedPageCanvas || fitMode !== 'free-crop') return

    previewCanvas.width = renderedPageCanvas.width
    previewCanvas.height = renderedPageCanvas.height
    const ctx = previewCanvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height)
    ctx.drawImage(renderedPageCanvas, 0, 0)
  }, [renderedPageCanvas, fitMode])

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) {
      void loadFile(file)
    }
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (file) {
      void loadFile(file)
    }
  }

  const handleCropPointerDown = (mode: CropDragMode) => (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const container = cropContainerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    cropDragRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: cropRect,
      containerWidth: rect.width,
      containerHeight: rect.height,
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }

  const handleCropPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = cropDragRef.current
    if (!drag) return
    const dx = (e.clientX - drag.startClientX) / drag.containerWidth
    const dy = (e.clientY - drag.startClientY) / drag.containerHeight

    if (drag.mode === 'move') {
      setCropRect(
        clampNormalizedCropRect({
          x: drag.startRect.x + dx,
          y: drag.startRect.y + dy,
          width: drag.startRect.width,
          height: drag.startRect.height,
        }),
      )
      return
    }

    const nextWidth = Math.min(
      1 - drag.startRect.x,
      Math.max(MIN_CROP_FRACTION, drag.startRect.width + dx),
    )
    const nextHeight = Math.min(
      1 - drag.startRect.y,
      Math.max(MIN_CROP_FRACTION, drag.startRect.height + dy),
    )
    setCropRect(
      clampNormalizedCropRect({
        x: drag.startRect.x,
        y: drag.startRect.y,
        width: nextWidth,
        height: nextHeight,
      }),
    )
  }

  const handleCropPointerUp = () => {
    cropDragRef.current = null
  }

  const handleInsertClick = () => {
    if (!renderedPageCanvas || isInserting) return
    setIsInserting(true)
    setErrorMessage('')
    try {
      const result =
        livePreviewResult ??
        rasterizeRenderedPdfCanvasForLabel(renderedPageCanvas, {
          targetWidth,
          targetHeight,
          fitMode,
          contrastMode,
          crop: cropRect,
        })
      onInsert(result)
    } catch (error) {
      setErrorMessage(
        error instanceof PdfImportError ? error.message : ptBR.pdfImport.errors.renderFailed,
      )
      setIsInserting(false)
    }
  }

  const hasLoadedDoc = numPages > 0 && docVersion > 0
  const canInsert = hasLoadedDoc && renderedPageCanvas !== null && !isLoadingDoc && !isRenderingPage && !isInserting

  const fitOptions: ReadonlyArray<{ value: PdfFitMode; label: string }> = [
    { value: 'fit', label: ptBR.pdfImport.fitOptions.fit },
    { value: 'fill', label: ptBR.pdfImport.fitOptions.fill },
    { value: 'free-crop', label: ptBR.pdfImport.fitOptions.freeCrop },
  ]

  const contrastOptions: ReadonlyArray<{ value: PdfThermalContrastMode; label: string }> = [
    { value: 'text-barcode', label: ptBR.pdfImport.contrastOptions.textBarcode },
    { value: 'photo-halftone', label: ptBR.pdfImport.contrastOptions.photoHalftone },
  ]

  return (
    <Modal
      title={ptBR.pdfImport.title}
      onClose={onClose}
      canClose={!isInserting}
      dialogClassName="max-w-[680px] bg-[#1d1d1d] border border-[#333333]"
      bodyClassName="p-4"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={isInserting}
            className="min-h-[32px] px-3.5 bg-[#262626] border-[#333333] hover:bg-[#2e2e2e]"
          >
            {ptBR.common.cancel}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleInsertClick}
            disabled={!canInsert}
            className="min-h-[32px] px-4 font-semibold"
          >
            {isInserting ? ptBR.pdfImport.insertingButton : ptBR.pdfImport.insertButton}
          </Button>
        </div>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={handleFileInputChange}
      />

      <div className="flex flex-col sm:flex-row gap-4">
        {/* Left column (~58%): Preview frame & compact page navigator */}
        <div className="w-full sm:w-[58%] flex flex-col gap-2.5">
          <div
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
            }}
            onDrop={handleDrop}
            className="bg-[#121212] border border-[#333333] rounded-md p-4 flex flex-col items-center justify-center min-h-[260px] relative"
          >
            {isLoadingDoc || isRenderingPage ? (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col items-center gap-2 text-xs text-gray-300"
              >
                <Icon path={mdiFilePdfBox} size={1.4} className="text-blue-400 animate-pulse" aria-hidden="true" />
                <span>{isLoadingDoc ? ptBR.pdfImport.loadingDocument : ptBR.pdfImport.renderingPage}</span>
              </div>
            ) : errorMessage ? (
              <div
                role="alert"
                className="w-full max-w-[300px] rounded border border-red-500/40 bg-red-950/40 p-3 text-center flex flex-col items-center gap-2.5"
              >
                <p className="text-xs text-red-200 leading-relaxed">{errorMessage}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[32px] bg-[#262626] border-[#333333] hover:bg-[#2e2e2e]"
                >
                  {ptBR.pdfImport.selectFile}
                </Button>
              </div>
            ) : !hasLoadedDoc ? (
              <div className="flex flex-col items-center text-center gap-3 max-w-[260px]">
                <Icon path={mdiFilePdfBox} size={1.8} className="text-blue-400" aria-hidden="true" />
                <p className="text-xs text-gray-200">{ptBR.pdfImport.dropHint}</p>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[32px] gap-1.5"
                >
                  <Icon path={mdiUpload} size={0.7} aria-hidden="true" />
                  <span>{ptBR.pdfImport.selectFile}</span>
                </Button>
                <p className="text-[11px] text-gray-400 leading-snug">
                  {ptBR.pdfImport.dropSubHint}
                </p>
              </div>
            ) : fitMode === 'free-crop' && renderedPageCanvas ? (
              <div className="flex flex-col items-center gap-2 w-full">
                <div
                  ref={cropContainerRef}
                  aria-label={ptBR.pdfImport.cropRegionLabel}
                  className="relative max-h-[220px] max-w-full overflow-hidden bg-white shadow-lg select-none touch-none"
                  style={{
                    aspectRatio: `${renderedPageCanvas.width} / ${renderedPageCanvas.height}`,
                    width: `min(100%, ${Math.round((220 * renderedPageCanvas.width) / Math.max(1, renderedPageCanvas.height))}px)`,
                  }}
                >
                  <canvas
                    ref={previewCanvasRef}
                    aria-label={ptBR.pdfImport.previewLabel(currentPage)}
                    className="block w-full h-full"
                  />
                  <div
                    role="presentation"
                    onPointerDown={handleCropPointerDown('move')}
                    onPointerMove={handleCropPointerMove}
                    onPointerUp={handleCropPointerUp}
                    onPointerCancel={handleCropPointerUp}
                    className="absolute border-2 border-blue-500 bg-blue-500/10 cursor-move shadow-[0_0_0_9999px_rgba(0,0,0,0.52)]"
                    style={{
                      left: `${cropRect.x * 100}%`,
                      top: `${cropRect.y * 100}%`,
                      width: `${cropRect.width * 100}%`,
                      height: `${cropRect.height * 100}%`,
                    }}
                  >
                    <button
                      type="button"
                      aria-label={ptBR.pdfImport.cropRegionLabel}
                      onPointerDown={handleCropPointerDown('resize-se')}
                      onPointerMove={handleCropPointerMove}
                      onPointerUp={handleCropPointerUp}
                      onPointerCancel={handleCropPointerUp}
                      className="absolute -bottom-2 -right-2 w-6 h-6 rounded-full bg-blue-600 border-2 border-white cursor-nwse-resize"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between w-full gap-2 text-[11px] text-gray-400">
                  <span>{ptBR.pdfImport.cropHint}</span>
                  <button
                    type="button"
                    onClick={() => setCropRect(DEFAULT_CROP_RECT)}
                    className="shrink-0 min-h-[24px] px-2 py-0.5 rounded bg-[#262626] border border-[#333333] hover:bg-[#2e2e2e] text-gray-200 transition-colors"
                  >
                    {ptBR.pdfImport.cropReset}
                  </button>
                </div>
              </div>
            ) : livePreviewResult ? (
              <div
                className="w-full max-w-[300px] bg-white shadow-lg ring-2 ring-blue-500 ring-offset-2 ring-offset-[#121212] overflow-hidden"
                style={{ aspectRatio: `${targetWidth} / ${targetHeight}` }}
              >
                <img
                  src={livePreviewResult.dataUrl}
                  alt={ptBR.pdfImport.previewLabel(currentPage)}
                  className="block w-full h-full object-contain"
                  style={{ imageRendering: 'pixelated' }}
                />
              </div>
            ) : null}
          </div>

          {/* Compact Page Navigator Bar */}
          <div className="min-h-[36px] px-2 py-1 bg-[#262626] border border-[#333333] rounded flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={!hasLoadedDoc || currentPage <= 1 || isRenderingPage || isLoadingDoc}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="min-h-[28px] px-2 py-1 rounded hover:bg-[#2e2e2e] text-gray-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              &lt; {ptBR.pdfImport.previousPage}
            </button>
            <span className="text-[#e5e5e5] font-medium tabular-nums">
              {hasLoadedDoc ? ptBR.pdfImport.pageOf(currentPage, numPages) : '—'}
            </span>
            <button
              type="button"
              disabled={!hasLoadedDoc || currentPage >= numPages || isRenderingPage || isLoadingDoc}
              onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
              className="min-h-[28px] px-2 py-1 rounded hover:bg-[#2e2e2e] text-gray-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {ptBR.pdfImport.nextPage} &gt;
            </button>
          </div>
        </div>

        {/* Right column (~42%): Stacked controls */}
        <div className="w-full sm:w-[42%] flex flex-col justify-between gap-4">
          <div className="space-y-4">
            {/* Control 1: Ajuste */}
            <div>
              <div className="block text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1.5">
                {ptBR.pdfImport.fitLabel}
              </div>
              <div
                role="group"
                aria-label={ptBR.pdfImport.fitLabel}
                className="grid grid-cols-3 gap-1 bg-[#141414] p-1 rounded border border-[#333333]"
              >
                {fitOptions.map((opt) => {
                  const active = fitMode === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      disabled={!hasLoadedDoc}
                      onClick={() => setFitMode(opt.value)}
                      className={`min-h-[36px] py-1.5 px-1.5 rounded text-[11px] font-medium leading-tight text-center transition-colors disabled:opacity-40 ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-gray-300 hover:bg-[#2e2e2e] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Control 2: Orientação */}
            <div>
              <div className="block text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1.5">
                {ptBR.pdfImport.orientationLabel}
              </div>
              <div className="flex items-center justify-between bg-[#262626] border border-[#333333] rounded px-2.5 py-1">
                <button
                  type="button"
                  disabled={!hasLoadedDoc || isRenderingPage}
                  onClick={() => setRotation((r) => nextPdfRotation(r))}
                  className="min-h-[28px] flex items-center gap-1.5 text-xs text-gray-200 hover:text-white disabled:opacity-40 transition-colors"
                >
                  <Icon path={mdiRotateRight} size={0.65} className="text-gray-400" aria-hidden="true" />
                  <span>{ptBR.pdfImport.rotate90}</span>
                </button>
                <span className="text-xs font-mono text-gray-400 tabular-nums">{rotation}°</span>
              </div>
            </div>

            {/* Control 3: Contraste térmico */}
            <div>
              <div className="block text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1.5">
                {ptBR.pdfImport.contrastLabel}
              </div>
              <div
                role="group"
                aria-label={ptBR.pdfImport.contrastLabel}
                className="grid grid-cols-2 gap-1 bg-[#141414] p-1 rounded border border-[#333333]"
              >
                {contrastOptions.map((opt) => {
                  const active = contrastMode === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      disabled={!hasLoadedDoc}
                      onClick={() => setContrastMode(opt.value)}
                      className={`min-h-[36px] py-1.5 px-2 rounded text-[11px] font-medium leading-tight text-center transition-colors disabled:opacity-40 ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-gray-300 hover:bg-[#2e2e2e] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Footer metadata & change file action */}
          <div className="space-y-1.5 pt-2">
            <p className="text-[11px] text-gray-400">
              {ptBR.pdfImport.outputSummary(targetWidth, targetHeight)}
            </p>
            {selectedFileName && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400">
                <span className="truncate" title={selectedFileName}>
                  {selectedFileName}
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0 min-h-[24px] px-1.5 text-blue-400 hover:text-blue-300 underline"
                >
                  {ptBR.pdfImport.changeFile}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}
