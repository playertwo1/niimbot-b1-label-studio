import { memo, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { NodeConfig } from '../designer/LabelCanvas'
import type { Template } from '../../types/project'
import * as db from '../../lib/db'
import { LEGACY_STARTER_FAVORITES_SETTING_KEY, STARTER_FAVORITES_SETTING_KEY } from '../../lib/backup'
import { sanitizeHtmlDocument } from '../../lib/html-sanitizer'
import { starterTemplates, type StarterTemplateDefinition } from '../../data/starter-templates'
import { EXTRA_STARTER_TEMPLATES } from '../../data/starter-templates-extra'
import { formatUiError } from '../../i18n/error-messages'
import { ptBR } from '../../i18n/pt-BR'
import { downloadJsonFile } from '../../lib/json-file-save'
import { getCanvasDims, getProfileById } from '../../types/label'
import { NodeThumbnail } from '../designer/NodeThumbnail'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

type TemplateData = Omit<Template, 'id' | 'created_at' | 'updated_at'>
type GallerySourceFilter = 'all' | 'saved' | 'starters'

interface TemplateGalleryProps {
  templates: Template[]
  selectedTemplateId: string | null
  loading: boolean
  onOpenTemplate: (id: string) => void
  onCreateCopy: (data: TemplateData) => Promise<void>
  onToggleTemplateFavorite?: (id: string, favorite: boolean) => void
  onRenameTemplate?: (id: string, name: string) => Promise<void>
  onDeleteTemplate?: (id: string) => Promise<void>
  onClose: () => void
}

interface GalleryEntry {
  key: string
  id: string
  name: string
  category: string
  description: string
  mode: Template['mode']
  labelProfile: string
  favorite: boolean
  isStarter: boolean
  isNew?: boolean
  template: TemplateData
}

const NEW_TEMPLATE_IDS = new Set(EXTRA_STARTER_TEMPLATES.map((starter) => starter.id))
const STARTER_TEMPLATE_DATA = new Map<string, TemplateData>(
  starterTemplates.map((starter) => [starter.id, { ...starter.content, category: starter.category, favorite: false }])
)
const savedTemplateDataCache = new WeakMap<Template, TemplateData>()

function getSavedTemplateData(template: Template): TemplateData {
  const cached = savedTemplateDataCache.get(template)
  if (cached) return cached
  const content: TemplateData = { ...template }
  delete (content as Partial<Template>).id
  delete (content as Partial<Template>).created_at
  delete (content as Partial<Template>).updated_at
  const data: TemplateData = {
    ...content,
    category: template.category?.trim() || 'Outros',
    favorite: template.favorite ?? false,
  }
  savedTemplateDataCache.set(template, data)
  return data
}

function starterEntry(starter: StarterTemplateDefinition, favorites: Set<string>): GalleryEntry {
  return {
    key: `starter:${starter.id}`,
    id: starter.id,
    name: starter.name,
    category: starter.category,
    description: starter.description,
    mode: starter.content.mode,
    labelProfile: starter.content.label_profile,
    favorite: favorites.has(starter.id),
    isStarter: true,
    isNew: NEW_TEMPLATE_IDS.has(starter.id),
    template: STARTER_TEMPLATE_DATA.get(starter.id) ?? {
      ...starter.content,
      category: starter.category,
      favorite: false,
    },
  }
}

function savedEntry(template: Template, favoriteOverride?: boolean): GalleryEntry {
  return {
    key: `saved:${template.id}`,
    id: template.id,
    name: template.name,
    category: template.category?.trim() || 'Outros',
    description: template.mode === 'html' ? 'Modelo editável em HTML.' : 'Modelo canvas editável.',
    mode: template.mode,
    labelProfile: template.label_profile,
    favorite: favoriteOverride ?? template.favorite ?? false,
    isStarter: false,
    template: getSavedTemplateData(template),
  }
}

function parseCanvasNodes(template: TemplateData): NodeConfig[] | null {
  if (template.mode !== 'canvas' || !template.canvas_json) return null
  try {
    const parsed: unknown = JSON.parse(template.canvas_json)
    if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as { nodes?: unknown }).nodes)) return null
    return (parsed as { nodes: NodeConfig[] }).nodes
  } catch {
    return null
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

const HtmlTemplateThumbnail = memo(function HtmlTemplateThumbnail({ template }: { template: TemplateData }) {
  const html = template.html?.trim() ?? ''
  const { w, h } = getCanvasDims(getProfileById(template.label_profile), template.display_orientation)
  const srcDoc = useMemo(() => (html ? sanitizeHtmlDocument(html, w, h) : ''), [html, w, h])

  if (!html) {
    return (
      <div className="flex h-24 w-full items-center justify-center rounded border border-white/10 bg-[#f5f5f5] px-3 text-center text-xs text-gray-700">
        Prévia HTML indisponível.
      </div>
    )
  }

  const scale = Math.min(96 / h, 320 / w)
  return (
    <div className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded border border-white/10 bg-white">
      <iframe
        title={`Prévia local de ${template.name}`}
        aria-hidden="true"
        sandbox=""
        referrerPolicy="no-referrer"
        tabIndex={-1}
        loading="lazy"
        srcDoc={srcDoc}
        className="pointer-events-none absolute left-1/2 top-0 max-w-none border-0 bg-white"
        style={{
          width: w,
          height: h,
          transform: `translateX(-50%) scale(${scale})`,
          transformOrigin: 'top center',
        }}
      />
      <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/60 px-1.5 py-0.5 text-[9px] text-white">
        HTML local · links externos bloqueados
      </span>
    </div>
  )
})

const TemplateThumbnail = memo(function TemplateThumbnail({ template }: { template: TemplateData }) {
  const nodes = useMemo(() => (template.mode === 'html' ? null : parseCanvasNodes(template)), [template])

  if (template.mode === 'html') return <HtmlTemplateThumbnail template={template} />
  const usable =
    nodes?.filter((node) => {
      if (!node || typeof node !== 'object' || !('type' in node)) return false
      if (node.type === 'text')
        return (
          typeof node.text === 'string' &&
          typeof node.fontStyle === 'string' &&
          isFiniteNumber(node.x) &&
          isFiniteNumber(node.y) &&
          isFiniteNumber(node.width) &&
          isFiniteNumber(node.fontSize)
        )
      if (node.type === 'rect')
        return isFiniteNumber(node.x) && isFiniteNumber(node.y) && isFiniteNumber(node.width) && isFiniteNumber(node.height)
      if (node.type === 'circle')
        return isFiniteNumber(node.x) && isFiniteNumber(node.y) && isFiniteNumber(node.radiusX) && isFiniteNumber(node.radiusY)
      if (node.type === 'line')
        return isFiniteNumber(node.x) && isFiniteNumber(node.y) && Array.isArray(node.points) && node.points.every(isFiniteNumber)
      if (node.type === 'image' || node.type === 'qr' || node.type === 'barcode')
        return (
          typeof node.src === 'string' &&
          isFiniteNumber(node.x) &&
          isFiniteNumber(node.y) &&
          isFiniteNumber(node.width) &&
          isFiniteNumber(node.height)
        )
      return false
    }) ?? []
  const visibleNodes = usable.filter(
    (node) =>
      node.type === 'text' ||
      node.type === 'rect' ||
      node.type === 'circle' ||
      node.type === 'line' ||
      ((node.type === 'image' || node.type === 'qr' || node.type === 'barcode') && node.src.startsWith('data:image/'))
  )

  const thumbDims = getCanvasDims(getProfileById(template.label_profile), template.display_orientation)

  if (!nodes || visibleNodes.length === 0) {
    return (
      <div className="flex h-24 w-full items-center justify-center rounded border border-white/10 bg-[#f5f5f5] px-3 text-center text-xs text-gray-700">
        Prévia indisponível. Abra o modelo para revisar o conteúdo.
      </div>
    )
  }

  return (
    <svg
      viewBox={`0 0 ${thumbDims.w} ${thumbDims.h}`}
      role="img"
      aria-label={`Prévia de ${template.name}`}
      className="h-24 w-full rounded border border-white/10 bg-white"
    >
      {visibleNodes.map((node) => (
        <NodeThumbnail key={node.id} node={node} />
      ))}
    </svg>
  )
})

export function TemplateGallery({
  templates,
  selectedTemplateId,
  loading,
  onOpenTemplate,
  onCreateCopy,
  onToggleTemplateFavorite,
  onRenameTemplate,
  onDeleteTemplate,
  onClose,
}: TemplateGalleryProps) {
  const [search, setSearch] = useState('')
  const [sourceFilter, setSourceFilter] = useState<GallerySourceFilter>('all')
  const [category, setCategory] = useState('Todas')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [newOnly, setNewOnly] = useState(false)
  const [starterFavorites, setStarterFavorites] = useState<Set<string>>(new Set())
  const [savedFavorites, setSavedFavorites] = useState<Record<string, boolean>>({})
  const [favoritesLoaded, setFavoritesLoaded] = useState(false)
  const [favoriteLoadAttempt, setFavoriteLoadAttempt] = useState(0)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { dialogRef, titleId } = useDialogAccessibility<HTMLElement>({
    onClose,
    canClose: !busyKey && !renamingId && !confirmDeleteId,
  })

  useEffect(() => {
    let active = true
    void db
      .getSetting(STARTER_FAVORITES_SETTING_KEY)
      .then((canonical) => (canonical !== null ? canonical : db.getSetting(LEGACY_STARTER_FAVORITES_SETTING_KEY)))
      .then((stored) => {
        if (!active) return
        if (!stored) {
          setFavoritesLoaded(true)
          return
        }
        try {
          const ids: unknown = JSON.parse(stored)
          if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
            setError('O formato dos favoritos locais é inválido.')
            return
          }
          setStarterFavorites(new Set(ids))
        } catch {
          setError('Não foi possível ler os favoritos dos exemplos locais.')
          return
        }
        setFavoritesLoaded(true)
      })
      .catch(() => {
        if (active) setError('Não foi possível carregar os favoritos. Tente novamente.')
      })
    return () => {
      active = false
    }
  }, [favoriteLoadAttempt])

  const savedTemplateById = useMemo(() => new Map(templates.map((template) => [template.id, template])), [templates])
  const entries = useMemo(() => {
    const saved = templates.map((template) => savedEntry(template, savedFavorites[template.id] ?? template.favorite ?? false))
    const builtIn = starterTemplates.map((starter) => starterEntry(starter, starterFavorites))
    return [...saved, ...builtIn]
  }, [templates, starterFavorites, savedFavorites])
  const sourceCounts = useMemo(
    () => ({
      all: entries.length,
      saved: templates.length,
      starters: starterTemplates.length,
    }),
    [entries.length, templates.length]
  )
  const sourceEntries = useMemo(() => {
    if (sourceFilter === 'saved') return entries.filter((entry) => !entry.isStarter)
    if (sourceFilter === 'starters') return entries.filter((entry) => entry.isStarter)
    return entries
  }, [entries, sourceFilter])
  const categories = useMemo(
    () => ['Todas', ...Array.from(new Set(sourceEntries.map((entry) => entry.category))).sort((a, b) => a.localeCompare(b, 'pt-BR'))],
    [sourceEntries]
  )
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>([['Todas', sourceEntries.length]])
    for (const entry of sourceEntries) {
      counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1)
    }
    return counts
  }, [sourceEntries])
  const filteredEntries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    return sourceEntries.filter((entry) => {
      if (newOnly && !entry.isNew) return false
      const matchesQuery = !query || `${entry.name} ${entry.category} ${entry.description}`.toLocaleLowerCase('pt-BR').includes(query)
      return matchesQuery && (category === 'Todas' || entry.category === category) && (!favoritesOnly || entry.favorite)
    })
  }, [sourceEntries, search, category, favoritesOnly, newOnly])

  const renameTarget = renamingId ? (savedTemplateById.get(renamingId) ?? null) : null
  const deleteTarget = confirmDeleteId ? (savedTemplateById.get(confirmDeleteId) ?? null) : null

  const handleSourceFilterChange = (nextSource: GallerySourceFilter) => {
    setSourceFilter(nextSource)
    setCategory('Todas')
    if (nextSource === 'saved') {
      setNewOnly(false)
    }
  }

  const handleRenameSubmit = async () => {
    if (!onRenameTemplate || !renamingId || renaming || !renameValue.trim()) return
    setRenaming(true)
    setRenameError(null)
    try {
      await onRenameTemplate(renamingId, renameValue.trim())
      setRenamingId(null)
      setRenameValue('')
    } catch (cause) {
      setRenameError(formatUiError(cause, ptBR.messages.renameFailed))
    } finally {
      setRenaming(false)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!onDeleteTemplate || !confirmDeleteId || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await onDeleteTemplate(confirmDeleteId)
      setConfirmDeleteId(null)
    } catch (cause) {
      setDeleteError(formatUiError(cause, ptBR.templateDropdown.deleteFailed))
    } finally {
      setDeleting(false)
    }
  }

  const handleExportSaved = (templateId: string) => {
    const target = savedTemplateById.get(templateId)
    if (!target) return
    downloadJsonFile(target, `${target.name}.json`)
  }

  const toggleFavorite = async (entry: GalleryEntry) => {
    const nextFavorite = !entry.favorite
    setError(null)
    setBusyKey(`favorite:${entry.key}`)
    try {
      if (entry.isStarter) {
        const next = new Set(starterFavorites)
        if (nextFavorite) next.add(entry.id)
        else next.delete(entry.id)
        await db.setSetting(STARTER_FAVORITES_SETTING_KEY, JSON.stringify([...next]))
        setStarterFavorites(next)
      } else {
        await db.updateTemplate(entry.id, { favorite: nextFavorite })
        setSavedFavorites((previous) => ({ ...previous, [entry.id]: nextFavorite }))
        onToggleTemplateFavorite?.(entry.id, nextFavorite)
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? `Não foi possível salvar o favorito: ${cause.message}`
          : 'Não foi possível salvar o favorito. Tente novamente.'
      )
    } finally {
      setBusyKey(null)
    }
  }

  const createCopy = async (entry: GalleryEntry) => {
    setError(null)
    setBusyKey(`copy:${entry.key}`)
    try {
      const copy: TemplateData = {
        ...entry.template,
        name: entry.isStarter ? entry.name : `Cópia de ${entry.name}`.slice(0, 100),
        category: entry.category,
        favorite: false,
        variables: entry.template.variables.map((variable) => ({ ...variable })),
        print_rows: entry.template.print_rows.map((row) => ({ ...row })),
        canvas_json: entry.template.canvas_json ? JSON.stringify(JSON.parse(entry.template.canvas_json)) : null,
      }
      await onCreateCopy(copy)
      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error ? `Não foi possível criar a cópia: ${cause.message}` : 'Não foi possível criar a cópia. Tente novamente.'
      )
    } finally {
      setBusyKey(null)
    }
  }

  const content = (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 sm:p-6 whitespace-normal"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busyKey) onClose()
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-white/10 bg-[#2a2a2a] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6">
          <div>
            <h2 id={titleId} className="text-base font-semibold">
              Galeria de etiquetas
            </h2>
            <p className="mt-0.5 text-xs text-gray-400">Exemplos locais e modelos salvos. Usar um exemplo cria uma cópia editável.</p>
          </div>
          <IconButton
            onClick={onClose}
            disabled={Boolean(busyKey)}
            className="rounded px-2 text-xl leading-none text-gray-400 hover:bg-white/5 hover:text-white disabled:opacity-50"
            aria-label="Fechar galeria"
          >
            ×
          </IconButton>
        </div>

        <div className="flex flex-col gap-2.5 border-b border-white/10 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs text-gray-300">
              Buscar por nome, categoria ou conteúdo
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="py-2"
                placeholder="Ex.: apothecary, vela, cupom, cabo, cozinha, café"
                autoFocus
              />
            </label>
            <div
              role="group"
              aria-label={ptBR.templateGallery.sourceFilterLabel}
              data-testid="gallery-source-filter"
              className="inline-flex rounded border border-control bg-[#202020] p-0.5"
            >
              {(
                [
                  { id: 'all', label: ptBR.templateGallery.sourceAll, count: sourceCounts.all },
                  {
                    id: 'saved',
                    label: ptBR.templateGallery.sourceSaved,
                    count: sourceCounts.saved,
                  },
                  {
                    id: 'starters',
                    label: ptBR.templateGallery.sourceStarters,
                    count: sourceCounts.starters,
                  },
                ] as const
              ).map((option) => {
                const active = sourceFilter === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`gallery-source-${option.id}`}
                    onClick={() => handleSourceFilterChange(option.id)}
                    className={`min-h-6 min-w-6 rounded px-2.5 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                      active ? 'bg-accent font-medium text-white shadow-sm' : 'text-gray-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {option.label} <span className={`text-[10px] ${active ? 'text-white/90' : 'text-ink-muted'}`}>({option.count})</span>
                  </button>
                )
              })}
            </div>
            <button
              type="button"
              aria-pressed={newOnly}
              onClick={() => {
                setNewOnly((v) => {
                  const next = !v
                  if (next) {
                    setFavoritesOnly(false)
                    setCategory('Todas')
                    if (sourceFilter === 'saved') setSourceFilter('all')
                  }
                  return next
                })
              }}
              className={`rounded border px-3 py-2 text-sm transition-colors ${
                newOnly
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 font-semibold'
                  : 'border-control text-gray-200 hover:bg-white/5'
              }`}
            >
              {newOnly ? `✨ Novos modelos (${NEW_TEMPLATE_IDS.size})` : `✨ Ver novos modelos (${NEW_TEMPLATE_IDS.size})`}
            </button>
            <button
              type="button"
              disabled={!favoritesLoaded}
              aria-pressed={favoritesOnly}
              onClick={() => {
                setFavoritesOnly((value) => !value)
                if (!favoritesOnly) setNewOnly(false)
              }}
              className={`rounded border px-3 py-2 text-sm ${favoritesOnly ? 'border-yellow-400/60 bg-yellow-400/10 text-yellow-200' : 'border-control text-gray-200 hover:bg-white/5'} disabled:opacity-50`}
            >
              {favoritesOnly ? '★ Favoritos' : '☆ Mostrar favoritos'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {categories.map((cat) => {
              const isSelected = category === cat
              const count = categoryCounts.get(cat) ?? 0
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
                    isSelected
                      ? 'bg-accent hover:bg-accent-hover font-medium text-white shadow-sm'
                      : 'bg-white/5 text-gray-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {cat} <span className={`text-[10px] ${isSelected ? 'text-white' : 'text-ink-muted'}`}>({count})</span>
                </button>
              )
            })}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 border-b border-red-400/20 bg-red-950/30 px-4 py-2 text-sm text-red-200 sm:px-6"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => {
                setError(null)
                if (!favoritesLoaded) setFavoriteLoadAttempt((attempt) => attempt + 1)
              }}
              className="shrink-0 rounded border border-red-300/20 px-2 py-1 text-xs hover:bg-white/5"
            >
              {favoritesLoaded ? 'Dispensar' : 'Tentar novamente'}
            </button>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
            <span>
              Exibindo <strong className="text-white">{filteredEntries.length}</strong> de{' '}
              <strong className="text-white">{sourceEntries.length}</strong> modelos
              {newOnly && (
                <span>
                  {' '}
                  (<strong className="text-emerald-400">{ptBR.templateGallery.newModelsSummary(NEW_TEMPLATE_IDS.size)}</strong>)
                </span>
              )}
              {category !== 'Todas' && (
                <span>
                  {' '}
                  na categoria <strong className="text-accent-fg">{category}</strong>
                </span>
              )}
              {favoritesOnly && <span> (somente favoritos)</span>}
            </span>
            {(search || sourceFilter !== 'all' || category !== 'Todas' || favoritesOnly || newOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setSourceFilter('all')
                  setCategory('Todas')
                  setFavoritesOnly(false)
                  setNewOnly(false)
                }}
                className="text-xs text-accent-fg hover:underline"
              >
                Limpar filtros
              </button>
            )}
          </div>
          {loading ? (
            <p className="py-10 text-center text-sm text-ink-muted">Carregando modelos locais…</p>
          ) : entries.length === 0 ? (
            <div className="rounded border border-dashed border-white/15 py-12 text-center">
              <p className="text-sm text-gray-300">A galeria ainda está vazia.</p>
              <p className="mt-1 text-xs text-ink-muted">Use os controles de criar ou importar modelo no menu de modelos.</p>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="rounded border border-dashed border-white/15 py-12 text-center">
              <p className="text-sm text-gray-300">Nenhum modelo corresponde a esses filtros.</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setSourceFilter('all')
                  setCategory('Todas')
                  setFavoritesOnly(false)
                  setNewOnly(false)
                }}
                className="mt-3 text-xs text-accent-fg hover:underline"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredEntries.map((entry) => {
                const isSelected = !entry.isStarter && entry.id === selectedTemplateId
                const busy = busyKey === `favorite:${entry.key}` || busyKey === `copy:${entry.key}`
                return (
                  <article key={entry.key} className="overflow-hidden rounded-lg border border-white/10 bg-[#202020]">
                    <div className="p-3">
                      <TemplateThumbnail template={entry.template} />
                    </div>
                    <div className="px-3 pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="truncate text-sm font-semibold text-white">{entry.name}</h3>
                            {entry.isNew && (
                              <span className="rounded bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                                ✨ Novo
                              </span>
                            )}
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-gray-300 uppercase tracking-wide">
                              {entry.category}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-gray-400">
                            {entry.isStarter ? 'Exemplo pronto' : entry.mode.toUpperCase()} · {getProfileById(entry.labelProfile).name}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy || !favoritesLoaded}
                          onClick={() => void toggleFavorite(entry)}
                          aria-label={entry.favorite ? `Remover ${entry.name} dos favoritos` : `Favoritar ${entry.name}`}
                          aria-pressed={entry.favorite}
                          className="shrink-0 rounded px-2 py-1 text-lg leading-none text-yellow-300 hover:bg-white/5 disabled:opacity-50"
                        >
                          {entry.favorite ? '★' : '☆'}
                        </button>
                      </div>
                      <p className="mt-2 min-h-9 text-xs leading-4 text-gray-400">{entry.description}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {!entry.isStarter && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              onOpenTemplate(entry.id)
                              onClose()
                            }}
                            className="flex-1 min-h-6 min-w-6 rounded border border-control px-2 py-1.5 text-xs text-gray-200 hover:bg-white/5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                          >
                            {isSelected ? 'Aberto' : 'Abrir'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void createCopy(entry)}
                          className="flex-1 min-h-6 min-w-6 rounded bg-accent px-2 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                        >
                          {busyKey === `copy:${entry.key}` ? 'Criando…' : entry.isStarter ? 'Usar exemplo' : 'Duplicar'}
                        </button>
                        {!entry.isStarter && (
                          <div className="flex items-center gap-1 shrink-0" data-testid={`gallery-saved-actions-${entry.id}`}>
                            {onRenameTemplate && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRenamingId(entry.id)
                                  setRenameValue(entry.name)
                                  setRenameError(null)
                                }}
                                aria-label={`${ptBR.templateDropdown.rename}: ${entry.name}`}
                                title={ptBR.templateDropdown.rename}
                                className="inline-flex h-7 w-7 min-h-6 min-w-6 items-center justify-center rounded border border-control text-xs text-gray-300 hover:bg-white/10 hover:text-blue-300 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                              >
                                ✎
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleExportSaved(entry.id)}
                              aria-label={`${ptBR.templateDropdown.export}: ${entry.name}`}
                              title={ptBR.templateDropdown.export}
                              className="inline-flex h-7 w-7 min-h-6 min-w-6 items-center justify-center rounded border border-control text-xs text-gray-300 hover:bg-white/10 hover:text-green-300 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                            >
                              ↓
                            </button>
                            {onDeleteTemplate && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setConfirmDeleteId(entry.id)
                                  setDeleteError(null)
                                }}
                                aria-label={`${ptBR.templateDropdown.delete}: ${entry.name}`}
                                title={ptBR.templateDropdown.delete}
                                className="inline-flex h-7 w-7 min-h-6 min-w-6 items-center justify-center rounded border border-control text-sm leading-none text-gray-300 hover:bg-white/10 hover:text-red-300 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </section>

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
              id="gallery-rename-template-name"
              label={ptBR.templateDropdown.nameLabel}
              value={renameValue}
              onChange={(event) => {
                setRenameValue(event.target.value)
                if (renameError) setRenameError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && renameValue.trim()) {
                  void handleRenameSubmit()
                }
              }}
              autoFocus
            />
            {renameError && (
              <div role="alert" className="rounded border border-red-400/30 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                {renameError}
              </div>
            )}
            <div className="flex justify-end gap-2">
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
              <Button disabled={renaming || !renameValue.trim()} onClick={() => void handleRenameSubmit()}>
                {renaming ? ptBR.common.saving : ptBR.common.save}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {deleteTarget && (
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
            <p className="text-sm text-gray-300">{ptBR.templateGallery.deleteConfirmMessage(deleteTarget.name)}</p>
            {deleteError && (
              <div role="alert" className="rounded border border-red-400/30 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                {deleteError}
              </div>
            )}
            <div className="flex justify-end gap-2">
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
              <Button variant="danger" disabled={deleting} onClick={() => void handleDeleteConfirm()}>
                {deleting ? ptBR.templateDropdown.deleting : ptBR.common.delete}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content
}
