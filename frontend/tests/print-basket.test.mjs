import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  validateBasketCompatibility,
  createBasketItem,
  prepareBasketItem,
  getBasketSummary,
  reorderBasketItems,
  removeBasketItem,
  clearCompletedBasketItems,
  resetBasketItemsForReprint,
  updateBasketItemQuantity,
  updateBasketItemDensity,
  executeBasketPrint,
} from '../src/lib/print-basket.ts'

test('compatibilidade: cesta vazia aceita qualquer perfil e orientação', () => {
  const result = validateBasketCompatibility([], {
    labelProfile: 'simple-50x30',
    displayOrientation: 'top',
  })
  assert.equal(result.compatible, true)
  assert.equal(result.error, undefined)
})

test('compatibilidade: aceita múltiplos modelos no mesmo perfil e orientação', () => {
  const item1 = {
    id: '1',
    templateId: 't1',
    templateName: 'Modelo A',
    labelProfile: 'simple-50x30',
    displayOrientation: 'top',
    density: 3,
    quantity: 1,
    variableValues: {},
    bitmap: new Uint8Array([0, 255]),
    bitmapWidth: 2,
    bitmapHeight: 1,
    preflightWarnings: [],
    status: 'pending',
  }

  const result = validateBasketCompatibility([item1], {
    labelProfile: 'simple-50x30',
    displayOrientation: 'top',
  })
  assert.equal(result.compatible, true)
})

test('compatibilidade: rejeita perfil conflitante com mensagem clara', () => {
  const item1 = {
    id: '1',
    templateId: 't1',
    templateName: 'Modelo A',
    labelProfile: 'simple-50x30',
    displayOrientation: 'top',
    density: 3,
    quantity: 1,
    variableValues: {},
    bitmap: new Uint8Array([0, 255]),
    bitmapWidth: 2,
    bitmapHeight: 1,
    preflightWarnings: [],
    status: 'pending',
  }

  const result = validateBasketCompatibility([item1], {
    labelProfile: 'cable-40x30',
    displayOrientation: 'top',
  })
  assert.equal(result.compatible, false)
  assert.match(result.error, /Material incompatível: a cesta contém modelos para perfil "simple-50x30"/)
})

test('compatibilidade: rejeita orientação conflitante', () => {
  const item1 = {
    id: '1',
    templateId: 't1',
    templateName: 'Modelo A',
    labelProfile: 'simple-50x30',
    displayOrientation: 'top',
    density: 3,
    quantity: 1,
    variableValues: {},
    bitmap: new Uint8Array([0, 255]),
    bitmapWidth: 2,
    bitmapHeight: 1,
    preflightWarnings: [],
    status: 'pending',
  }

  const result = validateBasketCompatibility([item1], {
    labelProfile: 'simple-50x30',
    displayOrientation: 'left',
  })
  assert.equal(result.compatible, false)
  assert.match(result.error, /Orientação incompatível/)
})

test('snapshot independente: clonagem profunda impede mutação externa de bitmap ou variáveis', () => {
  const rawBitmap = new Uint8Array([255, 0, 255])
  const rawVars = { item: 'Chave 10' }
  const template = {
    id: 't-123',
    name: 'Etiqueta Ferramenta',
    label_profile: 'simple-50x30',
    display_orientation: 'top',
    density: 3,
    canvas_json: '{"version":"5.3.0"}',
  }

  const basketItem = createBasketItem({
    template,
    bitmap: rawBitmap,
    width: 3,
    height: 1,
    variableValues: rawVars,
    quantity: 5,
    density: 4,
  })

  // Mutate raw inputs
  rawBitmap[0] = 0
  rawVars.item = 'Mutado'
  template.name = 'Nome Alterado'

  // Snapshot remains unmodified
  assert.equal(basketItem.bitmap[0], 255)
  assert.equal(basketItem.variableValues.item, 'Chave 10')
  assert.equal(basketItem.templateName, 'Etiqueta Ferramenta')
  assert.equal(basketItem.quantity, 5)
  assert.equal(basketItem.density, 4)
  assert.equal(basketItem.status, 'pending')
})

