import { useEffect, useMemo, useRef, useState } from 'react'
import { ICONS, type IconEntry } from '../../data/icon-list'
import { buildIconPrompt, createIconGenerationMetadata } from '../../lib/icon-prompt'
import type { IconPromptSimplification, IconPromptStyle, IconPromptVariation } from '../../lib/icon-prompt'
import type { IconGenerationMetadata } from '../../lib/icon-prompt'
import type { PersonalIcon } from '../../types/icon'
import { MyIconsPanel } from './MyIconsPanel'

export interface IconModalProps {
  onSelect: (filename: string) => void
  onSelectPersonal: (icon: PersonalIcon) => void
  onImportPng: (iconGeneration?: IconGenerationMetadata) => void
  onClose: () => void
}

// Persist scroll position across modal open/close cycles
let persistedScrollTop = 0
let persistedActiveCategory: string | null = null
let persistedSearch = ''

interface CategoryGroup {
  category: string
  items: IconEntry[]
}

function groupByCategory(icons: IconEntry[]): CategoryGroup[] {
  const map = new Map<string, IconEntry[]>()
  for (const icon of icons) {
    const arr = map.get(icon.category)
    if (arr) {
      arr.push(icon)
    } else {
      map.set(icon.category, [icon])
    }
  }
  return Array.from(map.entries()).map(([category, items]) => ({ category, items }))
}

