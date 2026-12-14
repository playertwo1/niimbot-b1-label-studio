import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const source = await readFile(new URL('../src/lib/print-basket.ts', import.meta.url), 'utf8')
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText

const {
  validateBasketCompatibility,
  createBasketItem,
  getBasketSummary,
  reorderBasketItems,
  removeBasketItem,
  updateBasketItemQuantity,
  updateBasketItemDensity,
  executeBasketPrint,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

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
    template: { id: '1', name: 'A', label_profile: 'simple-50x30', display_orientation: 'top', density: 3 },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 10,
    preflightWarnings: ['Texto pequeno'],
  })

  const item2 = createBasketItem({
    template: { id: '2', name: 'B', label_profile: 'simple-50x30', display_orientation: 'top', density: 3 },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
    quantity: 15,
  })

  const summary = getBasketSummary([item1, item2])
  assert.equal(summary.itemCount, 2)
  assert.equal(summary.totalLabels, 25)
  assert.equal(summary.profileId, 'simple-50x30')
  assert.equal(summary.hasWarnings, true)
  assert.equal(summary.allReady, true)
})

test('reordenar, remover e atualizar quantidade e densidade', () => {
  const item1 = createBasketItem({
    template: { id: '1', name: 'A', label_profile: 'simple-50x30', display_orientation: 'top', density: 3 },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
  })
  const item2 = createBasketItem({
    template: { id: '2', name: 'B', label_profile: 'simple-50x30', display_orientation: 'top', density: 3 },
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
    template: { id: '1', name: 'Modelo 1', label_profile: 'simple-50x30', display_orientation: 'top', density: 3 },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
  })
  const item2 = createBasketItem({
    template: { id: '2', name: 'Modelo 2', label_profile: 'simple-50x30', display_orientation: 'top', density: 3 },
    bitmap: new Uint8Array([0]),
    width: 1,
    height: 1,
    variableValues: {},
  })
  const item3 = createBasketItem({
    template: { id: '3', name: 'Modelo 3', label_profile: 'simple-50x30', display_orientation: 'top', density: 3 },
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
  assert.equal(result.stopped, true)
  assert.equal(result.failedItem?.id, item2.id)

  // Status finais nos itens
  assert.equal(result.finalItems[0].status, 'completed')
  assert.equal(result.finalItems[1].status, 'failed')
  assert.equal(result.finalItems[1].errorMessage, 'Falha de comunicação Bluetooth no meio do lote')
  assert.equal(result.finalItems[2].status, 'pending') // 3º item NUNCA executado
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
