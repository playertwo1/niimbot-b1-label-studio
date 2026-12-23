import { useEffect, useMemo, useState } from 'react'
import type { NodeConfig } from './LabelCanvas'
import type { FrameDefinition } from '../../data/frame-templates'
import { createBackgroundNode, type BackgroundDefinition } from '../../data/background-node'
import { DIALOG_FOCUS_FALLBACK_CLASS } from '../ui/formControlStyles'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'
import { SearchInput } from '../ui/SearchInput'
import { ptBR } from '../../i18n/pt-BR'
import { NodeThumbnail } from './NodeThumbnail'
import { normalizeSearch } from '../../lib/search-text'
import { DEFAULT_STATUS_DEBOUNCE_MS, StatusText } from '../ui/StatusText'

export interface FrameModalProps {
  onSelect: (frame: FrameDefinition) => void
  onSelectBackground: (background: BackgroundDefinition) => void
  onClose: () => void
}

type DecorationTab = 'frames' | 'backgrounds'

interface DecorationItem {
  id: string
  name: string
  category: string
  description: string
  nodes: NodeConfig[]
}

const PREVIEW_W = 400
const PREVIEW_H = 240

function PreviewSvg({ nodes, label }: { nodes: NodeConfig[]; label: string }) {
  return (
    <svg viewBox={`0 0 ${PREVIEW_W} ${PREVIEW_H}`} role="img" aria-label={label} className="w-full h-full">
      <rect x="0" y="0" width={PREVIEW_W} height={PREVIEW_H} fill="#ffffff" />
      {nodes.map((node) => <NodeThumbnail key={node.id} node={node} />)}
    </svg>
  )
}

const TABS: { id: DecorationTab; label: string }[] = [
  { id: 'frames', label: 'Molduras' },
  { id: 'backgrounds', label: 'Fundos' },
]

// Cache dynamically imported decoration catalogs across modal open/close cycles
let cachedFrameTemplates: readonly FrameDefinition[] | null = null
let cachedBackgroundTemplates: readonly BackgroundDefinition[] | null = null

