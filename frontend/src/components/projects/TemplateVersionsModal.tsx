import { useEffect, useMemo, useState } from 'react'
import type { Template } from '../../types/project'
import type { TemplateVersion } from '../../types/template-version'
import { calculateVersionsStorageBytes, countCanvasJsonObjects } from '../../types/template-version'
import { formatByteSize } from '../../lib/backup'
import {
  DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT,
  deleteTemplateVersion,
  listTemplateVersions,
  restoreTemplateVersion,
} from '../../lib/db'
import { formatDisplayOrientation, formatLabelProfileName } from '../../i18n/formatters'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { IconButton } from '../ui/IconButton'
import { ptBR } from '../../i18n/pt-BR'

interface TemplateVersionsModalProps {
  template: Template
  onClose: () => void
  onRestore: (restored: Template) => void
}

const REASON_LABELS: Record<string, { label: string; color: string }> = {
  save: { label: 'Gravação', color: 'bg-blue-900/40 text-blue-300 border-blue-500/30' },
  restore: { label: 'Restauração', color: 'bg-green-900/40 text-green-300 border-green-500/30' },
  manual: { label: 'Recuperação', color: 'bg-purple-900/40 text-purple-300 border-purple-500/30' },
}

const MODE_LABELS: Record<TemplateVersion['mode'], string> = {
  canvas: 'Canvas',
  html: 'HTML',
}

const CORNER_STYLE_LABELS: Record<TemplateVersion['corner_style'], string> = {
  rect: ptBR.labelSettings.cornerRect,
  rounded: ptBR.labelSettings.cornerRounded,
}

