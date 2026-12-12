import type { IconEntry } from '../data/icon-list'

export type IconGridSize = 'sm' | 'md' | 'lg'

export interface IconCategoryGroup {
  category: string
  items: IconEntry[]
}

export type VirtualIconRow =
  | {
      type: 'header'
      key: string
      category: string
      count: number
      top: number
      height: number
    }
  | {
      type: 'icons'
      key: string
      category: string
      items: IconEntry[]
      top: number
      height: number
    }

export interface VirtualIconLayout {
  rows: VirtualIconRow[]
  totalHeight: number
  categoryOffsets: Map<string, number>
  columnCount: number
  cellSize: number
}

const GRID_MIN_WIDTH: Record<IconGridSize, number> = {
  sm: 48,
  md: 64,
  lg: 84,
}

export const LIBRARY_GRID_GAP = 8
export const LIBRARY_HORIZONTAL_PADDING = 32
const HEADER_ROW_HEIGHT = 36
const SECTION_BOTTOM_SPACING = 12

export function groupIconsByCategory(icons: IconEntry[]): IconCategoryGroup[] {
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

export function getLibraryColumnCount(containerWidth: number, gridSize: IconGridSize): number {
  const innerWidth = Math.max(0, containerWidth - LIBRARY_HORIZONTAL_PADDING)
  const minCell = GRID_MIN_WIDTH[gridSize]
  return Math.max(1, Math.floor((innerWidth + LIBRARY_GRID_GAP) / (minCell + LIBRARY_GRID_GAP)))
}

export function getLibraryCellSize(
  containerWidth: number,
  columnCount: number,
  gridSize: IconGridSize
): number {
  const innerWidth = Math.max(0, containerWidth - LIBRARY_HORIZONTAL_PADDING)
  const computed = Math.floor((innerWidth - (columnCount - 1) * LIBRARY_GRID_GAP) / columnCount)
  return Math.max(GRID_MIN_WIDTH[gridSize], computed)
}

export function buildVirtualIconLayout(
  groups: IconCategoryGroup[],
  containerWidth: number,
  gridSize: IconGridSize
): VirtualIconLayout {
  const columnCount = getLibraryColumnCount(containerWidth, gridSize)
  const cellSize = getLibraryCellSize(containerWidth, columnCount, gridSize)
  const rows: VirtualIconRow[] = []
  const categoryOffsets = new Map<string, number>()

  let top = 12
  for (const group of groups) {
    categoryOffsets.set(group.category, top)
    rows.push({
      type: 'header',
      key: `header:${group.category}`,
      category: group.category,
      count: group.items.length,
      top,
      height: HEADER_ROW_HEIGHT,
    })
    top += HEADER_ROW_HEIGHT

    for (let i = 0; i < group.items.length; i += columnCount) {
      const items = group.items.slice(i, i + columnCount)
      const rowHeight = cellSize + LIBRARY_GRID_GAP
      rows.push({
        type: 'icons',
        key: `row:${group.category}:${i}`,
        category: group.category,
        items,
        top,
        height: rowHeight,
      })
      top += rowHeight
    }

    top += SECTION_BOTTOM_SPACING
  }

  return {
    rows,
    totalHeight: groups.length === 0 ? 0 : top,
    categoryOffsets,
    columnCount,
    cellSize,
  }
}

export function getVisibleRowRange(
  rows: VirtualIconRow[],
  scrollTop: number,
  viewportHeight: number,
  overscan = 3
): { startIndex: number; endIndex: number } {
  if (rows.length === 0) {
    return { startIndex: 0, endIndex: -1 }
  }

  const clampedScrollTop = Math.max(0, scrollTop)
  const viewBottom = clampedScrollTop + Math.max(1, viewportHeight)

  // Binary search for first row whose bottom edge is at or below clampedScrollTop
  let lo = 0
  let hi = rows.length - 1
  let firstVisible = rows.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const row = rows[mid]
    if (row.top + row.height >= clampedScrollTop) {
      firstVisible = mid
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }

  let lastVisible = firstVisible
  while (lastVisible + 1 < rows.length && rows[lastVisible + 1].top <= viewBottom) {
    lastVisible++
  }

  return {
    startIndex: Math.max(0, firstVisible - overscan),
    endIndex: Math.min(rows.length - 1, lastVisible + overscan),
  }
}
