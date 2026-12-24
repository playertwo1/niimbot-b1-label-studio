import { useState, useRef, useId, useMemo } from 'react'
import { createPortal } from 'react-dom'
import type { Template } from '../../types/project'
import { DEFAULT_PROFILE_ID, findProfileById, getProfileDimensionsMm } from '../../types/label'
import { useLabelProfiles } from '../../hooks/useLabelProfiles'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { Select } from '../ui/Select'
import { ToggleButtonGroup } from '../ui/ToggleButtonGroup'
import { STARTER_TEMPLATES_COUNT } from '../../data/starter-templates-meta'
import { ptBR } from '../../i18n/pt-BR'
import { formatUiError } from '../../i18n/error-messages'
import { downloadJsonFile } from '../../lib/json-file-save'
import { usePortaledMenu } from '../ui/usePortaledMenu'
import { useLiveAnnouncer } from '../ui/liveAnnouncerUtils'
import { StatusText } from '../ui/StatusText'

interface TemplateDropdownProps {
  templates: Template[]
  selectedTemplateId: string | null
  onSelectTemplate: (id: string) => void
  onCreate: (name: string, profileId: string, mode: 'canvas' | 'html') => Promise<void>
  onDelete: (id: string) => Promise<void>
  onRename: (id: string, name: string) => Promise<void>
  onImport: (data: Omit<Template, 'id' | 'created_at' | 'updated_at'>) => Promise<void>
  onImportError?: (message: string) => void
  onOpenGallery: () => void
  loading: boolean
}

const MODE_LABELS: Record<'canvas' | 'html', string> = {
  canvas: 'Canvas',
  html: 'HTML',
}

const MODE_COLORS: Record<'canvas' | 'html', string> = {
  canvas: 'bg-purple-600/30 text-purple-300',
  html: 'bg-green-600/30 text-green-300',
}

