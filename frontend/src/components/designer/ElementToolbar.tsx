import { useState, type FormEvent } from 'react'
import type { LabelCanvasHandle } from './LabelCanvas'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { ptBR } from '../../i18n/pt-BR'

interface ElementToolbarProps {
  canvasRef: React.RefObject<LabelCanvasHandle | null>
  hasSelection: boolean
}

export function ElementToolbar({ canvasRef, hasSelection }: ElementToolbarProps) {
  const [busy, setBusy] = useState(false)
  const [pendingCode, setPendingCode] = useState<{ type: 'qr' | 'barcode'; value: string } | null>(null)

  const run = async (fn: () => Promise<void> | void) => {
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  const handleCloseCodeModal = () => {
    setPendingCode(null)
  }

  const handleSubmitCodeModal = (e: FormEvent) => {
    e.preventDefault()
    if (!pendingCode) return
    const trimmed = pendingCode.value.trim()
    if (!trimmed) {
      setPendingCode(null)
      return
    }
    const { type } = pendingCode
    setPendingCode(null)
    if (type === 'qr') {
      void run(() => canvasRef.current?.addQR(trimmed) ?? Promise.resolve())
    } else {
      void run(() => canvasRef.current?.addBarcode(trimmed) ?? Promise.resolve())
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
        onClick={() => setPendingCode({ type: 'qr', value: '{{url}}' })}
        title={ptBR.tools.qr.title}
      >
        ⬛ {ptBR.tools.qr.label}
      </Button>

      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => setPendingCode({ type: 'barcode', value: '{{barcode}}' })}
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

      {pendingCode && (
        <Modal
          title={pendingCode.type === 'qr' ? ptBR.codePlacement.qrTitle : ptBR.codePlacement.barcodeTitle}
          onClose={handleCloseCodeModal}
        >
          <form onSubmit={handleSubmitCodeModal} className="flex flex-col gap-4">
            <Input
              id="toolbar-code-content"
              label={ptBR.codePlacement.contentLabel}
              value={pendingCode.value}
              placeholder={
                pendingCode.type === 'qr'
                  ? ptBR.codePlacement.qrPlaceholder
                  : ptBR.codePlacement.barcodePlaceholder
              }
              autoFocus
              onChange={(e) => setPendingCode((prev) => (prev ? { ...prev, value: e.target.value } : null))}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={handleCloseCodeModal}>
                {ptBR.common.cancel}
              </Button>
              <Button type="submit" variant="primary" disabled={!pendingCode.value.trim()}>
                {ptBR.codePlacement.insert}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
