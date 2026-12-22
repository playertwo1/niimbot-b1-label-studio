import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { CuratedIcon } from '../../data/curated-icons'
import type { IconEntry } from '../../data/icon-list'
import {
  buildCuratedSearchIndex,
  buildVirtualCuratedIconLayout,
  buildVirtualIconLayout,
  filterCuratedIcons,
  getVisibleRowRange,
  groupIconsByCategory,
  type IconGridSize,
  type IndexedCuratedIcon,
} from '../../lib/icon-virtualizer'
import { buildIconPrompt, createIconGenerationMetadata } from '../../lib/icon-prompt'
import type { IconPromptSimplification, IconPromptStyle, IconPromptVariation } from '../../lib/icon-prompt'
import type { IconGenerationMetadata } from '../../lib/icon-prompt'
import type { PersonalIcon } from '../../types/icon'
import { MyIconsPanel } from './MyIconsPanel'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

export interface IconModalProps {
  onSelect: (filename: string) => void
  onSelectPersonal: (icon: PersonalIcon) => void
  onImportPng: (iconGeneration?: IconGenerationMetadata) => void
  onClose: () => void
}

const MASTER_100_PROMPT = `Crie uma coleção de 100 ícones / pictogramas vetoriais minimalistas monocromáticos em alto contraste, organizados para impressão térmica 1-bit (preto e branco puro) em etiquetas NIIMBOT B1 (203 DPI).

REGRAS TÉCNICAS OBRIGATÓRIAS:
1. Cores estritas: Desenho 100% PRETO SÓLIDO (#000000) sobre fundo 100% BRANCO PURO (#FFFFFF).
2. Sem cinza, sem degradê, sem sombreados, sem texturas, sem 3D e sem anti-aliasing borrado.
3. Traço espesso e uniforme (mínimo de 3 a 4 pixels de espessura aparente) para garantir que as linhas não quebrem na cabeça térmica.
4. NENHUM texto, letra, número ou palavra desenhada dentro ou fora dos ícones. Apenas formas geométricas e silhuetas puras.
5. Sem logotipos de marcas comerciais, personagens protegidos por direitos autorais ou símbolos proprietários.

ESTRUTURA DOS 100 ÍCONES (10 POR CATEGORIA):
1. COZINHA & DESPENSA: Xícara de café, talheres cruzados, maçã, taça, cookie, folha/erva, grão de trigo, cenoura, peixe, chama/pimenta.
2. ORGANIZAÇÃO & CASA: Caixa de mudança, gaveteiro, chave mestra, cadeado trancado, cabide, cesto de roupa, lixeira com tampa, spray de limpeza, tomada elétrica, lâmpada acesa.
3. ESCRITÓRIO & PAPELARIA: Pasta de arquivos, prancheta com checklist, calendário de folhinha, envelope de carta, clipe de papel, tesoura aberta, carimbo, régua de medidas, calculadora, caderno espiral.
4. COMÉRCIO & LOJA: Carrinho de compras, sacola de papel, etiqueta de preço com furo, código de barras estilizado, cartão de crédito, recibo fiscal, selo de % de desconto, coração artesanal, estrela de 5 pontas, pacote de presente com laço.
5. REDE & INFORMÁTICA: Sinal de Wi-Fi em arcos, roteador com antenas, nuvem de backup, rack de servidor, globo terrestre, monitor de computador, mouse com fio, teclado, plugue USB, cabo de rede com conector RJ45.
6. ELETRÔNICOS & ENERGIA: Bateria com raio, pilha cilíndrica, raio de alta voltagem, chip/processador com pinos, fone de ouvido headset, câmera de segurança, lanterna, controle remoto, alto-falante, tomada de força.
7. LOGÍSTICA & AVISOS: Ponto de exclamação em triângulo de alerta, taça quebrada (frágil), duas setas para cima (este lado p/ cima), caminhão de entrega, guarda-chuva com pingos (manter seco), símbolo universal de reciclagem, escudo de proteção, caveira de aviso tóxico, círculo com barra de proibido, gancho de içamento.
8. SAÚDE & CUIDADOS: Cruz médica com cantos retos, pílula/cápsula dividida, estetoscópio, termômetro com bulbo, seringa com dose, curativo adesivo com furinhos, linha de batimento cardíaco (ECG), olho aberto (proteção ocular), dente, máscara facial.
9. OFICINA & FERRAMENTAS: Chave de boca inglesa, chave de fenda cruzada, martelo de unha, alicate universal, trena retrátil, serrote de mão, rolo de pintura, parafuso com porca, engrenagem mecânica, capacete de obra.
10. PETS & JARDIM: Pata de cachorro com 4 dedos, osso canino, peixe em espinha, regador de plantas, vaso com broto, tesoura de poda, gota de água, sol radiante, flor de 5 pétalas, casinha de cachorro.

Gere a imagem em alta resolução com todos os 100 ícones espaçados uniformemente em grade para recorte e importação direta no NIIMBOT Studio.`

