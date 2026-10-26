import { useState } from 'react'
import type { LabelCanvasHandle } from './LabelCanvas'
import { Button } from '../ui/Button'
import { ptBR } from '../../i18n/pt-BR'

interface ElementToolbarProps {
  canvasRef: React.RefObject<LabelCanvasHandle | null>
  hasSelection: boolean
}

export function ElementToolbar({ canvasRef, hasSelection }: ElementToolbarProps) {
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<void> | void) => {
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-1.5 px-3 py-2 border-b border-white/10 bg-[#2a2a2a] shrink-0">
      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => run(() => canvasRef.current?.addText())}
        title={ptBR.tools.text.title}
      >
        T {ptBR.tools.text.label}
      </Button>

      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => run(() => canvasRef.current?.addRect())}
        title={ptBR.tools.rect.title}
      >
        ▭ {ptBR.tools.rect.label}
      </Button>

      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => {
          const content = window.prompt('Conteúdo do QR code', '{{url}}')
          if (content == null) return
          run(() => canvasRef.current?.addQR(content) ?? Promise.resolve())
        }}
        title={ptBR.tools.qr.title}
      >
        ⬛ {ptBR.tools.qr.label}
      </Button>

      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => {
          const content = window.prompt('Conteúdo do código de barras', '{{barcode}}')
          if (content == null) return
          run(() => canvasRef.current?.addBarcode(content) ?? Promise.resolve())
        }}
        title={ptBR.tools.barcode.title}
      >
        ▦ {ptBR.tools.barcode.label}
      </Button>

      <div className="w-px h-5 bg-white/10 mx-1" />

      <Button
        variant="danger"
        size="sm"
        disabled={!hasSelection || busy}
        onClick={() => canvasRef.current?.deleteSelected()}
        title={ptBR.tools.delete.title}
      >
        🗑 {ptBR.tools.delete.label}
      </Button>
    </div>
  )
}
