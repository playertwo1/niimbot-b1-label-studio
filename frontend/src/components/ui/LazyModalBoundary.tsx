import { Component, Suspense, useEffect, type ErrorInfo, type ReactNode } from 'react'

interface LazyModalErrorOverlayProps {
  onClose: () => void
  onRetry?: () => void
}

function LazyModalErrorOverlay({ onClose, onRetry }: LazyModalErrorOverlayProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown, true)
    return () => document.removeEventListener('keydown', handleKeyDown, true)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="lazy-modal-error-title"
        className="w-full max-w-sm bg-[#1a1a1a] border border-red-500/40 rounded-lg shadow-2xl p-5 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="lazy-modal-error-title" className="text-sm font-semibold text-red-300">
          Erro ao carregar recurso
        </h2>
        <p className="mt-2 text-xs text-gray-300 leading-relaxed">
          Não foi possível carregar esta janela. Verifique sua conexão e tente novamente.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs rounded bg-[#333] hover:bg-[#444] text-gray-200 transition-colors"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={() => {
              if (onRetry) {
                onRetry()
              } else {
                window.location.reload()
              }
            }}
            className="px-3 py-1.5 text-xs rounded bg-blue-600 hover:bg-blue-500 text-white font-medium transition-colors"
          >
            Recarregar
          </button>
        </div>
      </div>
    </div>
  )
}

interface ErrorBoundaryProps {
  onClose: () => void
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

class ModalErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Failed to load lazy modal chunk:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return <LazyModalErrorOverlay onClose={this.props.onClose} />
    }
    return this.props.children
  }
}

export interface LazyModalBoundaryProps {
  loadingLabel: string
  onClose: () => void
  children: ReactNode
}

export function LazyModalBoundary({ loadingLabel, onClose, children }: LazyModalBoundaryProps) {
  return (
    <ModalErrorBoundary onClose={onClose}>
      <Suspense
        fallback={
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
            <div className="bg-[#1a1a1a] border border-white/10 rounded-lg shadow-2xl px-6 py-4 text-xs text-gray-300">
              {loadingLabel}
            </div>
          </div>
        }
      >
        {children}
      </Suspense>
    </ModalErrorBoundary>
  )
}