type IconModalTab = 'curated' | 'library' | 'chatgpt' | 'mine'

const ICON_TABS: readonly IconModalTab[] = ['curated', 'library', 'chatgpt', 'mine']

const CURATED_PREVIEW_SIZE_CLASSES: Record<IconGridSize, string> = {
  sm: 'w-8 h-8 p-1',
  md: 'w-10 h-10 p-1.5',
  lg: 'w-16 h-16 p-2',
}

// Persist scroll position across modal open/close cycles
let persistedScrollTop = 0
let persistedActiveCategory: string | null = null
let persistedSearch = ''

// Cache dynamically imported icon catalogs across modal open/close cycles
let cachedCuratedIcons: readonly CuratedIcon[] | null = null
let cachedCuratedSearchIndex: readonly IndexedCuratedIcon[] | null = null
let cachedLibraryIcons: IconEntry[] | null = null

export function IconModal({ onSelect, onSelectPersonal, onImportPng, onClose }: IconModalProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })
  const [search, setSearch] = useState(persistedSearch)
  const [activeCategory, setActiveCategory] = useState<string | null>(persistedActiveCategory)
  const [activeTab, setActiveTab] = useState<IconModalTab>('curated')
  const [curatedSearch, setCuratedSearch] = useState('')
  const [curatedCategory, setCuratedCategory] = useState<string | null>(null)
  const [iconTheme, setIconTheme] = useState<'paper' | 'dark'>('paper')
  const [iconGridSize, setIconGridSize] = useState<IconGridSize>('md')
  const [curatedIcons, setCuratedIcons] = useState<readonly CuratedIcon[] | null>(cachedCuratedIcons)
  const [curatedSearchIndex, setCuratedSearchIndex] = useState<readonly IndexedCuratedIcon[] | null>(
    cachedCuratedSearchIndex
  )
  const [curatedLoading, setCuratedLoading] = useState(false)
  const [curatedScrollTop, setCuratedScrollTop] = useState<number>(0)
  const [curatedViewport, setCuratedViewport] = useState<{ width: number; height: number }>({
    width: 820,
    height: 520,
  })
  const [libraryIcons, setLibraryIcons] = useState<IconEntry[] | null>(cachedLibraryIcons)
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [libraryScrollTop, setLibraryScrollTop] = useState<number>(persistedScrollTop)
  const [libraryViewport, setLibraryViewport] = useState<{ width: number; height: number }>({
    width: 820,
    height: 520,
  })
  const [generationForNextImport, setGenerationForNextImport] = useState<IconGenerationMetadata | null>(null)
  const [description, setDescription] = useState('')
  const [style, setStyle] = useState<IconPromptStyle>('silhueta')
  const [simplification, setSimplification] = useState<IconPromptSimplification>('alta')
  const [variation, setVariation] = useState<IconPromptVariation>(1)
  const [copyFeedback, setCopyFeedback] = useState('')

  const curatedPanelRef = useRef<HTMLDivElement | null>(null)
  const rightPanelRef = useRef<HTMLDivElement | null>(null)
  const scrollTopRef = useRef<number>(persistedScrollTop)

  // Dynamically import curated icons only when the curated tab is active
  useEffect(() => {
    if (activeTab !== 'curated' || curatedIcons !== null) return
    let cancelled = false
    setCuratedLoading(true)
    import('../../data/curated-icons')
      .then((mod) => {
        if (!cachedCuratedIcons) {
          cachedCuratedIcons = mod.CURATED_ICONS
        }
        if (!cachedCuratedSearchIndex) {
          cachedCuratedSearchIndex = buildCuratedSearchIndex(cachedCuratedIcons)
        }
        if (!cancelled) {
          setCuratedIcons(cachedCuratedIcons)
          setCuratedSearchIndex(cachedCuratedSearchIndex)
        }
      })
      .finally(() => {
        if (!cancelled) setCuratedLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeTab, curatedIcons])

  // Dynamically import library icons only when the library tab is active
  useEffect(() => {
    if (activeTab !== 'library' || libraryIcons !== null) return
    let cancelled = false
    setLibraryLoading(true)
    import('../../data/icon-list')
      .then((mod) => {
        cachedLibraryIcons = mod.ICONS
        if (!cancelled) {
          setLibraryIcons(mod.ICONS)
        }
      })
      .finally(() => {
        if (!cancelled) setLibraryLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeTab, libraryIcons])

  const curatedList = curatedIcons ?? []
  const libraryList = libraryIcons ?? []

  const curatedCategories = useMemo(() => {
    const map = new Map<string, number>()
    for (const icon of curatedList) {
      map.set(icon.category, (map.get(icon.category) || 0) + 1)
    }
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }))
  }, [curatedList])

  const curatedFiltered = useMemo(
    () => filterCuratedIcons(curatedSearchIndex ?? [], curatedSearch, curatedCategory),
    [curatedSearchIndex, curatedSearch, curatedCategory]
  )

  const curatedLayout = useMemo(
    () => buildVirtualCuratedIconLayout(curatedFiltered, curatedViewport.width, iconGridSize),
    [curatedFiltered, curatedViewport.width, iconGridSize]
  )
  const curatedVisibleRange = useMemo(
    () => getVisibleRowRange(curatedLayout.rows, curatedScrollTop, curatedViewport.height),
    [curatedLayout.rows, curatedScrollTop, curatedViewport.height]
  )
  const curatedVisibleRows = useMemo(() => {
    if (curatedVisibleRange.endIndex < curatedVisibleRange.startIndex) return []
    return curatedLayout.rows.slice(curatedVisibleRange.startIndex, curatedVisibleRange.endIndex + 1)
  }, [curatedLayout.rows, curatedVisibleRange.startIndex, curatedVisibleRange.endIndex])

  const handleSelectCurated = (icon: CuratedIcon) => {
    const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(icon.svg)}`
    onSelect(dataUrl)
    onClose()
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return libraryList
    return libraryList.filter((i) => i.name.toLowerCase().includes(q))
  }, [libraryList, search])

  const groups = useMemo(() => groupIconsByCategory(filtered), [filtered])
  const allCategories = useMemo(
    () => groupIconsByCategory(libraryList).map((g) => g.category),
    [libraryList]
  )
  const virtualLayout = useMemo(
    () => buildVirtualIconLayout(groups, libraryViewport.width, iconGridSize),
    [groups, libraryViewport.width, iconGridSize]
  )
  const visibleRange = useMemo(
    () => getVisibleRowRange(virtualLayout.rows, libraryScrollTop, libraryViewport.height),
    [virtualLayout.rows, libraryScrollTop, libraryViewport.height]
  )
  const visibleRows = useMemo(() => {
    if (visibleRange.endIndex < visibleRange.startIndex) return []
    return virtualLayout.rows.slice(visibleRange.startIndex, visibleRange.endIndex + 1)
  }, [virtualLayout.rows, visibleRange.startIndex, visibleRange.endIndex])

  const prompt = useMemo(() => {
    try {
      return buildIconPrompt({ description, style, simplification, variation })
    } catch {
      return ''
    }
  }, [description, style, simplification, variation])

  // Track viewport size of the virtualized curated scroll panel
  useEffect(() => {
    if (activeTab !== 'curated') return
    const el = curatedPanelRef.current
    if (!el) return

    const updateSize = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      if (width > 0 && height > 0) {
        setCuratedViewport((prev) =>
          prev.width === width && prev.height === height ? prev : { width, height }
        )
      }
    }
    updateSize()

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [activeTab])

  // Reset curated scroll position when search query or category filter changes
  useEffect(() => {
    const el = curatedPanelRef.current
    if (el) {
      el.scrollTop = 0
    }
    setCuratedScrollTop(0)
  }, [curatedSearch, curatedCategory])

  // Sync curated scroll state when returning to the curated tab
  useEffect(() => {
    if (activeTab !== 'curated') return
    const el = curatedPanelRef.current
    setCuratedScrollTop(el ? el.scrollTop : 0)
  }, [activeTab])

  const handleCuratedScroll = () => {
    const el = curatedPanelRef.current
    if (!el) return
    setCuratedScrollTop(el.scrollTop)
  }

  // Track viewport size of the virtualized library scroll panel
  useEffect(() => {
    if (activeTab !== 'library') return
    const el = rightPanelRef.current
    if (!el) return

    const updateSize = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      if (width > 0 && height > 0) {
        setLibraryViewport((prev) =>
          prev.width === width && prev.height === height ? prev : { width, height }
        )
      }
    }
    updateSize()

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [activeTab])

  // Restore library scroll position when opening the modal, returning to the tab, or after catalog loads
  useEffect(() => {
    if (activeTab !== 'library' || libraryIcons === null) return
    const el = rightPanelRef.current
    if (!el) return
    el.scrollTop = scrollTopRef.current
    setLibraryScrollTop(el.scrollTop)
  }, [activeTab, libraryIcons])

  // Track scroll position
  const handleScroll = () => {
    const el = rightPanelRef.current
    if (!el) return
    scrollTopRef.current = el.scrollTop
    persistedScrollTop = el.scrollTop
    setLibraryScrollTop(el.scrollTop)
  }

  // Persist search / active category as they change
  useEffect(() => {
    persistedSearch = search
  }, [search])
  useEffect(() => {
    persistedActiveCategory = activeCategory
  }, [activeCategory])

  const scrollToCategory = (category: string) => {
    setActiveCategory(category)
    const offset = virtualLayout.categoryOffsets.get(category)
    const panel = rightPanelRef.current
    if (offset !== undefined && panel) {
      panel.scrollTo({ top: offset, behavior: 'auto' })
      scrollTopRef.current = panel.scrollTop
      persistedScrollTop = panel.scrollTop
      setLibraryScrollTop(panel.scrollTop)
    }
  }

  const handleSelect = (filename: string) => {
    onSelect(filename)
    onClose()
  }

  const handleCopyMaster100Prompt = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard indisponível')
      await navigator.clipboard.writeText(MASTER_100_PROMPT)
      setCopyFeedback('Prompt de 100 ícones copiado com sucesso! Cole no ChatGPT.')
    } catch {
      setCopyFeedback('Não foi possível copiar automaticamente. Selecione e copie o texto.')
    }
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

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentTab: IconModalTab) => {
    const currentIndex = ICON_TABS.indexOf(currentTab)
    let nextTab: IconModalTab | null = null
    if (event.key === 'ArrowRight') {
      nextTab = ICON_TABS[(currentIndex + 1) % ICON_TABS.length]
    } else if (event.key === 'ArrowLeft') {
      nextTab = ICON_TABS[(currentIndex - 1 + ICON_TABS.length) % ICON_TABS.length]
    } else if (event.key === 'Home') {
      nextTab = ICON_TABS[0]
    } else if (event.key === 'End') {
      nextTab = ICON_TABS[ICON_TABS.length - 1]
    }
    if (!nextTab) return
    event.preventDefault()
    setActiveTab(nextTab)
    requestAnimationFrame(() => document.getElementById(`icon-tab-${nextTab}`)?.focus())
  }

  return (
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-[#1a1a1a] border border-white/10 rounded-lg shadow-2xl flex flex-col overflow-hidden focus:outline-none"
        style={activeTab === 'chatgpt'
          ? { width: 'min(92vw, 36rem)', height: 'min(88vh, 38rem)', maxHeight: '88vh' }
          : { width: 'min(92vw, 72rem)', height: '80vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#2a2a2a] rounded-t-lg shrink-0">
          <h2 id={titleId} className="text-sm font-semibold text-white">Selecionar ícone</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white text-xl leading-none w-6 h-6 flex items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            aria-label="Fechar"
          >
            ×
          </button>
        </div>

        <div className="flex gap-1 px-3 pt-2 border-b border-white/10 shrink-0 overflow-x-auto" role="tablist" aria-label="Origem do ícone">
          <button
            type="button"
            role="tab"
            id="icon-tab-curated"
            aria-selected={activeTab === 'curated'}
            aria-controls="icon-curated-panel"
            tabIndex={activeTab === 'curated' ? 0 : -1}
            onClick={() => setActiveTab('curated')}
            onKeyDown={(e) => handleTabKeyDown(e, 'curated')}
            className={`px-3 py-2 text-xs rounded-t transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${activeTab === 'curated' ? 'bg-[#1a1a1a] text-white font-medium' : 'text-gray-400 hover:text-white'}`}
          >
            ★ Ícones Prontos (Lucide/Tabler)
          </button>
          <button
            type="button"
            role="tab"
            id="icon-tab-library"
            aria-selected={activeTab === 'library'}
            aria-controls="icon-library-panel"
            tabIndex={activeTab === 'library' ? 0 : -1}
            onClick={() => setActiveTab('library')}
            onKeyDown={(e) => handleTabKeyDown(e, 'library')}
            className={`px-3 py-2 text-xs rounded-t transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${activeTab === 'library' ? 'bg-[#1a1a1a] text-white font-medium' : 'text-gray-400 hover:text-white'}`}
          >
            Biblioteca
          </button>
          <button
            type="button"
            role="tab"
            id="icon-tab-chatgpt"
            aria-selected={activeTab === 'chatgpt'}
            aria-controls="icon-chatgpt-panel"
            tabIndex={activeTab === 'chatgpt' ? 0 : -1}
            onClick={() => setActiveTab('chatgpt')}
            onKeyDown={(e) => handleTabKeyDown(e, 'chatgpt')}
            className={`px-3 py-2 text-xs rounded-t transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${activeTab === 'chatgpt' ? 'bg-[#1a1a1a] text-white font-medium' : 'text-gray-400 hover:text-white'}`}
          >
            Criar ícone com ChatGPT
          </button>
          <button
            type="button"
            role="tab"
            id="icon-tab-mine"
            aria-selected={activeTab === 'mine'}
            aria-controls="my-icons-panel"
            tabIndex={activeTab === 'mine' ? 0 : -1}
            onClick={() => setActiveTab('mine')}
            onKeyDown={(e) => handleTabKeyDown(e, 'mine')}
            className={`px-3 py-2 text-xs rounded-t transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${activeTab === 'mine' ? 'bg-[#1a1a1a] text-white font-medium' : 'text-gray-400 hover:text-white'}`}
          >
            Meus ícones
          </button>
        </div>

        {activeTab === 'curated' ? (
          <div id="icon-curated-panel" role="tabpanel" aria-labelledby="icon-tab-curated" className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:gap-3 px-4 py-2.5 border-b border-white/10 bg-[#222] shrink-0">
              <div className="relative flex-1 min-w-full sm:min-w-[200px] max-w-md">
                <input
                  type="text"
                  name="curated-search"
                  autoComplete="off"
                  placeholder="Buscar ícones (ex: café, wifi, entrega, tesoura)…"
                  value={curatedSearch}
                  onChange={(e) => setCuratedSearch(e.target.value)}
                  className="w-full text-xs bg-[#141414] border border-white/10 rounded pl-2.5 pr-8 py-1.5 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  autoFocus
                />
                {curatedSearch && (
                  <button
                    type="button"
                    onClick={() => setCuratedSearch('')}
                    className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-6 min-w-6 text-gray-400 hover:text-white text-xs leading-none rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    title="Limpar busca"
                    aria-label="Limpar busca"
                  >
                    ×
                  </button>
                )}
              </div>
              <span className="text-[11px] sm:text-xs text-gray-400 whitespace-nowrap">
                {curatedLoading ? 'Carregando…' : `${curatedFiltered.length} de ${curatedList.length} ícones`}
              </span>
              <div className="flex items-center gap-1.5 sm:gap-2 ml-auto shrink-0">
                <div className="flex items-center bg-[#141414] border border-white/10 rounded p-0.5 text-[11px]">
                  <button
                    type="button"
                    aria-pressed={iconTheme === 'paper'}
                    onClick={() => setIconTheme('paper')}
                    className={`inline-flex items-center justify-center min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 rounded transition-colors ${iconTheme === 'paper' ? 'bg-white text-black font-semibold' : 'text-gray-400 hover:text-white'}`}
                    title="Visualizar como papel branco real"
                  >
                    📄 Branco
                  </button>
                  <button
                    type="button"
                    aria-pressed={iconTheme === 'dark'}
                    onClick={() => setIconTheme('dark')}
                    className={`inline-flex items-center justify-center min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 rounded transition-colors ${iconTheme === 'dark' ? 'bg-blue-600 text-white font-semibold' : 'text-gray-400 hover:text-white'}`}
                    title="Visualizar em tema escuro"
                  >
                    🌙 Escuro
                  </button>
                </div>
                <div className="flex items-center bg-[#141414] border border-white/10 rounded p-0.5 text-[11px]">
                  {(['sm', 'md', 'lg'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      aria-pressed={iconGridSize === sz}
                      onClick={() => setIconGridSize(sz)}
                      className={`inline-flex items-center justify-center min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 rounded transition-colors uppercase ${iconGridSize === sz ? 'bg-blue-600 text-white font-semibold' : 'text-gray-400 hover:text-white'}`}
                      title={`Tamanho ${sz === 'sm' ? 'Pequeno (48px)' : sz === 'md' ? 'Médio (64px)' : 'Grande (84px)'}`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Category Chips */}
            <div className="flex items-center gap-1.5 px-4 py-2 border-b border-white/10 bg-[#1c1c1c] overflow-x-auto shrink-0">
              <button
                type="button"
                aria-pressed={curatedCategory === null}
                onClick={() => setCuratedCategory(null)}
                className={`text-xs px-2.5 py-1 rounded-full whitespace-nowrap transition-colors ${
                  curatedCategory === null
                    ? 'bg-blue-600 text-white font-medium'
                    : 'bg-[#2a2a2a] text-gray-300 hover:bg-[#333]'
                }`}
              >
                Todas ({curatedList.length})
              </button>
              {curatedCategories.map((cat) => (
                <button
                  key={cat.name}
                  type="button"
                  aria-pressed={curatedCategory === cat.name}
                  onClick={() => setCuratedCategory(cat.name)}
                  className={`text-xs px-2.5 py-1 rounded-full whitespace-nowrap transition-colors ${
                    curatedCategory === cat.name
                      ? 'bg-blue-600 text-white font-medium'
                      : 'bg-[#2a2a2a] text-gray-300 hover:bg-[#333]'
                  }`}
                >
                  {cat.name} ({cat.count})
                </button>
              ))}
            </div>

            {/* Icon Grid */}
            <div ref={curatedPanelRef} className="flex-1 min-h-0 overflow-y-auto" onScroll={handleCuratedScroll}>
              {curatedLoading || curatedIcons === null ? (
                <div className="flex items-center justify-center h-full text-gray-400 text-xs py-12 p-4">
                  Carregando ícones prontos…
                </div>
              ) : curatedFiltered.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-gray-400 text-xs py-12 p-4">
                  <p>Nenhum ícone encontrado para "{curatedSearch}".</p>
                  <button
                    type="button"
                    onClick={() => { setCuratedSearch(''); setCuratedCategory(null) }}
                    className="mt-2 text-blue-400 hover:underline"
                  >
                    Limpar filtros
                  </button>
                </div>
              ) : (
                <div
                  className="relative w-full"
                  style={{ height: `${curatedLayout.totalHeight}px` }}
                >
                  {curatedVisibleRows.map((row) => (
                    <div
                      key={row.key}
                      className="absolute left-0 right-0 px-4 grid"
                      style={{
                        top: `${row.top}px`,
                        height: `${curatedLayout.rowHeight}px`,
                        gap: `${curatedLayout.gap}px`,
                        gridTemplateColumns: `repeat(${curatedLayout.columnCount}, minmax(0, 1fr))`,
                        gridTemplateRows: `${curatedLayout.rowHeight}px`,
                      }}
                    >
                      {row.items.map((icon) => (
                        <button
                          key={icon.id}
                          type="button"
                          title={`${icon.name} (${icon.category}) — Fonte: ${icon.source}`}
                          onClick={() => handleSelectCurated(icon)}
                          className="h-full min-h-0 flex flex-col items-center justify-between p-2 rounded-lg border border-white/10 bg-[#242424] hover:bg-[#2e2e2e] hover:border-blue-500/60 transition-all text-center group cursor-pointer"
                        >
                          <div
                            className={`${CURATED_PREVIEW_SIZE_CLASSES[iconGridSize]} rounded flex items-center justify-center shadow-sm mb-1.5 transition-transform group-hover:scale-110 [&>svg]:w-full [&>svg]:h-full ${
                              iconTheme === 'paper'
                                ? 'bg-white'
                                : 'bg-[#141414] border border-white/10 [&>svg]:invert'
                            }`}
                            dangerouslySetInnerHTML={{ __html: icon.svg }}
                          />
                          <span className="text-[11px] text-gray-200 font-medium line-clamp-1 leading-tight w-full">
                            {icon.name}
                          </span>
                          <span className="text-[9px] text-gray-500 mt-0.5">
                            {icon.category}
                          </span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'library' ? (
          <div id="icon-library-panel" role="tabpanel" aria-labelledby="icon-tab-library" className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:gap-3 px-4 py-2 border-b border-white/10 bg-[#222] shrink-0">
              <div className="relative flex-1 min-w-full sm:min-w-[200px] max-w-md">
                <input
                  type="text"
                  name="icon-search"
                  autoComplete="off"
                  placeholder="Buscar ícones da biblioteca (ex: arrow, food, tools)…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full text-xs bg-[#141414] border border-white/10 rounded pl-2.5 pr-8 py-1.5 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  autoFocus
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-6 min-w-6 text-gray-400 hover:text-white text-xs leading-none rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    title="Limpar busca"
                    aria-label="Limpar busca"
                  >
                    ×
                  </button>
                )}
              </div>
              <span className="text-[11px] sm:text-xs text-gray-400 whitespace-nowrap">
                {libraryLoading ? 'Carregando…' : `${filtered.length} ícones`}
              </span>
              <div className="flex items-center gap-1.5 sm:gap-2 ml-auto shrink-0">
                <div className="flex items-center bg-[#141414] border border-white/10 rounded p-0.5 text-[11px]">
                  <button
                    type="button"
                    aria-pressed={iconTheme === 'paper'}
                    onClick={() => setIconTheme('paper')}
                    className={`inline-flex items-center justify-center min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 rounded transition-colors ${iconTheme === 'paper' ? 'bg-white text-black font-semibold' : 'text-gray-400 hover:text-white'}`}
                    title="Fundo branco estilo etiqueta real"
                  >
                    📄 Branco
                  </button>
                  <button
                    type="button"
                    aria-pressed={iconTheme === 'dark'}
                    onClick={() => setIconTheme('dark')}
                    className={`inline-flex items-center justify-center min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 rounded transition-colors ${iconTheme === 'dark' ? 'bg-blue-600 text-white font-semibold' : 'text-gray-400 hover:text-white'}`}
                    title="Fundo escuro invertido"
                  >
                    🌙 Escuro
                  </button>
                </div>
                <div className="flex items-center bg-[#141414] border border-white/10 rounded p-0.5 text-[11px]">
                  {(['sm', 'md', 'lg'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      aria-pressed={iconGridSize === sz}
                      onClick={() => setIconGridSize(sz)}
                      className={`inline-flex items-center justify-center min-h-6 min-w-6 px-1.5 sm:px-2 py-0.5 rounded transition-colors uppercase ${iconGridSize === sz ? 'bg-blue-600 text-white font-semibold' : 'text-gray-400 hover:text-white'}`}
                      title={`Tamanho ${sz === 'sm' ? 'Pequeno (48px)' : sz === 'md' ? 'Médio (64px)' : 'Grande (84px)'}`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
              <div className="w-full shrink-0 border-b border-white/10 bg-[#1c1c1c] overflow-x-auto md:w-48 md:border-b-0 md:border-r md:bg-[#2a2a2a] md:overflow-x-visible md:overflow-y-auto">
                <ul className="flex md:flex-col items-center md:items-stretch gap-1.5 md:gap-0 px-3 py-2 md:px-0 md:py-1">
                  {allCategories.map((cat) => {
                    const isActive = activeCategory === cat
                    return (
                      <li key={cat} className="shrink-0 md:shrink">
                        <button
                          type="button"
                          aria-current={isActive ? 'true' : undefined}
                          onClick={() => scrollToCategory(cat)}
                          className={`text-xs px-3 py-1 rounded-full whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 md:w-full md:rounded-none md:text-left md:py-1.5 ${isActive ? 'bg-blue-600 text-white font-medium' : 'bg-[#2a2a2a] md:bg-transparent text-gray-300 hover:bg-[#333]'}`}
                        >
                          {cat}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
              <div ref={rightPanelRef} className="flex-1 min-h-0 overflow-y-auto" onScroll={handleScroll}>
                {libraryLoading || libraryIcons === null ? (
                  <div className="flex items-center justify-center h-full text-gray-400 text-xs">
                    Carregando biblioteca de ícones…
                  </div>
                ) : groups.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-gray-500 text-xs">
                    Nenhum ícone corresponde a "{search}"
                  </div>
                ) : (
                  <div
                    className="relative w-full"
                    style={{ height: `${virtualLayout.totalHeight}px` }}
                  >
                    {visibleRows.map((row) =>
                      row.type === 'header' ? (
                        <div
                          key={row.key}
                          className="absolute left-0 right-0 px-4 flex items-center"
                          style={{ top: `${row.top}px`, height: `${row.height}px` }}
                        >
                          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider bg-[#1a1a1a] py-1">
                            {row.category}
                            <span className="ml-2 text-gray-600 font-normal normal-case tracking-normal">
                              {row.count}
                            </span>
                          </h3>
                        </div>
                      ) : (
                        <div
                          key={row.key}
                          className="absolute left-0 right-0 px-4 grid gap-2"
                          style={{
                            top: `${row.top}px`,
                            height: `${virtualLayout.cellSize}px`,
                            gridTemplateColumns: `repeat(${virtualLayout.columnCount}, minmax(0, 1fr))`,
                            gridTemplateRows: `${virtualLayout.cellSize}px`,
                          }}
                        >
                          {row.items.map((icon) => (
                            <button
                              key={icon.filename}
                              type="button"
                              title={`${icon.name} (${row.category})`}
                              onClick={() => handleSelect(icon.filename)}
                              className={`w-full h-full min-h-0 overflow-hidden flex flex-col items-center justify-center rounded-lg border transition-all cursor-pointer ${
                                iconGridSize === 'sm' ? 'p-1.5' : iconGridSize === 'lg' ? 'p-3' : 'p-2'
                              } ${
                                iconTheme === 'paper'
                                  ? 'bg-white border-gray-200 hover:border-blue-500 hover:shadow-md'
                                  : 'bg-[#252525] border-white/10 hover:border-blue-500 hover:bg-[#303030]'
                              }`}
                            >
                              <img
                                src={`/icons/${icon.filename}`}
                                alt={icon.name}
                                className="w-full h-full object-contain"
                                style={{
                                  filter: iconTheme === 'paper' ? 'none' : 'invert(1)',
                                  imageRendering: 'pixelated',
                                }}
                                loading="lazy"
                                draggable={false}
                              />
                            </button>
                          ))}
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : activeTab === 'chatgpt' ? (
          <div id="icon-chatgpt-panel" role="tabpanel" aria-labelledby="icon-tab-chatgpt" className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
            <div className="rounded-xl border border-blue-500/30 bg-blue-950/20 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-white flex items-center gap-1.5 text-xs">
                  ✦ Prompt Mestre: Gerar Pacote de 100 Ícones Térmicos no ChatGPT
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyMaster100Prompt()}
                  className="rounded bg-blue-600 hover:bg-blue-500 text-white font-medium px-3 py-1.5 text-xs transition-colors shadow-sm"
                >
                  Copiar Prompt dos 100 Ícones
                </button>
              </div>
              <p className="text-[11px] text-gray-300 leading-relaxed">
                Copie este prompt e cole no ChatGPT para gerar uma cartela com 100 ícones em 10 categorias essenciais (Cozinha, Casa, Escritório, TI, Loja, Logística, Saúde, Ferramentas e Pets) em preto e branco 1-bit, otimizados para recortar e importar diretamente.
              </p>
            </div>
            <p className="text-gray-400">Ou crie um ícone avulso abaixo configurando os parâmetros:</p>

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
          <div id="my-icons-panel" role="tabpanel" aria-labelledby="icon-tab-mine" className="flex min-h-0 flex-1 flex-col">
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
