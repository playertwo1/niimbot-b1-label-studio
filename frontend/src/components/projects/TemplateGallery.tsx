import { useEffect, useMemo, useRef, useState } from 'react'
import type { NodeConfig } from '../designer/LabelCanvas'
import type { Template } from '../../types/project'
import * as db from '../../lib/db'
import { starterTemplates, type StarterTemplateDefinition } from '../../data/starter-templates'
import { getProfileById } from '../../types/label'

type TemplateData = Omit<Template, 'id' | 'created_at' | 'updated_at'>

interface TemplateGalleryProps {
  templates: Template[]
  selectedTemplateId: string | null
  loading: boolean
  onOpenTemplate: (id: string) => void
  onCreateCopy: (data: TemplateData) => Promise<void>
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

const NEW_TEMPLATE_IDS = new Set([
  'starter-apothecary-luxury',
  'starter-artisan-candle',
  'starter-vintage-ticket',
  'starter-cable-flag-dual',
])

const STARTER_FAVORITES_SETTING = 'starterTemplateFavorites'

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
    template: { ...starter.content, category: starter.category, favorite: false },
  }
}

function savedEntry(template: Template, favoriteOverride?: boolean): GalleryEntry {
  const { id: _id, created_at: _createdAt, updated_at: _updatedAt, ...content } = template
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
    template: { ...content, category: template.category?.trim() || 'Outros', favorite: favoriteOverride ?? template.favorite ?? false },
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

function safeHtmlThumbnailDocument(html: string, width: number, height: number): string {
  const source = new DOMParser().parseFromString(html, 'text/html')
  source.querySelectorAll('script, base, link, meta, iframe, frame, frameset, object, embed, portal, form').forEach((node) => node.remove())

  source.querySelectorAll('*').forEach((element) => {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase()
      if (
        name.startsWith('on')
        || ['action', 'formaction', 'srcdoc', 'srcset', 'poster', 'background', 'ping', 'target', 'download', 'xlink:href'].includes(name)
        || (name === 'href' && !attribute.value.startsWith('#'))
        || (name === 'src' && !attribute.value.trim().toLowerCase().startsWith('data:image/'))
      ) {
        element.removeAttribute(attribute.name)
      }
    }
  })

  const inlineStyles = Array.from(source.head.querySelectorAll('style'), (style) => style.outerHTML).join('\n')
  const policy = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; media-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; worker-src 'none'; manifest-src 'none'"
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>html,body{box-sizing:border-box;margin:0;width:${width}px;height:${height}px;overflow:hidden;background:#fff}*,*::before,*::after{box-sizing:border-box}</style>${inlineStyles}</head><body>${source.body.innerHTML}</body></html>`
}

function HtmlTemplateThumbnail({ template }: { template: TemplateData }) {
  const html = template.html?.trim()
  if (!html) {
    return <div className="flex h-24 w-full items-center justify-center rounded border border-white/10 bg-[#f5f5f5] px-3 text-center text-xs text-gray-500">Prévia HTML indisponível.</div>
  }

  const { w, h } = getProfileById(template.label_profile).canvasSize
  const scale = Math.min(96 / h, 320 / w)
  const srcDoc = useMemo(() => safeHtmlThumbnailDocument(html, w, h), [html, w, h])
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
        style={{ width: w, height: h, transform: `translateX(-50%) scale(${scale})`, transformOrigin: 'top center' }}
      />
      <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/60 px-1.5 py-0.5 text-[9px] text-white">HTML local · links externos bloqueados</span>
    </div>
  )
}

