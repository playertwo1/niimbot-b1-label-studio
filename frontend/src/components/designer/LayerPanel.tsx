import { useState, useRef } from 'react'
import Icon from '@mdi/react'
import {
  mdiFormatText,
  mdiRectangleOutline,
  mdiCircleOutline,
  mdiVectorLine,
  mdiImage,
  mdiQrcode,
  mdiBarcode,
  mdiChevronUp,
  mdiChevronDown,
  mdiDragVertical,
} from '@mdi/js'
import type { NodeConfig } from './LabelCanvas'
import { ptBR } from '../../i18n/pt-BR'
import { PanelSectionHeading } from '../ui/PanelSectionHeading'

interface LayerPanelProps {
  nodes: NodeConfig[]
  selectedIds: string[]
  onSelect: (id: string, options?: { toggle?: boolean }) => void
  onReorder: (fromIndex: number, toIndex: number) => void
  onMoveToFront: (id: string) => void
  onMoveToBack: (id: string) => void
  onMoveForward: (id: string) => void
  onMoveBackward: (id: string) => void
}

function iconForNode(node: NodeConfig): string {
  switch (node.type) {
    case 'text':
      return mdiFormatText
    case 'rect':
      return mdiRectangleOutline
    case 'circle':
      return mdiCircleOutline
    case 'line':
      return mdiVectorLine
    case 'qr':
      return mdiQrcode
    case 'barcode':
      return mdiBarcode
    case 'image':
      return mdiImage
    default:
      return mdiImage
  }
}

function labelForNode(node: NodeConfig): string {
  if (node.type === 'text') {
    const t = (node.text ?? '').trim()
    if (t.length === 0) return 'Texto'
    return t.length > 20 ? `${t.slice(0, 20)}…` : t
  }
  if (node.type === 'qr') return 'QR Code'
  if (node.type === 'barcode') return 'Código de Barras'
  if (node.type === 'image') return 'Imagem'
  if (node.type === 'rect') return 'Retângulo'
  if (node.type === 'circle') return 'Círculo'
  if (node.type === 'line') return 'Linha'
  return 'Objeto'
}

export function LayerPanel({
  nodes,
  selectedIds,
  onSelect,
  onReorder,
  onMoveForward,
  onMoveBackward,
}: LayerPanelProps) {
  // Display in reverse order (last painted = topmost = first in list)
  const displayed = [...nodes].reverse()

  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [dropIndicator, setDropIndicator] = useState<{ index: number; position: 'top' | 'bottom' } | null>(null)
  const dragCounter = useRef(0)

  function handleDragStart(index: number) {
    setDraggedIndex(index)
    dragCounter.current = 0
  }

  function handleDragOver(e: React.DragEvent, index: number) {
    e.preventDefault()
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const midY = rect.top + rect.height / 2
    const position: 'top' | 'bottom' = e.clientY < midY ? 'top' : 'bottom'
    setDropIndicator({ index, position })
  }

  function handleDragLeave() {
    dragCounter.current--
    if (dragCounter.current <= 0) {
      dragCounter.current = 0
      setDropIndicator(null)
    }
  }

  function handleDragEnter() {
    dragCounter.current++
  }

  function handleDrop(e: React.DragEvent, targetIndex: number) {
    e.preventDefault()
    if (draggedIndex === null || draggedIndex === targetIndex) {
      setDropIndicator(null)
      return
    }

    // Convert display indices to actual node array indices
    // displayed[0] is nodes[nodes.length - 1]
    const actualFrom = nodes.length - 1 - draggedIndex
    const actualTo = nodes.length - 1 - targetIndex

    onReorder(actualFrom, actualTo)
    setDraggedIndex(null)
    setDropIndicator(null)
    dragCounter.current = 0
  }

  function handleDragEnd() {
    setDraggedIndex(null)
    setDropIndicator(null)
    dragCounter.current = 0
  }

  return (
    <div className="flex flex-col gap-2 p-4 border-t border-white/10">
      <PanelSectionHeading className="text-gray-400">{ptBR.layerPanel.title}</PanelSectionHeading>
      {displayed.length === 0 ? (
        <p className="text-xs text-gray-500">{ptBR.layerPanel.empty}</p>
      ) : (
        <ul className="flex flex-col gap-1" aria-label={ptBR.layerPanel.title}>
          {displayed.map((node, index) => {
            const isSelected = selectedIds.includes(node.id)
            const isDragging = draggedIndex === index
            const indicator = dropIndicator?.index === index ? dropIndicator.position : null
            const layerLabel = labelForNode(node)

            return (
              <li
                key={node.id}
                draggable
                onDragStart={() => handleDragStart(index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDragEnter={handleDragEnter}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, index)}
                onDragEnd={handleDragEnd}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded border transition-colors select-none
                  ${isSelected
                    ? 'border-accent bg-accent/20 text-white'
                    : 'border-white/10 bg-[#1a1a1a] text-gray-300 hover:border-white/30'
                  }
                  ${isDragging ? 'opacity-40' : ''}
                  ${indicator === 'top' ? 'border-t-2 border-t-blue-400' : ''}
                  ${indicator === 'bottom' ? 'border-b-2 border-b-blue-400' : ''}
                `}
              >
                <span
                  aria-hidden="true"
                  className="text-gray-500 hover:text-gray-300 cursor-grab active:cursor-grabbing flex-shrink-0"
                >
                  <Icon path={mdiDragVertical} size={0.6} />
                </span>
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => onSelect(node.id, { toggle: true })}
                  aria-label={ptBR.layerPanel.toggleSelection(layerLabel)}
                  className="w-4 h-4 rounded border-white/30 bg-[#1a1a1a] accent-blue-600 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                />
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={(e) => onSelect(node.id, { toggle: e.shiftKey || e.ctrlKey || e.metaKey })}
                  className="flex flex-1 min-w-0 items-center gap-2 text-left rounded px-1 py-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <Icon path={iconForNode(node)} size={0.6} />
                  <span className="text-xs flex-1 truncate">{layerLabel}</span>
                </button>
                <button
                  type="button"
                  aria-label={`${ptBR.layerPanel.moveUp}: ${layerLabel}`}
                  title={ptBR.layerPanel.moveUp}
                  onClick={() => onMoveForward(node.id)}
                  className="w-5 h-5 flex items-center justify-center rounded hover:bg-white/10 text-gray-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 shrink-0"
                >
                  <Icon path={mdiChevronUp} size={0.6} />
                </button>
                <button
                  type="button"
                  aria-label={`${ptBR.layerPanel.moveDown}: ${layerLabel}`}
                  title={ptBR.layerPanel.moveDown}
                  onClick={() => onMoveBackward(node.id)}
                  className="w-5 h-5 flex items-center justify-center rounded hover:bg-white/10 text-gray-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 shrink-0"
                >
                  <Icon path={mdiChevronDown} size={0.6} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
