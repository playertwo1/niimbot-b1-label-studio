import { useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ptBR } from '../../i18n/pt-BR'
import { useDialogAccessibility } from './useDialogAccessibility'

export type ConfirmDialogVariant = 'primary' | 'danger' | 'success'

export interface ConfirmDialogProps {
  title: string
  children: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  confirmVariant?: ConfirmDialogVariant
  canClose?: boolean
  onConfirm: () => void
  onCancel: () => void
}

const CONFIRM_VARIANT_CLASSES: Record<ConfirmDialogVariant, string> = {
  primary: 'bg-blue-600 hover:bg-blue-500 text-white',
  danger: 'bg-red-600 hover:bg-red-500 text-white',
  success: 'bg-green-700 hover:bg-green-600 text-white',
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel = ptBR.common.confirm,
  cancelLabel = ptBR.common.cancel,
  confirmVariant = 'primary',
  canClose = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({
    onClose: onCancel,
    canClose,
  })
  const descriptionId = useId()

  const content = (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-confirm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && canClose) onCancel()
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="bg-[#262626] border border-white/20 rounded-lg max-w-md w-full p-5 space-y-4 shadow-2xl text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        <h3 id={titleId} className="text-sm font-bold text-white flex items-center gap-2">
          {title}
        </h3>
        <div id={descriptionId} className="space-y-2 text-xs text-ink-secondary leading-relaxed">
          {children}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={!canClose}
            onClick={onCancel}
            className="px-3 py-1.5 rounded border border-white/20 text-xs text-ink-secondary hover:text-white hover:border-white/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={!canClose}
            onClick={onConfirm}
            className={`px-4 py-1.5 rounded text-xs font-semibold shadow transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-40 disabled:cursor-not-allowed ${CONFIRM_VARIANT_CLASSES[confirmVariant]}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )

  if (typeof document === 'undefined') return content
  return createPortal(content, document.body)
}
