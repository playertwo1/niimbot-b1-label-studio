import Icon from '@mdi/react'
import {
  mdiAlignHorizontalLeft,
  mdiAlignHorizontalCenter,
  mdiAlignHorizontalRight,
  mdiAlignVerticalTop,
  mdiAlignVerticalCenter,
  mdiAlignVerticalBottom,
  mdiDistributeHorizontalCenter,
  mdiDistributeVerticalCenter,
} from '@mdi/js'
import { ptBR } from '../../i18n/pt-BR'
import { IconButton } from '../ui/IconButton'
import { PanelSectionHeading } from '../ui/PanelSectionHeading'

export type AlignDirection = 'left' | 'center-h' | 'right' | 'top' | 'middle-v' | 'bottom'
export type DistributeDirection = 'horizontal' | 'vertical'

interface AlignPanelProps {
  onAlign: (direction: AlignDirection) => void
  onDistribute: (direction: DistributeDirection) => void
}

const ALIGN_ENTRIES = [
  { id: 'left' as AlignDirection, title: ptBR.align.left, icon: mdiAlignHorizontalLeft },
  { id: 'center-h' as AlignDirection, title: ptBR.align.centerH, icon: mdiAlignHorizontalCenter },
  { id: 'right' as AlignDirection, title: ptBR.align.right, icon: mdiAlignHorizontalRight },
  { id: 'top' as AlignDirection, title: ptBR.align.top, icon: mdiAlignVerticalTop },
  { id: 'middle-v' as AlignDirection, title: ptBR.align.middleV, icon: mdiAlignVerticalCenter },
  { id: 'bottom' as AlignDirection, title: ptBR.align.bottom, icon: mdiAlignVerticalBottom },
]

const DISTRIBUTE_ENTRIES = [
  {
    id: 'horizontal' as DistributeDirection,
    title: ptBR.align.distributeH,
    icon: mdiDistributeHorizontalCenter,
  },
  {
    id: 'vertical' as DistributeDirection,
    title: ptBR.align.distributeV,
    icon: mdiDistributeVerticalCenter,
  },
]

export function AlignPanel({ onAlign, onDistribute }: AlignPanelProps) {
  return (
    <div className="flex flex-col gap-2 px-4 pt-4">
      <PanelSectionHeading>{ptBR.align.alignSelection}</PanelSectionHeading>
      <div className="grid grid-cols-3 gap-1">
        {ALIGN_ENTRIES.map((e) => (
          <IconButton
            key={e.id}
            aria-label={e.title}
            title={e.title}
            onClick={() => onAlign(e.id)}
            className="px-1.5 py-1.5 rounded border border-control text-xs text-ink-secondary hover:border-focus hover:bg-accent/20 hover:text-white"
          >
            <Icon path={e.icon} size={0.8} aria-hidden="true" />
          </IconButton>
        ))}
      </div>
      <PanelSectionHeading className="mt-1">{ptBR.align.distributeSelection}</PanelSectionHeading>
      <div className="grid grid-cols-2 gap-1">
        {DISTRIBUTE_ENTRIES.map((e) => (
          <IconButton
            key={e.id}
            aria-label={e.title}
            title={e.title}
            onClick={() => onDistribute(e.id)}
            className="px-1.5 py-1.5 rounded border border-control text-xs text-ink-secondary hover:border-focus hover:bg-accent/20 hover:text-white"
          >
            <Icon path={e.icon} size={0.8} aria-hidden="true" />
          </IconButton>
        ))}
      </div>
    </div>
  )
}