function ThumbnailNode({ node }: { node: NodeConfig }) {
  if (node.type === 'text') {
    const lines = node.text.split('\n')
    const lineHeight = Math.max(10, node.fontSize * 1.15)
    const anchor = node.align === 'center' ? 'middle' : node.align === 'right' ? 'end' : 'start'
    const textX = node.align === 'center' ? node.x + node.width / 2 : node.align === 'right' ? node.x + node.width : node.x
    return (
      <text
        x={textX}
        y={node.y + Math.max(node.fontSize, node.height ?? node.fontSize) / 2}
        fill={node.fill || '#000'}
        fontFamily={node.fontFamily || 'Arial, sans-serif'}
        fontSize={node.fontSize}
        fontWeight={node.fontStyle.includes('bold') ? 700 : 400}
        fontStyle={node.fontStyle.includes('italic') ? 'italic' : 'normal'}
        textAnchor={anchor}
      >
        {lines.map((line, index) => <tspan key={`${node.id}-${index}`} x={textX} dy={index === 0 ? 0 : lineHeight}>{line}</tspan>)}
      </text>
    )
  }
  if (node.type === 'rect') {
    return <rect x={node.x} y={node.y} width={node.width} height={node.height} fill={node.fill || 'none'} stroke={node.stroke || '#000'} strokeWidth={node.strokeWidth || 1} />
  }
  if (node.type === 'circle') {
    return <ellipse cx={node.x} cy={node.y} rx={node.radiusX} ry={node.radiusY} fill={node.fill || 'none'} stroke={node.stroke || '#000'} strokeWidth={node.strokeWidth || 1} />
  }
  if (node.type === 'line') {
    const pairs: string[] = []
    for (let index = 0; index + 1 < node.points.length; index += 2) {
      pairs.push(`${node.x + node.points[index]},${node.y + node.points[index + 1]}`)
    }
    return <polyline points={pairs.join(' ')} fill="none" stroke={node.stroke || '#000'} strokeWidth={node.strokeWidth || 1} strokeLinejoin="round" strokeLinecap="round" />
  }
  if (node.type === 'image' && node.src.startsWith('data:image/')) {
    return <image href={node.src} x={node.x} y={node.y} width={node.width} height={node.height} preserveAspectRatio="xMidYMid meet" />
  }
  if ((node.type === 'qr' || node.type === 'barcode') && node.src.startsWith('data:image/')) {
    return <image href={node.src} x={node.x} y={node.y} width={node.width} height={node.height} preserveAspectRatio="none" />
  }
  return null
}

function TemplateThumbnail({ template }: { template: TemplateData }) {
  if (template.mode === 'html') return <HtmlTemplateThumbnail template={template} />

  const nodes = useMemo(() => parseCanvasNodes(template), [template.canvas_json, template.mode])
  const usable = nodes?.filter((node) => {
    if (!node || typeof node !== 'object' || !('type' in node)) return false
    if (node.type === 'text') return typeof node.text === 'string' && typeof node.fontStyle === 'string' && isFiniteNumber(node.x) && isFiniteNumber(node.y) && isFiniteNumber(node.width) && isFiniteNumber(node.fontSize)
    if (node.type === 'rect') return isFiniteNumber(node.x) && isFiniteNumber(node.y) && isFiniteNumber(node.width) && isFiniteNumber(node.height)
    if (node.type === 'circle') return isFiniteNumber(node.x) && isFiniteNumber(node.y) && isFiniteNumber(node.radiusX) && isFiniteNumber(node.radiusY)
    if (node.type === 'line') return isFiniteNumber(node.x) && isFiniteNumber(node.y) && Array.isArray(node.points) && node.points.every(isFiniteNumber)
    if (node.type === 'image' || node.type === 'qr' || node.type === 'barcode') return typeof node.src === 'string' && isFiniteNumber(node.x) && isFiniteNumber(node.y) && isFiniteNumber(node.width) && isFiniteNumber(node.height)
    return false
  }) ?? []
  const visibleNodes = usable.filter((node) =>
    node.type === 'text' || node.type === 'rect' || node.type === 'circle' || node.type === 'line' ||
    ((node.type === 'image' || node.type === 'qr' || node.type === 'barcode') && node.src.startsWith('data:image/'))
  )

  if (!nodes || visibleNodes.length === 0) {
    return (
      <div className="flex h-24 w-full items-center justify-center rounded border border-white/10 bg-[#f5f5f5] px-3 text-center text-xs text-gray-500">
        Prévia indisponível. Abra o modelo para revisar o conteúdo.
      </div>
    )
  }

  return (
    <svg viewBox="0 0 400 240" role="img" aria-label={`Prévia de ${template.name}`} className="h-24 w-full rounded border border-white/10 bg-white">
      {visibleNodes.map((node) => <ThumbnailNode key={node.id} node={node} />)}
    </svg>
  )
}

