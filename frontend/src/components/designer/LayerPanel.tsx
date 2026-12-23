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
  mdiChevronDoubleUp,
  mdiChevronDoubleDown,
  mdiDragVertical,
} from '@mdi/js'
import { IconButton } from '../ui/IconButton'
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

export function computeLayerDropReorder(
  nodeCount: number,
  draggedDisplayIndex: number,
  targetDisplayIndex: number,
  position: 'top' | 'bottom',
): { fromIndex: number; toIndex: number } | null {
  if (
    nodeCount < 2 ||
    draggedDisplayIndex < 0 ||
    draggedDisplayIndex >= nodeCount ||
    targetDisplayIndex < 0 ||
    targetDisplayIndex >= nodeCount ||
    draggedDisplayIndex === targetDisplayIndex
  ) {
    return null
  }

  const nextDisplayIndex =
    draggedDisplayIndex < targetDisplayIndex
      ? (position === 'top' ? targetDisplayIndex - 1 : targetDisplayIndex)
      : (position === 'top' ? targetDisplayIndex : targetDisplayIndex + 1)

  if (nextDisplayIndex === draggedDisplayIndex || nextDisplayIndex < 0 || nextDisplayIndex >= nodeCount) {
    return null
  }

  return {
    fromIndex: nodeCount - 1 - draggedDisplayIndex,
    toIndex: nodeCount - 1 - nextDisplayIndex,
  }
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
  onMoveToFront,
  onMoveToBack,
  onMoveForward,
  onMoveBackward,
}: LayerPanelProps) {
  // Display in reverse order (last painted = topmost = first in list)
  const displayed = [...nodes].reverse()

  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [dropIndicator, setDropIndicator] = useState<{ index: number; position: 'top' | 'bottom' } | null>(null)
  const dragCounter = useRef(0)

  function getPointerPosition(e: React.DragEvent): 'top' | 'bottom' {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const midY = rect.top + rect.height / 2
    return e.clientY < midY ? 'top' : 'bottom'
  }

  function handleDragStart(index: number) {
    setDraggedIndex(index)
    dragCounter.current = 0
  }

  function handleDragOver(e: React.DragEvent, index: number) {
    e.preventDefault()
    const position = getPointerPosition(e)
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
    const currentDragged = draggedIndex
    const position: 'top' | 'bottom' =
      dropIndicator?.index === targetIndex ? dropIndicator.position : getPointerPosition(e)

    setDraggedIndex(null)
    setDropIndicator(null)
    dragCounter.current = 0

    if (currentDragged === null) return

    const move = computeLayerDropReorder(nodes.length, currentDragged, targetIndex, position)
    if (!move) return

    onReorder(move.fromIndex, move.toIndex)
  }

  function handleDragEnd() {
    setDraggedIndex(null)
    setDropIndicator(null)
    dragCounter.current = 0
  }

  return (
    <div className="flex flex-col gap-2 p-4 border-t border-white/10">
      <PanelSectionHeading className="text-ink-muted">{ptBR.layerPanel.title}</PanelSectionHeading>
      {displayed.length === 0 ? (
        <p className="text-xs text-ink-muted">{ptBR.layerPanel.empty}</p>
      ) : (
        <ul className="flex flex-col gap-1" aria-label={ptBR.layerPanel.title}>
          {displayed.map((node, index) => {
            const isSelected = selectedIds.includes(node.id)
            const isDragging = draggedIndex === index
            const indicator = dropIndicator?.index === index ? dropIndicator.position : null
            const layerLabel = labelForNode(node)
            const isFirst = index === 0
            const isLast = index === displayed.length - 1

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
                className={`flex items-center gap-1 px-1.5 py-1 rounded border transition-colors select-none
                  ${isSelected
                    ? 'border-focus bg-accent/20 text-white'
                    : 'border-control bg-[#1a1a1a] text-gray-200 hover:border-white/60'
                  }
                  ${isDragging ? 'opacity-40' : ''}
                  ${indicator === 'top' ? 'border-t-2 border-t-blue-400' : ''}
                  ${indicator === 'bottom' ? 'border-b-2 border-b-blue-400' : ''}
                `}
              >
                <span
                  aria-hidden="true"
                  className="text-ink-muted hover:text-gray-200 cursor-grab active:cursor-grabbing flex-shrink-0"
                >
                  <Icon path={mdiDragVertical} size={0.55} />
                </span>
                <label className="inline-flex items-center justify-center min-h-6 min-w-6 shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onSelect(node.id, { toggle: true })}
                    aria-label={ptBR.layerPanel.toggleSelection(layerLabel)}
                    className="w-3.5 h-3.5 rounded border-white/30 bg-[#1a1a1a] accent-blue-600 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  />
                </label>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={(e) => onSelect(node.id, { toggle: e.shiftKey || e.ctrlKey || e.metaKey })}
                  className="flex flex-1 min-w-0 min-h-6 items-center gap-1.5 text-left rounded px-1 py-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <Icon path={iconForNode(node)} size={0.55} className="shrink-0" />
                  <span className="text-xs flex-1 min-w-0 truncate">{layerLabel}</span>
                </button>
                <div className="flex items-center shrink-0">
                  <IconButton
                    aria-label={`${ptBR.layerPanel.moveToFront}: ${layerLabel}`}
                    title={ptBR.layerPanel.moveToFront}
                    disabled={isFirst}
                    onClick={() => onMoveToFront(node.id)}
                    className="min-h-6 min-w-6 rounded hover:bg-white/10 text-gray-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400 shrink-0 focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    <Icon path={mdiChevronDoubleUp} size={0.58} />
                  </IconButton>
                  <IconButton
                    aria-label={`${ptBR.layerPanel.moveUp}: ${layerLabel}`}
                    title={ptBR.layerPanel.moveUp}
                    disabled={isFirst}
                    onClick={() => onMoveForward(node.id)}
                    className="min-h-6 min-w-6 rounded hover:bg-white/10 text-gray-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400 shrink-0 focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    <Icon path={mdiChevronUp} size={0.58} />
                  </IconButton>
                  <IconButton
                    aria-label={`${ptBR.layerPanel.moveDown}: ${layerLabel}`}
                    title={ptBR.layerPanel.moveDown}
                    disabled={isLast}
                    onClick={() => onMoveBackward(node.id)}
                    className="min-h-6 min-w-6 rounded hover:bg-white/10 text-gray-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400 shrink-0 focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    <Icon path={mdiChevronDown} size={0.58} />
                  </IconButton>
                  <IconButton
                    aria-label={`${ptBR.layerPanel.moveToBack}: ${layerLabel}`}
                    title={ptBR.layerPanel.moveToBack}
                    disabled={isLast}
                    onClick={() => onMoveToBack(node.id)}
                    className="min-h-6 min-w-6 rounded hover:bg-white/10 text-gray-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-400 shrink-0 focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    <Icon path={mdiChevronDoubleDown} size={0.58} />
                  </IconButton>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
