import { useMemo, useState } from 'react'
import { FRAME_TEMPLATES, type FrameDefinition } from '../../data/frame-templates'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

export interface FrameModalProps {
  onSelect: (frame: FrameDefinition) => void
  onClose: () => void
}

export function FrameModal({ onSelect, onClose }: FrameModalProps) {
  const { dialogRef, titleId } = useDialogAccessibility<HTMLDivElement>({ onClose })
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const f of FRAME_TEMPLATES) {
      set.add(f.category)
    }
    return Array.from(set)
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return FRAME_TEMPLATES.filter((frame) => {
      if (selectedCategory && frame.category !== selectedCategory) return false
      if (!q) return true
      return (
        frame.name.toLowerCase().includes(q) ||
        frame.description.toLowerCase().includes(q) ||
        frame.category.toLowerCase().includes(q)
      )
    })
  }, [selectedCategory, search])

  // Helper to render mini SVG visual preview of frame
  const renderPreview = (id: string) => {
    const w = 120
    const h = 72
    switch (id) {
      case 'frame-double-apothecary':
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <rect x="4" y="4" width={w - 8} height={h - 8} fill="#ffffff" stroke="#000000" strokeWidth="2.5" />
            <rect x="8" y="8" width={w - 16} height={h - 16} fill="none" stroke="#000000" strokeWidth="1" />
          </svg>
        )
      case 'frame-simple-solid':
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <rect x="4" y="4" width={w - 8} height={h - 8} fill="#ffffff" stroke="#000000" strokeWidth="2.5" />
          </svg>
        )
      case 'frame-rounded':
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <rect x="4" y="4" width={w - 8} height={h - 8} rx="6" ry="6" fill="#ffffff" stroke="#000000" strokeWidth="2.5" />
          </svg>
        )
      case 'frame-industrial-alert':
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <rect x="4" y="4" width={w - 8} height="18" fill="#000000" stroke="none" />
            <rect x="4" y="24" width={w - 8} height={h - 28} fill="#ffffff" stroke="#000000" strokeWidth="2" />
          </svg>
        )
      case 'frame-corner-ticks':
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <path d="M 4 16 L 4 4 L 16 4" fill="none" stroke="#000000" strokeWidth="2.5" />
            <path d={`M ${w - 16} 4 L ${w - 4} 4 L ${w - 4} 16`} fill="none" stroke="#000000" strokeWidth="2.5" />
            <path d={`M 4 ${h - 16} L 4 ${h - 4} L 16 ${h - 4}`} fill="none" stroke="#000000" strokeWidth="2.5" />
            <path d={`M ${w - 16} ${h - 4} L ${w - 4} ${h - 4} L ${w - 4} ${h - 16}`} fill="none" stroke="#000000" strokeWidth="2.5" />
          </svg>
        )
      case 'frame-ticket-stub':
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <rect x="4" y="4" width={w - 8} height={h - 8} fill="#ffffff" stroke="#000000" strokeWidth="2" />
            <line x1="36" y1="4" x2="36" y2={h - 4} stroke="#000000" strokeWidth="1.5" strokeDasharray="3 2" />
            <circle cx="36" cy="4" r="4" fill="#ffffff" stroke="#000000" strokeWidth="1.5" />
            <circle cx="36" cy={h - 4} r="4" fill="#ffffff" stroke="#000000" strokeWidth="1.5" />
          </svg>
        )
      case 'frame-cable-flag':
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <rect x="4" y="4" width={w - 8} height={h - 8} fill="#ffffff" stroke="#000000" strokeWidth="2" />
            <line x1={w / 2} y1="4" x2={w / 2} y2={h - 4} stroke="#000000" strokeWidth="1.5" strokeDasharray="3 2" />
          </svg>
        )
      case 'frame-split-header':
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <rect x="4" y="4" width={w - 8} height={h - 8} fill="#ffffff" stroke="#000000" strokeWidth="2" />
            <line x1="4" y1="22" x2={w - 4} y2="22" stroke="#000000" strokeWidth="1.5" />
          </svg>
        )
      case 'frame-three-sections':
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <rect x="4" y="4" width={w - 8} height={h - 8} fill="#ffffff" stroke="#000000" strokeWidth="2" />
            <line x1="4" y1="20" x2={w - 4} y2="20" stroke="#000000" strokeWidth="1.5" />
            <line x1="4" y1={h - 20} x2={w - 4} y2={h - 20} stroke="#000000" strokeWidth="1.5" />
          </svg>
        )
      default:
        return (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            <rect x="4" y="4" width={w - 8} height={h - 8} fill="#ffffff" stroke="#000000" strokeWidth="2" />
          </svg>
        )
    }
  }

  return (
    <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-[#1c1c1c] border border-white/10 rounded-xl shadow-2xl flex flex-col overflow-hidden focus:outline-none"
        style={{ width: 'min(94vw, 56rem)', maxHeight: '86vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#262626] shrink-0">
          <div>
            <h2 id={titleId} className="text-sm font-semibold text-white">Molduras & Bordas Prontas</h2>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Selecione uma moldura profissional para inserir diretamente na sua etiqueta.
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

        {/* Search & Category Filter */}
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-2.5 border-b border-white/10 bg-[#202020] shrink-0">
          <input
            type="text"
            name="frame-search"
            autoComplete="off"
            placeholder="Buscar moldura (ex: dupla, botica, alerta, cabos)…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-[200px] max-w-sm text-xs bg-[#141414] border border-white/15 rounded-lg px-3 py-1.5 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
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
              Todas ({FRAME_TEMPLATES.length})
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
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400 text-xs">
              <p>Nenhuma moldura encontrada para "{search}".</p>
              <button
                type="button"
                onClick={() => { setSearch(''); setSelectedCategory(null) }}
                className="mt-2 text-blue-400 hover:underline"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((frame) => (
                <button
                  key={frame.id}
                  type="button"
                  onClick={() => {
                    onSelect(frame)
                    onClose()
                  }}
                  className="flex flex-col items-start p-3.5 rounded-xl border border-white/10 bg-[#252525] hover:bg-[#2b2b2b] hover:border-blue-500/70 hover:shadow-lg transition-all text-left group cursor-pointer"
                >
                  {/* Visual Preview Box */}
                  <div className="w-full aspect-[5/3] bg-white rounded-lg flex items-center justify-center p-2 mb-2.5 shadow-sm border border-gray-200 transition-transform group-hover:scale-[1.02]">
                    {renderPreview(frame.id)}
                  </div>
                  <div className="w-full">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-white group-hover:text-blue-400 transition-colors">
                        {frame.name}
                      </span>
                      <span className="text-[10px] text-gray-400 bg-white/5 px-2 py-0.5 rounded-full">
                        {frame.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 leading-snug line-clamp-2">
                      {frame.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-[#202020] border-t border-white/10 flex items-center justify-between text-[11px] text-gray-400 shrink-0">
          <span>💡 Dica: As molduras se adaptam à proporção da etiqueta ativa e você pode editá-las livremente.</span>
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
