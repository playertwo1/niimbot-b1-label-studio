import type { B1LabelType, LabelDisplayOrientation } from './label'

export type BasketItemStatus = 'pending' | 'sending' | 'completed' | 'failed' | 'uncertain'

export interface BasketItem {
  id: string
  templateId: string
  templateName: string
  labelProfile: string
  displayOrientation: LabelDisplayOrientation
  labelType?: B1LabelType
  density: number
  quantity: number
  offsetTransverseDots?: number
  offsetFeedDots?: number
  variableValues: Record<string, string>
  canvasJson?: string
  bitmap: Uint8Array
  bitmapWidth: number
  bitmapHeight: number
  preflightWarnings: string[]
  status: BasketItemStatus
  errorMessage?: string
}

export interface BasketSummary {
  itemCount: number
  totalLabels: number
  remainingItemCount: number
  remainingLabels: number
  completedItemCount: number
  completedLabels: number
  failedItemCount: number
  profileId: string | null
  displayOrientation: LabelDisplayOrientation | null
  hasWarnings: boolean
  allReady: boolean
}
