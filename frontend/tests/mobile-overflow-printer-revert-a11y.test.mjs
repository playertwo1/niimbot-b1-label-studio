import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ptBR } from '../src/i18n/pt-BR.ts'

test('pt-BR centralizes labels for mobile overflow printer and revert actions', async () => {

  assert.equal(ptBR.header.connectPrinterBle, 'Conectar impressora (BLE)')
  assert.equal(ptBR.header.connectPrinterUsb, 'Conectar impressora (USB)')
  assert.equal(ptBR.header.disconnectPrinter, 'Desconectar impressora')
  assert.equal(ptBR.header.revertChanges, 'Reverter alterações')
})

test('App.tsx exposes mobile printer connect/disconnect and dirty revert actions in Mais overflow menu', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const menuSource = await readFile(new URL('../src/components/ui/HeaderOverflowMenu.tsx', import.meta.url), 'utf8')

  // Narrow viewport (<640px) gate
  assert.match(appSource, /matchMedia\('\(max-width: 639px\)'\)/)
  assert.match(appSource, /mobilePrinterAndRevertItems:\s*HeaderOverflowMenuItem\[\]\s*=\s*isNarrowViewport/)

  // Disconnected BLE & USB items respect connecting state
  assert.match(
    appSource,
    /id:\s*'connect-ble'[\s\S]*?label:\s*ptBR\.header\.connectPrinterBle[\s\S]*?disabled:\s*connecting[\s\S]*?handleConnectBLE\(\)/
  )
  assert.match(
    appSource,
    /id:\s*'connect-serial'[\s\S]*?label:\s*ptBR\.header\.connectPrinterUsb[\s\S]*?disabled:\s*connecting[\s\S]*?handleConnectSerial\(\)/
  )

  // Connected disconnect item
  assert.match(
    appSource,
    /id:\s*'disconnect-printer'[\s\S]*?label:\s*ptBR\.header\.disconnectPrinter[\s\S]*?handleDisconnect\(\)/
  )

  // Dirty template revert item opens existing confirmation modal with warning tone
  assert.match(
    appSource,
    /selectedTemplate && isDirty[\s\S]*?id:\s*'revert-changes'[\s\S]*?label:\s*ptBR\.header\.revertChanges[\s\S]*?tone:\s*'warning'[\s\S]*?setShowRevertConfirm\(true\)/
  )

  // Divider separates mobile printer/revert group from utility actions
  assert.match(appSource, /dividerAfter:\s*true/)
  assert.match(menuSource, /role="separator"/)
  assert.match(menuSource, /tone\?:\s*'default'\s*\|\s*'warning'/)
  assert.match(menuSource, /text-amber-400/)

  // Desktop header Revert button remains intact for >= 640px
  assert.match(appSource, /hidden sm:inline-block[\s\S]*?ptBR\.common\.revert/)
})

test('PrinterPanel inline connected state renders Desconectar button respecting buttonsDisabled and modals forward handleDisconnect', async () => {
  const printerPanelSource = await readFile(new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url), 'utf8')
  const printDialogSource = await readFile(new URL('../src/components/printer/PrintDialog.tsx', import.meta.url), 'utf8')
  const printBasketSource = await readFile(new URL('../src/components/printer/PrintBasketModal.tsx', import.meta.url), 'utf8')
  const sharedSource = await readFile(new URL('../src/components/printer/PrintModalShared.tsx', import.meta.url), 'utf8')
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  // Inline connected branch renders Disconnect button when onDisconnect is provided and disables via buttonsDisabled
  const inlineBranchMatch = printerPanelSource.match(/if \(variant === 'inline'\) \{[\s\S]*?^  \}/m)
  assert.ok(inlineBranchMatch, 'Expected inline variant branch in PrinterPanel.tsx')
  const inlineBranch = inlineBranchMatch[0]
  assert.match(
    inlineBranch,
    /status\.connected \? \([\s\S]*?\{onDisconnect && \([\s\S]*?<button[\s\S]*?type="button"[\s\S]*?onClick=\{onDisconnect\}[\s\S]*?disabled=\{buttonsDisabled\}[\s\S]*?\{ptBR\.printer\.disconnect\}[\s\S]*?<\/button>[\s\S]*?\)\}/
  )

  // Shared connection props and inline connection bar forward onDisconnect
  assert.match(sharedSource, /onDisconnect\?:\s*\(\)\s*=>\s*Promise<void>/)
  assert.match(
    sharedSource,
    /<PrinterPanel[\s\S]*?variant="inline"[\s\S]*?disabled=\{disabled\}[\s\S]*?onDisconnect=\{onDisconnect\}/
  )

  // PrintDialog extends shared connection props and forwards onDisconnect while disabling during printing
  assert.match(printDialogSource, /extends PrintModalConnectionProps/)
  assert.match(
    printDialogSource,
    /<InlinePrinterConnectionBar[\s\S]*?disabled=\{printing\}[\s\S]*?onDisconnect=\{onDisconnect\}/
  )

  // PrintBasketModal extends shared connection props and forwards onDisconnect while disabling during execution
  assert.match(printBasketSource, /extends PrintModalConnectionProps/)
  assert.match(
    printBasketSource,
    /<InlinePrinterConnectionBar[\s\S]*?disabled=\{isExecuting\}[\s\S]*?onDisconnect=\{onDisconnect\}/
  )

  // App.tsx passes handleDisconnect to both modals
  assert.match(appSource, /<PrintDialog[\s\S]*?onDisconnect=\{handleDisconnect\}/)
  assert.match(appSource, /<PrintBasketModal[\s\S]*?onDisconnect=\{handleDisconnect\}/)
})

test('WsStatusDot exposes accessible name, button type, decorative aria-hidden dot, and visible focus ring', async () => {
  const settingsSource = await readFile(new URL('../src/components/settings/SettingsPanel.tsx', import.meta.url), 'utf8')

  const wsDotMatch = settingsSource.match(/export function WsStatusDot[\s\S]*?^}/m)
  assert.ok(wsDotMatch, 'Expected WsStatusDot export in SettingsPanel.tsx')
  const wsDot = wsDotMatch[0]

  assert.match(wsDot, /type="button"/)
  assert.match(wsDot, /const statusLabel = `Backend: \$\{STATUS_LABEL\[status\]\}`/)
  assert.match(wsDot, /title=\{statusLabel\}/)
  assert.match(wsDot, /aria-label=\{statusLabel\}/)
  assert.match(wsDot, /STATUS_DOT\[status\]\}`\}\s+aria-hidden="true"/)
  assert.match(wsDot, /focus-visible:ring-2/)
})
