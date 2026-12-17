import { useEffect, useState } from 'react'
import type { Template } from '../../types/project'
import type { TemplateVersion } from '../../types/template-version'
import { calculateVersionsStorageBytes } from '../../types/template-version'
import { formatByteSize } from '../../lib/backup'
import { deleteTemplateVersion, listTemplateVersions, restoreTemplateVersion } from '../../lib/db'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'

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

export function TemplateVersionsModal({ template, onClose, onRestore }: TemplateVersionsModalProps) {
  const [versions, setVersions] = useState<TemplateVersion[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [selectedVersionForPreview, setSelectedVersionForPreview] = useState<TemplateVersion | null>(null)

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

  const storageBytes = calculateVersionsStorageBytes(versions)

  const handleRestoreClick = async (version: TemplateVersion) => {
    if (!window.confirm(`Deseja restaurar a versão ${version.version_number}? O estado atual será salvo como uma nova versão de histórico antes da troca.`)) {
      return
    }

    setActionBusy(true)
    setError(null)
    try {
      const { restored } = await restoreTemplateVersion(template.id, version.id)
      onRestore(restored)
      await loadVersions()
      setSelectedVersionForPreview(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao restaurar a versão selecionada.')
    } finally {
      setActionBusy(false)
    }
  }

  const handleDeleteClick = async (version: TemplateVersion) => {
    if (!window.confirm(`Excluir permanentemente o registro da versão ${version.version_number}? Esta ação não pode ser desfeita.`)) {
      return
    }

    setActionBusy(true)
    setError(null)
    try {
      await deleteTemplateVersion(version.id)
      await loadVersions()
      if (selectedVersionForPreview?.id === version.id) {
        setSelectedVersionForPreview(null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao excluir a versão.')
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <Modal
      title={`Histórico de Versões — ${template.name}`}
      onClose={onClose}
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
          <span className="text-[11px] text-gray-500">Sem descarte automático</span>
        </div>

        {loading && (
          <div className="flex items-center justify-center p-6 text-gray-400">
            <span>Carregando versões...</span>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded border border-red-500/30 bg-red-900/20 p-2.5 text-red-200">
            {error}
          </div>
        )}

        {!loading && versions.length === 0 && (
          <div className="text-center py-6 text-gray-400 space-y-1">
            <p className="font-medium text-gray-300">Nenhuma versão arquivada ainda.</p>
            <p className="text-[11px]">
              Uma nova versão imutável é gravada automaticamente sempre que você clica em <strong>Save</strong> com alterações.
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
                          {new Date(v.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>Perfil: <code className="text-gray-200">{v.label_profile}</code></span>
                        <span>Modo: <code className="text-gray-200">{v.mode}</code></span>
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
                        onClick={() => void handleRestoreClick(v)}
                        title="Restaurar esta versão como a atual"
                        className="px-2 py-1 rounded bg-accent/80 hover:bg-accent text-[11px] text-white font-medium transition-colors"
                      >
                        Restaurar
                      </button>
                      <IconButton
                        disabled={actionBusy}
                        onClick={() => void handleDeleteClick(v)}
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
                        <div>Orientação: <span className="text-white font-mono">{v.display_orientation}</span></div>
                        <div>Cantos: <span className="text-white font-mono">{v.corner_style}</span></div>
                        <div>Nós/Objetos: <span className="text-white font-mono">{v.canvas_json ? JSON.parse(v.canvas_json).length : 0}</span></div>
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
    </Modal>
  )
}
