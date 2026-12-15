import { useState, useEffect, useRef, lazy } from 'react'
import { createPortal } from 'react-dom'
import type { Template } from '../../types/project'
import { LABEL_PROFILES, DEFAULT_PROFILE_ID } from '../../types/label'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { LazyModalBoundary } from '../ui/LazyModalBoundary'
import { STARTER_TEMPLATES_COUNT } from '../../data/starter-templates-meta'
import { ptBR } from '../../i18n/pt-BR'
import { clampDropdownLeft } from '../../lib/viewport'
import { useMenuFocus } from '../ui/useMenuFocus'
import { isTopmostOverlay } from '../ui/useDialogAccessibility'

const TemplateGallery = lazy(() =>
  import('./TemplateGallery').then((module) => ({
    default: module.TemplateGallery,
  }))
)

interface TemplateDropdownProps {
  templates: Template[]
  selectedTemplateId: string | null
  onSelectTemplate: (id: string) => void
  onCreate: (name: string, profileId: string, mode: 'canvas' | 'html') => Promise<void>
  onDelete: (id: string) => Promise<void>
  onRename: (id: string, name: string) => Promise<void>
  onImport: (data: Omit<Template, 'id' | 'created_at' | 'updated_at'>) => Promise<void>
  onImportError?: (message: string) => void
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
  loading,
}: TemplateDropdownProps) {
  const [open, setOpen] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newProfileId, setNewProfileId] = useState<string>(DEFAULT_PROFILE_ID)
  const [newMode, setNewMode] = useState<'canvas' | 'html'>('canvas')
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [showGallery, setShowGallery] = useState(false)
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number } | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId)

  const updatePosition = () => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect()
      const menuWidth = menuRef.current?.offsetWidth || Math.min(360, window.innerWidth - 16)
      setDropdownPos({
        top: rect.bottom + 4,
        left: clampDropdownLeft(rect.left, menuWidth, window.innerWidth, 8),
      })
    }
  }

  const toggleDropdown = () => {
    if (!open) {
      updatePosition()
    }
    setOpen((v) => !v)
  }

  const menuOverlayId = useMenuFocus(open, menuRef, buttonRef, () => setOpen(false))

  // A menu item that opens a dialog is unmounted with the menu: hand focus to the
  // trigger first, so the dialog has an opener to return it to.
  const closeMenuForDialog = () => {
    buttonRef.current?.focus()
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    updatePosition()
    const handleScrollOrResize = () => updatePosition()
    window.addEventListener('resize', handleScrollOrResize)
    window.addEventListener('scroll', handleScrollOrResize, true)
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopmostOverlay(menuOverlayId)) {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('resize', handleScrollOrResize)
      window.removeEventListener('scroll', handleScrollOrResize, true)
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, menuOverlayId])

  const handleCreate = async () => {
    if (!newName.trim()) return
    setSaving(true)
    try {
      await onCreate(newName.trim(), newProfileId, newMode)
      setNewName('')
      setNewProfileId(DEFAULT_PROFILE_ID)
      setNewMode('canvas')
      setShowCreate(false)
      setOpen(false)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    await onDelete(id)
    setConfirmDeleteId(null)
  }

  const handleRename = async () => {
    if (!renamingId || !renameValue.trim()) return
    await onRename(renamingId, renameValue.trim())
    setRenamingId(null)
    setRenameValue('')
  }

  const handleExport = (template: Template, e: React.MouseEvent) => {
    e.stopPropagation()
    const json = JSON.stringify(template, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${template.name}.json`
    a.click()
    URL.revokeObjectURL(url)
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

  const profileById = (id: string) => LABEL_PROFILES.find((p) => p.id === id)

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
          <span className="shrink-0 text-gray-400" aria-hidden="true">▾</span>
        </button>

        {open && createPortal(
          <div
            ref={menuRef}
            role="menu"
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
            {selectedTemplate && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#232323] border-b border-white/10">
                <span className="text-[11px] text-gray-400 shrink-0">
                  {ptBR.templateDropdown.templateIdLabel}
                </span>
                <button
                  type="button"
                  className={"text-xs font-mono transition-colors select-all truncate " + (copied ? 'text-green-400' : 'text-gray-300 hover:text-white')}
                  title={ptBR.templateDropdown.clickToCopy}
                  onClick={(e) => {
                    e.stopPropagation()
                    navigator.clipboard.writeText(selectedTemplate.id).then(() => {
                      setCopied(true)
                      setTimeout(() => setCopied(false), 1500)
                    }).catch(() => {})
                  }}
                >
                  {copied ? ptBR.templateDropdown.copied : selectedTemplate.id}
                </button>
              </div>
            )}
            {loading ? (
              <div className="px-4 py-3 text-xs text-gray-400">{ptBR.templateDropdown.loading}</div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowGallery(true)
                    closeMenuForDialog()
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold text-blue-200 bg-blue-900/40 hover:bg-blue-900/60 transition-colors border-b border-white/10 text-left"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="text-sm">📂</span>
                    <span>Galeria de Modelos Prontos</span>
                  </span>
                  <span className="text-[10px] bg-blue-500/40 text-blue-100 px-1.5 py-0.5 rounded border border-blue-400/30">
                    {STARTER_TEMPLATES_COUNT} modelos
                  </span>
                </button>
                <div className="max-h-72 overflow-y-auto">
                  {templates.length === 0 ? (
                    <div className="px-4 py-4 text-xs text-gray-500 text-center">
                      {ptBR.templateDropdown.noTemplates}
                    </div>
                  ) : (
                    <ul>
                      {templates.map((template) => {
                        const isSelected = template.id === selectedTemplateId
                        return (
                          <li
                            key={template.id}
                            className={`group flex items-center justify-between px-2 py-1.5 transition-colors border-b border-white/5 last:border-b-0 ${
                              isSelected
                                ? 'bg-accent/20 text-white'
                                : 'hover:bg-white/5 focus-within:bg-white/5 text-gray-300'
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
                                <span className="shrink-0 text-xs text-gray-500">
                                  {profileById(template.label_profile)?.name ?? template.label_profile}
                                </span>
                              </span>
                              <span className="text-xs font-mono text-gray-500 truncate">{template.id}</span>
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
                      setShowGallery(true)
                      closeMenuForDialog()
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-blue-300 hover:text-white hover:bg-white/5 transition-colors font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400"
                  >
                    📂 Abrir galeria de modelos ({STARTER_TEMPLATES_COUNT} prontos)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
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
                </div>
              </>
            )}
          </div>,
          document.body
        )}
      </div>

      {showCreate && (
        <Modal title={ptBR.templateDropdown.modalNewTitle} onClose={() => { setShowCreate(false); setNewName('') }}>
          <div className="flex flex-col gap-4">
            <Input
              id="template-name"
              label={ptBR.templateDropdown.nameLabel}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleCreate() }}
              autoFocus
              placeholder="Ex.: Caixa 50×30"
            />

            <div className="flex flex-col gap-1">
              <label className="text-sm text-gray-300">{ptBR.templateDropdown.profileLabel}</label>
              <select
                value={newProfileId}
                onChange={(e) => setNewProfileId(e.target.value)}
                className="w-full bg-[#1e1e1e] border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-accent"
              >
                {LABEL_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm text-gray-300">{ptBR.templateDropdown.modeLabel}</label>
              <div className="flex gap-2">
                {(['canvas', 'html'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setNewMode(mode)}
                    className={`flex-1 py-1.5 rounded text-sm border transition-colors ${
                      newMode === mode
                        ? 'border-accent bg-accent/20 text-white'
                        : 'border-white/20 text-gray-400 hover:border-white/40'
                    }`}
                  >
                    {MODE_LABELS[mode]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 justify-end">
              <Button variant="ghost" onClick={() => { setShowCreate(false); setNewName('') }}>
                {ptBR.common.cancel}
              </Button>
              <Button onClick={handleCreate} disabled={saving || !newName.trim()}>
                {saving ? ptBR.common.saving : ptBR.common.confirm}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {confirmTarget && (
        <Modal title={ptBR.templateDropdown.modalDeleteTitle} onClose={() => setConfirmDeleteId(null)}>
          <div className="flex flex-col gap-4">
            <p className="text-sm text-gray-300">
              Deseja excluir <span className="text-white font-semibold">{confirmTarget.name}</span>? Esta ação não pode ser desfeita.
            </p>
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                {ptBR.common.cancel}
              </Button>
              <Button variant="danger" onClick={() => handleDelete(confirmTarget.id)}>
                {ptBR.common.delete}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {renameTarget && (
        <Modal title={ptBR.templateDropdown.modalRenameTitle} onClose={() => { setRenamingId(null); setRenameValue('') }}>
          <div className="flex flex-col gap-4">
            <Input
              id="rename-template"
              label={ptBR.templateDropdown.nameLabel}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleRename() }}
              autoFocus
            />
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" onClick={() => { setRenamingId(null); setRenameValue('') }}>
                {ptBR.common.cancel}
              </Button>
              <Button onClick={() => void handleRename()} disabled={!renameValue.trim()}>
                {ptBR.templateDropdown.rename}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {showGallery && (
        <LazyModalBoundary
          loadingLabel="Carregando galeria de modelos…"
          onClose={() => setShowGallery(false)}
        >
          <TemplateGallery
            templates={templates}
            selectedTemplateId={selectedTemplateId}
            loading={loading}
            onOpenTemplate={onSelectTemplate}
            onCreateCopy={onImport}
            onClose={() => setShowGallery(false)}
          />
        </LazyModalBoundary>
      )}
    </>
  )
}
