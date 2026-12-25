import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ptBR } from '../src/i18n/pt-BR.ts'

test('pt-BR centralizes accessible names for search inputs, canvas controls, HTML editor, mobile compose, and printer details', () => {
  assert.equal(ptBR.common.clearSearch, 'Limpar busca')
  assert.equal(ptBR.header.composeGptMobileLabel, 'IA: Compor etiqueta com ChatGPT')
  assert.ok(
    ptBR.header.composeGptMobileLabel.startsWith(ptBR.header.composeGptShort),
    'Mobile compose accessible name must start with visible IA label (SC 2.5.3)'
  )

  assert.equal(ptBR.canvasControls.resetZoomLabel(150), '150% - Redefinir zoom para 100%')
  assert.equal(ptBR.canvasControls.resetZoomLabel(100), '100% - Redefinir zoom para 100%')
  assert.ok(ptBR.canvasControls.inlineTextEditLabel.length > 0)

  assert.equal(ptBR.htmlEditor.editorLabel, 'Editor de código HTML da etiqueta')

  assert.equal(
    ptBR.printer.detailsButtonAccessibleName('NIIMBOT B1', 85),
    'NIIMBOT B1 85% - Detalhes da impressora e telemetria'
  )
  assert.equal(
    ptBR.printer.detailsButtonAccessibleName('NIIMBOT B1', null),
    'NIIMBOT B1 - Detalhes da impressora e telemetria'
  )

  assert.equal(
    ptBR.properties.text.insertDateTokenAriaLabel,
    '+ Data / Hora - Inserir token dinâmico de data ou hora'
  )
  assert.ok(
    ptBR.properties.text.insertDateTokenAriaLabel.startsWith(ptBR.properties.text.insertDateToken),
    'Date token insert accessible name must start with visible + Data / Hora label (SC 2.5.3)'
  )

  assert.ok(ptBR.iconModal.curatedSearchLabel.length > 0)
  assert.ok(ptBR.iconModal.librarySearchLabel.length > 0)
  assert.ok(ptBR.frameModal.framesSearchLabel.length > 0)
  assert.ok(ptBR.frameModal.backgroundsSearchLabel.length > 0)
})

test('Input.tsx uses React useId() fallback to guarantee label htmlFor association', async () => {
  const src = await readFile(new URL('../src/components/ui/Input.tsx', import.meta.url), 'utf8')

  assert.match(src, /import \{[^}]*\buseId\b[^}]*\} from 'react'/)
  assert.match(src, /const generatedId = useId\(\)/)
  assert.match(src, /const inputId = id \?\? generatedId/)
  assert.match(src, /<label htmlFor=\{inputId\}/)
  assert.match(src, /<input[\s\S]*?id=\{inputId\}/)
})

