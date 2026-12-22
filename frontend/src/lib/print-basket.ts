import type { Template } from '../types/project'
import type { B1LabelType, LabelDisplayOrientation } from '../types/label'
import type { BasketItem, BasketSummary } from '../types/print-basket'

function normalizeBasketLabelType(value: unknown): B1LabelType {
  return value === 1 || value === 2 || value === 5 ? value : 1
}

export function validateBasketCompatibility(
  existingItems: BasketItem[],
  newItem: { labelProfile: string; displayOrientation: LabelDisplayOrientation; labelType?: number },
): { compatible: boolean; error?: string } {
  if (existingItems.length === 0) {
    return { compatible: true }
  }

  const base = existingItems[0]
  if (newItem.labelProfile !== base.labelProfile) {
    return {
      compatible: false,
      error: `Material incompatível: a cesta contém modelos para perfil "${base.labelProfile}", mas o modelo selecionado usa "${newItem.labelProfile}". Imprima ou limpe a cesta antes de trocar de material.`,
    }
  }

  if (newItem.displayOrientation !== base.displayOrientation) {
    return {
      compatible: false,
      error: `Orientação incompatível: a cesta contém modelos com orientação "${base.displayOrientation}", mas o modelo selecionado usa "${newItem.displayOrientation}".`,
    }
  }

  const baseLabelType = normalizeBasketLabelType(base.labelType)
  const newLabelType = normalizeBasketLabelType(newItem.labelType)
  if (newLabelType !== baseLabelType) {
    return {
      compatible: false,
      error: `Tipo de mídia incompatível: a cesta contém modelos com tipo de mídia ${baseLabelType}, mas o modelo selecionado usa ${newLabelType}. Imprima ou limpe a cesta antes de trocar o rolo.`,
    }
  }

  return { compatible: true }
}

