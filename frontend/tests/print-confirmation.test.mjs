import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { dispatchReviewedBatch, dispatchReviewedPrint } from '../src/lib/print-confirmation.ts'

const options = {
  density: 3,
  quantity: 2,
  labelType: 1,
  printDirection: 'top',
}

function reviewed(templateId, variables = {}) {
  return {
    templateId,
    variables,
    bitmap: new Uint8Array([0, 255, 0, 255]),
    width: 2,
    height: 2,
  }
}

test('nenhum envio ocorre sem bitmap revisado e uma confirmação envia um snapshot', async () => {
  const calls = []
  const send = async (...args) => {
    calls.push(args)
  }

  assert.equal(await dispatchReviewedPrint(null, options, send), false)
  assert.equal(calls.length, 0)

  const input = reviewed('template-a', { NAME: 'A' })
  assert.equal(await dispatchReviewedPrint(input, options, send), true)
  assert.equal(calls.length, 1)
  assert.notEqual(calls[0][0].bitmap, input.bitmap)
  assert.deepEqual([...calls[0][0].bitmap], [...input.bitmap])
  assert.deepEqual(calls[0][0].variables, { NAME: 'A' })
  assert.deepEqual(calls[0][1], options)
})

test('lote envia somente as linhas selecionadas com quantidade por linha, fallback em options.quantity e limite 999', async () => {
  const calls = []
  const progressEvents = []
  const send = async (row, printOptions) => {
    calls.push({ row, printOptions })
  }
  const selectedRows = [
    { ...reviewed('template-b', { ID: '2' }), quantity: 3 },
    reviewed('template-b', { ID: '4' }),
    { ...reviewed('template-b', { ID: '6' }), quantity: 2500 },
  ]

  assert.equal(
    await dispatchReviewedBatch(selectedRows, options, send, {
      onRowProgress: (evt) => progressEvents.push(evt),
    }),
    3
  )
  assert.deepEqual(
    calls.map(({ row }) => row.variables.ID),
    ['2', '4', '6']
  )
  assert.deepEqual(
    calls.map(({ printOptions }) => printOptions.quantity),
    [3, 2, 999]
  )
  assert.equal(calls.length, selectedRows.length)
  assert.equal(progressEvents[0].progress?.totalPages, 3)
  assert.equal(progressEvents[0].totalLabels, 3 + 2 + 999)
  assert.equal(progressEvents[1].progress?.totalPages, 2)
  assert.equal(progressEvents[1].completedLabels, 3)
  assert.equal(progressEvents[2].progress?.totalPages, 999)
  assert.equal(progressEvents[2].completedLabels, 5)
})

test('lote inválido não inicia envio e uma falha não gera retry automático', async () => {
  let calls = 0
  const send = async () => {
    calls += 1
    if (calls === 2) throw new Error('connection lost')
  }
  const invalid = reviewed('template-c')
  invalid.bitmap = new Uint8Array([0])

  await assert.rejects(dispatchReviewedBatch([reviewed('template-c'), invalid], options, send), /does not match/)
  assert.equal(calls, 0)

  await assert.rejects(
    dispatchReviewedBatch([reviewed('template-c'), reviewed('template-c'), reviewed('template-c')], options, send),
    /connection lost/
  )
  assert.equal(calls, 2)
})

test('lote vazio é rejeitado sem enviar conteúdo unitário por engano', async () => {
  let calls = 0
  await assert.rejects(
    dispatchReviewedBatch([], options, async () => {
      calls += 1
    }),
    /at least one reviewed row/
  )
  assert.equal(calls, 0)
})

test('cancelar, desconectar ou reconectar não confirma uma impressão', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const dialogSource = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')
  let calls = 0
  const send = async () => {
    calls += 1
  }

  // Closing the review and changing connection status do not call the send boundary.
  await dispatchReviewedPrint(null, options, send)
  assert.equal(calls, 0)
  assert.match(dialogSource, /const dismiss = useCallback/)
  assert.match(dialogSource, /onCancelReview\?\./)
  assert.match(dialogSource, /printerStatus\.connected/)
  assert.match(dialogSource, /disabled=\{!canPrint\}/)
  assert.match(appSource, /cancelBitmapRendersRef\.current\(\)/)
})