test('SearchInput primitive requires label, associates label via useId(), supports sr-only, and provides accessible clear button', async () => {
  const src = await readFile(new URL('../src/components/ui/SearchInput.tsx', import.meta.url), 'utf8')

  assert.match(src, /label:\s*string/)
  assert.match(src, /hideLabel\?:\s*boolean/)
  assert.match(src, /const generatedId = useId\(\)/)
  assert.match(src, /const inputId = id \?\? generatedId/)
  assert.match(src, /<label htmlFor=\{inputId\} className=\{hideLabel \? 'sr-only' :/)
  assert.match(src, /<input[\s\S]*?id=\{inputId\}/)
  assert.match(src, /clearLabel = ptBR\.common\.clearSearch/)
  assert.match(src, /aria-label=\{clearLabel\}/)
  assert.match(src, /<span aria-hidden="true">×<\/span>/)
})

test('IconModal and FrameModal use SearchInput for curated, library, and decoration searches', async () => {
  const iconModalSrc = await readFile(
    new URL('../src/components/designer/IconModal.tsx', import.meta.url),
    'utf8'
  )
  const frameModalSrc = await readFile(
    new URL('../src/components/designer/FrameModal.tsx', import.meta.url),
    'utf8'
  )

  assert.match(iconModalSrc, /import \{ SearchInput \} from '\.\.\/ui\/SearchInput'/)
  assert.match(
    iconModalSrc,
    /<SearchInput[\s\S]*?label=\{ptBR\.iconModal\.curatedSearchLabel\}[\s\S]*?hideLabel[\s\S]*?name="curated-search"/
  )
  assert.match(
    iconModalSrc,
    /<SearchInput[\s\S]*?label=\{ptBR\.iconModal\.librarySearchLabel\}[\s\S]*?hideLabel[\s\S]*?name="icon-search"/
  )
  assert.doesNotMatch(iconModalSrc, /<input[\s\S]*?name="(?:curated-search|icon-search)"/)

  assert.match(frameModalSrc, /import \{ SearchInput \} from '\.\.\/ui\/SearchInput'/)
  assert.match(
    frameModalSrc,
    /<SearchInput[\s\S]*?label=\{tab === 'frames' \? ptBR\.frameModal\.framesSearchLabel : ptBR\.frameModal\.backgroundsSearchLabel\}[\s\S]*?hideLabel[\s\S]*?name="decoration-search"/
  )
  assert.doesNotMatch(frameModalSrc, /<input[\s\S]*?name="decoration-search"/)
})

test('HtmlEditor configures EditorView.contentAttributes with Portuguese aria-label and tabindex="0"', async () => {
  const src = await readFile(
    new URL('../src/components/designer/HtmlEditor.tsx', import.meta.url),
    'utf8'
  )

  assert.match(
    src,
    /EditorView\.contentAttributes\.of\(\{\s*'aria-label':\s*ptBR\.htmlEditor\.editorLabel,\s*tabindex:\s*'0',?\s*\}\)/
  )
})

test('LabelCanvas zoom reset button starts accessible name with visible percentage and inline textarea has aria-label', async () => {
  const src = await readFile(
    new URL('../src/components/designer/LabelCanvas.tsx', import.meta.url),
    'utf8'
  )

  assert.match(
    src,
    /aria-label=\{ptBR\.canvasControls\.resetZoomLabel\(Math\.round\(zoom \* 100\)\)\}/
  )
  assert.match(
    src,
    /<textarea[\s\S]*?name="canvas-text-edit"[\s\S]*?aria-label=\{ptBR\.canvasControls\.inlineTextEditLabel\}/
  )
})

test('App compose button matches visible IA text on mobile and full label on desktop (SC 2.5.3)', async () => {
  const src = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  assert.match(
    src,
    /aria-label=\{isNarrowViewport \? ptBR\.header\.composeGptMobileLabel : ptBR\.header\.composeGpt\}/
  )
})

test('PrinterPanel header wrapper has role="group" and connected status button announces device name, battery, and details intent', async () => {
  const src = await readFile(
    new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url),
    'utf8'
  )

  assert.match(
    src,
    /<div[\s\S]*?role="group"[\s\S]*?aria-label=\{`\$\{ptBR\.printer\.title\}: \$\{statusLabel\}`\}[\s\S]*?data-testid="header-printer-panel"/
  )
  assert.match(
    src,
    /aria-label=\{ptBR\.printer\.detailsButtonAccessibleName\(statusLabel,\s*batteryPercent\)\}[\s\S]*?data-testid="header-printer-details-toggle"/
  )
})

test('PrinterPanel BLE and USB connect buttons include standalone visible labels in accessible names (SC 2.5.3)', async () => {
  assert.match(
    ptBR.printer.connectBleTitle,
    /\bBLE\b/,
    'BLE connect accessible name must contain standalone BLE label (SC 2.5.3)'
  )
  assert.equal(ptBR.printer.connectUsbTitle, 'Conectar via USB (Web Serial)')
  assert.match(
    ptBR.printer.connectUsbTitle,
    /\bUSB\b/,
    'USB connect accessible name must contain standalone USB label (SC 2.5.3)'
  )

  const src = await readFile(
    new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url),
    'utf8'
  )

  const usbButtonMatches = [
    ...src.matchAll(
      /<button[\s\S]*?onClick=\{onConnectSerial\}[\s\S]*?aria-label=\{serialUnavailableReason \? `USB — \$\{serialUnavailableReason\}` : ptBR\.printer\.connectUsbTitle\}[\s\S]*?>\s*USB\s*<\/button>/g
    ),
  ]
  assert.equal(
    usbButtonMatches.length,
    2,
    'Both inline and compact header USB buttons must bind aria-label to ptBR.printer.connectUsbTitle or a USB-prefixed fallback'
  )
})
