import { useState, useEffect, useCallback, useMemo } from 'react'
import * as db from '../../lib/db'
import type { PrintJobRecord, PrintHistoryResponse } from '../../lib/db'
import type { Template } from '../../types/project'
import { resolvePrintHistoryDisplay } from '../../lib/print-history'
import { ptBR } from '../../i18n/pt-BR'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

interface PrintHistoryProps {
  templates: Template[]
  onReprint: (job: PrintJobRecord) => Promise<void> | void
  onClose: () => void
}

function formatRelative(dateStr: string): string {
  const diff = Math.max(0, Date.now() - new Date(dateStr).getTime())
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'agora mesmo'
  if (mins < 60) return `há ${mins} min`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `há ${hrs} h`
  return `há ${Math.floor(hrs / 24)} d`
}

function formatAbsolute(dateStr: string): string {
  return new Date(dateStr).toLocaleString('pt-BR')
}

export function PrintHistory({ templates, onReprint, onClose }: PrintHistoryProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })
  const [jobs, setJobs] = useState<PrintJobRecord[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [failedPage, setFailedPage] = useState<number | null>(null)
  const [reprintingJobId, setReprintingJobId] = useState<string | null>(null)
  const [reprintError, setReprintError] = useState<string | null>(null)

  const templatesById = useMemo(
    () => new Map(templates.map((template) => [template.id, template])),
    [templates]
  )

  const loadPage = useCallback(async (p: number) => {
    setLoading(true)
    setError(null)
    setFailedPage(null)
    try {
      const res: PrintHistoryResponse = await db.getPrintHistory(p)
      setJobs((prev) => (p === 1 ? res.items : [...prev, ...res.items]))
      setTotal(res.total)
      setPage(p)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao carregar o histórico de impressão.')
      setFailedPage(p)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadPage(1)
  }, [loadPage])

  const handleReprintClick = useCallback(async (job: PrintJobRecord) => {
    if (reprintingJobId !== null) return
    setReprintingJobId(job.id)
    setReprintError(null)
    try {
      await onReprint(job)
    } catch (e) {
      setReprintError(
        e instanceof Error ? e.message : 'Não foi possível preparar a reimpressão desta etiqueta.'
      )
    } finally {
      setReprintingJobId(null)
    }
  }, [onReprint, reprintingJobId])

  const remainingCount = Math.max(0, total - jobs.length)

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[1px]" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative bg-[#1e1f23] border-l border-white/10 w-[400px] max-w-full sm:w-[440px] h-full flex flex-col shadow-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 shrink-0">
          <h2 id={titleId} className="text-base font-semibold text-gray-100">{ptBR.history.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={ptBR.common.close}
            className="w-7 h-7 rounded flex items-center justify-center text-gray-400 hover:bg-white/10 hover:text-white text-lg leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            ×
          </button>
        </div>

        {reprintError && (
          <div
            role="alert"
            className="mx-4 mt-3 flex items-start justify-between gap-2 rounded border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200"
          >
            <span className="min-w-0 break-words">{reprintError}</span>
            <button
              type="button"
              onClick={() => setReprintError(null)}
              aria-label={ptBR.common.close}
              className="shrink-0 text-red-300 hover:text-white px-1"
            >
              ×
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {loading && jobs.length === 0 ? (
            <div role="status" className="flex items-center justify-center h-32 text-gray-400 text-sm">
              {ptBR.common.loading}
            </div>
          ) : error && jobs.length === 0 ? (
            <div
              role="alert"
              className="m-4 flex flex-col items-center gap-3 rounded-lg border border-red-500/35 bg-red-950/35 p-5 text-center"
            >
              <p className="text-sm text-red-200 break-words">{error}</p>
              <button
                type="button"
                onClick={() => void loadPage(failedPage ?? 1)}
                className="px-3.5 py-1.5 rounded border border-red-400/40 bg-red-900/40 hover:bg-red-900/70 text-xs font-medium text-red-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              >
                {ptBR.history.retry}
              </button>
            </div>
          ) : jobs.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-gray-500 text-sm">{ptBR.history.noJobs}</div>
          ) : (
            <ul className="divide-y divide-white/10">
              {jobs.map((job) => {
                const display = resolvePrintHistoryDisplay(job, templatesById)
                const isReprinting = reprintingJobId === job.id
                const isDisabled = display.reprintMode === 'unavailable' || reprintingJobId !== null
                const actionLabel =
                  display.reprintMode === 'template'
                    ? ptBR.history.reprint
                    : display.reprintMode === 'saved-bitmap'
                      ? ptBR.history.reprintSavedImage
                      : ptBR.history.reprintUnavailable

                return (
                  <li key={job.id} className="flex gap-3.5 p-4 hover:bg-white/[0.03] transition-colors">
                    <div
                      className={`w-16 h-12 shrink-0 bg-[#121316] rounded border overflow-hidden flex items-center justify-center ${
                        job.success ? 'border-white/15' : 'border-red-500/35 opacity-80'
                      }`}
                    >
                      {job.bitmap_png_b64 ? (
                        <img
                          src={db.getBitmapDataUrl(job) ?? ''}
                          alt={display.templateName}
                          className="w-full h-full object-contain"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      ) : (
                        <span className="text-gray-500 text-[10px] text-center px-1">{ptBR.history.noImg}</span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <span className="text-[13px] font-medium text-gray-100 truncate">
                            {display.templateName}
                          </span>
                          {display.isDeleted && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/10 text-gray-300 border border-white/15 shrink-0">
                              {ptBR.history.deletedTemplate}
                            </span>
                          )}
                          {display.labelProfileLabel && (
                            <span className="text-[11px] text-gray-400 shrink-0">
                              {display.labelProfileLabel}
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded border shrink-0 ${
                            job.success
                              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/30'
                              : 'bg-red-950/60 text-red-300 border-red-500/30'
                          }`}
                        >
                          {job.success ? 'OK' : ptBR.common.error}
                        </span>
                      </div>

                      {display.visibleVariables.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {display.visibleVariables.map(({ key, value }) => (
                            <span
                              key={key}
                              title={`${key}: ${value}`}
                              className="px-2 py-0.5 rounded bg-[#292a2d] border border-white/10 text-[11px] text-gray-300 max-w-full truncate"
                            >
                              {key}: {value}
                            </span>
                          ))}
                          {display.overflowCount > 0 && (
                            <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[11px] text-gray-400 shrink-0">
                              {ptBR.history.moreFields(display.overflowCount)}
                            </span>
                          )}
                        </div>
                      )}

                      {job.error && (
                        <p className="text-xs text-red-400 break-words">{job.error}</p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-gray-400">
                          <span className="shrink-0" title={formatAbsolute(job.printed_at)}>
                            {formatRelative(job.printed_at)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{job.printer_name}</span>
                        </div>
                        <button
                          type="button"
                          disabled={isDisabled}
                          onClick={() => void handleReprintClick(job)}
                          className={`shrink-0 text-xs font-medium px-2.5 py-1 rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                            display.reprintMode === 'unavailable'
                              ? 'border-white/10 bg-white/5 text-gray-500 cursor-not-allowed'
                              : 'border-white/15 bg-[#292a2d] hover:bg-[#343538] hover:border-white/30 text-gray-100 disabled:opacity-50'
                          }`}
                        >
                          {isReprinting ? ptBR.common.loading : actionLabel}
                        </button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {error && jobs.length > 0 && (
            <div
              role="alert"
              className="m-4 flex items-center justify-between gap-3 rounded-lg border border-red-500/35 bg-red-950/35 px-3.5 py-3 text-xs text-red-200"
            >
              <span className="min-w-0 break-words">{error}</span>
              <button
                type="button"
                onClick={() => void loadPage(failedPage ?? page + 1)}
                className="shrink-0 px-3 py-1 rounded border border-red-400/40 bg-red-900/40 hover:bg-red-900/70 font-medium text-red-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              >
                {ptBR.history.retry}
              </button>
            </div>
          )}

          {loading && jobs.length > 0 && (
            <div role="status" className="p-4 text-center text-xs text-gray-400">{ptBR.common.loading}</div>
          )}
        </div>

        {!loading && !error && jobs.length > 0 && remainingCount > 0 && (
          <div className="p-3.5 border-t border-white/10 shrink-0 bg-[#1e1f23]">
            <button
              type="button"
              onClick={() => void loadPage(page + 1)}
              className="w-full text-xs font-medium py-2.5 px-4 rounded bg-[#292a2d] hover:bg-[#343538] border border-white/15 text-gray-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              {ptBR.history.loadMore(remainingCount)}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