export function IconModal({ onSelect, onSelectPersonal, onImportPng, onClose }: IconModalProps) {
  const [search, setSearch] = useState(persistedSearch)
  const [activeCategory, setActiveCategory] = useState<string | null>(persistedActiveCategory)
  const [activeTab, setActiveTab] = useState<'library' | 'chatgpt' | 'mine'>('library')
  const [generationForNextImport, setGenerationForNextImport] = useState<IconGenerationMetadata | null>(null)
  const [description, setDescription] = useState('')
  const [style, setStyle] = useState<IconPromptStyle>('silhueta')
  const [simplification, setSimplification] = useState<IconPromptSimplification>('alta')
  const [variation, setVariation] = useState<IconPromptVariation>(1)
  const [copyFeedback, setCopyFeedback] = useState('')

  const rightPanelRef = useRef<HTMLDivElement | null>(null)
  const scrollTopRef = useRef<number>(persistedScrollTop)
  const sectionRefs = useRef<Map<string, HTMLDivElement>>(new Map())

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return ICONS
    return ICONS.filter((i) => i.name.toLowerCase().includes(q))
  }, [search])

  const groups = useMemo(() => groupByCategory(filtered), [filtered])
  const allCategories = useMemo(() => groupByCategory(ICONS).map((g) => g.category), [])
  const prompt = useMemo(() => {
    try {
      return buildIconPrompt({ description, style, simplification, variation })
    } catch {
      return ''
    }
  }, [description, style, simplification, variation])

  // Restore library scroll position when opening the modal or returning to the tab
  useEffect(() => {
    if (activeTab !== 'library') return
    const el = rightPanelRef.current
    if (!el) return
    el.scrollTop = scrollTopRef.current
  }, [activeTab])

  // Track scroll position
  const handleScroll = () => {
    const el = rightPanelRef.current
    if (!el) return
    scrollTopRef.current = el.scrollTop
    persistedScrollTop = el.scrollTop
  }

  // Persist search / active category as they change
  useEffect(() => {
    persistedSearch = search
  }, [search])
  useEffect(() => {
    persistedActiveCategory = activeCategory
  }, [activeCategory])

  // Close on ESC
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const scrollToCategory = (category: string) => {
    setActiveCategory(category)
    const section = sectionRefs.current.get(category)
    const panel = rightPanelRef.current
    if (section && panel) {
      const top = section.offsetTop - panel.offsetTop
      panel.scrollTo({ top, behavior: 'smooth' })
    }
  }

  const handleSelect = (filename: string) => {
    onSelect(filename)
    onClose()
  }

  const handleCopyPrompt = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Área de transferência indisponível')
      await navigator.clipboard.writeText(prompt)
      setCopyFeedback('Prompt copiado.')
    } catch {
      setCopyFeedback('Não foi possível copiar. Selecione e copie o prompt abaixo.')
    }
  }

  const handleImportPng = () => {
    onImportPng(createIconGenerationMetadata({ description, style, simplification, variation }))
  }

  const handleSavePngToLibrary = () => {
    const generation = createIconGenerationMetadata({ description, style, simplification, variation })
    if (!generation) {
      setCopyFeedback('Descreva o ícone antes de guardar o prompt na biblioteca.')
      return
    }
    setGenerationForNextImport(generation)
    setCopyFeedback('Agora selecione o PNG salvo no ChatGPT na aba Meus ícones.')
    setActiveTab('mine')
  }

  return (
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="bg-[#1a1a1a] border border-white/10 rounded-lg shadow-2xl flex flex-col"
        style={activeTab === 'chatgpt'
          ? { width: 'min(92vw, 36rem)', height: 'min(88vh, 38rem)', maxHeight: '88vh' }
          : { width: 'min(92vw, 72rem)', height: '80vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#2a2a2a] rounded-t-lg shrink-0">
          <h2 className="text-sm font-semibold text-white">Selecionar ícone</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white text-xl leading-none w-6 h-6 flex items-center justify-center"
            aria-label="Fechar"
          >
            ×
          </button>
        </div>

        <div className="flex gap-1 px-3 pt-2 border-b border-white/10 shrink-0" role="tablist" aria-label="Origem do ícone">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'library'}
            aria-controls="icon-library-panel"
            onClick={() => setActiveTab('library')}
            className={`px-3 py-2 text-xs rounded-t transition-colors ${activeTab === 'library' ? 'bg-[#1a1a1a] text-white' : 'text-gray-400 hover:text-white'}`}
          >
            Biblioteca
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chatgpt'}
            aria-controls="icon-chatgpt-panel"
            onClick={() => setActiveTab('chatgpt')}
            className={`px-3 py-2 text-xs rounded-t transition-colors ${activeTab === 'chatgpt' ? 'bg-[#1a1a1a] text-white' : 'text-gray-400 hover:text-white'}`}
          >
            Criar ícone com ChatGPT
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'mine'}
            aria-controls="my-icons-panel"
            onClick={() => setActiveTab('mine')}
            className={`px-3 py-2 text-xs rounded-t transition-colors ${activeTab === 'mine' ? 'bg-[#1a1a1a] text-white' : 'text-gray-400 hover:text-white'}`}
          >
            Meus ícones
          </button>
        </div>

        {activeTab === 'library' ? (
          <div id="icon-library-panel" role="tabpanel" className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-3 px-4 py-2 shrink-0">
              <input
                type="text"
                name="icon-search"
                autoComplete="off"
                placeholder="Buscar ícones…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 max-w-md text-xs bg-[#1a1a1a] border border-white/10 rounded px-2 py-1.5 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                autoFocus
              />
              <span className="text-xs text-gray-500">{filtered.length} ícones</span>
            </div>
            <div className="flex flex-1 overflow-hidden">
              <div className="w-48 shrink-0 border-r border-white/10 bg-[#2a2a2a] overflow-y-auto">
                <ul className="py-1">
                  {allCategories.map((cat) => {
                    const isActive = activeCategory === cat
                    return (
                      <li key={cat}>
                        <button
                          onClick={() => scrollToCategory(cat)}
                          className={`w-full text-left text-xs px-3 py-1.5 transition-colors ${isActive ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-[#333]'}`}
                        >
                          {cat}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
              <div ref={rightPanelRef} className="flex-1 overflow-y-auto" onScroll={handleScroll}>
                {groups.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-gray-500 text-xs">
                    Nenhum ícone corresponde a "{search}"
                  </div>
                ) : (
                  groups.map((group) => (
                    <div
                      key={group.category}
                      ref={(el) => {
                        if (el) sectionRefs.current.set(group.category, el)
                        else sectionRefs.current.delete(group.category)
                      }}
                      className="px-4 py-3"
                    >
                      <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 sticky top-0 bg-[#1a1a1a] py-1 z-10">
                        {group.category}
                        <span className="ml-2 text-gray-600 font-normal normal-case tracking-normal">{group.items.length}</span>
                      </h3>
                      <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(48px, 1fr))' }}>
                        {group.items.map((icon) => (
                          <button
                            key={icon.filename}
                            type="button"
                            title={icon.name}
                            onClick={() => handleSelect(icon.filename)}
                            className="aspect-square flex items-center justify-center rounded border border-transparent hover:border-white/20 hover:bg-[#333] transition-colors p-1.5"
                          >
                            <img
                              src={`/icons/${icon.filename}`}
                              alt={icon.name}
                              className="w-full h-full object-contain"
                              style={{ filter: 'invert(1)', imageRendering: 'pixelated' }}
                              loading="lazy"
                              draggable={false}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : activeTab === 'chatgpt' ? (
          <div id="icon-chatgpt-panel" role="tabpanel" className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
            <p className="text-gray-400">Este app não gera imagens. Copie o prompt, use no ChatGPT e importe o PNG salvo.</p>

            <label className="block text-gray-300">
              Objeto do ícone
              <textarea
                value={description}
                maxLength={120}
                rows={2}
                placeholder="Ex.: uma caixa de ferramentas"
                onChange={(event) => { setDescription(event.target.value); setCopyFeedback('') }}
                className="mt-1 w-full resize-y rounded border border-white/10 bg-[#111] px-2 py-1.5 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />
              <span className="mt-1 block text-right text-[10px] text-gray-500">{description.length}/120</span>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-gray-300">
                Estilo
                <select
                  value={style}
                  onChange={(event) => { setStyle(event.target.value as IconPromptStyle); setCopyFeedback('') }}
                  className="mt-1 w-full rounded border border-white/10 bg-[#111] px-2 py-1.5 text-white"
                >
                  <option value="silhueta">Silhueta</option>
                  <option value="contorno-grosso">Contorno grosso</option>
                  <option value="pictograma">Pictograma</option>
                </select>
              </label>
              <label className="text-gray-300">
                Simplificação
                <select
                  value={simplification}
                  onChange={(event) => { setSimplification(event.target.value as IconPromptSimplification); setCopyFeedback('') }}
                  className="mt-1 w-full rounded border border-white/10 bg-[#111] px-2 py-1.5 text-white"
                >
                  <option value="maxima">Máxima</option>
                  <option value="alta">Alta</option>
                  <option value="moderada">Moderada</option>
                </select>
              </label>
            </div>

            <fieldset>
              <legend className="mb-1 text-gray-300">Variação visual</legend>
              <div className="flex gap-1">
                {([1, 2, 3] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={variation === item}
                    onClick={() => { setVariation(item); setCopyFeedback('') }}
                    className={`min-w-9 rounded border px-3 py-1.5 ${variation === item ? 'border-blue-500 bg-blue-600 text-white' : 'border-white/10 bg-[#222] text-gray-300 hover:bg-[#333]'}`}
                  >
                    {item}
                  </button>
                ))}
                <span className="self-center ml-2 text-[10px] text-gray-500">Muda o ângulo ou a composição, mantendo o objeto.</span>
              </div>
            </fieldset>

            <label className="block text-gray-300">
              Prompt em português
              <textarea
                readOnly
                rows={8}
                value={prompt}
                placeholder="Descreva um objeto para montar o prompt."
                className="mt-1 w-full resize-y rounded border border-white/10 bg-[#111] px-2 py-1.5 leading-relaxed text-gray-200 placeholder-gray-600 focus:outline-none"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!prompt}
                onClick={() => void handleCopyPrompt()}
                className="rounded bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Copiar prompt
              </button>
              <button
                type="button"
                onClick={handleImportPng}
                className="rounded border border-white/15 bg-[#333] px-3 py-2 text-gray-100 hover:bg-[#444]"
              >
                Importar PNG
              </button>
              <button
                type="button"
                disabled={!prompt}
                onClick={handleSavePngToLibrary}
                className="rounded border border-white/15 px-3 py-2 text-gray-100 hover:bg-[#444] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Salvar PNG na biblioteca
              </button>
              <span role="status" aria-live="polite" className="text-gray-400">{copyFeedback}</span>
            </div>
            <p className="text-[11px] leading-relaxed text-gray-400">1. Cole o prompt no ChatGPT e baixe o resultado como PNG. 2. Clique em <strong className="text-gray-200">Importar PNG</strong> para usar uma vez no canvas ou em <strong className="text-gray-200">Salvar PNG na biblioteca</strong> para guardar e reutilizar o ícone.</p>
          </div>
        ) : (
          <div id="my-icons-panel" role="tabpanel" className="flex min-h-0 flex-1 flex-col">
            <MyIconsPanel
              generationForNextImport={generationForNextImport}
              onGenerationConsumed={() => setGenerationForNextImport(null)}
              onCancelGeneration={() => setGenerationForNextImport(null)}
              onUse={(icon) => { onSelectPersonal(icon); onClose() }}
            />
          </div>
        )}
      </div>
    </div>
  )
}
