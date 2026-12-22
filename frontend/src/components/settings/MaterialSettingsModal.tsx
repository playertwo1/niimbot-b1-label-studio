import { useState, useEffect, useId, useRef } from 'react'
import type { MaterialConfig, MaterialTestStatus } from '../../types/material'
import {
  cloneMaterialConfig,
  validateMaterialConfig,
  MIN_OFFSET_X_DOTS,
  MAX_OFFSET_X_DOTS,
  MIN_OFFSET_Y_DOTS,
  MAX_OFFSET_Y_DOTS,
  MAX_MATERIAL_NAME_LENGTH,
  MAX_MATERIAL_NOTES_LENGTH,
} from '../../types/material'
import {
  listMaterialConfigs,
  saveMaterialConfig,
  deleteMaterialConfig,
} from '../../lib/db'
import {
  B1_SUPPORTED_LABEL_TYPES,
  DEFAULT_B1_LABEL_TYPE,
  findProfileById,
  getProfileDimensionsMm,
  isInlineCustomProfileId,
  normalizeB1LabelType,
  type B1LabelType,
} from '../../types/label'
import { useLabelProfiles } from '../../hooks/useLabelProfiles'
import { ptBR } from '../../i18n/pt-BR'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { IconButton } from '../ui/IconButton'
import { NumericDraftInput, type NumericDraftInputHandle } from '../ui/NumericDraftInput'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

interface MaterialSettingsModalProps {
  currentProfileId: string
  selectedMaterialId?: string | null
  onSelectMaterial?: (material: MaterialConfig) => void
  onClose: () => void
}

const TEST_STATUS_LABELS: Record<MaterialTestStatus, { label: string; badge: string }> = {
  untested: { label: 'Não testado', badge: 'bg-gray-700/60 text-gray-300 border-gray-600/40' },
  tested_ok: { label: 'Aprovado em teste', badge: 'bg-emerald-900/60 text-emerald-300 border-emerald-500/40' },
  tested_failed: { label: 'Falhou em teste', badge: 'bg-red-900/60 text-red-300 border-red-500/40' },
}

