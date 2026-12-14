import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

async function loadTsModule(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
  const compiled = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
}

test('canvasContrast: seleciona superfície de alto contraste para #000000, #ffffff e #4a6b12', async () => {
  const {
    LIGHT_EDITOR_SURFACE,
    DARK_EDITOR_SURFACE,
    VARIABLE_TEXT_HIGHLIGHT_COLOR,
    getContrastRatio,
    getInlineEditorBackground,
  } = await loadTsModule('../src/utils/canvasContrast.ts')

  assert.equal(VARIABLE_TEXT_HIGHLIGHT_COLOR, '#4a6b12')
  assert.equal(getInlineEditorBackground('#000000'), LIGHT_EDITOR_SURFACE)
  assert.equal(getInlineEditorBackground('#ffffff'), DARK_EDITOR_SURFACE)
  assert.equal(getInlineEditorBackground('#4a6b12'), LIGHT_EDITOR_SURFACE)

  // Contraste WCAG 2.1 AA (>= 4.5:1) para texto preto, texto branco e texto com variável
  assert.ok(getContrastRatio('#000000', '#ffffff') >= 4.5)
  assert.ok(getContrastRatio('#ffffff', '#141414') >= 4.5)
  assert.ok(
    getContrastRatio('#4a6b12', '#ffffff') >= 4.5,
    'Cor de destaque de variável #4a6b12 deve superar 4.5:1 sobre branco'
  )
})

test('LabelCanvas: controles flutuantes de histórico e zoom têm alvos de toque 44x44 px e limites estritos', async () => {
  const canvasSource = await readFile(
    new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url),
    'utf8'
  )

  // Verifica que a cor antiga com baixo contraste foi removida e substituída pelo helper
  assert.doesNotMatch(canvasSource, /#6b8e23/i)
  assert.match(canvasSource, /getInlineEditorBackground/)
  assert.match(canvasSource, /VARIABLE_TEXT_HIGHLIGHT_COLOR/)

  // Verifica API imperativa exposta em LabelCanvasHandle
  assert.match(canvasSource, /undo:\s*\(\)\s*=>\s*void/)
  assert.match(canvasSource, /redo:\s*\(\)\s*=>\s*void/)
  assert.match(canvasSource, /zoomIn:\s*\(\)\s*=>\s*void/)
  assert.match(canvasSource, /zoomOut:\s*\(\)\s*=>\s*void/)
  assert.match(canvasSource, /resetZoom:\s*\(\)\s*=>\s*void/)

  // Verifica limites de zoom 0.25 e 8 e barra flutuante com 5 botões de 44x44 px
  assert.match(canvasSource, /const MIN_ZOOM = 0\.25/)
  assert.match(canvasSource, /const MAX_ZOOM = 8/)
  assert.match(canvasSource, /role="toolbar"/)
  const touchButtons = canvasSource.match(/min-w-\[44px\]\s+min-h-\[44px\][^\n]*touch-manipulation/g) ?? []
  assert.ok(
    touchButtons.length >= 5,
    `Esperado pelo menos 5 botões com alvo de toque 44x44 px na barra flutuante, encontrado ${touchButtons.length}`
  )
})

test('pt-BR: contém rótulos e dicas em português para controles do canvas e modal de códigos', async () => {
  const { ptBR } = await loadTsModule('../src/i18n/pt-BR.ts')

  assert.equal(ptBR.canvasControls.undo, 'Desfazer')
  assert.equal(ptBR.canvasControls.redo, 'Refazer')
  assert.equal(ptBR.canvasControls.zoomOut, 'Diminuir zoom')
  assert.equal(ptBR.canvasControls.resetZoom, 'Redefinir zoom para 100%')
  assert.equal(ptBR.canvasControls.zoomIn, 'Aumentar zoom')

  assert.equal(ptBR.codePlacement.qrTitle, 'Inserir QR Code')
  assert.equal(ptBR.codePlacement.barcodeTitle, 'Inserir Código de Barras')
  assert.equal(ptBR.codePlacement.contentLabel, 'Conteúdo')
  assert.equal(ptBR.codePlacement.insert, 'Inserir')
})

test('LabelCanvas e ElementToolbar: não possuem chamadas bloqueantes window.prompt e usam Modal acessível', async () => {
  const canvasSource = await readFile(
    new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url),
    'utf8'
  )
  const toolbarSource = await readFile(
    new URL('../src/components/designer/ElementToolbar.tsx', import.meta.url),
    'utf8'
  )

  assert.doesNotMatch(canvasSource, /window\.prompt/)
  assert.doesNotMatch(toolbarSource, /window\.prompt/)
  assert.match(canvasSource, /<Modal[\s>]/)
  assert.match(toolbarSource, /<Modal[\s>]/)
  assert.match(canvasSource, /pendingCodePlacement/)
})
