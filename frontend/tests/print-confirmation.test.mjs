import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const helperSource = await readFile(new URL('../src/lib/print-confirmation.ts', import.meta.url), 'utf8')
const helperJs = transpileModule(helperSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const { dispatchReviewedBatch, dispatchReviewedPrint } = await import(
  `data:text/javascript;base64,${Buffer.from(helperJs).toString('base64')}`
)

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
  const send = async (...args) => { calls.push(args) }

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

test('lote envia somente as linhas selecionadas e fixa quantidade unitária', async () => {
  const calls = []
  const send = async (row, printOptions) => { calls.push({ row, printOptions }) }
  const selectedRows = [reviewed('template-b', { ID: '2' }), reviewed('template-b', { ID: '4' })]

  assert.equal(await dispatchReviewedBatch(selectedRows, options, send), 2)
  assert.deepEqual(calls.map(({ row }) => row.variables.ID), ['2', '4'])
  assert.ok(calls.every(({ printOptions }) => printOptions.quantity === 1))
  assert.equal(calls.length, selectedRows.length)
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
  await assert.rejects(dispatchReviewedBatch([], options, async () => { calls += 1 }), /at least one reviewed row/)
  assert.equal(calls, 0)
})

test('cancelar, desconectar ou reconectar não confirma uma impressão', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const dialogSource = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')
  let calls = 0
  const send = async () => { calls += 1 }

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