export function TemplateDropdown({
  templates,
  selectedTemplateId,
  onSelectTemplate,
  onCreate,
  onDelete,
  onRename,
  onImport,
  onImportError,
  onOpenGallery,
  loading,
}: TemplateDropdownProps) {
  const {
    open,
    setOpen,
    position: dropdownPos,
    containerRef,
    buttonRef,
    menuRef,
    toggleMenu: toggleDropdown,
  } = usePortaledMenu({ align: 'left', defaultWidth: 360 })
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newProfileId, setNewProfileId] = useState<string>(DEFAULT_PROFILE_ID)
  const [newMode, setNewMode] = useState<'canvas' | 'html'>('canvas')
  const [saving, setSaving] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const formId = useId()
  const profileSelectId = `${formId}-profile`
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { builtInProfiles, customProfiles } = useLabelProfiles()
  const { announce } = useLiveAnnouncer()

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId)
  const filteredTemplates = useMemo(() => {
    const normalized = searchQuery.trim().toLocaleLowerCase('pt-BR')
    if (!normalized) return templates
    return templates.filter((template) => {
      const category = template.category?.trim() || 'Outros'
      return `${template.name} ${category}`.toLocaleLowerCase('pt-BR').includes(normalized)
    })
  }, [templates, searchQuery])

  // A menu item that opens a dialog is unmounted with the menu: hand focus to the
  // trigger first, so the dialog has an opener to return it to.
  const closeMenuForDialog = () => {
    buttonRef.current?.focus()
    setOpen(false)
  }

  const handleCreate = async () => {
    if (saving || !newName.trim()) return
    setSaving(true)
    setCreateError(null)
    try {
      await onCreate(newName.trim(), newProfileId, newMode)
      setNewName('')
      setNewProfileId(DEFAULT_PROFILE_ID)
      setNewMode('canvas')
      setShowCreate(false)
      setOpen(false)
    } catch (err) {
      setCreateError(formatUiError(err, ptBR.templateDropdown.createFailed))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await onDelete(id)
      setConfirmDeleteId(null)
    } catch (err) {
      setDeleteError(formatUiError(err, ptBR.templateDropdown.deleteFailed))
    } finally {
      setDeleting(false)
    }
  }

  const handleRename = async () => {
    if (renaming || !renamingId || !renameValue.trim()) return
    setRenaming(true)
    setRenameError(null)
    try {
      await onRename(renamingId, renameValue.trim())
      setRenamingId(null)
      setRenameValue('')
    } catch (err) {
      setRenameError(formatUiError(err, ptBR.messages.renameFailed))
    } finally {
      setRenaming(false)
    }
  }

  const handleExport = (template: Template, e: React.MouseEvent) => {
    e.stopPropagation()
    downloadJsonFile(template, `${template.name}.json`)
    setOpen(false)
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (fileInputRef.current) fileInputRef.current.value = ''

    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)

      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        typeof (parsed as Record<string, unknown>).name !== 'string' ||
        ((parsed as Record<string, unknown>).mode !== 'canvas' && (parsed as Record<string, unknown>).mode !== 'html') ||
        typeof (parsed as Record<string, unknown>).label_profile !== 'string' ||
        !('canvas_json' in parsed) ||
        !('html' in parsed) ||
        !Array.isArray((parsed as Record<string, unknown>).variables) ||
        !Array.isArray((parsed as Record<string, unknown>).print_rows) ||
        !('variable_text' in parsed)
      ) {
        console.error('Invalid template file: missing required fields')
        onImportError?.(ptBR.templateDropdown.importInvalidFile)
        return
      }

      const raw = parsed as Record<string, unknown>
      const data: Omit<Template, 'id' | 'created_at' | 'updated_at'> = {
        name: raw.name as string,
        mode: raw.mode as 'canvas' | 'html',
        label_profile: raw.label_profile as string,
        display_orientation: (raw.display_orientation as Template['display_orientation']) ?? 'landscape',
        density: typeof raw.density === 'number' ? raw.density : 3,
        canvas_json: raw.canvas_json as string | null,
        html: raw.html as string | null,
        variables: raw.variables as Template['variables'],
        print_rows: raw.print_rows as Record<string, string>[],
        variable_text: raw.variable_text as string | null,
        corner_style: (raw.corner_style as Template['corner_style']) ?? 'rect',
        category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim() : 'Outros',
        favorite: raw.favorite === true,
      }

      await onImport(data)
      setOpen(false)
    } catch (err) {
      console.error('Failed to import template:', err)
      onImportError?.(ptBR.templateDropdown.importFailed)
    }
  }

  const profileById = (id: string) => findProfileById(id)

  const confirmTarget = templates.find((t) => t.id === confirmDeleteId)
  const renameTarget = templates.find((t) => t.id === renamingId)

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        name="import-file"
        accept=".json"
        className="hidden"
        onChange={(e) => void handleImportFile(e)}
      />

      <div ref={containerRef} className="relative flex items-center gap-2">
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-haspopup="true"
          onClick={toggleDropdown}
          className="flex items-center gap-2 text-xs px-2.5 py-1.5 bg-[#333] hover:bg-[#444] rounded transition-colors border border-white/10 max-w-[200px] xl:max-w-[280px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <span className="truncate">
            {loading ? ptBR.templateDropdown.loading : (selectedTemplate?.name ?? ptBR.templateDropdown.selectTemplate)}
          </span>
          <span className="shrink-0 text-gray-400" aria-hidden="true">
            ▾
          </span>
        </button>

        {open &&
          createPortal(
            <div
              ref={menuRef}
              role="dialog"
              aria-label={ptBR.templateDropdown.selectTemplate}
              style={
                dropdownPos
                  ? {
                      position: 'fixed',
                      top: `${dropdownPos.top}px`,
                      left: `${dropdownPos.left}px`,
                      zIndex: 100,
                    }
                  : undefined
              }
              className="w-[min(360px,calc(100vw-16px))] max-w-[calc(100vw-16px)] bg-[#2a2a2a] border border-white/15 rounded-lg shadow-2xl overflow-hidden text-white"
            >
              <StatusText as="div" text={loading ? ptBR.templateDropdown.loading : ''} className="px-4 py-3 text-xs text-gray-400" />
              {!loading && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      closeMenuForDialog()
                      onOpenGallery()
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold text-blue-200 bg-blue-900/40 hover:bg-blue-900/60 transition-colors border-b border-white/10 text-left"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="text-sm">📂</span>
                      <span>{ptBR.templateDropdown.openGallery}</span>
                    </span>
                    <span className="text-[10px] bg-blue-500/40 text-blue-100 px-1.5 py-0.5 rounded border border-blue-400/30">
                      {ptBR.templateDropdown.galleryCount(templates.length + STARTER_TEMPLATES_COUNT)}
                    </span>
                  </button>
                  {templates.length > 0 && (
                    <div className="px-2.5 py-2 border-b border-white/10 bg-[#232323]">
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        aria-label={ptBR.templateDropdown.searchPlaceholder}
                        placeholder={ptBR.templateDropdown.searchPlaceholder}
                        data-testid="template-dropdown-search"
                        className="w-full rounded border border-white/15 bg-[#1b1b1b] px-2.5 py-1.5 text-xs text-white placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                      />
                    </div>
                  )}
                  <div className="max-h-72 overflow-y-auto">
                    {templates.length === 0 ? (
                      <div className="px-4 py-4 text-xs text-ink-muted text-center">{ptBR.templateDropdown.noTemplates}</div>
                    ) : filteredTemplates.length === 0 ? (
                      <div className="px-4 py-4 text-xs text-ink-muted text-center" data-testid="template-dropdown-no-results">
                        {ptBR.templateDropdown.noSearchResults}
                      </div>
                    ) : (
                      <ul>
                        {filteredTemplates.map((template) => {
                          const isSelected = template.id === selectedTemplateId
                          const categoryLabel = template.category?.trim() || 'Outros'
                          const profileLabel = profileById(template.label_profile)?.name ?? template.label_profile
                          return (
                            <li
                              key={template.id}
                              className={`group flex items-center justify-between px-2 py-1.5 transition-colors border-b border-white/5 last:border-b-0 ${
                                isSelected ? 'bg-accent/20 text-white' : 'hover:bg-white/5 focus-within:bg-white/5 text-gray-300'
                              }`}
                            >
                              <button
                                type="button"
                                aria-current={isSelected ? 'true' : undefined}
                                onClick={() => {
                                  onSelectTemplate(template.id)
                                  buttonRef.current?.focus()
                                  setOpen(false)
                                }}
                                className="flex flex-1 flex-col min-w-0 text-left px-1.5 py-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className="text-sm font-medium truncate">{template.name}</span>
                                  <span className={`shrink-0 text-xs px-1.5 py-0.5 rounded ${MODE_COLORS[template.mode]}`}>
                                    {MODE_LABELS[template.mode]}
                                  </span>
                                </span>
                                <span className="text-xs text-ink-muted truncate">
                                  {categoryLabel} · {profileLabel}
                                </span>
                              </button>
                              <div className="opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 flex items-center gap-1 ml-2 shrink-0 transition-opacity">
                                <button
                                  type="button"
                                  className="w-6 h-6 flex items-center justify-center rounded text-gray-400 hover:text-green-400 hover:bg-white/10 transition-colors text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                                  onClick={(e) => handleExport(template, e)}
                                  aria-label={`${ptBR.templateDropdown.export}: ${template.name}`}
                                  title={ptBR.templateDropdown.export}
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  className="w-6 h-6 flex items-center justify-center rounded text-gray-400 hover:text-blue-400 hover:bg-white/10 transition-colors text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setRenamingId(template.id)
                                    setRenameValue(template.name)
                                    setRenameError(null)
                                    closeMenuForDialog()
                                  }}
                                  aria-label={`${ptBR.templateDropdown.rename}: ${template.name}`}
                                  title={ptBR.templateDropdown.rename}
                                >
                                  ✎
                                </button>
                                <button
                                  type="button"
                                  className="w-6 h-6 flex items-center justify-center rounded text-gray-400 hover:text-red-400 hover:bg-white/10 transition-colors text-base leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setConfirmDeleteId(template.id)
                                    setDeleteError(null)
                                    closeMenuForDialog()
                                  }}
                                  aria-label={`${ptBR.templateDropdown.delete}: ${template.name}`}
                                  title={ptBR.templateDropdown.delete}
                                >
                                  ×
                                </button>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                  <div className="border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setCreateError(null)
                        setShowCreate(true)
                        closeMenuForDialog()
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-gray-400 hover:text-white hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400"
                    >
                      {ptBR.templateDropdown.newTemplate}
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full text-left px-3 py-2 text-xs text-gray-400 hover:text-white hover:bg-white/5 transition-colors border-t border-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400"
                    >
                      {ptBR.templateDropdown.importTemplate}
                    </button>
                    {selectedTemplate && (
                      <button
                        type="button"
                        data-testid="template-dropdown-copy-id-btn"
                        title={ptBR.templateDropdown.clickToCopy}
                        onClick={(e) => {
                          e.stopPropagation()
                          navigator.clipboard
                            .writeText(selectedTemplate.id)
                            .then(() => {
                              setCopied(true)
                              announce(ptBR.templateDropdown.copied, 'polite')
                              setTimeout(() => setCopied(false), 1500)
                            })
                            .catch(() => {})
                        }}
                        className={`w-full text-left px-3 py-2 text-xs transition-colors border-t border-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 ${
                          copied ? 'text-green-400' : 'text-gray-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {copied ? ptBR.templateDropdown.copied : ptBR.templateDropdown.copyTemplateId}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>,
            document.body
          )}
      </div>

      {showCreate && (
        <Modal
          title={ptBR.templateDropdown.modalNewTitle}
          canClose={!saving}
          onClose={() => {
            if (saving) return
            setShowCreate(false)
            setNewName('')
            setCreateError(null)
          }}
        >
          <div className="flex flex-col gap-4">
            <Input
              id="template-name"
              label={ptBR.templateDropdown.nameLabel}
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value)
                if (createError) setCreateError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !saving) void handleCreate()
              }}
              disabled={saving}
              autoFocus
              placeholder="Ex.: Caixa 50×30"
            />

            <div className="flex flex-col gap-1">
              <label htmlFor={profileSelectId} className="text-sm text-gray-300">
                {ptBR.templateDropdown.profileLabel}
              </label>
              <Select
                id={profileSelectId}
                value={newProfileId}
                onChange={(e) => setNewProfileId(e.target.value)}
                disabled={saving}
                className="w-full bg-[#1e1e1e] py-2"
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
              </Select>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm text-gray-300">{ptBR.templateDropdown.modeLabel}</span>
              <ToggleButtonGroup
                ariaLabel={ptBR.templateDropdown.modeLabel}
                value={newMode}
                onChange={(mode) => {
                  if (!saving) setNewMode(mode)
                }}
                className="flex gap-2"
                buttonClassName="flex-1 py-1.5 rounded text-sm border"
                activeClassName="border-focus bg-accent/20 text-white"
                inactiveClassName="border-control text-ink-muted hover:border-white/60 hover:text-white"
                options={[
                  { value: 'canvas', label: MODE_LABELS.canvas },
                  { value: 'html', label: MODE_LABELS.html },
                ]}
              />
            </div>

            {createError && (
              <div role="alert" className="rounded border border-red-500/50 bg-red-950/50 px-3 py-2 text-xs text-red-200 break-words">
                {createError}
              </div>
            )}

            <div className="flex gap-2 justify-end">
              <Button
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setShowCreate(false)
                  setNewName('')
                  setCreateError(null)
                }}
              >
                {ptBR.common.cancel}
              </Button>
              <Button onClick={() => void handleCreate()} disabled={saving || !newName.trim()}>
                {saving ? ptBR.common.saving : ptBR.common.confirm}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {confirmTarget && (
        <Modal
          title={ptBR.templateDropdown.modalDeleteTitle}
          canClose={!deleting}
          onClose={() => {
            if (deleting) return
            setConfirmDeleteId(null)
            setDeleteError(null)
          }}
        >
          <div className="flex flex-col gap-4">
            <p className="text-sm text-gray-300">
              Deseja excluir <span className="text-white font-semibold">{confirmTarget.name}</span>? Esta ação não pode ser desfeita.
            </p>
            {deleteError && (
              <div role="alert" className="rounded border border-red-500/50 bg-red-950/50 px-3 py-2 text-xs text-red-200 break-words">
                {deleteError}
              </div>
            )}
            <div className="flex gap-2 justify-end">
              <Button
                variant="ghost"
                disabled={deleting}
                onClick={() => {
                  setConfirmDeleteId(null)
                  setDeleteError(null)
                }}
              >
                {ptBR.common.cancel}
              </Button>
              <Button variant="danger" disabled={deleting} onClick={() => void handleDelete(confirmTarget.id)}>
                {deleting ? ptBR.templateDropdown.deleting : ptBR.common.delete}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {renameTarget && (
        <Modal
          title={ptBR.templateDropdown.modalRenameTitle}
          canClose={!renaming}
          onClose={() => {
            if (renaming) return
            setRenamingId(null)
            setRenameValue('')
            setRenameError(null)
          }}
        >
          <div className="flex flex-col gap-4">
            <Input
              id="rename-template"
              label={ptBR.templateDropdown.nameLabel}
              value={renameValue}
              onChange={(e) => {
                setRenameValue(e.target.value)
                if (renameError) setRenameError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !renaming) void handleRename()
              }}
              disabled={renaming}
              autoFocus
            />
            {renameError && (
              <div role="alert" className="rounded border border-red-500/50 bg-red-950/50 px-3 py-2 text-xs text-red-200 break-words">
                {renameError}
              </div>
            )}
            <div className="flex gap-2 justify-end">
              <Button
                variant="ghost"
                disabled={renaming}
                onClick={() => {
                  setRenamingId(null)
                  setRenameValue('')
                  setRenameError(null)
                }}
              >
                {ptBR.common.cancel}
              </Button>
              <Button onClick={() => void handleRename()} disabled={renaming || !renameValue.trim()}>
                {renaming ? ptBR.common.saving : ptBR.templateDropdown.rename}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