export function TemplateVersionsModal({ template, onClose, onRestore }: TemplateVersionsModalProps) {
  const [versions, setVersions] = useState<TemplateVersion[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [selectedVersionForPreview, setSelectedVersionForPreview] = useState<TemplateVersion | null>(null)
  const [pendingConfirm, setPendingConfirm] = useState<
    | { action: 'restore'; version: TemplateVersion }
    | { action: 'delete'; version: TemplateVersion }
    | null
  >(null)

  const loadVersions = async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listTemplateVersions(template.id)
      setVersions(list)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao carregar versões do modelo.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadVersions()
  }, [template.id])

  const storageBytes = useMemo(() => calculateVersionsStorageBytes(versions), [versions])

  const handleRestoreClick = (version: TemplateVersion) => {
    setPendingConfirm({ action: 'restore', version })
  }

  const handleDeleteClick = (version: TemplateVersion) => {
    setPendingConfirm({ action: 'delete', version })
  }

  const handleConfirmAction = async () => {
    if (!pendingConfirm || actionBusy) return
    const { action, version } = pendingConfirm

    setActionBusy(true)
    setError(null)
    try {
      if (action === 'restore') {
        const { restored } = await restoreTemplateVersion(template.id, version.id)
        onRestore(restored)
        await loadVersions()
        setSelectedVersionForPreview(null)
      } else {
        await deleteTemplateVersion(version.id)
        await loadVersions()
        if (selectedVersionForPreview?.id === version.id) {
          setSelectedVersionForPreview(null)
        }
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : action === 'restore'
            ? 'Erro ao restaurar a versão selecionada.'
            : 'Erro ao excluir a versão.'
      )
    } finally {
      setActionBusy(false)
      setPendingConfirm(null)
    }
  }

  return (
    <Modal
      title={`Histórico de Versões — ${template.name}`}
      onClose={onClose}
      canClose={!actionBusy}
      size="lg"
      footer={
        <div className="flex justify-end">
          <Button variant="ghost" onClick={onClose} disabled={actionBusy}>
            Fechar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-xs w-full">
        <div className="flex flex-wrap items-center justify-between gap-1 text-gray-400 border-b border-white/10 pb-2">
          <span>
            {versions.length} versão(ões) armazenada(s) ({formatByteSize(storageBytes)})
          </span>
          <span className="text-[11px] text-gray-500">
            Retenção de até {DEFAULT_TEMPLATE_VERSIONS_PER_TEMPLATE_LIMIT} versões por modelo
          </span>
        </div>

        {loading && (
          <div className="flex items-center justify-center p-6 text-gray-400">
            <span>Carregando versões...</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded border border-red-500/30 bg-red-900/20 p-2.5 text-red-200 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="min-w-0 break-words">{error}</span>
            <Button
              variant="ghost"
              className="text-xs shrink-0"
              onClick={() => void loadVersions()}
              disabled={loading || actionBusy}
            >
              {ptBR.history.retry}
            </Button>
          </div>
        )}

        {!loading && !error && versions.length === 0 && (
          <div className="text-center py-6 text-gray-400 space-y-1">
            <p className="font-medium text-gray-300">Nenhuma versão arquivada ainda.</p>
            <p className="text-[11px]">
              Uma nova versão imutável é gravada automaticamente sempre que você clica em <strong>{ptBR.common.save}</strong> com alterações.
            </p>
          </div>
        )}

        {!loading && versions.length > 0 && (
          <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
            {versions.map((v) => {
              const reasonMeta = REASON_LABELS[v.reason ?? 'save'] ?? REASON_LABELS.save
              const isSelected = selectedVersionForPreview?.id === v.id

              return (
                <div
                  key={v.id}
                  className={`rounded border p-2.5 transition-colors ${
                    isSelected
                      ? 'border-accent bg-accent/10'
                      : 'border-white/10 bg-[#222] hover:border-white/20'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-white text-sm">
                          v{v.version_number}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] border font-medium ${reasonMeta.color}`}>
                          {reasonMeta.label}
                        </span>
                        <span className="text-[11px] text-gray-400">
                          {new Date(v.created_at).toLocaleString('pt-BR')}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>Perfil: <strong className="text-gray-200 font-medium">{formatLabelProfileName(v.label_profile)}</strong></span>
                        <span>Modo: <strong className="text-gray-200 font-medium">{MODE_LABELS[v.mode] ?? v.mode}</strong></span>
                        {v.variables && v.variables.length > 0 && (
                          <span>{v.variables.length} variável(is)</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedVersionForPreview(isSelected ? null : v)}
                        className="px-2 py-1 rounded bg-[#333] hover:bg-[#444] text-[11px] text-gray-300 transition-colors"
                      >
                        {isSelected ? 'Ocultar prévia' : 'Ver prévia'}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleRestoreClick(v)}
                        title="Restaurar esta versão como a atual"
                        className="px-2 py-1 rounded bg-accent/80 hover:bg-accent text-[11px] text-white font-medium transition-colors"
                      >
                        Restaurar
                      </button>
                      <IconButton
                        disabled={actionBusy}
                        onClick={() => handleDeleteClick(v)}
                        aria-label={`Excluir versão v${v.version_number}`}
                        title="Excluir esta versão do histórico"
                        className="p-1 text-gray-500 hover:text-red-400 rounded"
                      >
                        ×
                      </IconButton>
                    </div>
                  </div>

                  {/* Detalhes da Prévia da Versão */}
                  {isSelected && (
                    <div className="mt-2.5 pt-2 border-t border-white/10 text-[11px] text-gray-300 space-y-1.5 bg-[#1a1a1a] p-2 rounded">
                      <p className="font-semibold text-gray-200">Instantâneo desta versão:</p>
                      <div className="grid grid-cols-2 gap-2 text-[10px] text-gray-400">
                        <div>Densidade: <span className="text-white font-mono">{v.density}</span></div>
                        <div>Orientação: <span className="text-white">{formatDisplayOrientation(v.display_orientation)}</span></div>
                        <div>Cantos: <span className="text-white">{CORNER_STYLE_LABELS[v.corner_style] ?? v.corner_style}</span></div>
                        <div>Nós/Objetos: <span className="text-white font-mono">{countCanvasJsonObjects(v.canvas_json)}</span></div>
                      </div>
                      {v.mode === 'html' && v.html_content && (
                        <div className="mt-1">
                          <span className="text-gray-400 text-[10px]">Trecho HTML:</span>
                          <pre className="text-[10px] bg-[#111] p-1.5 rounded overflow-x-auto text-gray-300 max-h-16">
                            {v.html_content.slice(0, 150)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
      {pendingConfirm && (
        <ConfirmDialog
          title={
            pendingConfirm.action === 'restore'
              ? ptBR.confirmDialogs.restoreVersion.title
              : ptBR.confirmDialogs.deleteVersion.title
          }
          confirmLabel={
            pendingConfirm.action === 'restore'
              ? ptBR.confirmDialogs.restoreVersion.confirm
              : ptBR.confirmDialogs.deleteVersion.confirm
          }
          cancelLabel={ptBR.common.cancel}
          confirmVariant={pendingConfirm.action === 'restore' ? 'primary' : 'danger'}
          canClose={!actionBusy}
          onCancel={() => setPendingConfirm(null)}
          onConfirm={() => void handleConfirmAction()}
        >
          <p>
            {pendingConfirm.action === 'restore'
              ? ptBR.confirmDialogs.restoreVersion.message(pendingConfirm.version.version_number)
              : ptBR.confirmDialogs.deleteVersion.message(pendingConfirm.version.version_number)}
          </p>
        </ConfirmDialog>
      )}
    </Modal>
  )
}
