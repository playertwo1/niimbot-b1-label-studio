import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

test('PrinterPanel oferece variante inline com botões BLE/USB, bloqueio durante conexão/envio e alerta de erro', async () => {
  const source = await readFile(new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url), 'utf8')

  assert.match(source, /variant\?: 'header' \| 'inline'/)
  assert.match(source, /disabled\?: boolean/)
  assert.match(source, /connectionError\?: string \| null/)
  assert.match(source, /onDismissError\?: \(\) => void/)
  assert.match(source, /if \(variant === 'inline'\)/)
  assert.match(source, /data-testid="inline-printer-connection-bar"/)
  assert.match(source, /const buttonsDisabled = connecting \|\| disabled/)
  assert.match(source, /disabled=\{buttonsDisabled\}/)
  assert.match(source, /ptBR\.printer\.disconnectedTitle/)
  assert.match(source, /ptBR\.printer\.connectInlineHint/)
  assert.match(source, /role="alert"/)
})

test('PrintDialog usa barra inline de conexão e sincroniza printHalf na prévia e no preflight', async () => {
  const source = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')

  // Inline PrinterPanel replaces static disconnected notice
  assert.match(source, /import \{ PrinterPanel \} from '\.\/PrinterPanel'/)
  assert.match(source, /<PrinterPanel[\s\S]*?variant="inline"[\s\S]*?disabled=\{printing\}[\s\S]*?connectionError=\{printerConnectionError\}/)
  assert.doesNotMatch(source, /Impressora desconectada\. Conectar não inicia o envio\./)

  // drawOnCanvas passes printHalf instead of hardcoded 'both'
  assert.doesNotMatch(source, /printHalf:\s*'both'/)
  assert.match(source, /prepareB1PrintBitmap\(\{[\s\S]*?printHalf,[\s\S]*?\}\)/)

  // All 4 redraw effects include printHalf in dependency arrays
  assert.match(source, /\[reviewBitmap, reviewBitmapWidth, reviewBitmapHeight, isBatchMode, prepareOptions, printHalf\]/)
  assert.match(source, /\[expanded, reviewBitmap, reviewBitmapWidth, reviewBitmapHeight, isBatchMode, prepareOptions, printHalf\]/)
  assert.match(source, /\[carouselBitmaps, carouselIndex, isBatchMode, prepareOptions, printHalf\]/)
  assert.match(source, /\[expanded, carouselBitmaps, carouselIndex, isBatchMode, prepareOptions, printHalf\]/)

  // Both single and batch preflight warnings pass printHalf
  const preflightCalls = source.match(/getPrintPreflightWarnings\(\{[\s\S]*?\}\)/g) ?? []
  assert.equal(preflightCalls.length, 2)
  for (const call of preflightCalls) {
    assert.match(call, /\bprintHalf\b/, 'getPrintPreflightWarnings deve receber printHalf')
  }
})

test('PrintBasketModal usa barra inline de conexão quando desconectada e bloqueia durante execução', async () => {
  const source = await readFile(new URL('../src/components/printer/PrintBasketModal.tsx', import.meta.url), 'utf8')

  assert.match(source, /import \{ PrinterPanel \} from '\.\/PrinterPanel'/)
  assert.match(source, /\(!isPrinterReady \|\| Boolean\(printerConnectionError\)\)/)
  assert.match(source, /<PrinterPanel[\s\S]*?variant="inline"[\s\S]*?disabled=\{isExecuting\}[\s\S]*?connectionError=\{printerConnectionError\}/)
  assert.doesNotMatch(source, /Impressora não conectada/)
  assert.match(source, /useDialogAccessibility<HTMLDivElement>\(\{ onClose, canClose: !isExecuting \}\)/)
})

test('App.tsx injeta handlers e erro de conexão nos modais sem desmontá-los nem iniciar impressão automática', async () => {
  const source = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  assert.match(source, /const \[printerConnectionError, setPrinterConnectionError\] = useState<string \| null>\(null\)/)
  assert.match(source, /const connectingRef = useRef\(false\)/)

  // Guard against duplicate transport requests
  assert.match(source, /handleConnectBLE = useCallback\(async \(\) => \{\s*if \(connectingRef\.current\) return/)
  assert.match(source, /handleConnectSerial = useCallback\(async \(\) => \{\s*if \(connectingRef\.current\) return/)

  // Both PrintDialog and PrintBasketModal receive inline connection props
  assert.match(source, /<PrintDialog[\s\S]*?connecting=\{connecting\}[\s\S]*?onConnectBLE=\{handleConnectBLE\}[\s\S]*?onConnectSerial=\{handleConnectSerial\}[\s\S]*?printerConnectionError=\{printerConnectionError\}/)
  assert.match(source, /<PrintBasketModal[\s\S]*?connecting=\{connecting\}[\s\S]*?onConnectBLE=\{handleConnectBLE\}[\s\S]*?onConnectSerial=\{handleConnectSerial\}[\s\S]*?printerConnectionError=\{printerConnectionError\}/)
})
