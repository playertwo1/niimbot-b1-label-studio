import type { ReactNode } from 'react'
import { ptBR } from '../../i18n/pt-BR'
import { useDialogAccessibility } from './useDialogAccessibility'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  canClose?: boolean
  dialogClassName?: string
  bodyClassName?: string
}

export function Modal({
  title,
  onClose,
  children,
  canClose = true,
  dialogClassName = 'max-w-md',
  bodyClassName = 'px-5 py-4',
}: ModalProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({
    onClose,
    canClose,
  })

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
      onClick={(e) => { if (e.target === e.currentTarget && canClose) onClose() }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`bg-[#2a2a2a] rounded-lg shadow-xl w-full mx-4 focus:outline-none ${dialogClassName}`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={ptBR.common.close}
            className="text-gray-400 hover:text-white transition-colors text-xl leading-none rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            ×
          </button>
        </div>
        <div className={bodyClassName}>{children}</div>
      </div>
    </div>
  )
}