export function FrameModal({ onSelect, onSelectBackground, onClose }: FrameModalProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })
  const [tab, setTab] = useState<DecorationTab>('frames')
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [frameTemplates, setFrameTemplates] = useState<readonly FrameDefinition[] | null>(cachedFrameTemplates)
  const [framesLoading, setFramesLoading] = useState(false)
  const [framesError, setFramesError] = useState<string | null>(null)
  const [backgroundTemplates, setBackgroundTemplates] = useState<readonly BackgroundDefinition[] | null>(cachedBackgroundTemplates)
  const [backgroundsLoading, setBackgroundsLoading] = useState(false)
  const [backgroundsError, setBackgroundsError] = useState<string | null>(null)

  // Dynamically import frame catalog only when the frames tab is active
  useEffect(() => {
    if (tab !== 'frames' || frameTemplates !== null || framesError !== null) return
    let cancelled = false
    setFramesLoading(true)
    import('../../data/frame-templates')
      .then((mod) => {
        cachedFrameTemplates = mod.FRAME_TEMPLATES
        if (!cancelled) {
          setFrameTemplates(mod.FRAME_TEMPLATES)
        }
      })
      .catch((err) => {
        console.error('Failed to load frame templates:', err)
        if (!cancelled) {
          setFramesError('Não foi possível carregar as molduras. Verifique sua conexão e tente novamente.')
        }
      })
      .finally(() => {
        if (!cancelled) setFramesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tab, frameTemplates, framesError])

  // Dynamically import background catalog only when the backgrounds tab is active
  useEffect(() => {
    if (tab !== 'backgrounds' || backgroundTemplates !== null || backgroundsError !== null) return
    let cancelled = false
    setBackgroundsLoading(true)
    import('../../data/background-templates')
      .then((mod) => {
        cachedBackgroundTemplates = mod.BACKGROUND_TEMPLATES
        if (!cancelled) {
          setBackgroundTemplates(mod.BACKGROUND_TEMPLATES)
        }
      })
      .catch((err) => {
        console.error('Failed to load background templates:', err)
        if (!cancelled) {
          setBackgroundsError('Não foi possível carregar os fundos. Verifique sua conexão e tente novamente.')
        }
      })
      .finally(() => {
        if (!cancelled) setBackgroundsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tab, backgroundTemplates, backgroundsError])

  const itemsByTab = useMemo<Record<DecorationTab, DecorationItem[]>>(() => ({
    frames: (frameTemplates ?? []).map((frame) => ({
      id: frame.id,
      name: frame.name,
      category: frame.category,
      description: frame.description,
      nodes: frame.createNodes(PREVIEW_W, PREVIEW_H),
    })),
    backgrounds: (backgroundTemplates ?? []).map((bg) => ({
      id: bg.id,
      name: bg.name,
      category: bg.category,
      description: bg.description,
      nodes: [createBackgroundNode(bg, PREVIEW_W, PREVIEW_H)],
    })),
  }), [frameTemplates, backgroundTemplates])

  const items = itemsByTab[tab]
  const isLoading =
    (tab === 'frames' && (framesLoading || (frameTemplates === null && framesError === null))) ||
    (tab === 'backgrounds' && (backgroundsLoading || (backgroundTemplates === null && backgroundsError === null)))
  const activeError = tab === 'frames' ? framesError : backgroundsError

  const categories = useMemo(() => Array.from(new Set(items.map((item) => item.category))), [items])

  const filtered = useMemo(() => {
    const q = normalizeSearch(search)
    return items.filter((item) => {
      if (selectedCategory && item.category !== selectedCategory) return false
      if (!q) return true
      return normalizeSearch(`${item.name} ${item.description} ${item.category}`).includes(q)
    })
  }, [items, selectedCategory, search])

  const showEmpty = !isLoading && !activeError && filtered.length === 0
  const statusMessage = isLoading
    ? (tab === 'frames' ? 'Carregando molduras…' : 'Carregando fundos…')
    : showEmpty
      ? `${tab === 'frames' ? 'Nenhuma moldura encontrada' : 'Nenhum fundo encontrado'}${search ? ` para "${search}"` : ''}.`
      : ''

  const switchTab = (next: DecorationTab) => {
    setTab(next)
    setSelectedCategory(null)
    setSearch('')
  }

  const choose = (id: string) => {
    if (tab === 'frames') {
      const frame = frameTemplates?.find((f) => f.id === id)
      if (frame) onSelect(frame)
    } else {
      const bg = backgroundTemplates?.find((b) => b.id === id)
      if (bg) onSelectBackground(bg)
    }
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`bg-[#1c1c1c] border border-white/10 rounded-xl shadow-2xl flex flex-col overflow-hidden ${DIALOG_FOCUS_FALLBACK_CLASS}`}
        style={{ width: 'min(94vw, 56rem)', maxHeight: '86vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#262626] shrink-0">
          <div>
            <h2 id={titleId} className="text-sm font-semibold text-white">Molduras e Fundos</h2>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Escolha uma moldura ou um fundo pronto para a sua etiqueta.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white text-2xl leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            aria-label="Fechar"
          >
            ×
          </button>
        </div>

        <div role="tablist" aria-label="Tipo de decoração" className="flex gap-1 px-5 pt-2 border-b border-white/10 bg-[#202020] shrink-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`decoration-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="decoration-tabpanel"
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => switchTab(t.id)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.preventDefault()
                  const other: DecorationTab = t.id === 'frames' ? 'backgrounds' : 'frames'
                  switchTab(other)
                  requestAnimationFrame(() => document.getElementById(`decoration-tab-${other}`)?.focus())
                }
              }}
              className={`text-xs px-3 py-1.5 rounded-t-md border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                tab === t.id ? 'border-blue-500 text-white font-medium' : 'border-transparent text-gray-400 hover:text-gray-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id="decoration-tabpanel" aria-labelledby={`decoration-tab-${tab}`} className="flex flex-col min-h-0 flex-1">
        {/* Search & Category Filter */}
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-2.5 border-b border-white/10 bg-[#202020] shrink-0">
          <SearchInput
            label={tab === 'frames' ? ptBR.frameModal.framesSearchLabel : ptBR.frameModal.backgroundsSearchLabel}
            hideLabel
            name="decoration-search"
            placeholder={tab === 'frames' ? 'Buscar moldura (ex: dupla, botica, alerta, cabos)…' : 'Buscar fundo (ex: listras, flores, estrelas)…'}
            value={search}
            onChange={setSearch}
            wrapperClassName="flex-1 min-w-[200px] max-w-sm"
            className="border-white/15 rounded-lg px-3"
            autoFocus
          />
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className={`text-xs px-2.5 py-1 rounded-full whitespace-nowrap transition-colors ${
                selectedCategory === null
                  ? 'bg-blue-600 text-white font-medium'
                  : 'bg-[#2e2e2e] text-gray-300 hover:bg-[#383838]'
              }`}
            >
              Todas ({items.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`text-xs px-2.5 py-1 rounded-full whitespace-nowrap transition-colors ${
                  selectedCategory === cat
                    ? 'bg-blue-600 text-white font-medium'
                    : 'bg-[#2e2e2e] text-gray-300 hover:bg-[#383838]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Frames Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          <div
            className={
              isLoading || showEmpty
                ? 'flex flex-col items-center justify-center py-16 text-gray-400 text-xs'
                : 'sr-only'
            }
          >
            <StatusText
              as="p"
              text={statusMessage}
              debounceMs={isLoading ? 0 : DEFAULT_STATUS_DEBOUNCE_MS}
            />
            {showEmpty && (
              <button
                type="button"
                onClick={() => { setSearch(''); setSelectedCategory(null) }}
                className="mt-2 text-blue-400 hover:underline"
              >
                Limpar filtros
              </button>
            )}
          </div>
          {activeError ? (
            <div role="alert" className="flex flex-col items-center justify-center py-16 text-red-300 text-xs text-center gap-3">
              <p>{activeError}</p>
              <button
                type="button"
                onClick={() => {
                  if (tab === 'frames') {
                    setFramesError(null)
                  } else {
                    setBackgroundsError(null)
                  }
                }}
                className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium transition-colors"
              >
                Tentar novamente
              </button>
            </div>
          ) : !isLoading && filtered.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => choose(item.id)}
                  className="flex flex-col items-start p-3.5 rounded-xl border border-white/10 bg-[#252525] hover:bg-[#2b2b2b] hover:border-blue-500/70 hover:shadow-lg transition-all text-left group cursor-pointer"
                >
                  {/* Visual Preview Box */}
                  <div className="w-full aspect-[5/3] bg-white rounded-lg flex items-center justify-center p-2 mb-2.5 shadow-sm border border-gray-200 transition-transform group-hover:scale-[1.02]">
                    <PreviewSvg nodes={item.nodes} label={`Prévia de ${item.name}`} />
                  </div>
                  <div className="w-full">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-white group-hover:text-blue-400 transition-colors">
                        {item.name}
                      </span>
                      <span className="text-[10px] text-gray-400 bg-white/5 px-2 py-0.5 rounded-full">
                        {item.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 leading-snug line-clamp-2">
                      {item.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-[#202020] border-t border-white/10 flex items-center justify-between text-[11px] text-gray-400 shrink-0">
          <span>Entram atrás do conteúdo. Escolher outro fundo substitui o atual.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded bg-[#333] hover:bg-[#444] text-gray-200 transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}