export function createBasketItem(params: {
  template: Pick<Template, 'id' | 'name' | 'label_profile' | 'display_orientation' | 'density' | 'canvas_json'>
  bitmap: Uint8Array
  width: number
  height: number
  variableValues: Record<string, string>
  labelType?: number
  density?: number
  quantity?: number
  offsetTransverseDots?: number
  offsetFeedDots?: number
  preflightWarnings?: string[]
}): BasketItem {
  const quantity = Math.max(1, Math.min(1000, Math.floor(params.quantity ?? 1)))
  const density = Math.max(1, Math.min(5, Math.floor(params.density ?? params.template.density ?? 3)))
  const labelType = normalizeBasketLabelType(params.labelType)
  const offsetTransverseDots =
    typeof params.offsetTransverseDots === 'number' && Number.isFinite(params.offsetTransverseDots)
      ? Math.round(params.offsetTransverseDots) || 0
      : 0
  const offsetFeedDots =
    typeof params.offsetFeedDots === 'number' && Number.isFinite(params.offsetFeedDots)
      ? Math.round(params.offsetFeedDots) || 0
      : 0

  // Independent copy of bitmap and variable values
  const clonedBitmap = new Uint8Array(params.bitmap)
  const clonedVariables = { ...params.variableValues }

  const id = `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  return {
    id,
    templateId: params.template.id,
    templateName: params.template.name,
    labelProfile: params.template.label_profile,
    displayOrientation: params.template.display_orientation,
    labelType,
    density,
    quantity,
    offsetTransverseDots,
    offsetFeedDots,
    variableValues: clonedVariables,
    canvasJson: params.template.canvas_json ?? undefined,
    bitmap: clonedBitmap,
    bitmapWidth: params.width,
    bitmapHeight: params.height,
    preflightWarnings: [...(params.preflightWarnings ?? [])],
    status: 'pending',
  }
}

export interface RenderedBasketBitmap {
  bitmap: Uint8Array
  w: number
  h: number
}

export async function prepareBasketItem(params: {
  template: Pick<Template, 'id' | 'name' | 'label_profile' | 'display_orientation' | 'density' | 'canvas_json'>
  variableValues: Record<string, string>
  renderBitmap: (variableValues: Record<string, string>) => Promise<RenderedBasketBitmap>
  getPreflightWarnings?: (rendered: RenderedBasketBitmap) => string[]
  labelType?: number
  density?: number
  quantity?: number
  offsetTransverseDots?: number
  offsetFeedDots?: number
}): Promise<BasketItem> {
  const clonedVariables = { ...params.variableValues }
  const rendered = await params.renderBitmap(clonedVariables)
  const bitmap = new Uint8Array(rendered.bitmap)

  if (
    !Number.isInteger(rendered.w) ||
    !Number.isInteger(rendered.h) ||
    rendered.w <= 0 ||
    rendered.h <= 0 ||
    bitmap.length !== rendered.w * rendered.h
  ) {
    throw new Error('Não foi possível renderizar o bitmap da etiqueta para a cesta')
  }

  const normalizedRendered: RenderedBasketBitmap = {
    bitmap,
    w: rendered.w,
    h: rendered.h,
  }
  const preflightWarnings = params.getPreflightWarnings
    ? params.getPreflightWarnings(normalizedRendered)
    : []

  return createBasketItem({
    template: params.template,
    bitmap: normalizedRendered.bitmap,
    width: normalizedRendered.w,
    height: normalizedRendered.h,
    variableValues: clonedVariables,
    labelType: params.labelType,
    density: params.density,
    quantity: params.quantity,
    offsetTransverseDots: params.offsetTransverseDots,
    offsetFeedDots: params.offsetFeedDots,
    preflightWarnings,
  })
}

export function getBasketSummary(items: BasketItem[]): BasketSummary {
  const itemCount = items.length
  let totalLabels = 0
  let remainingItemCount = 0
  let remainingLabels = 0
  let completedItemCount = 0
  let completedLabels = 0
  let failedItemCount = 0

  for (const item of items) {
    totalLabels += item.quantity
    if (item.status === 'completed') {
      completedItemCount++
      completedLabels += item.quantity
    } else {
      remainingItemCount++
      remainingLabels += item.quantity
      if (item.status === 'failed') {
        failedItemCount++
      }
    }
  }

  const profileId = items.length > 0 ? items[0].labelProfile : null
  const displayOrientation = items.length > 0 ? items[0].displayOrientation : null
  const hasWarnings = items.some((item) => item.preflightWarnings.length > 0)
  const allReady = items.length > 0 && items.every((item) => item.bitmap.length > 0)

  return {
    itemCount,
    totalLabels,
    remainingItemCount,
    remainingLabels,
    completedItemCount,
    completedLabels,
    failedItemCount,
    profileId,
    displayOrientation,
    hasWarnings,
    allReady,
  }
}

export function reorderBasketItems(
  items: BasketItem[],
  fromIndex: number,
  toIndex: number,
): BasketItem[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items
  }

  const result = [...items]
  const [removed] = result.splice(fromIndex, 1)
  result.splice(toIndex, 0, removed)
  return result
}

export function removeBasketItem(items: BasketItem[], id: string): BasketItem[] {
  return items.filter((item) => item.id !== id)
}

export function clearCompletedBasketItems(items: BasketItem[]): BasketItem[] {
  return items.filter((item) => item.status !== 'completed')
}

export function resetBasketItemsForReprint(items: BasketItem[], itemIds?: string[]): BasketItem[] {
  const targetIds = itemIds ? new Set(itemIds) : null
  return items.map((item) => {
    if (item.status !== 'completed') {
      return item
    }
    if (targetIds && !targetIds.has(item.id)) {
      return item
    }
    return {
      ...item,
      status: 'pending',
      errorMessage: undefined,
    }
  })
}

export function updateBasketItemQuantity(
  items: BasketItem[],
  id: string,
  quantity: number,
): BasketItem[] {
  const validQty = Math.max(1, Math.min(1000, Math.floor(quantity)))
  return items.map((item) => (item.id === id ? { ...item, quantity: validQty } : item))
}

export function updateBasketItemDensity(
  items: BasketItem[],
  id: string,
  density: number,
): BasketItem[] {
  const validDensity = Math.max(1, Math.min(5, Math.floor(density)))
  return items.map((item) => (item.id === id ? { ...item, density: validDensity } : item))
}

export async function executeBasketPrint(params: {
  items: BasketItem[]
  sendLabelFn: (item: BasketItem) => Promise<void>
  onProgress?: (updatedItems: BasketItem[]) => void
}): Promise<{
  completedCount: number
  sentItemCount: number
  sentLabels: number
  failedItem?: BasketItem
  stopped: boolean
  finalItems: BasketItem[]
}> {
  const current = params.items.map((it) => ({ ...it }))
  const hasPrintableItems = current.some((item) => item.status !== 'completed')

  if (!hasPrintableItems) {
    return {
      completedCount: current.length,
      sentItemCount: 0,
      sentLabels: 0,
      failedItem: undefined,
      stopped: false,
      finalItems: current,
    }
  }

  let completedCount = 0
  let sentItemCount = 0
  let sentLabels = 0
  let failedItem: BasketItem | undefined
  let stopped = false

  for (let i = 0; i < current.length; i++) {
    const item = current[i]

    // Skip items already completed in previous runs
    if (item.status === 'completed') {
      completedCount++
      continue
    }

    item.status = 'sending'
    params.onProgress?.([...current])

    try {
      await params.sendLabelFn(item)
      item.status = 'completed'
      item.errorMessage = undefined
      completedCount++
      sentItemCount++
      sentLabels += item.quantity
      params.onProgress?.([...current])
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      item.status = 'failed'
      item.errorMessage = msg
      failedItem = item
      stopped = true
      params.onProgress?.([...current])
      // Requisito E13: falha interrompe o envio imediatamente; itens seguintes permanecem pendentes
      break
    }
  }

  return {
    completedCount,
    sentItemCount,
    sentLabels,
    failedItem,
    stopped,
    finalItems: current,
  }
}
