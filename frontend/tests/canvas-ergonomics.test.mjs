import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  LIGHT_EDITOR_SURFACE,
  DARK_EDITOR_SURFACE,
  VARIABLE_TEXT_HIGHLIGHT_COLOR,
  getContrastRatio,
  getInlineEditorBackground,
} from '../src/utils/canvasContrast.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'
import { panCamera } from '../src/lib/canvas-camera.ts'

test('canvasContrast: seleciona superfície de alto contraste para #000000, #ffffff e #4a6b12', async () => {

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

  assert.equal(ptBR.canvasControls.undo, 'Desfazer')
  assert.equal(ptBR.canvasControls.redo, 'Refazer')
  assert.equal(ptBR.canvasControls.zoomOut, 'Diminuir zoom')
  assert.equal(ptBR.canvasControls.resetZoomLabel(100), '100% - Redefinir zoom para 100%')
  assert.equal(ptBR.canvasControls.resetZoomTitle, 'Redefinir zoom para 100%')
  assert.equal(ptBR.canvasControls.zoomIn, 'Aumentar zoom')

  assert.equal(ptBR.codePlacement.qrTitle, 'Inserir QR Code')
  assert.equal(ptBR.codePlacement.barcodeTitle, 'Inserir Código de Barras')
  assert.equal(ptBR.codePlacement.contentLabel, 'Conteúdo')
  assert.equal(ptBR.codePlacement.insert, 'Inserir')
})

test('LabelCanvas: não possui chamadas bloqueantes window.prompt e usa Modal acessível', async () => {
  const canvasSource = await readFile(
    new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url),
    'utf8'
  )

  assert.doesNotMatch(canvasSource, /window\.prompt/)
  assert.match(canvasSource, /<Modal[\s>]/)
  assert.match(canvasSource, /pendingCodePlacement/)
})

test('LabelCanvas: contêiner do canvas e textarea inline expõem foco, papel e rótulos ARIA', async () => {
  const canvasSource = await readFile(
    new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url),
    'utf8'
  )

  assert.match(canvasSource, /tabIndex=\{0\}/)
  assert.match(canvasSource, /role="region"/)
  assert.match(canvasSource, /aria-label=\{ptBR\.canvasControls\.canvasRegionLabel\}/)
  assert.match(canvasSource, /aria-describedby=\{canvasHintId\}/)
  assert.match(canvasSource, /focus-visible:ring-2/)
  assert.match(canvasSource, /<p id=\{canvasHintId\} className="sr-only">/)
  assert.match(
    canvasSource,
    /name="canvas-text-edit"[\s\S]*?aria-label=\{ptBR\.canvasControls\.inlineTextEditLabel\}/
  )
})

test('LabelCanvas: suporta inserção no centro por teclado e botão primário na área do canvas', async () => {
  const canvasSource = await readFile(
    new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url),
    'utf8'
  )

  assert.match(canvasSource, /insertActiveToolAtCenter:\s*\(\)\s*=>\s*boolean/)
  assert.match(canvasSource, /insertActiveToolAtCenterInternal/)
  assert.match(canvasSource, /e\.key === 'Enter' \|\| e\.key === ' ' \|\| e\.code === 'Space'/)
  assert.match(canvasSource, /ptBR\.canvasControls\.insertAtCenter\[activeTool\]/)
  assert.match(canvasSource, /<Button[\s\S]*?onClick=\{insertActiveToolAtCenterInternal\}/)
})

test('LabelCanvas: barra flutuante usa IconButton 44x44 px e controles direcionais de pan (48/120 px)', async () => {
  const canvasSource = await readFile(
    new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url),
    'utf8'
  )

  assert.match(canvasSource, /import \{ IconButton \} from '\.\.\/ui\/IconButton'/)
  assert.match(canvasSource, /const PAN_STEP_PX = 48/)
  assert.match(canvasSource, /const PAN_STEP_SHIFT_PX = 120/)
  assert.match(canvasSource, /const panByInternal = useCallback/)
  assert.match(canvasSource, /aria-label=\{ptBR\.canvasControls\.panLeft\}/)
  assert.match(canvasSource, /aria-label=\{ptBR\.canvasControls\.panUp\}/)
  assert.match(canvasSource, /aria-label=\{ptBR\.canvasControls\.panDown\}/)
  assert.match(canvasSource, /aria-label=\{ptBR\.canvasControls\.panRight\}/)

  const iconButtons = canvasSource.match(/<IconButton\b/g) ?? []
  assert.ok(
    iconButtons.length >= 11,
    `Esperado pelo menos 11 controles IconButton na barra flutuante (incl. 4 direções), encontrado ${iconButtons.length}`
  )

  const initial = { scale: 1.5, x: 100, y: 80 }
  assert.deepEqual(panCamera(initial, 48, 0), { scale: 1.5, x: 148, y: 80 })
  assert.deepEqual(panCamera(initial, 0, -120), { scale: 1.5, x: 100, y: -40 })
})

test('LayerPanel e App: suportam seleção múltipla via checkbox nativo e teclas modificadoras', async () => {
  const [layerPanelSource, canvasSource, appSource] = await Promise.all([
    readFile(new URL('../src/components/designer/LayerPanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
  ])

  assert.match(layerPanelSource, /onSelect:\s*\(id:\s*string,\s*options\?:\s*\{\s*toggle\?:\s*boolean\s*\}\)\s*=>\s*void/)
  assert.match(layerPanelSource, /type="checkbox"/)
  assert.match(layerPanelSource, /aria-label=\{ptBR\.layerPanel\.toggleSelection\(layerLabel\)\}/)
  assert.match(layerPanelSource, /e\.shiftKey \|\| e\.ctrlKey \|\| e\.metaKey/)

  assert.match(canvasSource, /selectNode:\s*\(id:\s*string,\s*options\?:\s*\{\s*toggle\?:\s*boolean\s*\}\)\s*=>\s*void/)
  assert.match(appSource, /onSelect=\{\(id,\s*options\)\s*=>\s*canvasRef\.current\?\.selectNode\(id,\s*options\)\}/)
})

test('pt-BR: contém novos rótulos de acessibilidade do canvas, pan direcional, inserção e camadas', () => {
  assert.equal(ptBR.canvasControls.canvasRegionLabel, 'Área de trabalho da etiqueta')
  assert.ok(ptBR.canvasControls.canvasKeyboardHint.length > 20)
  assert.equal(ptBR.canvasControls.inlineTextEditLabel, 'Editar texto da etiqueta')
  assert.equal(ptBR.canvasControls.panLeft, 'Mover visualização para a esquerda')
  assert.equal(ptBR.canvasControls.panRight, 'Mover visualização para a direita')
  assert.equal(ptBR.canvasControls.panUp, 'Mover visualização para cima')
  assert.equal(ptBR.canvasControls.panDown, 'Mover visualização para baixo')
  assert.equal(ptBR.canvasControls.insertAtCenter.text, 'Inserir texto no centro')
  assert.equal(ptBR.canvasControls.insertAtCenter.rect, 'Inserir retângulo no centro')
  assert.equal(ptBR.canvasControls.insertAtCenter.circle, 'Inserir círculo no centro')
  assert.equal(ptBR.canvasControls.insertAtCenter.line, 'Inserir linha no centro')
  assert.equal(ptBR.canvasControls.insertAtCenter.qr, 'Inserir QR Code no centro')
  assert.equal(ptBR.canvasControls.insertAtCenter.barcode, 'Inserir código de barras no centro')
  assert.equal(ptBR.layerPanel.toggleSelection('Texto'), 'Selecionar camada Texto')
})
