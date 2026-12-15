import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('G9.2 - Alvos de toque atendem ao padrão mínimo de 44x44 px (E14)', async () => {
  const sidebarSource = await readFile(new URL('../src/components/designer/ToolSidebar.tsx', import.meta.url), 'utf8')

  // Verifica que os botões de ferramentas usam pelo menos 44x44 px (w-11 h-11 = 44x44 px)
  assert.match(sidebarSource, /min-w-\[44px\]\s+min-h-\[44px\]/)
  assert.match(sidebarSource, /touch-manipulation/)
})

test('G9.2 - Separação de gestos: multi-toque para pinch-to-zoom sem alterar geometria física', async () => {
  const canvasSource = await readFile(new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url), 'utf8')

  // Verifica suporte a pinch-to-zoom com detecção de 2 toques (e.touches.length === 2)
  assert.match(canvasSource, /e\.touches\.length\s*===\s*2/)
  assert.match(canvasSource, /Math\.hypot/)
  assert.match(canvasSource, /onTouchStart/)
  assert.match(canvasSource, /onTouchMove/)

  // Verifica que o zoom e o enquadramento usam câmera nativa do Konva (scaleX/scaleY/x/y + ResizeObserver), sem alterar dimensões físicas da etiqueta
  assert.match(canvasSource, /scaleX=\{camera\.scale\}/)
  assert.match(canvasSource, /scaleY=\{camera\.scale\}/)
  assert.match(canvasSource, /new ResizeObserver\(/)
  assert.doesNotMatch(canvasSource, /transform:\s*`scale\(\$\{zoom\}\)`/)
  assert.doesNotMatch(canvasSource, /STAGE_PAD/)
})

test('G9.2 - Responsividade móvel (360x800): painel lateral recolhível e cabeçalho sem overflow', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  // Verifica controle de painel recolhível para viewport móvel (mobilePanelOpen)
  assert.match(appSource, /mobilePanelOpen/)
  assert.match(appSource, /lg:flex\s+lg:static\s+lg:w-\[280px\]/)

  // Verifica botão de alternância do painel móvel
  assert.match(appSource, /setMobilePanelOpen/)

  // Verifica cabeçalho responsivo com rolagem horizontal contida
  assert.match(appSource, /overflow-x-auto\s+scrollbar-none/)
})
