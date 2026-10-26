import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

// Transpile and load required modules
async function loadTsModule(relativePath) {
  let source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
  if (relativePath.includes('qr-payload')) {
    source = source.replace(/import QRCode from 'qrcode'/, 'let QRCode = null')
  }
  const compiled = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
}

const { previewSequence, generateSequenceValues, applySequenceToRows } = await loadTsModule('../src/lib/sequence-generator.ts')
const { calculateDateFields, formatCalendarDate } = await loadTsModule('../src/lib/label-dates.ts')
const { buildQrPayload, analyzeQrViability } = await loadTsModule('../src/lib/qr-payload.ts')
const {
  validateBasketCompatibility,
  createBasketItem,
  getBasketSummary,
  executeBasketPrint,
} = await loadTsModule('../src/lib/print-basket.ts')

test('G8.5 integração completa: sequência (E10) + datas (E11) + QR (E12) na cesta (E13)', async () => {
  // 1. Modelo 1: Numeração sequencial (E10)
  const seqOpts = {
    prefix: 'CABO-',
    suffix: '',
    start: 1,
    step: 1,
    count: 10,
    minDigits: 3,
  }
  const seqPreview = previewSequence(seqOpts)
  assert.equal(seqPreview.first, 'CABO-001')
  assert.equal(seqPreview.last, 'CABO-010')
  assert.equal(seqPreview.count, 10)

  const seqValues = generateSequenceValues(seqOpts)
  assert.equal(seqValues.length, 10)
  assert.equal(seqValues[0], 'CABO-001')
  assert.equal(seqValues[9], 'CABO-010')

  const seqRows = applySequenceToRows([], seqValues, 'cabo_id', 'replace')
  assert.equal(seqRows.length, 10)

  const model1 = {
    id: 'm1',
    name: 'Identificação de Cabos',
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    density: 3,
  }
  const item1 = createBasketItem({
    template: model1,
    bitmap: new Uint8Array([0, 255]),
    width: 2,
    height: 1,
    variableValues: seqRows[0],
    quantity: 10,
  })

  // 2. Modelo 2: Datas com ano bissexto (E11)
  const dateResult = calculateDateFields({
    baseDate: { year: 2028, month: 2, day: 28 },
    targetBaseVar: 'fabricacao',
    includeExpiry: true,
    expiryDays: 1,
    targetExpiryVar: 'validade',
    includeReview: true,
    reviewDays: 180,
    targetReviewVar: 'revisao',
  })
  assert.equal(dateResult.baseDateFormatted, '28/02/2028')
  assert.equal(dateResult.expiryDateFormatted, '29/02/2028') // Bissexto!

  const model2 = {
    id: 'm2',
    name: 'Etiqueta de Validade',
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    density: 3,
  }
  const item2 = createBasketItem({
    template: model2,
    bitmap: new Uint8Array([255, 0]),
    width: 2,
    height: 1,
    variableValues: {
      fabricacao: dateResult.baseDateFormatted,
      validade: dateResult.expiryDateFormatted,
    },
    quantity: 5,
  })

  // 3. Modelo 3: QR Code guiado com viabilidade térmica (E12)
  const qrPayload = buildQrPayload({
    mode: 'wifi',
    wifi: {
      ssid: 'Oficina_B1',
      password: 'senha;segura:123',
      authType: 'WPA',
      hidden: false,
    },
    errorCorrection: 'M',
    targetSizeDots: 120,
  })
  // Delimitadores escapados
  assert.match(qrPayload, /WIFI:S:Oficina_B1;T:WPA;P:senha\\;segura\\:123;;/)

  const viability = analyzeQrViability(qrPayload, 120, 'M', 240)
  assert.equal(viability.isViable, true)
  assert.ok(viability.actualDotsPerModule >= 2.5)

  const model3 = {
    id: 'm3',
    name: 'Acesso Wi-Fi',
    label_profile: 'simple-50x30',
    display_orientation: 'landscape',
    density: 4,
  }
  const item3 = createBasketItem({
    template: model3,
    bitmap: new Uint8Array([0, 0]),
    width: 2,
    height: 1,
    variableValues: { qr: qrPayload },
    quantity: 2,
  })

  // 4. Cesta de Produção (E13): Validação de Compatibilidade
  const basket = [item1, item2, item3]
  const summary = getBasketSummary(basket)
  assert.equal(summary.itemCount, 3)
  assert.equal(summary.totalLabels, 17) // 10 + 5 + 2
  assert.equal(summary.profileId, 'simple-50x30')

  // Bloqueio de modelo incompatível
  const incompatibleCheck = validateBasketCompatibility(basket, {
    labelProfile: 'double-30x15',
    displayOrientation: 'landscape',
  })
  assert.equal(incompatibleCheck.compatible, false)
  assert.match(incompatibleCheck.error, /Material incompatível/)

  // 5. Execução Sequencial Protegida (E13)
  const printCalls = []
  const printSender = async (item) => {
    printCalls.push({ id: item.id, qty: item.quantity })
  }

  const execSuccess = await executeBasketPrint({
    items: basket,
    sendLabelFn: printSender,
  })

  assert.equal(execSuccess.completedCount, 3)
  assert.equal(execSuccess.stopped, false)
  assert.equal(printCalls.length, 3)
  assert.equal(execSuccess.finalItems.every((it) => it.status === 'completed'), true)

  // 6. Simulação de falha no meio do lote
  const failedCalls = []
  const failingSender = async (item) => {
    failedCalls.push(item.id)
    if (item.id === item2.id) {
      throw new Error('Tampa da impressora aberta')
    }
  }

  // Resetar status para pending
  const freshBasket = basket.map((it) => ({ ...it, status: 'pending' }))
  const execFailure = await executeBasketPrint({
    items: freshBasket,
    sendLabelFn: failingSender,
  })

  assert.equal(execFailure.completedCount, 1) // Apenas item 1 completou
  assert.equal(execFailure.stopped, true)
  assert.equal(execFailure.failedItem?.id, item2.id)
  assert.equal(execFailure.finalItems[0].status, 'completed')
  assert.equal(execFailure.finalItems[1].status, 'failed')
  assert.equal(execFailure.finalItems[2].status, 'pending') // Item 3 intocado
  assert.equal(failedCalls.length, 2) // Item 3 nunca foi chamado
})
