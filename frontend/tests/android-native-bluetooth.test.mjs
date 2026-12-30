import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createDefaultBluetoothClient, getPrinterTransportSupport } from '../src/lib/printer-client.ts'
import { formatErrorMessage, formatUiError } from '../src/i18n/error-messages.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

test('native Android shell reports BLE supported and Web Serial unsupported regardless of browser APIs', () => {
  const withoutBrowserBluetooth = getPrinterTransportSupport({
    isNativePlatform: true,
    isSecureContext: true,
    hasBluetooth: false,
    hasSerial: true,
  })
  assert.deepEqual(withoutBrowserBluetooth, {
    isSecureContext: true,
    bluetooth: { supported: true, reason: null },
    serial: { supported: false, reason: 'unsupported-api' },
    anySupported: true,
  })

  const withBrowserApis = getPrinterTransportSupport({
    isNativePlatform: true,
    isSecureContext: true,
    hasBluetooth: true,
    hasSerial: true,
  })
  assert.deepEqual(withBrowserApis, withoutBrowserBluetooth)
})

test('non-native environments keep the browser transport matrix unchanged', () => {
  const browserBoth = getPrinterTransportSupport({
    isNativePlatform: false,
    isSecureContext: true,
    hasBluetooth: true,
    hasSerial: true,
  })
  assert.deepEqual(browserBoth, {
    isSecureContext: true,
    bluetooth: { supported: true, reason: null },
    serial: { supported: true, reason: null },
    anySupported: true,
  })

  const browserNoBluetooth = getPrinterTransportSupport({
    isNativePlatform: false,
    isSecureContext: true,
    hasBluetooth: false,
    hasSerial: true,
  })
  assert.deepEqual(browserNoBluetooth.bluetooth, { supported: false, reason: 'unsupported-api' })
  assert.deepEqual(browserNoBluetooth.serial, { supported: true, reason: null })

  const browserInsecure = getPrinterTransportSupport({
    isNativePlatform: false,
    isSecureContext: false,
    hasBluetooth: true,
    hasSerial: true,
  })
  assert.deepEqual(browserInsecure, {
    isSecureContext: false,
    bluetooth: { supported: false, reason: 'insecure-context' },
    serial: { supported: false, reason: 'insecure-context' },
    anySupported: false,
  })
})

test('default Bluetooth factory returns the Capacitor BLE client only when the native bridge is present', () => {
  assert.equal(createDefaultBluetoothClient().getType(), 'bluetooth')

  globalThis.androidBridge = {}
  try {
    assert.equal(createDefaultBluetoothClient().getType(), 'capacitor-ble')
  } finally {
    delete globalThis.androidBridge
  }
  assert.equal(createDefaultBluetoothClient().getType(), 'bluetooth')
})

test('native BLE plugin errors map to PT-BR messages instead of the raw English text', () => {
  const cases = [
    ['Bluetooth is not enabled', ptBR.errors.printer.bluetoothNotEnabled],
    ['requestDevice cancelled.', ptBR.errors.printer.deviceSelectionCancelled],
    ['Permission denied.', ptBR.errors.printer.nativePermissionDenied],
    ['Unable to find suitable channel characteristic', ptBR.errors.printer.incompatiblePrinter],
  ]
  for (const [raw, expected] of cases) {
    assert.equal(formatUiError(new Error(raw)), expected, `formatUiError(${raw})`)
    assert.equal(formatErrorMessage(raw), expected, `formatErrorMessage(${raw})`)
    assert.notEqual(expected, raw)
  }

  assert.match(ptBR.errors.printer.bluetoothNotEnabled, /Bluetooth/)
  assert.match(ptBR.errors.printer.nativePermissionDenied, /Dispositivos próximos/)
  assert.match(ptBR.errors.printer.incompatiblePrinter, /NIIMBOT/)
})

test('index.html skips the service worker registration inside the Capacitor native shell', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(html, /navigator\.serviceWorker\.register\('\/sw\.js'\)/)
  assert.match(html, /'serviceWorker' in navigator && !window\.Capacitor\?\.isNativePlatform\?\.\(\)/)
})