test('rota e reconexão não possuem caminho automático para a impressora', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const dialogSource = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')

  assert.doesNotMatch(appSource, /autoPrintPending|setAutoPrintPending/)
  assert.match(appSource, /event\.rows\.length === 0/)
  assert.match(dialogSource, /onClick=\{handlePrint\}/)
  assert.equal((appSource.match(/printerClient\.print\(/g) ?? []).length, 2)
  assert.ok(appSource.indexOf('dispatchReviewedPrint(') < appSource.indexOf('printerClient.print('))
})

test('dispatchReviewedPrint respeita AbortSignal pré-abortado e encaminha controle de progresso', async () => {
  const preAborted = new AbortController()
  preAborted.abort()
  let calls = 0
  await assert.rejects(
    () =>
      dispatchReviewedPrint(
        reviewed('template-abort'),
        options,
        async () => {
          calls += 1
        },
        { signal: preAborted.signal }
      ),
    (err) => err && err.code === 'PRINT_CANCELLED'
  )
  assert.equal(calls, 0)

  const receivedProgress = []
  const controller = new AbortController()
  await dispatchReviewedPrint(
    reviewed('template-progress'),
    options,
    async (_row, _opts, control) => {
      assert.equal(control?.signal, controller.signal)
      control?.onProgress?.({ phase: 'sending', percent: 40, page: 1, totalPages: 2 })
      control?.onProgress?.({ phase: 'printing', percent: 80, page: 2, totalPages: 2 })
    },
    {
      signal: controller.signal,
      onProgress: (p) => receivedProgress.push(p),
    }
  )
  assert.equal(receivedProgress.length, 2)
  assert.equal(receivedProgress[0].phase, 'sending')
  assert.equal(receivedProgress[1].percent, 80)
})

test('dispatchReviewedBatch reporta índice da linha ativa e interrompe antes da próxima linha ao cancelar', async () => {
  const controller = new AbortController()
  const sentIds = []
  const progressEvents = []
  const rows = [
    { ...reviewed('template-batch', { ID: '1' }), quantity: 3 },
    { ...reviewed('template-batch', { ID: '2' }), quantity: 2 },
    { ...reviewed('template-batch', { ID: '3' }), quantity: 4 },
  ]

  await assert.rejects(
    () =>
      dispatchReviewedBatch(
        rows,
        options,
        async (row, rowOptions, rowControl) => {
          sentIds.push(row.variables.ID)
          rowControl?.onProgress?.({
            phase: 'printing',
            percent: 50,
            page: 1,
            totalPages: rowOptions.quantity,
          })
          if (row.variables.ID === '2') {
            controller.abort()
          }
        },
        {
          signal: controller.signal,
          onRowProgress: (evt) => progressEvents.push(evt),
        }
      ),
    (err) =>
      err &&
      err.code === 'PRINT_CANCELLED' &&
      err.details?.completedRows === 2 &&
      err.details?.completedLabels === 5 &&
      err.details?.totalLabels === 9
  )

  assert.deepEqual(sentIds, ['1', '2'])
  assert.ok(progressEvents.some((e) => e.rowIndex === 0 && e.rowNumber === 1 && e.totalRows === 3 && e.progress?.totalPages === 3))
  assert.ok(
    progressEvents.some(
      (e) => e.rowIndex === 1 && e.rowNumber === 2 && e.totalRows === 3 && e.progress?.percent === 50 && e.progress?.totalPages === 2
    )
  )
  assert.ok(!progressEvents.some((e) => e.rowIndex === 2))
})

test('PrintDialog e App mantêm barra de progresso ao vivo, Cancelar ativo durante impressão e bloqueio de ESC', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const dialogSource = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')
  const sharedSource = await readFile(new URL('../src/components/printer/PrintModalShared.tsx', import.meta.url), 'utf8')

  assert.match(dialogSource, /<PrintExecutionStatusBanners[\s\S]*?isActive=\{printing\}/)
  assert.match(sharedSource, /role="progressbar"/)
  assert.match(dialogSource, /onClick=\{printing \? handleCancelPrint : dismiss\}/)
  assert.match(dialogSource, /disabled=\{printing && cancelling\}/)
  assert.match(dialogSource, /canClose:\s*!printing/)
  assert.match(dialogSource, /isPrintCancelledError\(e\)/)
  assert.match(appSource, /isPrintCancelledError\(e\)/)
})

