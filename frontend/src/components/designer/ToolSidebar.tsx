import type { ReactNode } from 'react'
import Icon from '@mdi/react'
import {
  mdiCursorDefault,
  mdiFormatText,
  mdiRectangleOutline,
  mdiCircleOutline,
  mdiVectorLine,
  mdiCropSquare,
  mdiQrcode,
  mdiBarcode,
  mdiImageOutline,
  mdiImageMultipleOutline,
  mdiTrashCanOutline,
} from '@mdi/js'
import { ptBR } from '../../i18n/pt-BR'

export type Tool = 'select' | 'text' | 'rect' | 'circle' | 'line' | 'frame' | 'qr' | 'barcode' | 'image' | 'icon'

export interface ToolSidebarProps {
  activeTool: Tool
  onToolChange: (t: Tool) => void
  hasSelection: boolean
  onDelete: () => void
  onImageUpload?: () => void
}

interface ToolEntry {
  id: Tool
  label: string
  title: string
  icon: ReactNode
}

const TOOLS: ToolEntry[] = [
  { id: 'select', label: ptBR.tools.select.label, title: ptBR.tools.select.title, icon: <Icon path={mdiCursorDefault} size={0.85} /> },
  { id: 'text', label: ptBR.tools.text.label, title: ptBR.tools.text.title, icon: <Icon path={mdiFormatText} size={0.85} /> },
  { id: 'rect', label: ptBR.tools.rect.label, title: ptBR.tools.rect.title, icon: <Icon path={mdiRectangleOutline} size={0.85} /> },
  { id: 'circle', label: ptBR.tools.circle.label, title: ptBR.tools.circle.title, icon: <Icon path={mdiCircleOutline} size={0.85} /> },
  { id: 'line', label: ptBR.tools.line.label, title: ptBR.tools.line.title, icon: <Icon path={mdiVectorLine} size={0.85} /> },
  { id: 'frame', label: 'Molduras', title: 'Adicionar molduras e fundos prontos', icon: <Icon path={mdiCropSquare} size={0.85} /> },
  { id: 'qr', label: ptBR.tools.qr.label, title: ptBR.tools.qr.title, icon: <Icon path={mdiQrcode} size={0.85} /> },
  { id: 'barcode', label: ptBR.tools.barcode.label, title: ptBR.tools.barcode.title, icon: <Icon path={mdiBarcode} size={0.85} /> },
  { id: 'image', label: ptBR.tools.image.label, title: ptBR.tools.image.title, icon: <Icon path={mdiImageOutline} size={0.85} /> },
  { id: 'icon', label: ptBR.tools.icon.label, title: ptBR.tools.icon.title, icon: <Icon path={mdiImageMultipleOutline} size={0.85} /> },
]

export function ToolSidebar({ activeTool, onToolChange, hasSelection, onDelete, onImageUpload }: ToolSidebarProps) {
  return (
    <div className="w-14 shrink-0 flex flex-col items-center gap-1.5 py-2 bg-[#2a2a2a] border-r border-white/10 overflow-y-auto">
      {TOOLS.map((tool) => {
        const isActive = activeTool === tool.id
        return (
          <button
            key={tool.id}
            type="button"
            title={tool.title}
            aria-label={tool.label}
            onClick={() => tool.id === 'image' && onImageUpload ? onImageUpload() : onToolChange(tool.id)}
            className={`min-w-[44px] min-h-[44px] w-11 h-11 flex items-center justify-center rounded border transition-colors touch-manipulation ${
              isActive
                ? 'border-accent bg-accent/20 text-white'
                : 'border-transparent text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            {tool.icon}
          </button>
        )
      })}

      <div className="h-px w-8 bg-white/10 my-1" />

      <button
        type="button"
        title={ptBR.tools.delete.title}
        aria-label={ptBR.tools.delete.label}
        disabled={!hasSelection}
        onClick={onDelete}
        className={`min-w-[44px] min-h-[44px] w-11 h-11 flex items-center justify-center rounded border transition-colors touch-manipulation ${
          hasSelection
            ? 'border-red-600/60 bg-red-600/20 text-red-300 hover:bg-red-600/40 hover:text-white'
            : 'border-transparent text-gray-600 cursor-not-allowed'
        }`}
      >
        <Icon path={mdiTrashCanOutline} size={0.85} />
      </button>
    </div>
  )
}