test('sumário calcula total de itens, rótulos e avisos', () => {
  const item1 = createBasketItem({
    template: {
      id: '1',
      name: 'A',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 10,
    preflightWarnings: ['Texto pequeno'],
  })

  const item2 = createBasketItem({
    template: {
      id: '2',
      name: 'B',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 15,
  })

  const summary = getBasketSummary([item1, item2])
  assert.equal(summary.itemCount, 2)
  assert.equal(summary.totalLabels, 25)
  assert.equal(summary.remainingItemCount, 2)
  assert.equal(summary.remainingLabels, 25)
  assert.equal(summary.completedItemCount, 0)
  assert.equal(summary.completedLabels, 0)
  assert.equal(summary.failedItemCount, 0)
  assert.equal(summary.profileId, 'simple-50x30')
  assert.equal(summary.hasWarnings, true)
  assert.equal(summary.allReady, true)
})

test('sumário sensível ao status separa itens e etiquetas restantes, concluídos e com falha', () => {
  const emptySummary = getBasketSummary([])
  assert.equal(emptySummary.itemCount, 0)
  assert.equal(emptySummary.totalLabels, 0)
  assert.equal(emptySummary.remainingItemCount, 0)
  assert.equal(emptySummary.remainingLabels, 0)
  assert.equal(emptySummary.completedItemCount, 0)
  assert.equal(emptySummary.completedLabels, 0)
  assert.equal(emptySummary.failedItemCount, 0)

  const completedItem = {
    ...createBasketItem({
      template: {
        id: '1',
        name: 'A',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 4,
    }),
    status: 'completed',
  }

  const failedItem = {
    ...createBasketItem({
      template: {
        id: '2',
        name: 'B',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 3,
    }),
    status: 'failed',
    errorMessage: 'Sem papel',
  }

  const pendingItem = createBasketItem({
    template: {
      id: '3',
      name: 'C',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 5,
  })

  const partialSummary = getBasketSummary([completedItem, failedItem, pendingItem])
  assert.equal(partialSummary.itemCount, 3)
  assert.equal(partialSummary.totalLabels, 12)
  assert.equal(partialSummary.completedItemCount, 1)
  assert.equal(partialSummary.completedLabels, 4)
  assert.equal(partialSummary.remainingItemCount, 2)
  assert.equal(partialSummary.remainingLabels, 8)
  assert.equal(partialSummary.failedItemCount, 1)

  const allCompletedSummary = getBasketSummary([completedItem, { ...failedItem, status: 'completed', errorMessage: undefined }])
  assert.equal(allCompletedSummary.itemCount, 2)
  assert.equal(allCompletedSummary.totalLabels, 7)
  assert.equal(allCompletedSummary.completedItemCount, 2)
  assert.equal(allCompletedSummary.completedLabels, 7)
  assert.equal(allCompletedSummary.remainingItemCount, 0)
  assert.equal(allCompletedSummary.remainingLabels, 0)
  assert.equal(allCompletedSummary.failedItemCount, 0)
})

test('clearCompletedBasketItems remove apenas itens concluídos preservando pendentes e com falha', () => {
  const completedItem = {
    ...createBasketItem({
      template: {
        id: '1',
        name: 'Impresso',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 2,
    }),
    status: 'completed',
  }
  const failedItem = {
    ...createBasketItem({
      template: {
        id: '2',
        name: 'Falhou',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 3,
    }),
    status: 'failed',
    errorMessage: 'Erro BLE',
  }
  const pendingItem = createBasketItem({
    template: {
      id: '3',
      name: 'Pendente',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 4,
  })

  const original = [completedItem, failedItem, pendingItem]
  const filtered = clearCompletedBasketItems(original)

  assert.equal(original.length, 3)
  assert.deepEqual(
    filtered.map((item) => item.id),
    [failedItem.id, pendingItem.id]
  )
  assert.equal(filtered[0].status, 'failed')
  assert.equal(filtered[1].status, 'pending')
})

test('resetBasketItemsForReprint reseta itens concluídos selecionados ou todos para pending limpando errorMessage', () => {
  const completed1 = {
    ...createBasketItem({
      template: {
        id: '1',
        name: 'A',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 2,
    }),
    status: 'completed',
    errorMessage: 'Erro antigo',
  }
  const completed2 = {
    ...createBasketItem({
      template: {
        id: '2',
        name: 'B',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 5,
    }),
    status: 'completed',
  }
  const failedItem = {
    ...createBasketItem({
      template: {
        id: '3',
        name: 'C',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 1,
    }),
    status: 'failed',
    errorMessage: 'Tampa aberta',
  }

  // Per-row reset targets only completed1
  const singleReset = resetBasketItemsForReprint([completed1, completed2, failedItem], [completed1.id])
  assert.equal(singleReset[0].status, 'pending')
  assert.equal(singleReset[0].errorMessage, undefined)
  assert.equal(singleReset[1].status, 'completed')
  assert.equal(singleReset[2].status, 'failed')
  assert.equal(singleReset[2].errorMessage, 'Tampa aberta')

  // Empty selection resets nothing
  const emptyReset = resetBasketItemsForReprint([completed1, completed2], [])
  assert.equal(emptyReset[0].status, 'completed')
  assert.equal(emptyReset[1].status, 'completed')

  // Full reset targets all completed items and leaves failed untouched
  const allReset = resetBasketItemsForReprint([completed1, completed2, failedItem])
  assert.equal(allReset[0].status, 'pending')
  assert.equal(allReset[0].errorMessage, undefined)
  assert.equal(allReset[1].status, 'pending')
  assert.equal(allReset[2].status, 'failed')
  assert.equal(allReset[2].errorMessage, 'Tampa aberta')
})

test('reordenar, remover e atualizar quantidade e densidade', () => {
  const item1 = createBasketItem({
    template: {
      id: '1',
      name: 'A',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
  })
  const item2 = createBasketItem({
    template: {
      id: '2',
      name: 'B',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
  })

  let list = [item1, item2]
  list = reorderBasketItems(list, 0, 1)
  assert.equal(list[0].id, item2.id)
  assert.equal(list[1].id, item1.id)

  list = updateBasketItemQuantity(list, item2.id, 20)
  assert.equal(list[0].quantity, 20)

  list = updateBasketItemDensity(list, item2.id, 5)
  assert.equal(list[0].density, 5)

  list = removeBasketItem(list, item2.id)
  assert.equal(list.length, 1)
  assert.equal(list[0].id, item1.id)
})

test('execução sequencial E13: falha no 2º item interrompe envio sem afetar 1º ou executar 3º', async () => {
  const item1 = createBasketItem({
    template: {
      id: '1',
      name: 'Modelo 1',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
  })
  const item2 = createBasketItem({
    template: {
      id: '2',
      name: 'Modelo 2',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
  })
  const item3 = createBasketItem({
    template: {
      id: '3',
      name: 'Modelo 3',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
  })

  const executedItems = []

  const mockSend = async (item) => {
    executedItems.push(item.id)
    if (item.id === item2.id) {
      throw new Error('Falha de comunicação Bluetooth no meio do lote')
    }
  }

  const result = await executeBasketPrint({
    items: [item1, item2, item3],
    sendLabelFn: mockSend,
  })

  // Exatamente 2 tentativas de envio: o item 1 e o item 2
  assert.deepEqual(executedItems, [item1.id, item2.id])
  assert.equal(result.completedCount, 1)
  assert.equal(result.sentItemCount, 1)
  assert.equal(result.sentLabels, 1)
  assert.equal(result.stopped, true)
  assert.equal(result.failedItem?.id, item2.id)

  // Status finais nos itens
  assert.equal(result.finalItems[0].status, 'completed')
  assert.equal(result.finalItems[1].status, 'failed')
  assert.equal(result.finalItems[1].errorMessage, 'Falha de comunicação Bluetooth no meio do lote')
  assert.equal(result.finalItems[2].status, 'pending') // 3º item NUNCA executado
})

test('retomada após falha parcial envia apenas itens falhos e pendentes e reporta contagens da execução atual', async () => {
  const item1 = createBasketItem({
    template: {
      id: '1',
      name: 'Modelo 1',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 4,
  })
  const item2 = createBasketItem({
    template: {
      id: '2',
      name: 'Modelo 2',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 3,
  })
  const item3 = createBasketItem({
    template: {
      id: '3',
      name: 'Modelo 3',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 2,
  })

  // 1ª execução: item 1 conclui, item 2 falha, item 3 permanece pendente
  const firstRun = await executeBasketPrint({
    items: [item1, item2, item3],
    sendLabelFn: async (item) => {
      if (item.id === item2.id) {
        throw new Error('Tampa aberta')
      }
    },
  })

  assert.equal(firstRun.stopped, true)
  assert.equal(firstRun.sentItemCount, 1)
  assert.equal(firstRun.sentLabels, 4)

  const midSummary = getBasketSummary(firstRun.finalItems)
  assert.equal(midSummary.completedItemCount, 1)
  assert.equal(midSummary.completedLabels, 4)
  assert.equal(midSummary.remainingItemCount, 2)
  assert.equal(midSummary.remainingLabels, 5)
  assert.equal(midSummary.failedItemCount, 1)

  // 2ª execução (retomada): pula item 1, reenvia item 2 e envia item 3
  const resumedIds = []
  const secondRun = await executeBasketPrint({
    items: firstRun.finalItems,
    sendLabelFn: async (item) => {
      resumedIds.push(item.id)
    },
  })

  assert.deepEqual(resumedIds, [item2.id, item3.id])
  assert.equal(secondRun.stopped, false)
  assert.equal(secondRun.completedCount, 3)
  assert.equal(secondRun.sentItemCount, 2)
  assert.equal(secondRun.sentLabels, 5)
  assert.equal(
    secondRun.finalItems.every((item) => item.status === 'completed'),
    true
  )
  assert.equal(secondRun.finalItems[1].errorMessage, undefined)
})

test('executeBasketPrint retorna imediatamente sem chamar sendLabelFn ou onProgress quando zero itens restam', async () => {
  const completed1 = {
    ...createBasketItem({
      template: {
        id: '1',
        name: 'Modelo 1',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 3,
    }),
    status: 'completed',
  }
  const completed2 = {
    ...createBasketItem({
      template: {
        id: '2',
        name: 'Modelo 2',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 2,
    }),
    status: 'completed',
  }

  let sendCalls = 0
  let progressCalls = 0

  const result = await executeBasketPrint({
    items: [completed1, completed2],
    sendLabelFn: async () => {
      sendCalls++
    },
    onProgress: () => {
      progressCalls++
    },
  })

  assert.equal(sendCalls, 0)
  assert.equal(progressCalls, 0)
  assert.equal(result.completedCount, 2)
  assert.equal(result.sentItemCount, 0)
  assert.equal(result.sentLabels, 0)
  assert.equal(result.stopped, false)
  assert.equal(result.failedItem, undefined)
  assert.equal(result.finalItems.length, 2)
})

test('createBasketItem congela offsets calibrados e padroniza ausentes/inválidos para 0', () => {
  const template = {
    id: 't-offsets',
    name: 'Com Offsets',
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    density: 3,
  }

  const withOffsets = createBasketItem({
    template,
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: {},
    offsetTransverseDots: 8,
    offsetFeedDots: -12,
  })
  assert.equal(withOffsets.offsetTransverseDots, 8)
  assert.equal(withOffsets.offsetFeedDots, -12)

  const defaultOffsets = createBasketItem({
    template,
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: {},
  })
  assert.equal(defaultOffsets.offsetTransverseDots, 0)
  assert.equal(defaultOffsets.offsetFeedDots, 0)

  const sanitizedOffsets = createBasketItem({
    template,
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: {},
    offsetTransverseDots: 3.6,
    offsetFeedDots: Number.NaN,
  })
  assert.equal(sanitizedOffsets.offsetTransverseDots, 4)
  assert.equal(sanitizedOffsets.offsetFeedDots, 0)
})

test('createBasketItem e validateBasketCompatibility preservam tipo de mídia B1 e impedem misturar rolos incompatíveis', () => {
  const template = {
    id: 't-media',
    name: 'Etiqueta Mídia',
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    density: 3,
  }

  // Sem labelType (legado) -> padrão 1 (WithGaps)
  const legacyItem = createBasketItem({
    template,
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: {},
  })
  assert.equal(legacyItem.labelType, 1)

  // Tipos válidos B1 (1, 2, 5)
  const blackMarkItem = createBasketItem({
    template,
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: {},
    labelType: 2,
  })
  assert.equal(blackMarkItem.labelType, 2)

  const transparentItem = createBasketItem({
    template,
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: {},
    labelType: 5,
  })
  assert.equal(transparentItem.labelType, 5)

  // Tipo inválido -> normalizado para 1
  const invalidNormalized = createBasketItem({
    template,
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: {},
    labelType: 3,
  })
  assert.equal(invalidNormalized.labelType, 1)

  // Compatibilidade: mesmo tipo de mídia aceito
  assert.equal(
    validateBasketCompatibility([blackMarkItem], {
      labelProfile: 'simple-50x30',
      displayOrientation: 'landscape',
      labelType: 2,
    }).compatible,
    true
  )

  // Compatibilidade: item legado (sem labelType) é compatível com labelType 1 ou omitido
  const legacyRawItem = { ...legacyItem }
  delete legacyRawItem.labelType
  assert.equal(
    validateBasketCompatibility([legacyRawItem], {
      labelProfile: 'simple-50x30',
      displayOrientation: 'landscape',
      labelType: 1,
    }).compatible,
    true
  )

  // Compatibilidade: rejeita misturar Gap (1) com Marca Preta (2) ou Transparente (5)
  const gapVsBlack = validateBasketCompatibility([legacyRawItem], {
    labelProfile: 'simple-50x30',
    displayOrientation: 'landscape',
    labelType: 2,
  })
  assert.equal(gapVsBlack.compatible, false)
  assert.match(gapVsBlack.error, /Tipo de mídia incompatível/)

  const blackVsTransparent = validateBasketCompatibility([blackMarkItem], {
    labelProfile: 'simple-50x30',
    displayOrientation: 'landscape',
    labelType: 5,
  })
  assert.equal(blackVsTransparent.compatible, false)
  assert.match(blackVsTransparent.error, /Tipo de mídia incompatível/)
})

test('cesta de impressão registra labelType=2 em perfil inline custom e bloqueia mistura com Gap do mesmo tamanho', () => {
  const inlineBlackMarkTemplate = {
    id: 'tpl-inline-bm',
    name: 'Inline Marca Preta 40x20',
    label_profile: 'custom-40x20-top-t2',
    display_orientation: 'landscape',
    density: 3,
  }
  const bmItem = createBasketItem({
    template: inlineBlackMarkTemplate,
    bitmap: new Uint8Array(8),
    width: 4,
    height: 2,
    variableValues: {},
    labelType: 2,
  })
  assert.equal(bmItem.labelProfile, 'custom-40x20-top-t2')
  assert.equal(bmItem.labelType, 2)

  // Mesmo perfil inline + mesmo tipo de mídia (2) é compatível
  assert.equal(
    validateBasketCompatibility([bmItem], {
      labelProfile: 'custom-40x20-top-t2',
      displayOrientation: 'landscape',
      labelType: 2,
    }).compatible,
    true
  )

  // Mesmo tamanho inline com Gap (1) é rejeitado com erro de tipo de mídia incompatível
  const sameSizeGap = validateBasketCompatibility([bmItem], {
    labelProfile: 'custom-40x20-top',
    displayOrientation: 'landscape',
    labelType: 1,
  })
  assert.equal(sameSizeGap.compatible, false)
  assert.match(sameSizeGap.error, /Tipo de mídia incompatível/)

  // Tamanho inline diferente continua reportando perfil/material incompatível
  const differentSize = validateBasketCompatibility([bmItem], {
    labelProfile: 'custom-50x30-top-t2',
    displayOrientation: 'landscape',
    labelType: 2,
  })
  assert.equal(differentSize.compatible, false)
  assert.match(differentSize.error, /Material incompatível/)
})

test('executeBasketPrint encaminha signal e progresso por cópia via onItemProgress', async () => {
  const item1 = createBasketItem({
    template: {
      id: '1',
      name: 'Modelo Alpha',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 2,
  })
  const item2 = createBasketItem({
    template: {
      id: '2',
      name: 'Modelo Beta',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 1,
  })

  const controller = new AbortController()
  const receivedSignals = []
  const progressEvents = []

  const result = await executeBasketPrint({
    items: [item1, item2],
    signal: controller.signal,
    onItemProgress: (event) => {
      progressEvents.push({
        itemId: event.item.id,
        itemNumber: event.itemNumber,
        totalItems: event.totalItems,
        phase: event.progress.phase,
        percent: event.progress.percent,
        page: event.progress.page,
        totalPages: event.progress.totalPages,
      })
    },
    sendLabelFn: async (item, control) => {
      receivedSignals.push(control?.signal)
      control?.onProgress?.({ phase: 'printing', percent: 50, page: 1, totalPages: item.quantity })
      control?.onProgress?.({
        phase: 'printing',
        percent: 100,
        page: item.quantity,
        totalPages: item.quantity,
      })
    },
  })

  assert.equal(result.cancelled, false)
  assert.equal(result.stopped, false)
  assert.equal(result.completedCount, 2)
  assert.equal(result.sentItemCount, 2)
  assert.equal(result.sentLabels, 3)
  assert.deepEqual(receivedSignals, [controller.signal, controller.signal])
  assert.deepEqual(progressEvents, [
    {
      itemId: item1.id,
      itemNumber: 1,
      totalItems: 2,
      phase: 'sending',
      percent: 0,
      page: 1,
      totalPages: 2,
    },
    {
      itemId: item1.id,
      itemNumber: 1,
      totalItems: 2,
      phase: 'printing',
      percent: 50,
      page: 1,
      totalPages: 2,
    },
    {
      itemId: item1.id,
      itemNumber: 1,
      totalItems: 2,
      phase: 'printing',
      percent: 100,
      page: 2,
      totalPages: 2,
    },
    {
      itemId: item2.id,
      itemNumber: 2,
      totalItems: 2,
      phase: 'sending',
      percent: 0,
      page: 1,
      totalPages: 1,
    },
    {
      itemId: item2.id,
      itemNumber: 2,
      totalItems: 2,
      phase: 'printing',
      percent: 50,
      page: 1,
      totalPages: 1,
    },
    {
      itemId: item2.id,
      itemNumber: 2,
      totalItems: 2,
      phase: 'printing',
      percent: 100,
      page: 1,
      totalPages: 1,
    },
  ])
})

test('executeBasketPrint com signal já abortado antes de iniciar retorna cancelled sem enviar itens', async () => {
  const completedItem = {
    ...createBasketItem({
      template: {
        id: '1',
        name: 'Já Impresso',
        label_profile: 'simple-50x30',
        display_orientation: 'top',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
      quantity: 2,
    }),
    status: 'completed',
  }
  const pendingItem = createBasketItem({
    template: {
      id: '2',
      name: 'Pendente',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 3,
  })

  const controller = new AbortController()
  controller.abort()

  let sendCalls = 0
  let itemProgressCalls = 0

  const result = await executeBasketPrint({
    items: [completedItem, pendingItem],
    signal: controller.signal,
    onItemProgress: () => {
      itemProgressCalls++
    },
    sendLabelFn: async () => {
      sendCalls++
    },
  })

  assert.equal(sendCalls, 0)
  assert.equal(itemProgressCalls, 0)
  assert.equal(result.cancelled, true)
  assert.equal(result.stopped, true)
  assert.equal(result.failedItem, undefined)
  assert.equal(result.completedCount, 1)
  assert.equal(result.sentItemCount, 0)
  assert.equal(result.sentLabels, 0)
  assert.equal(result.finalItems[0].status, 'completed')
  assert.equal(result.finalItems[1].status, 'pending')
})

test('cancelamento no meio de um item restaura o item interrompido para pending e permite retomada limpa', async () => {
  const item1 = createBasketItem({
    template: {
      id: '1',
      name: 'Modelo 1',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 2,
  })
  const item2 = createBasketItem({
    template: {
      id: '2',
      name: 'Modelo 2',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 4,
  })
  const item3 = createBasketItem({
    template: {
      id: '3',
      name: 'Modelo 3',
      label_profile: 'simple-50x30',
      display_orientation: 'top',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 1,
  })

  const controller = new AbortController()
  const executedFirstRun = []
  const progressSnapshots = []

  const firstRun = await executeBasketPrint({
    items: [item1, item2, item3],
    signal: controller.signal,
    onProgress: (updated) => {
      progressSnapshots.push(updated.map((it) => it.status))
    },
    sendLabelFn: async (item, control) => {
      executedFirstRun.push(item.id)
      if (item.id === item2.id) {
        controller.abort()
        assert.equal(control?.signal?.aborted, true)
        const cancelError = new Error('Print cancelled')
        cancelError.name = 'PrinterClientError'
        cancelError.code = 'PRINT_CANCELLED'
        throw cancelError
      }
    },
  })

  assert.deepEqual(executedFirstRun, [item1.id, item2.id])
  assert.equal(firstRun.cancelled, true)
  assert.equal(firstRun.stopped, true)
  assert.equal(firstRun.failedItem, undefined)
  assert.equal(firstRun.completedCount, 1)
  assert.equal(firstRun.sentItemCount, 1)
  assert.equal(firstRun.sentLabels, 2)
  assert.equal(firstRun.finalItems[0].status, 'completed')
  assert.equal(firstRun.finalItems[1].status, 'pending')
  assert.equal(firstRun.finalItems[1].errorMessage, undefined)
  assert.equal(firstRun.finalItems[2].status, 'pending')
  assert.deepEqual(progressSnapshots.at(-1), ['completed', 'pending', 'pending'])

  // Retomada após cancelamento: pula item 1 já impresso e imprime itens 2 e 3
  const resumedIds = []
  const resumedProgress = []
  const secondRun = await executeBasketPrint({
    items: firstRun.finalItems,
    onItemProgress: (event) => {
      resumedProgress.push({
        itemId: event.item.id,
        itemNumber: event.itemNumber,
        totalItems: event.totalItems,
      })
    },
    sendLabelFn: async (item) => {
      resumedIds.push(item.id)
    },
  })

  assert.deepEqual(resumedIds, [item2.id, item3.id])
  assert.equal(secondRun.cancelled, false)
  assert.equal(secondRun.stopped, false)
  assert.equal(secondRun.failedItem, undefined)
  assert.equal(secondRun.completedCount, 3)
  assert.equal(secondRun.sentItemCount, 2)
  assert.equal(secondRun.sentLabels, 5)
  assert.equal(
    secondRun.finalItems.every((item) => item.status === 'completed'),
    true
  )
  assert.deepEqual(resumedProgress, [
    { itemId: item2.id, itemNumber: 1, totalItems: 2 },
    { itemId: item3.id, itemNumber: 2, totalItems: 2 },
  ])
})

test('PrintBasketModal expõe diálogo acessível no card interno, fechamento no backdrop, progressbar e botão Cancelar ativo', async () => {
  const modalSrc = await readFile(new URL('../src/components/printer/PrintBasketModal.tsx', import.meta.url), 'utf8')
  const sharedSrc = await readFile(new URL('../src/components/printer/PrintModalShared.tsx', import.meta.url), 'utf8')

  // Outer backdrop handles click-to-close only when idle; inner card holds dialog ARIA attributes & dialogRef
  assert.match(
    modalSrc,
    /<div\s+className="fixed inset-0[^"]*"\s+onClick=\{\(e\) => \{\s*if \(e\.target === e\.currentTarget && !isExecuting\) onClose\(\)\s*\}\}\s*>\s*<div\s+ref=\{dialogRef\}\s+tabIndex=\{-1\}\s+role="dialog"\s+aria-modal="true"\s+aria-labelledby="basket-modal-title"/
  )

  // AbortController managed per run and aborted on cancel & unmount
  assert.match(modalSrc, /new AbortController\(\)/)
  assert.match(modalSrc, /abortControllerRef\.current\?\.abort\(\)/)
  assert.match(modalSrc, /signal:\s*controller\.signal/)
  assert.match(modalSrc, /onItemProgress:\s*\(progress\) => setActiveItemProgress\(progress\)/)

  // Live status block and accessible progressbar via shared PrintExecutionStatusBanners
  assert.match(modalSrc, /<PrintExecutionStatusBanners[\s\S]*?isActive=\{isExecuting\}[\s\S]*?activePercent=\{activePercent\}/)
  assert.match(sharedSrc, /role="status"[\s\S]*?aria-live="polite"/)
  assert.match(
    sharedSrc,
    /role="progressbar"[\s\S]*?aria-valuemin=\{0\}[\s\S]*?aria-valuemax=\{100\}[\s\S]*?aria-valuenow=\{activePercent\}/
  )

  // Active red Cancel button while executing, disabled while cancelling
  assert.match(modalSrc, /onClick=\{handleCancelPrint\}[\s\S]*?disabled=\{cancelling\}[\s\S]*?bg-red-900\/60/)
})

test('prepareBasketItem renderiza bitmap fresco e propaga dimensões reais para preflight e createBasketItem', async () => {
  const template = {
    id: 't-barcode',
    name: 'Etiqueta EAN13',
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    density: 4,
    canvas_json: '{"nodes":[{"type":"barcode","content":"{{ean}}","format":"EAN13"}]}',
  }
  const sourceVars = { ean: '7891234567895' }
  const freshBitmap = new Uint8Array([0, 255, 255, 0, 255, 0])
  let receivedVars = null
  let preflightInput = null

  const item = await prepareBasketItem({
    template,
    variableValues: sourceVars,
    renderBitmap: async (vars) => {
      receivedVars = { ...vars }
      // External mutation during async render must not corrupt the snapshot
      sourceVars.ean = '0000000000000'
      return { bitmap: freshBitmap, w: 3, h: 2 }
    },
    getPreflightWarnings: (rendered) => {
      preflightInput = {
        length: rendered.bitmap.length,
        w: rendered.w,
        h: rendered.h,
        firstByte: rendered.bitmap[0],
      }
      return ['Aviso de teste']
    },
    labelType: 2,
    offsetTransverseDots: 6,
    offsetFeedDots: -4,
  })

  // Mutate returned buffer after render to verify snapshot isolation
  freshBitmap[0] = 123

  assert.deepEqual(receivedVars, { ean: '7891234567895' })
  assert.deepEqual(preflightInput, { length: 6, w: 3, h: 2, firstByte: 0 })
  assert.equal(item.templateId, 't-barcode')
  assert.equal(item.bitmapWidth, 3)
  assert.equal(item.bitmapHeight, 2)
  assert.equal(item.bitmap.length, 6)
  assert.equal(item.bitmap[0], 0)
  assert.equal(item.variableValues.ean, '7891234567895')
  assert.deepEqual(item.preflightWarnings, ['Aviso de teste'])
  assert.equal(item.labelType, 2)
  assert.equal(item.offsetTransverseDots, 6)
  assert.equal(item.offsetFeedDots, -4)
})

test('prepareBasketItem rejeita código de barras inválido ou variável não preenchida sem criar item nem rodar preflight', async () => {
  const template = {
    id: 't-barcode-invalid',
    name: 'Etiqueta Inválida',
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    density: 3,
  }

  let preflightCalled = false
  await assert.rejects(
    () =>
      prepareBasketItem({
        template,
        variableValues: { ean: '123' },
        renderBitmap: async () => {
          throw new Error('EAN-13 exige 12 ou 13 dígitos numéricos.')
        },
        getPreflightWarnings: () => {
          preflightCalled = true
          return []
        },
      }),
    /EAN-13 exige 12 ou 13 dígitos numéricos/
  )
  assert.equal(preflightCalled, false)

  await assert.rejects(
    () =>
      prepareBasketItem({
        template,
        variableValues: {},
        renderBitmap: async () => {
          throw new Error('Código de barras contém variável não preenchida: {{ean}}')
        },
        getPreflightWarnings: () => {
          preflightCalled = true
          return []
        },
      }),
    /variável não preenchida/
  )
  assert.equal(preflightCalled, false)
})

test('prepareBasketItem rejeita bitmap com dimensões inválidas ou inconsistentes', async () => {
  const template = {
    id: 't-bad-dims',
    name: 'Bitmap Inválido',
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    density: 3,
  }

  await assert.rejects(
    () =>
      prepareBasketItem({
        template,
        variableValues: {},
        renderBitmap: async () => ({ bitmap: new Uint8Array([0, 255]), w: 4, h: 4 }),
      }),
    /Não foi possível renderizar o bitmap da etiqueta para a cesta/
  )
})

test('App.tsx roteia handleAddToBasket por prepareBasketItem e handleRenderRow com bloqueio concorrente', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const handlerMatch = appSrc.match(/const handleAddToBasket = useCallback\(async \(\) => \{([\s\S]*?)\n {2}\}, \[[^\]]+\]\)/)
  assert.ok(handlerMatch, 'Expected async handleAddToBasket callback in App.tsx')
  const body = handlerMatch[1]

  assert.match(body, /if \(addingToBasketRef\.current\) return/)
  assert.match(body, /await prepareBasketItem\(\{/)
  assert.match(body, /renderBitmap:\s*handleRenderRow/)
  assert.match(body, /showToast\(formatUiError\(err\)\)/)
  assert.match(body, /addingToBasketRef\.current = false/)
  assert.match(body, /setAddingToBasket\(false\)/)
})

test('compatibilidade: aceita perfis inline custom equivalentes (custom-40x20-top e custom-40x20-top-t1) quando orientação e tipo de mídia coincidem', () => {
  const baseItem = createBasketItem({
    template: {
      id: 'tpl-inline-1',
      name: 'Inline 40x20 Gap',
      label_profile: 'custom-40x20-top',
      display_orientation: 'landscape',
      density: 3,
    },
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: {},
    labelType: 1,
  })

  const equivalent = validateBasketCompatibility([baseItem], {
    labelProfile: 'custom-40x20-top-t1',
    displayOrientation: 'landscape',
    labelType: 1,
  })
  assert.equal(equivalent.compatible, true)
  assert.equal(equivalent.reason, undefined)
  assert.equal(equivalent.error, undefined)

  // Equivalent geometry still validates displayOrientation
  const wrongOrientation = validateBasketCompatibility([baseItem], {
    labelProfile: 'custom-40x20-top-t1',
    displayOrientation: 'portrait',
    labelType: 1,
  })
  assert.equal(wrongOrientation.compatible, false)
  assert.equal(wrongOrientation.reason, 'orientation')
  assert.equal(wrongOrientation.expected, 'landscape')
  assert.equal(wrongOrientation.actual, 'portrait')
  assert.match(wrongOrientation.error, /Orientação incompatível/)

  // Equivalent geometry still validates normalized labelType
  const wrongMediaType = validateBasketCompatibility([baseItem], {
    labelProfile: 'custom-40x20-top-t1',
    displayOrientation: 'landscape',
    labelType: 2,
  })
  assert.equal(wrongMediaType.compatible, false)
  assert.equal(wrongMediaType.reason, 'media_type')
  assert.equal(wrongMediaType.expected, 1)
  assert.equal(wrongMediaType.actual, 2)
  assert.match(wrongMediaType.error, /Tipo de mídia incompatível/)
})

test('compatibilidade: retorna reason, expected e actual estruturados para material, orientação e tipo de mídia', () => {
  const baseItem = createBasketItem({
    template: {
      id: 'tpl-base',
      name: 'Base 50x30',
      label_profile: 'simple-50x30',
      display_orientation: 'landscape',
      density: 3,
    },
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: {},
    labelType: 2,
  })

  const materialMismatch = validateBasketCompatibility([baseItem], {
    labelProfile: 'cable-40x30',
    displayOrientation: 'landscape',
    labelType: 2,
  })
  assert.equal(materialMismatch.compatible, false)
  assert.equal(materialMismatch.reason, 'material')
  assert.equal(materialMismatch.expected, 'simple-50x30')
  assert.equal(materialMismatch.actual, 'cable-40x30')
  assert.match(materialMismatch.error, /Material incompatível/)

  const orientationMismatch = validateBasketCompatibility([baseItem], {
    labelProfile: 'simple-50x30',
    displayOrientation: 'portrait',
    labelType: 2,
  })
  assert.equal(orientationMismatch.compatible, false)
  assert.equal(orientationMismatch.reason, 'orientation')
  assert.equal(orientationMismatch.expected, 'landscape')
  assert.equal(orientationMismatch.actual, 'portrait')
  assert.match(orientationMismatch.error, /Orientação incompatível/)

  const mediaMismatch = validateBasketCompatibility([baseItem], {
    labelProfile: 'simple-50x30',
    displayOrientation: 'landscape',
    labelType: 5,
  })
  assert.equal(mediaMismatch.compatible, false)
  assert.equal(mediaMismatch.reason, 'media_type')
  assert.equal(mediaMismatch.expected, 2)
  assert.equal(mediaMismatch.actual, 5)
  assert.match(mediaMismatch.error, /Tipo de mídia incompatível/)
})

test('executeBasketPrint emite snapshots imutáveis em onProgress e onItemProgress sem mutação retroativa', async () => {
  const item1 = createBasketItem({
    template: {
      id: '1',
      name: 'Modelo 1',
      label_profile: 'simple-50x30',
      display_orientation: 'landscape',
      density: 3,
    },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
  })
  const item2 = {
    ...createBasketItem({
      template: {
        id: '2',
        name: 'Modelo 2',
        label_profile: 'simple-50x30',
        display_orientation: 'landscape',
        density: 3,
      },
      bitmap: new Uint8Array([0]),
      width: 1,
      height: 1,
      variableValues: {},
    }),
    status: 'failed',
    errorMessage: 'Erro anterior',
  }

  // Record raw arrays and BasketItem references emitted during the run
  const recordedSnapshots = []
  const recordedItemProgressItems = []

  const failureRun = await executeBasketPrint({
    items: [item1, item2],
    onProgress: (updatedItems) => {
      recordedSnapshots.push(updatedItems)
    },
    onItemProgress: (event) => {
      recordedItemProgressItems.push(event.item)
    },
    sendLabelFn: async (item, control) => {
      control?.onProgress?.({ phase: 'printing', percent: 50, page: 1, totalPages: item.quantity })
      if (item.id === item2.id) {
        throw new Error('Sem papel')
      }
    },
  })

  // Snapshots:
  // 0: item1 sending, item2 failed ('Erro anterior')
  // 1: item1 completed, item2 failed ('Erro anterior')
  // 2: item1 completed, item2 sending ('Erro anterior')
  // 3: item1 completed, item2 failed ('Sem papel')
  assert.equal(recordedSnapshots.length, 4)

  assert.equal(recordedSnapshots[0][0].status, 'sending')
  assert.equal(recordedSnapshots[0][0].errorMessage, undefined)
  assert.equal(recordedSnapshots[0][1].status, 'failed')
  assert.equal(recordedSnapshots[0][1].errorMessage, 'Erro anterior')

  assert.equal(recordedSnapshots[1][0].status, 'completed')
  assert.equal(recordedSnapshots[1][0].errorMessage, undefined)
  assert.equal(recordedSnapshots[1][1].status, 'failed')
  assert.equal(recordedSnapshots[1][1].errorMessage, 'Erro anterior')

  assert.equal(recordedSnapshots[2][0].status, 'completed')
  assert.equal(recordedSnapshots[2][1].status, 'sending')
  assert.equal(recordedSnapshots[2][1].errorMessage, 'Erro anterior')

  assert.equal(recordedSnapshots[3][0].status, 'completed')
  assert.equal(recordedSnapshots[3][1].status, 'failed')
  assert.equal(recordedSnapshots[3][1].errorMessage, 'Sem papel')

  // Distinct references across transitions
  assert.notEqual(recordedSnapshots[0], recordedSnapshots[1])
  assert.notEqual(recordedSnapshots[0][0], recordedSnapshots[1][0])
  assert.notEqual(recordedSnapshots[2][1], recordedSnapshots[3][1])

  // onItemProgress received the immutable 'sending' BasketItem references that never mutated later
  assert.equal(recordedItemProgressItems.length, 4)
  assert.equal(recordedItemProgressItems[0], recordedSnapshots[0][0])
  assert.equal(recordedItemProgressItems[1], recordedSnapshots[0][0])
  assert.equal(recordedItemProgressItems[0].status, 'sending')
  assert.equal(recordedItemProgressItems[2], recordedSnapshots[2][1])
  assert.equal(recordedItemProgressItems[3], recordedSnapshots[2][1])
  assert.equal(recordedItemProgressItems[2].status, 'sending')
  assert.equal(recordedItemProgressItems[2].errorMessage, 'Erro anterior')

  // Original input items remain untouched
  assert.equal(item1.status, 'pending')
  assert.equal(item2.status, 'failed')
  assert.equal(item2.errorMessage, 'Erro anterior')

  // Cancellation transition also keeps earlier 'sending' snapshot immutable
  const cancelSnapshots = []
  const cancelController = new AbortController()
  await executeBasketPrint({
    items: failureRun.finalItems,
    signal: cancelController.signal,
    onProgress: (updatedItems) => {
      cancelSnapshots.push(updatedItems)
    },
    sendLabelFn: async () => {
      cancelController.abort()
      const err = new Error('Print cancelled')
      err.code = 'PRINT_CANCELLED'
      throw err
    },
  })

  assert.equal(cancelSnapshots.length, 2)
  assert.equal(cancelSnapshots[0][1].status, 'sending')
  assert.equal(cancelSnapshots[0][1].errorMessage, 'Sem papel')
  assert.equal(cancelSnapshots[1][1].status, 'pending')
  assert.equal(cancelSnapshots[1][1].errorMessage, undefined)
  assert.notEqual(cancelSnapshots[0][1], cancelSnapshots[1][1])
})

test('App.tsx formata toasts de incompatibilidade a partir do reason estruturado sem chamar parseInlineCustomProfileId', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const toastMatch = appSrc.match(/const formatIncompatibilityToast = \([\s\S]*?\n {4}\}/)
  assert.ok(toastMatch, 'Expected formatIncompatibilityToast in App.tsx')
  const toastBody = toastMatch[0]

  assert.doesNotMatch(toastBody, /parseInlineCustomProfileId/)
  assert.match(toastBody, /switch \(compatResult\.reason\)/)
  assert.match(toastBody, /case 'material':[\s\S]*?ptBR\.messages\.incompatibleMaterial/)
  assert.match(toastBody, /case 'orientation':[\s\S]*?ptBR\.messages\.incompatibleOrientation/)
  assert.match(toastBody, /case 'media_type':[\s\S]*?ptBR\.messages\.incompatibleMediaType/)
})