test('dispatchReviewedBatch deduplica progresso repetido por linha (incluindo 0% inicial) e reinicia estado entre linhas', async () => {
  const progressEvents = []
  const rows = [
    { ...reviewed('template-dedupe', { ID: '1' }), quantity: 2 },
    { ...reviewed('template-dedupe', { ID: '2' }), quantity: 2 },
  ]

  await dispatchReviewedBatch(
    rows,
    options,
    async (_row, rowOptions, rowControl) => {
      // Repeated initial 0% sending event (matches dispatchReviewedBatch initial emission)
      rowControl?.onProgress?.({
        phase: 'sending',
        percent: 0,
        page: 1,
        totalPages: rowOptions.quantity,
      })
      rowControl?.onProgress?.({
        phase: 'sending',
        percent: 0,
        page: 1,
        totalPages: rowOptions.quantity,
      })
      // Repeated intermediate sending percent
      rowControl?.onProgress?.({
        phase: 'sending',
        percent: 33,
        page: 1,
        totalPages: rowOptions.quantity,
      })
      rowControl?.onProgress?.({
        phase: 'sending',
        percent: 33,
        page: 1,
        totalPages: rowOptions.quantity,
      })
      rowControl?.onProgress?.({
        phase: 'sending',
        percent: 100,
        page: 1,
        totalPages: rowOptions.quantity,
      })
      // Phase transition to printing + duplicate + page change
      rowControl?.onProgress?.({
        phase: 'printing',
        percent: 0,
        page: 1,
        totalPages: rowOptions.quantity,
      })
      rowControl?.onProgress?.({
        phase: 'printing',
        percent: 0,
        page: 1,
        totalPages: rowOptions.quantity,
      })
      rowControl?.onProgress?.({
        phase: 'printing',
        percent: 50,
        page: 1,
        totalPages: rowOptions.quantity,
      })
      rowControl?.onProgress?.({
        phase: 'printing',
        percent: 50,
        page: 2,
        totalPages: rowOptions.quantity,
      })
      rowControl?.onProgress?.({
        phase: 'printing',
        percent: 100,
        page: 2,
        totalPages: rowOptions.quantity,
      })
      rowControl?.onProgress?.({
        phase: 'printing',
        percent: 100,
        page: 2,
        totalPages: rowOptions.quantity,
      })
    },
    {
      onRowProgress: (evt) => progressEvents.push(evt),
    }
  )

  const summarize = (rowIndex) =>
    progressEvents
      .filter((e) => e.rowIndex === rowIndex)
      .map((e) => `${e.progress?.phase}:${e.progress?.percent}:${e.progress?.page}/${e.progress?.totalPages}`)

  const expectedPerRow = [
    'sending:0:1/2',
    'sending:33:1/2',
    'sending:100:1/2',
    'printing:0:1/2',
    'printing:50:1/2',
    'printing:50:2/2',
    'printing:100:2/2',
  ]
  assert.deepEqual(summarize(0), expectedPerRow)
  assert.deepEqual(summarize(1), expectedPerRow)
})

test('PrinterPanel é memoizado e PrintDialog guarda e agrupa atualizações intermediárias de progresso com cleanup de rAF', async () => {
  const panelSource = await readFile(new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url), 'utf8')
  const dialogSource = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')
  const sharedSource = await readFile(new URL('../src/components/printer/PrintModalShared.tsx', import.meta.url), 'utf8')

  assert.match(panelSource, /export const PrinterPanel = memo\(/)
  assert.match(sharedSource, /onConnectBLE=\{onConnectBLE \?\? noopAsync\}/)
  assert.match(sharedSource, /onConnectSerial=\{onConnectSerial \?\? noopAsync\}/)
  assert.match(dialogSource, /<InlinePrinterConnectionBar/)
  assert.match(dialogSource, /requestAnimationFrame\(/)
  assert.match(dialogSource, /cancelAnimationFrame\(/)
  assert.match(dialogSource, /isSameRenderedPrintProgress\(/)
  assert.match(dialogSource, /isSameRenderedBatchProgress\(/)
})
