import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ptBR } from '../../i18n/pt-BR'
import { useDialogAccessibility } from './useDialogAccessibility'

export type ModalSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

const SIZE_CLASSES: Record<ModalSize, string> = {
  xs: 'max-w-xs',
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
}

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: ModalSize
  canClose?: boolean
  portal?: boolean
  dialogClassName?: string
  bodyClassName?: string
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  size,
  canClose = true,
  portal = true,
  dialogClassName = '',
  bodyClassName = 'px-5 py-4',
}: ModalProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({
    onClose,
    canClose,
  })

  const hasExplicitMaxWidth = /\bmax-w-/.test(dialogClassName)
  const sizeClass = size ? SIZE_CLASSES[size] : hasExplicitMaxWidth ? '' : SIZE_CLASSES.md

  const content = (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 whitespace-normal"
      onClick={(e) => {
        if (e.target === e.currentTarget && canClose) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`bg-[#2a2a2a] rounded-lg shadow-xl w-full flex flex-col max-h-[calc(100dvh-2rem)] overflow-hidden whitespace-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400 ${sizeClass} ${dialogClassName}`.trim()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 shrink-0">
          <h2 id={titleId} className="text-base font-semibold min-w-0 truncate" title={title}>
            {title}
          </h2>
          <button
            type="button"
            onClick={() => {
              if (canClose) onClose()
            }}
            disabled={!canClose}
            aria-label={ptBR.common.close}
            className="shrink-0 inline-flex items-center justify-center min-h-6 min-w-6 text-gray-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-gray-400 transition-colors text-xl leading-none rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            ×
          </button>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto ${bodyClassName}`}>{children}</div>
        {footer && <div className="shrink-0 border-t border-white/10 px-5 py-3">{footer}</div>}
      </div>
    </div>
  )

  if (portal && typeof document !== 'undefined') {
    return createPortal(content, document.body)
  }

  return content
}

export interface ModalActionFooterProps {
  onCancel: () => void
  onConfirm: () => void
  confirmLabel: string
  cancelLabel?: string
  confirmDisabled?: boolean
}

export function ModalActionFooter({
  onCancel,
  onConfirm,
  confirmLabel,
  cancelLabel = ptBR.common.cancel,
  confirmDisabled = false,
}: ModalActionFooterProps) {
  return (
    <div className="flex items-center justify-between text-xs">
      <button
        type="button"
        onClick={onCancel}
        className="px-3 py-1.5 rounded bg-transparent hover:bg-white/5 text-gray-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {cancelLabel}
      </button>
      <button
        type="button"
        disabled={confirmDisabled}
        onClick={onConfirm}
        className="px-4 py-1.5 rounded bg-accent hover:bg-accent-hover disabled:opacity-40 disabled:hover:bg-accent text-white font-medium transition-colors shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {confirmLabel}
      </button>
    </div>
  )
}
