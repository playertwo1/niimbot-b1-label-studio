import Icon from '@mdi/react'
import {
  mdiAlignHorizontalLeft,
  mdiAlignHorizontalCenter,
  mdiAlignHorizontalRight,
  mdiAlignVerticalTop,
  mdiAlignVerticalCenter,
  mdiAlignVerticalBottom,
} from '@mdi/js'
import { ptBR } from '../../i18n/pt-BR'
import { IconButton } from '../ui/IconButton'
import { PanelSectionHeading } from '../ui/PanelSectionHeading'

export type AlignDocDirection =
  | 'left'
  | 'center-h'
  | 'right'
  | 'top'
  | 'middle-v'
  | 'bottom'

interface DocAlignPanelProps {
  onAlign: (dir: AlignDocDirection) => void
}

interface AlignEntry {
  id: AlignDocDirection
  title: string
  icon: string
}

const ENTRIES: AlignEntry[] = [
  { id: 'left', title: 'Alinhar à borda esquerda', icon: mdiAlignHorizontalLeft },
  { id: 'center-h', title: 'Centralizar na etiqueta', icon: mdiAlignHorizontalCenter },
  { id: 'right', title: 'Alinhar à borda direita', icon: mdiAlignHorizontalRight },
  { id: 'top', title: 'Alinhar ao topo da etiqueta', icon: mdiAlignVerticalTop },
  { id: 'middle-v', title: 'Centralizar verticalmente na etiqueta', icon: mdiAlignVerticalCenter },
  { id: 'bottom', title: 'Alinhar à base da etiqueta', icon: mdiAlignVerticalBottom },
]

export function DocAlignPanel({ onAlign }: DocAlignPanelProps) {
  return (
    <div className="flex flex-col gap-2 px-4 pt-4">
      <PanelSectionHeading>{ptBR.align.alignToDoc}</PanelSectionHeading>
      <div className="grid grid-cols-3 gap-1">
        {ENTRIES.map((e) => (
          <IconButton
            key={e.id}
            aria-label={e.title}
            title={e.title}
            onClick={() => onAlign(e.id)}
            className="px-1.5 py-1.5 rounded border border-white/20 text-xs text-ink-secondary hover:border-accent hover:bg-accent/20 hover:text-white"
          >
            <Icon path={e.icon} size={0.8} aria-hidden="true" />
          </IconButton>
        ))}
      </div>
    </div>
  )
}
