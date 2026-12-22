import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ptBR } from '../../i18n/pt-BR'
import { useDialogAccessibility } from './useDialogAccessibility'

export interface DrawerProps {
  id?: string
  title: string
  onClose: () => void
  children: ReactNode
  canClose?: boolean
  panelClassName?: string
}

export function Drawer({
  id,
  title,
  onClose,
  children,
  canClose = true,
  panelClassName = '',
}: DrawerProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({
    onClose,
    canClose,
  })

  return createPortal(
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/60"
      onClick={(e) => {
        if (e.target === e.currentTarget && canClose) onClose()
      }}
    >
      <div
        id={id}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative z-40 flex h-full w-[300px] max-w-full shrink-0 flex-col overflow-hidden border-l border-white/10 bg-[#2a2a2a] text-white shadow-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-blue-400 ${panelClassName}`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#222] px-3 py-2">
          <h2 id={titleId} className="text-xs font-semibold text-gray-300">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={ptBR.common.close}
            title={ptBR.common.close}
            className="rounded px-2 py-1 text-base leading-none text-gray-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  )
}
