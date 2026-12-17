import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

async function loadTsModule(relativePath) {
  const fileUrl = new URL(relativePath, import.meta.url)
  let raw = await readFile(fileUrl, 'utf8')
  // Strip TypeScript annotations for Node execution
  raw = raw
    .replace(/^import type\s+.*$/gm, '')
    .replace(/\bas const\b/g, '')
    .replace(/:\s*[A-Za-z0-9_<>\[\]|&?\s]+(\s*[,=)])/g, '$1')
  const base64 = Buffer.from(raw).toString('base64')
  return import(`data:text/javascript;base64,${base64}`)
}

async function transpileToDataUrl(relativePath, rewrites = []) {
  const fileUrl = new URL(relativePath, import.meta.url)
  let raw = await readFile(fileUrl, 'utf8')
  for (const [pattern, replacement] of rewrites) {
    raw = raw.replace(pattern, replacement)
  }
  const compiled = transpileModule(raw, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  return `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
}

async function collectTsFiles(dirUrl) {
  const entries = await readdir(dirUrl, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const entryUrl = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dirUrl)
    if (entry.isDirectory()) {
      files.push(...(await collectTsFiles(entryUrl)))
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      files.push(entryUrl)
    }
  }
  return files
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
}

test('G9.1 - Dicionário pt-BR: estrutura, chaves e namespaces obrigatórios', async () => {
  const { ptBR } = await loadTsModule('../src/i18n/pt-BR.ts')

  assert.ok(ptBR, 'ptBR deve estar definido')
  assert.equal(typeof ptBR.common.save, 'string')
  assert.equal(ptBR.common.save, 'Salvar')
  assert.equal(ptBR.common.cancel, 'Cancelar')
  assert.equal(ptBR.common.loading, 'Carregando…')

  // Header
  assert.equal(ptBR.header.emptyWorkspace, 'Selecione um modelo no menu superior para abrir o editor')
  assert.equal(ptBR.header.saveFile, 'Salvar arquivo')

  // Empty workspace onboarding
  assert.equal(ptBR.emptyWorkspace.title, 'Comece sua primeira etiqueta')
  assert.equal(ptBR.emptyWorkspace.exploreGallery(60), 'Explorar Modelos Prontos (60)')
  assert.equal(ptBR.emptyWorkspace.quickLabel, 'Criar etiqueta rápida')
  assert.equal(ptBR.emptyWorkspace.blankTemplate, 'Novo modelo em branco (50×30 mm)')
  assert.equal(ptBR.emptyWorkspace.restoreBackup, 'Restaurar backup')
  const rawPtBr = await readFile(new URL('../src/i18n/pt-BR.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(rawPtBr, /barra lateral/i, 'pt-BR.ts não deve referenciar barra lateral inexistente')

  // Tools
  assert.equal(ptBR.tools.text.label, 'Texto')
  assert.equal(ptBR.tools.rect.label, 'Retângulo')
  assert.equal(ptBR.tools.circle.label, 'Círculo')
  assert.equal(ptBR.tools.barcode.label, 'Cód. Barras')

  // Properties
  assert.equal(ptBR.properties.text.alignLeft, 'Esquerda')
  assert.equal(ptBR.properties.text.alignCenter, 'Centro')
  assert.equal(ptBR.properties.text.alignRight, 'Direita')

  // Printer & Dialog
  assert.equal(ptBR.printer.connected, 'Conectada')
  assert.equal(ptBR.printer.disconnected, 'Desconectada')
  assert.equal(ptBR.printDialog.confirmPrint, 'Confirmar e Imprimir')
  assert.equal(ptBR.printDialog.cancel, 'Cancelar Revisão')

  // History & Layers
  assert.equal(ptBR.history.title, 'Histórico de Impressão')
  assert.equal(ptBR.history.reprint, 'Reimprimir')
  assert.equal(ptBR.layerPanel.title, 'Camadas')
})

test('G9.1 - Dicionário pt-BR: mensagens formatadas e funções auxiliares', async () => {
  const { ptBR } = await loadTsModule('../src/i18n/pt-BR.ts')

  assert.equal(ptBR.messages.printSuccess(2, 'B1-1234'), 'Impressão concluída: 2 etiqueta(s) em B1-1234.')
  assert.equal(ptBR.messages.batchPrintSuccess(10, 'B1-1234'), 'Lote concluído: 10 etiqueta(s) impressa(s) em B1-1234.')
  assert.equal(ptBR.messages.addedToBasket('Etiqueta A'), '"Etiqueta A" adicionado à cesta de impressão.')
  assert.equal(ptBR.history.loadMore(5), 'Carregar mais (5 restantes)')
  assert.equal(
    ptBR.messages.incompatibleMaterial('simple-50x30', 'cable-40x30'),
    'Material incompatível: a cesta contém itens para perfil "simple-50x30", mas o modelo usa "cable-40x30".'
  )
})

test('G9.1 - Preservação estrita: identificadores de perfil e chaves de dados permanecem invariantes', async () => {
  const labelSource = await readFile(new URL('../src/types/label.ts', import.meta.url), 'utf8')
  assert.match(labelSource, /'simple-50x30'/)
  assert.match(labelSource, /'double-30x15'/)
  assert.match(labelSource, /'cable-40x30'/)

  // Verifica se o template schema continua intacto
  const projectSource = await readFile(new URL('../src/types/project.ts', import.meta.url), 'utf8')
  assert.match(projectSource, /label_profile:\s*string/)
  assert.match(projectSource, /display_orientation:\s*LabelDisplayOrientation/)
  assert.match(projectSource, /canvas_json:\s*string\s*\|\s*null/)
})

test('Copy guard: nenhum código interno (E\\d+) ou wizardTag aparece na UI ou no dicionário pt-BR', async () => {
  const componentFiles = await collectTsFiles(new URL('../src/components/', import.meta.url))
  const targets = [
    new URL('../src/i18n/pt-BR.ts', import.meta.url),
    new URL('../src/App.tsx', import.meta.url),
    ...componentFiles,
  ]

  for (const fileUrl of targets) {
    const raw = await readFile(fileUrl, 'utf8')
    const stripped = stripComments(raw)
    assert.doesNotMatch(
      stripped,
      /\(E\d+\)/,
      `Código interno de roadmap (E\\d+) encontrado em ${fileUrl.pathname}`
    )
    assert.doesNotMatch(
      stripped,
      /\bwizardTag\b/,
      `Referência residual a wizardTag encontrada em ${fileUrl.pathname}`
    )
  }

  const htmlEditorSrc = await readFile(new URL('../src/components/designer/HtmlEditor.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(htmlEditorSrc, /Rendering\.\.\./, 'HtmlEditor.tsx não deve exibir "Rendering..." em inglês')
})

test('Formatadores pt-BR: perfis de etiqueta e orientações são convertidos para rótulos legíveis', async () => {
  const labelUrl = await transpileToDataUrl('../src/types/label.ts')
  const ptBrUrl = await transpileToDataUrl('../src/i18n/pt-BR.ts')
  const formattersUrl = await transpileToDataUrl('../src/i18n/formatters.ts', [
    [/from '\.\.\/types\/label'/g, `from '${labelUrl}'`],
    [/from '\.\/pt-BR'/g, `from '${ptBrUrl}'`],
  ])
  const {
    formatLabelProfileName,
    formatDisplayOrientation,
    formatProfileSummary,
  } = await import(formattersUrl)

  assert.equal(formatLabelProfileName('simple-50x30'), '50×30mm')
  assert.equal(formatLabelProfileName('double-30x15'), '2× 30×15mm')
  assert.equal(formatLabelProfileName('cable-40x30'), 'Cable 40×30mm')
  assert.equal(formatLabelProfileName('custom-99x99'), 'custom-99x99')

  assert.equal(formatDisplayOrientation('landscape'), 'Paisagem')
  assert.equal(formatDisplayOrientation('portrait'), 'Retrato')

  assert.equal(formatProfileSummary('simple-50x30', 'landscape'), '50×30mm (Paisagem)')
  assert.equal(formatProfileSummary('cable-40x30', 'portrait'), 'Cable 40×30mm (Retrato)')
  assert.equal(formatProfileSummary('double-30x15', null), '2× 30×15mm')
})

test('Mapeamento de erros pt-BR: códigos do printer-client e falhas inesperadas retornam mensagens em português', async () => {
  const ptBrUrl = await transpileToDataUrl('../src/i18n/pt-BR.ts')
  const errorMessagesUrl = await transpileToDataUrl('../src/i18n/error-messages.ts', [
    [/from '\.\/pt-BR'/g, `from '${ptBrUrl}'`],
  ])
  const { formatUiError, formatErrorMessage } = await import(errorMessagesUrl)
  const { ptBR } = await import(ptBrUrl)

  // Typed printer-client error codes
  assert.equal(
    formatUiError({ code: 'BLUETOOTH_CONNECTION_SUPERSEDED', message: 'Bluetooth connection superseded' }),
    ptBR.errors.printer.bluetoothConnectionSuperseded
  )
  assert.equal(
    formatUiError({ code: 'SERIAL_CONNECTION_SUPERSEDED', message: 'Serial connection superseded' }),
    ptBR.errors.printer.serialConnectionSuperseded
  )
  assert.equal(
    formatUiError({ code: 'PRINTER_NOT_CONNECTED', message: 'Printer not connected' }),
    ptBR.errors.printer.notConnected
  )
  assert.equal(
    formatUiError({
      code: 'PRINT_WIDTH_EXCEEDED',
      message: 'B1 print width 400 exceeds 384 dots',
      details: { widthDots: 400, maxWidthDots: 384 },
    }),
    ptBR.errors.printer.printWidthExceeded(400, 384)
  )

  // Raw string fallback mapping (e.g. serialized item.errorMessage or plain Error)
  assert.equal(
    formatErrorMessage('Bluetooth connection superseded'),
    ptBR.errors.printer.bluetoothConnectionSuperseded
  )
  assert.equal(
    formatErrorMessage('Serial connection superseded'),
    ptBR.errors.printer.serialConnectionSuperseded
  )
  assert.equal(
    formatErrorMessage('Printer not connected'),
    ptBR.errors.printer.notConnected
  )
  assert.equal(
    formatErrorMessage('B1 print width 420 exceeds 384 dots'),
    ptBR.errors.printer.printWidthExceeded(420, 384)
  )

  // Unexpected / empty errors fall back to Portuguese fallback
  assert.equal(formatUiError(null, ptBR.printDialog.printFailed), ptBR.printDialog.printFailed)
  assert.equal(formatUiError(new Error('   '), ptBR.messages.saveFailed), ptBR.messages.saveFailed)
  assert.equal(formatUiError({ unexpected: true }), ptBR.errors.unexpected)

  // Already-localized Portuguese errors pass through cleanly
  assert.equal(
    formatUiError(new Error('Falha de comunicação Bluetooth no meio do lote')),
    'Falha de comunicação Bluetooth no meio do lote'
  )
})
