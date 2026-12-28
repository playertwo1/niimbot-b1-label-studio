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
  mdiFileDocumentOutline,
  mdiImageMultipleOutline,
  mdiTrashCanOutline,
} from '@mdi/js'
import { ptBR } from '../../i18n/pt-BR'
import { IconButton } from '../ui/IconButton'
import { ToggleButtonGroup, type ToggleButtonOption } from '../ui/ToggleButtonGroup'

export type Tool = 'select' | 'text' | 'rect' | 'circle' | 'line' | 'frame' | 'qr' | 'barcode' | 'image' | 'pdf' | 'icon'

export interface ToolSidebarProps {
  activeTool: Tool
  onToolChange: (t: Tool) => void
  hasSelection: boolean
  onDelete: () => void
  onImageUpload?: () => void
}

const TOOL_OPTIONS: readonly ToggleButtonOption<Tool>[] = [
  {
    value: 'select',
    ariaLabel: ptBR.tools.select.label,
    title: ptBR.tools.select.title,
    label: <Icon path={mdiCursorDefault} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'text',
    ariaLabel: ptBR.tools.text.label,
    title: ptBR.tools.text.title,
    label: <Icon path={mdiFormatText} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'rect',
    ariaLabel: ptBR.tools.rect.label,
    title: ptBR.tools.rect.title,
    label: <Icon path={mdiRectangleOutline} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'circle',
    ariaLabel: ptBR.tools.circle.label,
    title: ptBR.tools.circle.title,
    label: <Icon path={mdiCircleOutline} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'line',
    ariaLabel: ptBR.tools.line.label,
    title: ptBR.tools.line.title,
    label: <Icon path={mdiVectorLine} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'frame',
    ariaLabel: 'Molduras',
    title: 'Adicionar molduras e fundos prontos',
    label: <Icon path={mdiCropSquare} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'qr',
    ariaLabel: ptBR.tools.qr.label,
    title: ptBR.tools.qr.title,
    label: <Icon path={mdiQrcode} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'barcode',
    ariaLabel: ptBR.tools.barcode.label,
    title: ptBR.tools.barcode.title,
    label: <Icon path={mdiBarcode} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'image',
    ariaLabel: ptBR.tools.image.label,
    title: ptBR.tools.image.title,
    label: <Icon path={mdiImageOutline} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'pdf',
    ariaLabel: ptBR.tools.pdf.label,
    title: ptBR.tools.pdf.title,
    label: <Icon path={mdiFileDocumentOutline} size={0.85} aria-hidden="true" />,
  },
  {
    value: 'icon',
    ariaLabel: ptBR.tools.icon.label,
    title: ptBR.tools.icon.title,
    label: <Icon path={mdiImageMultipleOutline} size={0.85} aria-hidden="true" />,
  },
]

export function ToolSidebar({ activeTool, onToolChange, hasSelection, onDelete, onImageUpload }: ToolSidebarProps) {
  return (
    <aside
      aria-label="Ferramentas de desenho"
      className="w-14 shrink-0 flex flex-col items-center gap-1.5 py-2 bg-[#2a2a2a] border-r border-white/10 overflow-y-auto"
    >
      <ToggleButtonGroup
        options={TOOL_OPTIONS}
        value={activeTool}
        ariaLabel="Ferramentas de desenho"
        onChange={(toolId) => (toolId === 'image' && onImageUpload ? onImageUpload() : onToolChange(toolId))}
        className="flex flex-col items-center gap-1.5 w-full"
        buttonClassName="relative min-w-[44px] min-h-[44px] w-11 h-11 flex items-center justify-center rounded border touch-manipulation"
        activeClassName="border-focus bg-accent text-white ring-2 ring-focus shadow-inner"
        inactiveClassName="border-transparent text-ink-secondary hover:bg-white/10 hover:text-white"
        renderOption={(option, isPressed) => (
          <>
            {isPressed && <span aria-hidden="true" className="absolute -left-1.5 top-2 bottom-2 w-1 bg-accent-fg rounded-r-full" />}
            {option.label}
          </>
        )}
      />

      <div className="h-px w-8 bg-white/10 my-1" />

      <IconButton
        title={ptBR.tools.delete.title}
        aria-label={ptBR.tools.delete.label}
        disabled={!hasSelection}
        onClick={onDelete}
        className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded border touch-manipulation ${
          hasSelection
            ? 'border-red-600/60 bg-red-600/20 text-red-300 hover:bg-red-600/40 hover:text-white'
            : 'border-transparent text-ink-muted opacity-40'
        }`}
      >
        <Icon path={mdiTrashCanOutline} size={0.85} aria-hidden="true" />
      </IconButton>
    </aside>
  )
}