export function MaterialSettingsModal({
  currentProfileId,
  selectedMaterialId,
  onSelectMaterial,
  onClose,
}: MaterialSettingsModalProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })
  const formId = useId()
  const nameId = `${formId}-name`
  const profileSelectId = `${formId}-profile`
  const labelTypeSelectId = `${formId}-label-type`
  const densityId = `${formId}-density`
  const offsetXId = `${formId}-offset-x`
  const offsetYId = `${formId}-offset-y`
  const testStatusId = `${formId}-test-status`
  const notesId = `${formId}-notes`
  const [materials, setMaterials] = useState<MaterialConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [materialPendingDelete, setMaterialPendingDelete] = useState<MaterialConfig | null>(null)
  const [isDeletingMaterial, setIsDeletingMaterial] = useState(false)

  // Formulário de criação / edição
  const [isEditing, setIsEditing] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [profileId, setProfileId] = useState(currentProfileId)
  const [labelType, setLabelType] = useState<B1LabelType>(DEFAULT_B1_LABEL_TYPE)
  const [density, setDensity] = useState(3)
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(0)
  const offsetXInputRef = useRef<NumericDraftInputHandle>(null)
  const offsetYInputRef = useRef<NumericDraftInputHandle>(null)
  const [notes, setNotes] = useState('')
  const [testStatus, setTestStatus] = useState<MaterialTestStatus>('untested')
  const { builtInProfiles, customProfiles, allProfiles } = useLabelProfiles()

  const activeInlineProfile =
    isInlineCustomProfileId(profileId) ? findProfileById(profileId) : null
  const availableProfileIds = [
    ...allProfiles.map((p) => p.id),
    ...(activeInlineProfile ? [activeInlineProfile.id] : []),
  ]

  const loadMaterials = async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listMaterialConfigs()
      setMaterials(list)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao carregar configurações de materiais.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadMaterials()
  }, [])

  const startCreate = () => {
    setEditingId(null)
    setName('')
    setProfileId(currentProfileId)
    setLabelType(normalizeB1LabelType(findProfileById(currentProfileId)?.labelType))
    setDensity(3)
    setOffsetX(0)
    setOffsetY(0)
    setNotes('')
    setTestStatus('untested')
    setIsEditing(true)
    setFeedback(null)
  }

  const startEdit = (mat: MaterialConfig) => {
    setEditingId(mat.id)
    setName(mat.name)
    setProfileId(mat.profile_id)
    setLabelType(normalizeB1LabelType(mat.label_type ?? findProfileById(mat.profile_id)?.labelType))
    setDensity(mat.density)
    setOffsetX(mat.offset_x_dots)
    setOffsetY(mat.offset_y_dots)
    setNotes(mat.notes ?? '')
    setTestStatus(mat.test_status)
    setIsEditing(true)
    setFeedback(null)
  }

  const handleDuplicate = async (mat: MaterialConfig) => {
    const clone = cloneMaterialConfig(mat)
    try {
      await saveMaterialConfig(clone)
      setFeedback(`Material duplicado como "${clone.name}".`)
      await loadMaterials()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao duplicar o material.')
    }
  }

  const handleDelete = (mat: MaterialConfig) => {
    if (mat.origin === 'default') {
      setError('Configurações de material padrão não podem ser excluídas.')
      return
    }
    setMaterialPendingDelete(mat)
  }

  const handleConfirmDelete = async () => {
    if (!materialPendingDelete || isDeletingMaterial) return
    const mat = materialPendingDelete
    setIsDeletingMaterial(true)
    try {
      await deleteMaterialConfig(mat.id)
      setFeedback(`Material "${mat.name}" excluído.`)
      await loadMaterials()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao excluir o material.')
    } finally {
      setIsDeletingMaterial(false)
      setMaterialPendingDelete(null)
    }
  }

  const handleSaveForm = async () => {
    const committedOffsetX = offsetXInputRef.current ? offsetXInputRef.current.commit() : offsetX
    const committedOffsetY = offsetYInputRef.current ? offsetYInputRef.current.commit() : offsetY

    const draft: Partial<MaterialConfig> = {
      name: name.trim(),
      profile_id: profileId,
      label_type: labelType,
      density,
      offset_x_dots: committedOffsetX,
      offset_y_dots: committedOffsetY,
      notes: notes.trim(),
      test_status: testStatus,
    }

    const validation = validateMaterialConfig(draft, availableProfileIds)
    if (!validation.valid) {
      setError(validation.errors.join(' '))
      return
    }

    const now = new Date().toISOString()
    const configToSave: MaterialConfig = {
      id: editingId ?? `mat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: name.trim(),
      profile_id: profileId,
      label_type: labelType,
      density,
      offset_x_dots: committedOffsetX,
      offset_y_dots: committedOffsetY,
      notes: notes.trim() || undefined,
      origin: editingId ? (materials.find((m) => m.id === editingId)?.origin ?? 'local_created') : 'local_created',
      test_status: testStatus,
      created_at: editingId ? (materials.find((m) => m.id === editingId)?.created_at ?? now) : now,
      updated_at: now,
    }

    try {
      await saveMaterialConfig(configToSave)
      setIsEditing(false)
      setFeedback(`Configuração de material "${configToSave.name}" salva com sucesso.`)
      await loadMaterials()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao salvar configuração de material.')
    }
  }

  const handleSelect = (mat: MaterialConfig) => {
    if (onSelectMaterial) {
      onSelectMaterial(mat)
      onClose()
    }
  }

  const profileNameById = (id: string) => findProfileById(id)?.name ?? id

  return (
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-[#2a2a2a] border border-white/10 rounded-lg w-full max-w-2xl max-h-[calc(100dvh-2rem)] flex flex-col shadow-2xl overflow-hidden focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-white/10 bg-[#222]">
          <div>
            <h2 id={titleId} className="text-sm font-semibold text-white">{ptBR.materials.title}</h2>
            <p className="text-[11px] text-gray-400 mt-0.5">
              {ptBR.materials.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white text-xl leading-none w-8 h-8 flex items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            aria-label="Fechar"
          >
            ×
          </button>
        </div>

        {/* Feedback / Error */}
        {feedback && (
          <div role="status" className="mx-4 mt-3 text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded px-3 py-2">
            {feedback}
          </div>
        )}
        {error && (
          <div role="alert" className="mx-4 mt-3 text-xs text-red-300 bg-red-950/40 border border-red-500/40 rounded px-3 py-2 flex items-center justify-between">
            <span>{error}</span>
            <IconButton
              aria-label="Fechar mensagem de erro"
              onClick={() => setError(null)}
              className="ml-2 text-red-200 hover:text-white rounded px-1"
            >
              ✕
            </IconButton>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {isEditing ? (
            /* Formulário de Edição */
            <div className="flex flex-col gap-4 bg-[#1e1e1e] border border-white/10 rounded-lg p-4">
              <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
                {editingId ? 'Editar Material' : 'Novo Material'}
              </h3>

              <div>
                <label htmlFor={nameId} className="block text-xs text-gray-300 mb-1">Nome ou Referência do Material *</label>
                <input
                  id={nameId}
                  type="text"
                  maxLength={MAX_MATERIAL_NAME_LENGTH}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Vinil Fosco 50×30 ou Papel Contínuo"
                  className="w-full bg-[#111] border border-white/15 rounded px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={profileSelectId} className="block text-xs text-gray-300 mb-1">Perfil da Etiqueta *</label>
                  <select
                    id={profileSelectId}
                    value={profileId}
                    onChange={(e) => setProfileId(e.target.value)}
                    className="w-full bg-[#111] border border-white/15 rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    {builtInProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                    {customProfiles.length > 0 && (
                      <optgroup label={ptBR.labelSettings.customPresetsGroup}>
                        {customProfiles.map((p) => {
                          const dimsMm = getProfileDimensionsMm(p)
                          return (
                            <option key={p.id} value={p.id}>
                              {p.name} ({dimsMm.widthMm}×{dimsMm.heightMm}mm)
                            </option>
                          )
                        })}
                      </optgroup>
                    )}
                    {activeInlineProfile && (
                      <option value={activeInlineProfile.id}>
                        Personalizado ({activeInlineProfile.name})
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor={densityId} className="block text-xs text-gray-300 mb-1">
                    Densidade Padrão: <strong className="text-white">{density}</strong> (1 a 5)
                  </label>
                  <input
                    id={densityId}
                    type="range"
                    min={1}
                    max={5}
                    value={density}
                    onChange={(e) => setDensity(Number(e.target.value))}
                    className="w-full mt-2"
                  />
                </div>
              </div>

              <div>
                <label htmlFor={labelTypeSelectId} className="block text-xs text-gray-300 mb-1">
                  {ptBR.mediaType.label}
                </label>
                <select
                  id={labelTypeSelectId}
                  name="material-label-type"
                  value={labelType}
                  onChange={(e) => setLabelType(normalizeB1LabelType(Number(e.target.value)))}
                  className="w-full bg-[#111] border border-white/15 rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {B1_SUPPORTED_LABEL_TYPES.map((typeValue) => (
                    <option key={typeValue} value={typeValue}>
                      {ptBR.mediaType.options[typeValue]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={offsetXId} className="block text-xs text-gray-300 mb-1">
                    Deslocamento Horizontal X ({offsetX} pontos)
                  </label>
                  <NumericDraftInput
                    ref={offsetXInputRef}
                    id={offsetXId}
                    min={MIN_OFFSET_X_DOTS}
                    max={MAX_OFFSET_X_DOTS}
                    allowNegative
                    value={offsetX}
                    onCommit={setOffsetX}
                    className="w-full bg-[#111] border border-white/15 rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                  <span className="text-[10px] text-gray-500 block mt-1">Limite: ±32 pontos (~4 mm). Sem expansão transversal.</span>
                </div>

                <div>
                  <label htmlFor={offsetYId} className="block text-xs text-gray-300 mb-1">
                    Deslocamento Vertical Y ({offsetY} pontos)
                  </label>
                  <NumericDraftInput
                    ref={offsetYInputRef}
                    id={offsetYId}
                    min={MIN_OFFSET_Y_DOTS}
                    max={MAX_OFFSET_Y_DOTS}
                    allowNegative
                    value={offsetY}
                    onCommit={setOffsetY}
                    className="w-full bg-[#111] border border-white/15 rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                  <span className="text-[10px] text-gray-500 block mt-1">Limite: ±64 pontos (~8 mm).</span>
                </div>
              </div>

              <div>
                <label htmlFor={testStatusId} className="block text-xs text-gray-300 mb-1">Status do Teste Físico</label>
                <select
                  id={testStatusId}
                  value={testStatus}
                  onChange={(e) => setTestStatus(e.target.value as MaterialTestStatus)}
                  className="w-full bg-[#111] border border-white/15 rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="untested">Não testado fisicamente</option>
                  <option value="tested_ok">Aprovado pelo usuário em impressão real</option>
                  <option value="tested_failed">Falhou ou apresentou falhas na B1</option>
                </select>
                <span className="text-[10px] text-gray-500 block mt-1">
                  O aceite físico é específico para estes valores e não é herdado automaticamente.
                </span>
              </div>

              <div>
                <label htmlFor={notesId} className="block text-xs text-gray-300 mb-1">Observações do Material (Opcional)</label>
                <textarea
                  id={notesId}
                  rows={2}
                  maxLength={MAX_MATERIAL_NOTES_LENGTH}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Requer secagem rápida; não usar álcool; lote 2026-X."
                  className="w-full bg-[#111] border border-white/15 rounded px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-y"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1.5 rounded border border-white/15 text-xs text-gray-300 hover:bg-white/5 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveForm}
                  className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors"
                >
                  Salvar Material
                </button>
              </div>
            </div>
          ) : (
            /* Lista de Materiais */
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <span className="text-xs text-gray-400">
                  {materials.length} material(is) cadastrado(s)
                </span>
                <button
                  type="button"
                  onClick={startCreate}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-xs text-white rounded font-medium transition-colors flex items-center gap-1"
                >
                  <span>+ Novo Material</span>
                </button>
              </div>

              {loading ? (
                <div className="py-8 text-center text-xs text-gray-400">{ptBR.common.loading}</div>
              ) : materials.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500 border border-dashed border-white/10 rounded">
                  Nenhum material cadastrado.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {materials.map((mat) => {
                    const isSelected = selectedMaterialId === mat.id
                    const statusInfo = TEST_STATUS_LABELS[mat.test_status]
                    return (
                      <div
                        key={mat.id}
                        className={`rounded-lg border p-3 flex flex-col gap-2 transition-colors ${
                          isSelected
                            ? 'bg-blue-950/20 border-blue-500/50'
                            : 'bg-[#202020] border-white/10 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-xs font-semibold text-white">{mat.name}</h4>
                              {isSelected && (
                                <span className="text-[10px] bg-blue-600 text-white px-1.5 py-0.2 rounded font-bold">
                                  Ativo
                                </span>
                              )}
                              <span className={`text-[10px] px-1.5 py-0.2 rounded border ${statusInfo.badge}`}>
                                {statusInfo.label}
                              </span>
                            </div>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                              Perfil: <strong className="text-gray-200">{profileNameById(mat.profile_id)}</strong> · {ptBR.mediaType.shortLabel}: <strong className="text-gray-200">{ptBR.mediaType.options[normalizeB1LabelType(mat.label_type ?? findProfileById(mat.profile_id)?.labelType)]}</strong> · Densidade: <strong className="text-gray-200">{mat.density}</strong> · Offset: X={mat.offset_x_dots} pt, Y={mat.offset_y_dots} pt
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {onSelectMaterial && (
                              <button
                                type="button"
                                onClick={() => handleSelect(mat)}
                                className={`text-xs px-2.5 py-1 rounded transition-colors ${
                                  isSelected
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-[#333] hover:bg-[#444] text-gray-200 border border-white/10'
                                }`}
                              >
                                {isSelected ? 'Selecionado' : 'Selecionar'}
                              </button>
                            )}
                            <IconButton
                              aria-label={`Editar material ${mat.name}`}
                              title="Editar valores deste material"
                              onClick={() => startEdit(mat)}
                              className="text-xs px-2 py-1 bg-[#333] hover:bg-[#444] text-gray-300 rounded border border-white/10"
                            >
                              ✎
                            </IconButton>
                            <IconButton
                              aria-label={`Duplicar material ${mat.name}`}
                              title="Duplicar configuração de material"
                              onClick={() => handleDuplicate(mat)}
                              className="text-xs px-2 py-1 bg-[#333] hover:bg-[#444] text-gray-300 rounded border border-white/10"
                            >
                              ⧉
                            </IconButton>
                            {mat.origin !== 'default' && (
                              <IconButton
                                aria-label={`Excluir material ${mat.name}`}
                                title="Excluir configuração"
                                onClick={() => handleDelete(mat)}
                                className="text-xs px-2 py-1 bg-[#333] hover:bg-red-900/40 text-gray-400 hover:text-red-300 rounded border border-white/10"
                              >
                                ×
                              </IconButton>
                            )}
                          </div>
                        </div>
                        {mat.notes && (
                          <p className="text-[11px] text-gray-400 italic bg-[#181818] px-2.5 py-1 rounded border border-white/5">
                            "{mat.notes}"
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/10 bg-[#222] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-[#333] hover:bg-[#444] text-xs text-gray-200 transition-colors"
          >
            {ptBR.common.close}
          </button>
        </div>
      </div>

      {materialPendingDelete && (
        <ConfirmDialog
          title={ptBR.confirmDialogs.deleteMaterial.title}
          confirmLabel={ptBR.confirmDialogs.deleteMaterial.confirm}
          cancelLabel={ptBR.common.cancel}
          confirmVariant="danger"
          canClose={!isDeletingMaterial}
          onCancel={() => setMaterialPendingDelete(null)}
          onConfirm={() => void handleConfirmDelete()}
        >
          <p>{ptBR.confirmDialogs.deleteMaterial.message(materialPendingDelete.name)}</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
