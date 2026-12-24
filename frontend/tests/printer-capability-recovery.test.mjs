import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  getPrinterTransportSupport,
  PrinterClient,
  PrinterClientError,
} from '../src/lib/printer-client.ts'
import { formatUiError } from '../src/i18n/error-messages.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

test('getPrinterTransportSupport reports secure, insecure, bluetooth-only, serial-only, and unsupported environments', () => {
  const both = getPrinterTransportSupport({
    isSecureContext: true,
    hasBluetooth: true,
    hasSerial: true,
  })
  assert.deepEqual(both, {
    isSecureContext: true,
    bluetooth: { supported: true, reason: null },
    serial: { supported: true, reason: null },
    anySupported: true,
  })

  const insecure = getPrinterTransportSupport({
    isSecureContext: false,
    hasBluetooth: true,
    hasSerial: true,
  })
  assert.deepEqual(insecure, {
    isSecureContext: false,
    bluetooth: { supported: false, reason: 'insecure-context' },
    serial: { supported: false, reason: 'insecure-context' },
    anySupported: false,
  })

  const bleOnly = getPrinterTransportSupport({
    isSecureContext: true,
    hasBluetooth: true,
    hasSerial: false,
  })
  assert.deepEqual(bleOnly, {
    isSecureContext: true,
    bluetooth: { supported: true, reason: null },
    serial: { supported: false, reason: 'unsupported-api' },
    anySupported: true,
  })

  const serialOnly = getPrinterTransportSupport({
    isSecureContext: true,
    hasBluetooth: false,
    hasSerial: true,
  })
  assert.deepEqual(serialOnly, {
    isSecureContext: true,
    bluetooth: { supported: false, reason: 'unsupported-api' },
    serial: { supported: true, reason: null },
    anySupported: true,
  })

  const neither = getPrinterTransportSupport({
    isSecureContext: true,
    hasBluetooth: false,
    hasSerial: false,
  })
  assert.deepEqual(neither, {
    isSecureContext: true,
    bluetooth: { supported: false, reason: 'unsupported-api' },
    serial: { supported: false, reason: 'unsupported-api' },
    anySupported: false,
  })
})

test('PrinterClient.connectTransport guards against insecure contexts and unsupported APIs with typed PrinterClientError codes', async () => {
  const insecureClient = new PrinterClient({
    getTransportSupport: () =>
      getPrinterTransportSupport({ isSecureContext: false, hasBluetooth: true, hasSerial: true }),
  })
  await assert.rejects(
    () => insecureClient.connectBluetooth(),
    (err) => err instanceof PrinterClientError && err.code === 'INSECURE_CONTEXT',
  )
  await assert.rejects(
    () => insecureClient.connectSerial(),
    (err) => err instanceof PrinterClientError && err.code === 'INSECURE_CONTEXT',
  )

  const unsupportedClient = new PrinterClient({
    getTransportSupport: () =>
      getPrinterTransportSupport({ isSecureContext: true, hasBluetooth: false, hasSerial: false }),
  })
  await assert.rejects(
    () => unsupportedClient.connectBluetooth(),
    (err) => err instanceof PrinterClientError && err.code === 'BLUETOOTH_UNSUPPORTED',
  )
  await assert.rejects(
    () => unsupportedClient.connectSerial(),
    (err) => err instanceof PrinterClientError && err.code === 'SERIAL_UNSUPPORTED',
  )
})

test('formatUiError translates typed capability codes and DOMException names into pt-BR with Chrome/Edge and HTTPS guidance', () => {
  const insecureMsg = formatUiError(new PrinterClientError('INSECURE_CONTEXT', 'raw'))
  assert.equal(insecureMsg, ptBR.errors.printer.insecureContext)
  assert.match(insecureMsg, /HTTPS|localhost/i)
  assert.match(insecureMsg, /Chrome/i)
  assert.match(insecureMsg, /Edge/i)

  const bleUnsupportedMsg = formatUiError(new PrinterClientError('BLUETOOTH_UNSUPPORTED', 'raw'))
  assert.equal(bleUnsupportedMsg, ptBR.errors.printer.bluetoothUnsupported)
  assert.match(bleUnsupportedMsg, /Chrome/i)
  assert.match(bleUnsupportedMsg, /Edge/i)

  const serialUnsupportedMsg = formatUiError(new PrinterClientError('SERIAL_UNSUPPORTED', 'raw'))
  assert.equal(serialUnsupportedMsg, ptBR.errors.printer.serialUnsupported)
  assert.match(serialUnsupportedMsg, /Chrome/i)
  assert.match(serialUnsupportedMsg, /Edge/i)

  const secErr = Object.assign(new Error('Must be handling a user gesture'), { name: 'SecurityError' })
  const secMsg = formatUiError(secErr)
  assert.equal(secMsg, ptBR.errors.printer.securityError)
  assert.match(secMsg, /HTTPS|localhost/i)

  const notAllowedErr = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })
  assert.equal(formatUiError(notAllowedErr), ptBR.errors.printer.permissionDenied)

  const notFoundErr = Object.assign(new Error('No device selected'), { name: 'NotFoundError' })
  assert.equal(formatUiError(notFoundErr), ptBR.errors.printer.deviceNotFound)

  const networkErr = Object.assign(new Error('Device transfer failed'), { name: 'NetworkError' })
  assert.equal(formatUiError(networkErr), ptBR.errors.printer.transportNetworkError)
})

test('PrinterPanel and App implement capability disabling, inline compatibility notice, heartbeat reconnect, and popover recovery actions', async () => {
  const panelSrc = await readFile(new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url), 'utf8')
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')

  // Transport support checks & inline notice
  assert.match(panelSrc, /getPrinterTransportSupport\(\)/)
  assert.match(panelSrc, /data-testid="inline-transport-compatibility-notice"/)
  assert.match(panelSrc, /disabled=\{bleDisabled\}/)
  assert.match(panelSrc, /disabled=\{serialDisabled\}/)

  // Heartbeat reconnect buttons in both popover and inline bar
  assert.match(panelSrc, /data-testid="popover-heartbeat-reconnect-btn"/)
  assert.match(panelSrc, /data-testid="inline-heartbeat-reconnect-btn"/)

  // Popover footer reconnect & disconnect buttons for mobile/narrow viewports
  assert.match(panelSrc, /data-testid="popover-connection-actions"/)
  assert.match(panelSrc, /data-testid="popover-reconnect-btn"/)
  assert.match(panelSrc, /data-testid="popover-disconnect-btn"/)

  // Header PrinterPanel receives connectionError & onDismissError; mobile overflow checks transportSupport
  assert.match(appSrc, /connectionError=\{printerConnectionError\}/)
  assert.match(appSrc, /onDismissError=\{\(\) => setPrinterConnectionError\(null\)\}/)
  assert.match(appSrc, /disabled:\s*connecting \|\| !transportSupport\.bluetooth\.supported/)
  assert.match(appSrc, /disabled:\s*connecting \|\| !transportSupport\.serial\.supported/)
})