export function TemplateGallery({
  templates,
  selectedTemplateId,
  loading,
  onOpenTemplate,
  onCreateCopy,
  onClose,
}: TemplateGalleryProps) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('Todas')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [newOnly, setNewOnly] = useState(false)
  const [starterFavorites, setStarterFavorites] = useState<Set<string>>(new Set())
  const [savedFavorites, setSavedFavorites] = useState<Record<string, boolean>>({})
  const [favoritesLoaded, setFavoritesLoaded] = useState(false)
  const [favoriteLoadAttempt, setFavoriteLoadAttempt] = useState(0)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(typeof document === 'undefined' ? null : document.activeElement as HTMLElement)
  const closeRef = useRef(onClose)
  const busyRef = useRef(busyKey)
  closeRef.current = onClose
  busyRef.current = busyKey

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) {
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])')
      if (!focusable?.length) {
        event.preventDefault()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      returnFocusRef.current?.focus()
    }
  }, [favoriteLoadAttempt])

  useEffect(() => {
    let active = true
    void Promise.all([db.getSetting(STARTER_FAVORITES_SETTING), db.listTemplates()]).then(([stored, saved]) => {
      if (!active) return
      setSavedFavorites(Object.fromEntries(saved.map((template) => [template.id, template.favorite ?? false])))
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
    }).catch(() => {
      if (active) setError('Não foi possível carregar os favoritos. Tente novamente.')
    })
    return () => { active = false }
  }, [])

  const entries = useMemo(() => {
    const saved = templates.map((template) => savedEntry(template, savedFavorites[template.id] ?? template.favorite ?? false))
    const builtIn = starterTemplates.map((starter) => starterEntry(starter, starterFavorites))
    return [...builtIn, ...saved]
  }, [templates, starterFavorites, savedFavorites])
  const categories = useMemo(() => ['Todas', ...Array.from(new Set(entries.map((entry) => entry.category))).sort((a, b) => a.localeCompare(b, 'pt-BR'))], [entries])
  const filteredEntries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    return entries.filter((entry) => {
      if (newOnly && !entry.isNew) return false
      const matchesQuery = !query || `${entry.name} ${entry.category} ${entry.description}`.toLocaleLowerCase('pt-BR').includes(query)
      return matchesQuery && (category === 'Todas' || entry.category === category) && (!favoritesOnly || entry.favorite)
    })
  }, [entries, search, category, favoritesOnly, newOnly])

  const toggleFavorite = async (entry: GalleryEntry) => {
    const nextFavorite = !entry.favorite
    setError(null)
    setBusyKey(`favorite:${entry.key}`)
    try {
      if (entry.isStarter) {
        const next = new Set(starterFavorites)
        if (nextFavorite) next.add(entry.id)
        else next.delete(entry.id)
        await db.setSetting(STARTER_FAVORITES_SETTING, JSON.stringify([...next]))
        setStarterFavorites(next)
      } else {
        await db.updateTemplate(entry.id, { favorite: nextFavorite })
        setSavedFavorites((previous) => ({ ...previous, [entry.id]: nextFavorite }))
      }
    } catch (cause) {
      setError(cause instanceof Error ? `Não foi possível salvar o favorito: ${cause.message}` : 'Não foi possível salvar o favorito. Tente novamente.')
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
      setError(cause instanceof Error ? `Não foi possível criar a cópia: ${cause.message}` : 'Não foi possível criar a cópia. Tente novamente.')
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 sm:p-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget && !busyKey) onClose() }}
    >
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="template-gallery-title" className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-white/10 bg-[#2a2a2a] shadow-2xl">
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6">
          <div>
            <h2 id="template-gallery-title" className="text-base font-semibold">Galeria de etiquetas</h2>
            <p className="mt-0.5 text-xs text-gray-400">Exemplos locais e modelos salvos. Usar um exemplo cria uma cópia editável.</p>
          </div>
            <button type="button" onClick={onClose} disabled={Boolean(busyKey)} className="rounded px-2 text-xl leading-none text-gray-400 hover:bg-white/5 hover:text-white disabled:opacity-50" aria-label="Fechar galeria">×</button>
        </header>

        <div className="flex flex-col gap-2.5 border-b border-white/10 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs text-gray-300">
              Buscar por nome, categoria ou conteúdo
              <input value={search} onChange={(event) => setSearch(event.target.value)} className="rounded border border-white/15 bg-[#1a1a1a] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:border-accent focus:outline-none" placeholder="Ex.: apothecary, vela, cupom, cabo, cozinha, café" autoFocus />
            </label>
            <label className="flex flex-col gap-1 text-xs text-gray-300">
              Categoria
              <select value={category} onChange={(event) => setCategory(event.target.value)} className="min-w-36 rounded border border-white/15 bg-[#1a1a1a] px-3 py-2 text-sm text-white focus:border-accent focus:outline-none">
                {categories.map((value) => {
                  const count = value === 'Todas' ? entries.length : entries.filter((e) => e.category === value).length
                  return <option key={value} value={value}>{value} ({count})</option>
                })}
              </select>
            </label>
            <button
              type="button"
              aria-pressed={newOnly}
              onClick={() => {
                setNewOnly((v) => {
                  const next = !v
                  if (next) {
                    setFavoritesOnly(false)
                    setCategory('Todas')
                  }
                  return next
                })
              }}
              className={`rounded border px-3 py-2 text-sm transition-colors ${
                newOnly
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 font-semibold'
                  : 'border-white/15 text-gray-300 hover:bg-white/5'
              }`}
            >
              {newOnly ? '✨ Novos Estilos (4)' : '✨ Ver Novos Estilos (4)'}
            </button>
            <button type="button" disabled={!favoritesLoaded} aria-pressed={favoritesOnly} onClick={() => { setFavoritesOnly((value) => !value); if (!favoritesOnly) setNewOnly(false) }} className={`rounded border px-3 py-2 text-sm ${favoritesOnly ? 'border-yellow-400/40 bg-yellow-400/10 text-yellow-200' : 'border-white/15 text-gray-300 hover:bg-white/5'} disabled:opacity-50`}>
              {favoritesOnly ? '★ Favoritos' : '☆ Mostrar favoritos'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {categories.map((cat) => {
              const isSelected = category === cat
              const count = cat === 'Todas' ? entries.length : entries.filter((e) => e.category === cat).length
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
                    isSelected
                      ? 'bg-accent font-medium text-white shadow-sm'
                      : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {cat} <span className="text-[10px] opacity-70">({count})</span>
                </button>
              )
            })}
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-center justify-between gap-3 border-b border-red-400/20 bg-red-950/30 px-4 py-2 text-sm text-red-200 sm:px-6">
            <span>{error}</span>
            <button type="button" onClick={() => {
              setError(null)
              if (!favoritesLoaded) setFavoriteLoadAttempt((attempt) => attempt + 1)
            }} className="shrink-0 rounded border border-red-300/20 px-2 py-1 text-xs hover:bg-white/5">{favoritesLoaded ? 'Dispensar' : 'Tentar novamente'}</button>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
            <span>
              Exibindo <strong className="text-white">{filteredEntries.length}</strong> de <strong className="text-white">{entries.length}</strong> modelos
              {newOnly && <span> (<strong className="text-emerald-400">✨ 4 Novos Modelos</strong>)</span>}
              {category !== 'Todas' && <span> na categoria <strong className="text-accent">{category}</strong></span>}
              {favoritesOnly && <span> (somente favoritos)</span>}
            </span>
            {(search || category !== 'Todas' || favoritesOnly || newOnly) && (
              <button
                type="button"
                onClick={() => { setSearch(''); setCategory('Todas'); setFavoritesOnly(false); setNewOnly(false) }}
                className="text-xs text-accent hover:underline"
              >
                Limpar filtros
              </button>
            )}
          </div>
          {loading ? (
            <p className="py-10 text-center text-sm text-gray-400">Carregando modelos locais…</p>
          ) : entries.length === 0 ? (
            <div className="rounded border border-dashed border-white/15 py-12 text-center">
              <p className="text-sm text-gray-300">A galeria ainda está vazia.</p>
              <p className="mt-1 text-xs text-gray-500">Use os controles de criar ou importar modelo no menu de modelos.</p>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="rounded border border-dashed border-white/15 py-12 text-center">
              <p className="text-sm text-gray-300">Nenhum modelo corresponde a esses filtros.</p>
              <button type="button" onClick={() => { setSearch(''); setCategory('Todas'); setFavoritesOnly(false); setNewOnly(false) }} className="mt-3 text-xs text-accent hover:underline">Limpar filtros</button>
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
                          <p className="mt-0.5 text-xs text-gray-400">{entry.isStarter ? 'Exemplo pronto' : entry.mode.toUpperCase()}</p>
                        </div>
                        <button type="button" disabled={busy || !favoritesLoaded} onClick={() => void toggleFavorite(entry)} aria-label={entry.favorite ? `Remover ${entry.name} dos favoritos` : `Favoritar ${entry.name}`} aria-pressed={entry.favorite} className="shrink-0 rounded px-2 py-1 text-lg leading-none text-yellow-300 hover:bg-white/5 disabled:opacity-50">
                          {entry.favorite ? '★' : '☆'}
                        </button>
                      </div>
                      <p className="mt-2 min-h-9 text-xs leading-4 text-gray-400">{entry.description}</p>
                      <div className="mt-3 flex gap-2">
                        {!entry.isStarter && (
                          <button type="button" disabled={busy} onClick={() => { onOpenTemplate(entry.id); onClose() }} className="flex-1 rounded border border-white/15 px-2 py-1.5 text-xs text-gray-200 hover:bg-white/5 disabled:opacity-50">
                            {isSelected ? 'Aberto' : 'Abrir'}
                          </button>
                        )}
                        <button type="button" disabled={busy} onClick={() => void createCopy(entry)} className="flex-1 rounded bg-accent/90 px-2 py-1.5 text-xs font-medium text-white hover:bg-accent disabled:opacity-50">
                          {busyKey === `copy:${entry.key}` ? 'Criando…' : entry.isStarter ? 'Usar exemplo' : 'Duplicar'}
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
