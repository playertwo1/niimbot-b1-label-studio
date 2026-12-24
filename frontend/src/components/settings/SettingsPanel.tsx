import { useEffect, useState } from 'react'
import type { WsStatus } from '../../lib/ws-client'
import { Modal } from '../ui/Modal'
import { Input } from '../ui/Input'
import { Button } from '../ui/Button'
import { ptBR } from '../../i18n/pt-BR'

interface SettingsPanelProps {
  backendUrl: string
  wsStatus: WsStatus
  onSave: (url: string) => void
  onClose: () => void
  onOpenBackup?: () => void
}

const STATUS_DOT: Record<WsStatus, string> = {
  connected: 'bg-green-400',
  connecting: 'bg-yellow-400 animate-pulse',
  disconnected: 'bg-gray-500',
}

const STATUS_LABEL: Record<WsStatus, string> = {
  connected: 'Conectado',
  connecting: 'Conectando…',
  disconnected: 'Desconectado',
}

export function WsStatusDot({ status, onClick }: { status: WsStatus; onClick: () => void }) {
  const statusLabel = `Backend: ${STATUS_LABEL[status]}`
  return (
    <button
      type="button"
      onClick={onClick}
      title={statusLabel}
      aria-label={statusLabel}
      className="inline-flex items-center justify-center gap-1.5 min-h-6 min-w-6 sm:px-1 text-xs text-ink-muted hover:text-gray-200 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-[#2a2a2a]"
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[status]}`} aria-hidden="true" />
      <span className="hidden sm:inline">Backend</span>
    </button>
  )
}

export function SettingsPanel({ backendUrl, wsStatus, onSave, onClose, onOpenBackup }: SettingsPanelProps) {
  const [url, setUrl] = useState(backendUrl)

  useEffect(() => {
    setUrl(backendUrl)
  }, [backendUrl])

  return (
    <Modal title="Configurações" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div>
          <Input
            id="backend-url"
            label="URL do Backend"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSave(url.trim())
            }}
            placeholder="http://192.168.1.100:8000"
          />
          <p className="mt-1 text-xs text-ink-muted">
            Deixe em branco para rodar de forma independente. O navegador se conectará via WebSocket apenas se configurado.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className={`w-2 h-2 rounded-full ${STATUS_DOT[wsStatus]}`} />
          <span className="text-ink-muted">{STATUS_LABEL[wsStatus]}</span>
        </div>

        {onOpenBackup && (
          <div className="pt-3 border-t border-white/10 flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-gray-200 block">Backup dos Dados</span>
              <span className="text-[11px] text-ink-muted block">Exportar pacote com modelos, ícones e rascunhos</span>
            </div>
            <Button
              variant="ghost"
              className="text-xs border border-control"
              onClick={() => {
                onClose()
                onOpenBackup()
              }}
            >
              Abrir Backup
            </Button>
          </div>
        )}

        <div className="flex gap-2 justify-end pt-2 border-t border-white/10">
          <Button variant="ghost" onClick={onClose}>
            {ptBR.common.cancel}
          </Button>
          <Button onClick={() => onSave(url.trim())}>Salvar e Conectar</Button>
        </div>
      </div>
    </Modal>
  )
}
