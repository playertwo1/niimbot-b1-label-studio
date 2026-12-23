import { Component, Suspense, useId, type ErrorInfo, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ptBR } from '../../i18n/pt-BR'
import { useDialogAccessibility } from './useDialogAccessibility'

interface LazyModalLoadingOverlayProps {
  loadingLabel: string
  onClose: () => void
}

function LazyModalLoadingOverlay({ loadingLabel, onClose }: LazyModalLoadingOverlayProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })

  const content = (
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 whitespace-normal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-xs bg-[#1a1a1a] border border-white/10 rounded-lg shadow-2xl px-5 py-4 text-xs text-gray-200 flex items-center justify-between gap-4 whitespace-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        <div
          id={titleId}
          role="status"
          aria-live="polite"
          className="text-gray-200"
        >
          {loadingLabel}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 px-3 py-1.5 text-xs rounded border border-control bg-[#2a2a2a] hover:bg-[#383838] text-gray-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {ptBR.common.cancel}
        </button>
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content
}

interface LazyModalErrorOverlayProps {
  onClose: () => void
  onRetry: () => void
}

function LazyModalErrorOverlay({ onClose, onRetry }: LazyModalErrorOverlayProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })
  const descriptionId = useId()

  const content = (
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 whitespace-normal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-sm bg-[#1a1a1a] border border-red-500/40 rounded-lg shadow-2xl p-5 text-white whitespace-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        <h2 id={titleId} className="text-sm font-semibold text-red-300">
          {ptBR.lazyModal.errorTitle}
        </h2>
        <p id={descriptionId} className="mt-2 text-xs text-gray-300 leading-relaxed">
          {ptBR.lazyModal.errorMessage}
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs rounded bg-[#333] hover:bg-[#444] text-gray-200 border border-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {ptBR.common.close}
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1.5 text-xs rounded bg-accent hover:bg-accent-hover text-white font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {ptBR.lazyModal.retry}
          </button>
        </div>
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content
}

interface ErrorBoundaryProps {
  loadingLabel: string
  onClose: () => void
  onRetry?: () => void
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  retryKey: number
}

class ModalErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, retryKey: 0 }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Failed to load lazy modal chunk:', error, info)
  }

  componentWillUnmount() {
    if (this.state.hasError) {
      this.props.onRetry?.()
    }
  }

  private handleRetry = () => {
    this.props.onRetry?.()
    this.setState((prev) => ({ hasError: false, retryKey: prev.retryKey + 1 }))
  }

  render() {
    if (this.state.hasError) {
      return <LazyModalErrorOverlay onClose={this.props.onClose} onRetry={this.handleRetry} />
    }
    return (
      <Suspense
        key={this.state.retryKey}
        fallback={<LazyModalLoadingOverlay loadingLabel={this.props.loadingLabel} onClose={this.props.onClose} />}
      >
        {this.props.children}
      </Suspense>
    )
  }
}

export interface LazyModalBoundaryProps {
  loadingLabel: string
  onClose: () => void
  onRetry?: () => void
  children: ReactNode
}

export function LazyModalBoundary({ loadingLabel, onClose, onRetry, children }: LazyModalBoundaryProps) {
  return (
    <ModalErrorBoundary loadingLabel={loadingLabel} onClose={onClose} onRetry={onRetry}>
      {children}
    </ModalErrorBoundary>
  )
}
