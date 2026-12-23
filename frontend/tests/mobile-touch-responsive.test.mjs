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

test('G9.2 - Responsividade móvel (360x800): painel lateral recolhível, h-dvh e cabeçalho responsivo sem corte', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const printerPanelSource = await readFile(new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url), 'utf8')
  const variableListSource = await readFile(new URL('../src/components/designer/VariableList.tsx', import.meta.url), 'utf8')

  // Verifica uso de h-dvh no container raiz para evitar corte por barras móveis do navegador
  assert.match(appSource, /flex flex-col h-dvh bg-\[#1a1a1a\]/)
  assert.doesNotMatch(appSource, /flex flex-col h-screen bg-\[#1a1a1a\]/)

  // Verifica controle de painel recolhível para viewport móvel (mobilePanelOpen)
  assert.match(appSource, /mobilePanelOpen/)
  assert.match(appSource, /lg:flex\s+lg:static\s+lg:w-\[280px\]/)

  // Verifica botão de alternância do painel móvel
  assert.match(appSource, /setMobilePanelOpen/)

  // Verifica cabeçalho responsivo que recolhe ações secundárias para HeaderOverflowMenu abaixo de sm (640px)
  assert.match(appSource, /matchMedia\('\(max-width: 639px\)'\)/)
  assert.match(appSource, /id:\s*'gallery'/)
  assert.match(appSource, /id:\s*'quick-label'/)
  assert.match(appSource, /<header[^>]*min-w-0\s+whitespace-nowrap/)

  // Verifica PrinterPanel compacto (apenas ponto de status abaixo de sm)
  assert.match(printerPanelSource, /data-testid="header-printer-panel"/)
  assert.match(printerPanelSource, /hidden sm:inline text-xs/)

  // Verifica barra secundária com quebra de linha via flex-wrap abaixo de sm (sem overflow-x-auto/scrollbar-none nem w-full no botão ChatGPT)
  assert.match(appSource, /flex flex-wrap items-center gap-x-1 gap-y-1 sm:gap-x-2 sm:gap-y-1\.5/)
  assert.doesNotMatch(appSource, /flex-nowrap|overflow-x-auto|scrollbar-none/)
  assert.doesNotMatch(appSource, /w-full sm:w-auto text-left sm:text-center/)

  // Verifica painel de variáveis recolhido por padrão e aberto apenas quando há conteúdo de variáveis
  assert.match(appSource, /useState\(false\)/)
  assert.match(appSource, /setVarPaneOpen\(hasTemplateVariablesContent\(/)
  assert.match(appSource, /data-testid="variables-count-badge"/)

  // Verifica VariableList com placeholder CSV e destaque da linha ativa (activePrintRow)
  assert.match(variableListSource, /activePrintRow,/)
  assert.match(variableListSource, /placeholder=\{ptBR\.variables\.csvPlaceholder\}/)
  assert.match(variableListSource, /data-testid="active-csv-row-highlight"/)
})
