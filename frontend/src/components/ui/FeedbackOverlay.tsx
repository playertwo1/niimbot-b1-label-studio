import { ptBR } from '../../i18n/pt-BR'
import { formatErrorMessage } from '../../i18n/error-messages'

interface FeedbackOverlayProps {
  error: string | null
  onDismissError: () => void
  printSuccess: string | null
  toast: string | null
}

export function FeedbackOverlay({
  error,
  onDismissError,
  printSuccess,
  toast,
}: FeedbackOverlayProps) {
  return (
    <div
      className="fixed bottom-3 right-3 z-[80] pointer-events-none flex flex-col items-end gap-2 max-w-[calc(100vw-24px)] sm:max-w-sm"
      data-testid="feedback-overlay"
    >
      <div
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className={error ? 'max-w-full' : 'sr-only'}
      >
        {error && (
          <div className="pointer-events-auto flex items-start gap-2.5 bg-[#93000a]/95 border border-red-400/50 text-[#ffdad6] rounded-lg px-3 py-2 shadow-lg text-xs max-w-full">
            <span aria-hidden="true" className="text-red-300 shrink-0 leading-4 mt-0.5">⚠</span>
            <span className="leading-snug break-words flex-1 min-w-0">
              {formatErrorMessage(error, ptBR.errors.unexpected)}
            </span>
            <button
              type="button"
              onClick={onDismissError}
              aria-label={ptBR.common.close}
              title={ptBR.common.close}
              className="ml-1 shrink-0 inline-flex items-center justify-center min-h-6 min-w-6 text-[#ffdad6]/80 hover:text-white font-semibold text-sm leading-none px-1 py-0.5 rounded transition-colors focus:outline-none focus:ring-1 focus:ring-red-300"
            >
              ×
            </button>
          </div>
        )}
      </div>

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={printSuccess ? 'max-w-full' : 'sr-only'}
      >
        {printSuccess && (
          <div className="pointer-events-auto flex items-center gap-2 bg-green-950/95 border border-green-500/50 text-green-200 rounded-lg px-3 py-2 shadow-lg text-xs max-w-full">
            <span aria-hidden="true" className="text-green-400 shrink-0">✓</span>
            <span className="leading-snug break-words">{printSuccess}</span>
          </div>
        )}
      </div>

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={toast ? 'max-w-full' : 'sr-only'}
      >
        {toast && (
          <div className="pointer-events-auto flex items-center gap-2 bg-[#1e293b]/95 border border-blue-400/40 text-blue-100 rounded-lg px-3 py-2 shadow-lg text-xs max-w-full">
            <span className="leading-snug break-words">{toast}</span>
          </div>
        )}
      </div>
    </div>
  )
}
