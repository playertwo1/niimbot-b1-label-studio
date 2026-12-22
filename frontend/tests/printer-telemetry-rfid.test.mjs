import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { NiimbotAbstractClient } from '@mmote/niimbluelib'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

async function transpileToDataUrl(relativePath, rewrites = []) {
  let source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
  for (const [pattern, replacement] of rewrites) {
    source = source.replace(pattern, replacement)
  }
  const compiled = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
  }).outputText
  return 'data:text/javascript;base64,' + Buffer.from(compiled).toString('base64')
}

const rendererUrl = await transpileToDataUrl('../src/lib/label-renderer.ts')
const printerClientUrl = await transpileToDataUrl('../src/lib/printer-client.ts', [
  [
    /import\s+\{[^}]+\}\s+from\s+'@mmote\/niimbluelib'/,
    [
      'class NiimbotBluetoothClient {};',
      'class NiimbotSerialClient {};',
      'const LabelType = { Invalid: 0, WithGaps: 1, Black: 2, Continuous: 3, Perforated: 4, Transparent: 5, PvcTag: 6, BlackMarkGap: 10, HeatShrinkTube: 11 };',
      'const PacketGenerator = {',
      '  setDensity: (density) => ({ kind: "setDensity", density }),',
      '  setLabelType: (labelType) => ({ kind: "setLabelType", labelType }),',
      '  printStart7b: (totalPages, color) => ({ kind: "printStart7b", totalPages, color }),',
      '  pageStart: () => ({ kind: "pageStart" }),',
      '  setPageSize6b: (rows, cols, quantity) => ({ kind: "setPageSize6b", rows, cols, quantity }),',
      '  writeImageData: (image, options) => Array.from({ length: Math.max(1, image?.rows ?? 1) }, (_, row) => ({ kind: "imageRow", row, printheadPixels: options?.printheadPixels })),',
      '  pageEnd: () => ({ kind: "pageEnd" }),',
      '};',
      'const ImageEncoder = { encodeCanvas: (canvas, pageColor, printDirection) => { const dir = printDirection ?? pageColor; const cols = dir === "left" ? (canvas?.height ?? 0) : (canvas?.width ?? 0); const rows = dir === "left" ? (canvas?.width ?? 0) : (canvas?.height ?? 0); return { cols, rows }; } };',
    ].join(' '),
  ],
  [
    /import\s+\{[^}]+\}\s+from\s+'\.\/label-renderer'/,
    `import { B1_MAX_PRINT_WIDTH, prepareB1PrintBitmap, resolveB1CalibrationOffsets } from '${rendererUrl}'; const bitmapToCanvas = (bitmap, width, height) => ({ bitmap, width, height });`,
  ],
])

const labelUrl = await transpileToDataUrl('../src/types/label.ts')
const ptBrUrl = await transpileToDataUrl('../src/i18n/pt-BR.ts')
const mdiStubUrl =
  'data:text/javascript;base64,' +
  Buffer.from(
    [
      'export const mdiBattery = "battery";',
      'export const mdiBattery10 = "battery-10";',
      'export const mdiBattery30 = "battery-30";',
      'export const mdiBattery50 = "battery-50";',
      'export const mdiBattery70 = "battery-70";',
      'export const mdiBattery90 = "battery-90";',
      'export const mdiBatteryAlertVariantOutline = "battery-alert";',
      'export const mdiBatteryUnknown = "battery-unknown";',
    ].join('\n'),
  ).toString('base64')

const telemetryHelpersUrl = await transpileToDataUrl('../src/lib/printer-telemetry.ts', [
  [/from '@mdi\/js'/g, `from '${mdiStubUrl}'`],
  [/from '\.\.\/types\/label'/g, `from '${labelUrl}'`],
  [/from '\.\.\/i18n\/pt-BR'/g, `from '${ptBrUrl}'`],
])

const {
  PrinterClient,
  PrinterClientError,
  normalizeBatteryPercent,
  normalizeCombinedRfidInfo,
} = await import(printerClientUrl)
const telemetryHelpers = await import(telemetryHelpersUrl)
const { ptBR } = await import(ptBrUrl)

class TelemetryMockTransport {
  deviceName
  connected = false
  heartbeatAutoStart = true
  heartbeatStarted = false
  setHeartbeatAutoStartCalls = []
  startHeartbeatCalls = 0
  stopHeartbeatCalls = 0
  disconnectCalls = 0
  fetchRfidCalls = 0
  callLog = []
  listeners = new Map()
  onConnectEmit = null
  rfidFetchImpl = null
  protocol

  constructor(deviceName) {
    this.deviceName = deviceName
    this.protocol = {
      send: async (packet) => {
        this.callLog.push(`send:${packet?.kind ?? 'packet'}`)
        return {}
      },
      getPrintStatus: async () => {
        this.callLog.push('getPrintStatus')
        return { page: 1, pagePrintProgress: 100, pageFeedProgress: 100 }
      },
      setPacketTimeout: () => {},
      setDefaultPacketTimeout: () => {},
      printEnd: async () => {
        this.callLog.push('printEnd')
        return true
      },
    }
  }

  getModelMetadata() {
    return { printheadPixels: 384 }
  }

  on(event, listener) {
    const list = this.listeners.get(event) ?? []
    list.push(listener)
    this.listeners.set(event, list)
  }

  off(event, listener) {
    const list = this.listeners.get(event) ?? []
    this.listeners.set(event, list.filter((fn) => fn !== listener))
  }

  emit(event, payload) {
    for (const listener of [...(this.listeners.get(event) ?? [])]) {
      listener(payload)
    }
  }

  isConnected() {
    return this.connected
  }

  setHeartbeatAutoStart(value) {
    this.heartbeatAutoStart = Boolean(value)
    this.setHeartbeatAutoStartCalls.push(this.heartbeatAutoStart)
  }

  isHeartbeatStarted() {
    // Mirrors @mmote/niimbluelib@0.49.1 AbstractClient.isHeartbeatStarted()
    // where `this.heartbeatTimer === undefined` returns inverted values.
    return !this.heartbeatStarted
  }

  startHeartbeat() {
    this.heartbeatStarted = true
    this.startHeartbeatCalls += 1
    this.callLog.push('startHeartbeat')
  }

  stopHeartbeat() {
    this.heartbeatStarted = false
    this.stopHeartbeatCalls += 1
    this.callLog.push('stopHeartbeat')
  }

  async connect() {
    this.connected = true
    if (this.heartbeatAutoStart) {
      this.startHeartbeat()
    }
    if (this.onConnectEmit) {
      this.onConnectEmit(this)
    }
    return { deviceName: this.deviceName }
  }

  async disconnect() {
    this.disconnectCalls += 1
    this.connected = false
  }

  async fetchRfidInfo() {
    this.fetchRfidCalls += 1
    if (this.rfidFetchImpl) {
      return this.rfidFetchImpl()
    }
    return {}
  }
}

test('PrinterClient subscribes to printerinfofetched, heartbeat, heartbeatfailed, and rfidinfofetched, starts heartbeat on connect, and clears telemetry on disconnect', async () => {
  const ble = new TelemetryMockTransport('B1-Telemetry')
  ble.onConnectEmit = (transport) => {
    transport.emit('printerinfofetched', {
      info: {
        hardwareVersion: '1.2',
        softwareVersion: '4.56',
        serial: 'SN-B1-001',
        modelId: 512,
        batteryPercents: 80,
      },
    })
    transport.emit('rfidinfofetched', {
      info: {
        labelRfidInfo: {
          tagPresent: true,
          uuid: 'rfid-1',
          barCode: 'BC-1',
          serialNumber: 'RS-1',
          allPaper: 230,
          usedPaper: 30,
          consumablesType: 3,
        },
        paperInfo: {
          valid: true,
          paperWidth: 40,
          paperHeight: 20,
          paperType: 3,
        },
      },
    })
  }

  const client = new PrinterClient({
    createBluetoothClient: () => ble,
  })

  const snapshots = []
  const unsubscribe = client.subscribeTelemetry((snapshot) => snapshots.push(snapshot))

  await client.connectBluetooth()

  assert.deepEqual(ble.setHeartbeatAutoStartCalls, [false])
  assert.equal(ble.startHeartbeatCalls, 1)
  assert.equal(ble.heartbeatStarted, true)
  assert.equal(ble.isHeartbeatStarted(), false)

  const afterConnect = client.getTelemetry()
  assert.equal(afterConnect.hardwareVersion, '1.2')
  assert.equal(afterConnect.softwareVersion, '4.56')
  assert.equal(afterConnect.batteryPercent, 80)
  assert.equal(afterConnect.heartbeatHealthy, true)
  assert.equal(afterConnect.rfid?.tagPresent, true)
  assert.equal(afterConnect.rfid?.allPaper, 230)
  assert.equal(afterConnect.rfid?.usedPaper, 30)
  assert.equal(afterConnect.rfid?.remainingPaper, 200)
  assert.equal(afterConnect.rfid?.consumablesType, 3)
  assert.equal(afterConnect.rfid?.paperWidthMm, 40)
  assert.equal(afterConnect.rfid?.paperHeightMm, 20)

  // Heartbeat updates battery and health
  ble.emit('heartbeat', { data: { batteryPercents: 72, paperInserted: true, lidClosed: true } })
  assert.equal(client.getTelemetry().batteryPercent, 72)
  assert.equal(client.getTelemetry().heartbeatHealthy, true)
  assert.equal(client.getTelemetry().paperInserted, true)
  assert.equal(client.getTelemetry().lidClosed, true)

  // Heartbeat failure switches to warning state until healthy heartbeat resumes
  ble.emit('heartbeatfailed', { failedAttempts: 2 })
  assert.equal(client.getTelemetry().heartbeatHealthy, false)
  assert.equal(client.getTelemetry().heartbeatFailedAttempts, 2)

  ble.emit('heartbeat', { data: { batteryPercents: 70 } })
  assert.equal(client.getTelemetry().heartbeatHealthy, true)
  assert.equal(client.getTelemetry().heartbeatFailedAttempts, 0)
  assert.equal(client.getTelemetry().batteryPercent, 70)

  // Missing RFID tag (tagPresent: false) clears stale roll counts & dimensions
  ble.emit('rfidinfofetched', {
    info: {
      labelRfidInfo: { tagPresent: false },
    },
  })
  assert.deepEqual(client.getTelemetry().rfid, { tagPresent: false })

  // Disconnect stops heartbeat and clears all telemetry
  await client.disconnect()
  assert.equal(ble.stopHeartbeatCalls, 1)
  assert.equal(ble.heartbeatStarted, false)
  const afterDisconnect = client.getTelemetry()
  assert.equal(afterDisconnect.batteryPercent, null)
  assert.equal(afterDisconnect.rfid, null)
  assert.equal(afterDisconnect.hardwareVersion, null)
  assert.equal(afterDisconnect.heartbeatHealthy, true)
  assert.ok(snapshots.length >= 6)

  unsubscribe()
})

test('PrinterClient.refreshRfidInfo handles success and non-fatal errors without blocking printing', async () => {
  const serial = new TelemetryMockTransport('B1-USB')
  let shouldFail = false
  serial.rfidFetchImpl = async () => {
    if (shouldFail) throw new Error('RFID timeout')
    return {
      labelRfidInfo: {
        tagPresent: true,
        allPaper: 100,
        usedPaper: 42,
        consumablesType: 5,
      },
      paperInfo: {
        valid: true,
        paperWidth: 50,
        paperHeight: 30,
      },
    }
  }

  const client = new PrinterClient({
    createSerialClient: () => serial,
    statusPollIntervalMs: 5,
  })
  await client.connectSerial()
  assert.deepEqual(serial.setHeartbeatAutoStartCalls, [false])
  assert.equal(serial.startHeartbeatCalls, 1)
  assert.equal(serial.heartbeatStarted, true)
  assert.equal(serial.isHeartbeatStarted(), false)

  const summary = await client.refreshRfidInfo()
  assert.equal(summary?.tagPresent, true)
  assert.equal(summary?.remainingPaper, 58)
  assert.equal(summary?.consumablesType, 5)
  assert.equal(client.getTelemetry().rfidLoading, false)
  assert.equal(client.getTelemetry().rfidError, false)

  // Non-fatal failure sets rfidError but does not throw or block printing
  shouldFail = true
  const failed = await client.refreshRfidInfo()
  assert.equal(failed, null)
  assert.equal(client.getTelemetry().rfidLoading, false)
  assert.equal(client.getTelemetry().rfidError, true)

  // Printing still works after RFID read failure
  await client.print(new Uint8Array(16).fill(255), 4, 4, { density: 3, quantity: 1 })
})

test('PrinterClient.print pauses heartbeat before sending packets and resumes after success, cancellation, and error, but not after mid-job disconnect', async () => {
  const transport = new TelemetryMockTransport('B1-PrintHeartbeat')
  const client = new PrinterClient({
    createBluetoothClient: () => transport,
    statusPollIntervalMs: 5,
  })
  await client.connectBluetooth()
  transport.callLog.length = 0

  // 1. Success path: stopHeartbeat -> send:setDensity -> ... -> printEnd -> startHeartbeat
  await client.print(new Uint8Array(16).fill(255), 4, 4, { density: 3, quantity: 1 })
  assert.equal(transport.callLog[0], 'stopHeartbeat')
  assert.equal(transport.callLog[1], 'send:setDensity')
  assert.equal(transport.callLog[transport.callLog.length - 2], 'printEnd')
  assert.equal(transport.callLog[transport.callLog.length - 1], 'startHeartbeat')
  assert.equal(transport.heartbeatStarted, true)

  // 2. Error path: resumes heartbeat in finally
  transport.callLog.length = 0
  const originalSend = transport.protocol.send
  transport.protocol.send = async (packet) => {
    transport.callLog.push(`send:${packet?.kind ?? 'packet'}`)
    throw new Error('Cover open')
  }
  await assert.rejects(
    () => client.print(new Uint8Array(16).fill(255), 4, 4, { density: 3, quantity: 1 }),
    /Cover open/,
  )
  assert.equal(transport.callLog[0], 'stopHeartbeat')
  assert.equal(transport.callLog[transport.callLog.length - 1], 'startHeartbeat')
  assert.equal(transport.heartbeatStarted, true)

  // 3. Cancellation path: resumes heartbeat in finally if still connected
  transport.callLog.length = 0
  transport.protocol.send = originalSend
  transport.protocol.getPrintStatus = async () => {
    transport.callLog.push('getPrintStatus')
    return { page: 0, pagePrintProgress: 20, pageFeedProgress: 0 }
  }
  const controller = new AbortController()
  const printPromise = client.print(
    new Uint8Array(16).fill(255),
    4,
    4,
    { density: 3, quantity: 1 },
    { signal: controller.signal },
  )
  await new Promise((r) => setTimeout(r, 15))
  controller.abort()
  await assert.rejects(
    () => printPromise,
    (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED',
  )
  assert.equal(transport.callLog[0], 'stopHeartbeat')
  assert.equal(transport.callLog[transport.callLog.length - 1], 'startHeartbeat')
  assert.equal(transport.heartbeatStarted, true)

  // 4. Mid-job disconnect: must NOT restart heartbeat after disconnect
  transport.callLog.length = 0
  const disconnectedPrint = client.print(new Uint8Array(16).fill(255), 4, 4, { density: 3, quantity: 1 })
  await new Promise((r) => setTimeout(r, 15))
  transport.connected = false
  transport.emit('disconnect')
  await assert.rejects(
    () => disconnectedPrint,
    (err) => err instanceof PrinterClientError && err.code === 'PRINTER_NOT_CONNECTED',
  )
  assert.equal(transport.heartbeatStarted, false)
  assert.ok(!transport.callLog.includes('startHeartbeat'))
})

test('@mmote/niimbluelib@0.49.1 contract: NiimbotAbstractClient.isHeartbeatStarted() returns inverted state', () => {
  class ContractClient extends NiimbotAbstractClient {
    async connect() {
      return { deviceName: 'Contract-B1' }
    }
    async disconnect() {}
    isConnected() {
      return true
    }
    async sendPacketWaitResponse() {
      throw new Error('not used in contract test')
    }
    async sendRaw() {}
  }

  const client = new ContractClient()
  client.setHeartbeatInterval(60_000)
  try {
    assert.equal(client.isHeartbeatStarted(), true)
    client.startHeartbeat()
    assert.equal(client.isHeartbeatStarted(), false)
    client.stopHeartbeat()
    assert.equal(client.isHeartbeatStarted(), true)
  } finally {
    client.stopHeartbeat()
  }
})

test('PrinterClient keeps heartbeat active and refreshes RFID counts across consecutive Bluetooth and Serial prints', async () => {
  for (const mode of ['bluetooth', 'serial']) {
    const transport = new TelemetryMockTransport(`B1-${mode}`)
    let usedPaper = 30
    transport.rfidFetchImpl = async () => {
      usedPaper += 1
      return {
        labelRfidInfo: {
          tagPresent: true,
          allPaper: 230,
          usedPaper,
          consumablesType: 1,
        },
        paperInfo: {
          valid: true,
          paperWidth: 50,
          paperHeight: 30,
        },
      }
    }

    const client = new PrinterClient({
      createBluetoothClient: () => transport,
      createSerialClient: () => transport,
      statusPollIntervalMs: 5,
    })

    if (mode === 'bluetooth') {
      await client.connectBluetooth()
    } else {
      await client.connectSerial()
    }

    assert.deepEqual(transport.setHeartbeatAutoStartCalls, [false])
    assert.equal(transport.startHeartbeatCalls, 1)
    assert.equal(transport.heartbeatStarted, true)
    assert.equal(transport.isHeartbeatStarted(), false)
    assert.equal(transport.fetchRfidCalls, 0)

    // Print #1
    await client.print(new Uint8Array(16).fill(255), 4, 4, { density: 3, quantity: 1 })
    assert.equal(transport.heartbeatStarted, true)
    assert.equal(transport.startHeartbeatCalls, 2)
    assert.equal(transport.fetchRfidCalls, 1)
    assert.equal(client.getTelemetry().rfid?.usedPaper, 31)
    assert.equal(client.getTelemetry().rfid?.remainingPaper, 199)
    assert.equal(client.getTelemetry().rfidError, false)

    // Print #2
    await client.print(new Uint8Array(16).fill(255), 4, 4, { density: 3, quantity: 1 })
    assert.equal(transport.heartbeatStarted, true)
    assert.equal(transport.startHeartbeatCalls, 3)
    assert.equal(transport.fetchRfidCalls, 2)
    assert.equal(client.getTelemetry().rfid?.usedPaper, 32)
    assert.equal(client.getTelemetry().rfid?.remainingPaper, 198)
    assert.equal(client.getTelemetry().rfidError, false)

    // Print #3 with failing post-print RFID read: non-fatal, sets rfidError, still resumes heartbeat
    transport.rfidFetchImpl = async () => {
      throw new Error('RFID read timeout')
    }
    await client.print(new Uint8Array(16).fill(255), 4, 4, { density: 3, quantity: 1 })
    assert.equal(transport.heartbeatStarted, true)
    assert.equal(transport.startHeartbeatCalls, 4)
    assert.equal(transport.fetchRfidCalls, 3)
    assert.equal(client.getTelemetry().rfidError, true)
    assert.equal(client.getTelemetry().rfidLoading, false)

    await client.disconnect()
    assert.equal(transport.heartbeatStarted, false)
  }
})

test('PrinterClient stops heartbeat on superseded connection without clearing active transport heartbeat state', async () => {
  let resolveSlowBle
  const slowBle = new TelemetryMockTransport('Slow-BLE')
  slowBle.connect = () =>
    new Promise((resolve) => {
      resolveSlowBle = () => {
        slowBle.connected = true
        resolve({ deviceName: 'Slow-BLE' })
      }
    })
  const fastBle = new TelemetryMockTransport('Fast-BLE')
  let bleCall = 0

  const client = new PrinterClient({
    createBluetoothClient: () => (bleCall++ === 0 ? slowBle : fastBle),
    statusPollIntervalMs: 5,
  })

  const supersededPromise = client.connectBluetooth()
  await client.connectBluetooth()
  assert.equal(fastBle.heartbeatStarted, true)
  assert.equal(fastBle.startHeartbeatCalls, 1)

  resolveSlowBle()
  await assert.rejects(
    () => supersededPromise,
    (err) => err instanceof PrinterClientError && err.code === 'BLUETOOTH_CONNECTION_SUPERSEDED',
  )
  assert.equal(slowBle.heartbeatStarted, false)
  assert.equal(slowBle.stopHeartbeatCalls, 1)

  // Active fastBle must retain its local heartbeat state across subsequent prints
  assert.equal(fastBle.heartbeatStarted, true)
  await client.print(new Uint8Array(16).fill(255), 4, 4, { density: 3, quantity: 1 })
  assert.equal(fastBle.heartbeatStarted, true)
  assert.equal(fastBle.startHeartbeatCalls, 2)
})

test('normalizeBatteryPercent and normalizeCombinedRfidInfo handle 0.49.1 and legacy payloads cleanly', () => {
  assert.equal(normalizeBatteryPercent({ batteryPercents: 84.6 }), 85)
  assert.equal(normalizeBatteryPercent({ chargeLevel: 3 }), 75)
  assert.equal(normalizeBatteryPercent({ charge: 4 }), 100)
  assert.equal(normalizeBatteryPercent({}), null)

  assert.deepEqual(
    normalizeCombinedRfidInfo({ labelRfidInfo: { tagPresent: false }, paperInfo: { valid: true, paperWidth: 50, paperHeight: 30 } }),
    { tagPresent: false },
  )
  const valid = normalizeCombinedRfidInfo({
    labelRfidInfo: { tagPresent: true, allPaper: 150, usedPaper: 160, consumablesType: 1 },
    paperInfo: { valid: true, paperWidth: 40, paperHeight: 20 },
  })
  assert.equal(valid.remainingPaper, 0)
  assert.equal(valid.paperWidthMm, 40)
  assert.equal(valid.paperHeightMm, 20)
})

test('resolveRfidProfileMatch matches built-in, saved custom, or inline custom profile and checks B1 48 mm printhead guardrail', () => {
  // 1. Built-in profile match (50x30)
  const builtIn = telemetryHelpers.resolveRfidProfileMatch(50, 30, [], 'top')
  assert.equal(builtIn.profileId, 'simple-50x30')
  assert.equal(builtIn.matchedExisting, true)
  assert.equal(builtIn.exceedsPrinthead, false)

  // 2. Saved custom profile match
  const savedProfiles = [
    {
      id: 'custom-preset-abc',
      name: '40×20 Envio',
      type: 'simple',
      canvasSize: { w: 320, h: 160 },
      labelType: 1,
      printDirection: 'top',
      custom: true,
      widthMm: 40,
      heightMm: 20,
    },
  ]
  const savedMatch = telemetryHelpers.resolveRfidProfileMatch(40, 20, savedProfiles, 'top')
  assert.equal(savedMatch.profileId, 'custom-preset-abc')
  assert.equal(savedMatch.matchedExisting, true)
  assert.equal(savedMatch.matchedName, '40×20 Envio')

  // 3. Inline custom profile within B1 limit
  const inlineOk = telemetryHelpers.resolveRfidProfileMatch(35, 25, [], 'top')
  assert.equal(inlineOk.profileId, 'custom-35x25-top')
  assert.equal(inlineOk.matchedExisting, false)
  assert.equal(inlineOk.exceedsPrinthead, false)

  // 4. Inline custom profile exceeding 48 mm transverse width in 'top' direction (suggests 'left')
  const inlineExceeds = telemetryHelpers.resolveRfidProfileMatch(60, 30, [], 'top')
  assert.equal(inlineExceeds.profileId, 'custom-60x30-top')
  assert.equal(inlineExceeds.matchedExisting, false)
  assert.equal(inlineExceeds.exceedsPrinthead, true)
  assert.equal(inlineExceeds.alternateDirectionFits, true)
  assert.equal(inlineExceeds.alternateDirection, 'left')

  // 5. Both axes exceed 48 mm
  const bothExceed = telemetryHelpers.resolveRfidProfileMatch(60, 55, [], 'top')
  assert.equal(bothExceed.exceedsPrinthead, true)
  assert.equal(bothExceed.alternateDirectionFits, false)

  // 6. 30x30 mm roll with no saved presets skips built-in double-30x15 and falls back to inline simple custom
  const roll30x30 = telemetryHelpers.resolveRfidProfileMatch(30, 30, [], 'top')
  assert.equal(roll30x30.profileId, 'custom-30x30-top')
  assert.equal(roll30x30.matchedExisting, false)
  assert.equal(roll30x30.exceedsPrinthead, false)

  // 7. 80x30 mm roll with no saved presets skips built-in cable-40x30 and preserves B1 48 mm guardrail
  const roll80x30 = telemetryHelpers.resolveRfidProfileMatch(80, 30, [], 'top')
  assert.equal(roll80x30.profileId, 'custom-80x30-top')
  assert.equal(roll80x30.matchedExisting, false)
  assert.equal(roll80x30.exceedsPrinthead, true)
  assert.equal(roll80x30.alternateDirectionFits, true)
  assert.equal(roll80x30.alternateDirection, 'left')

  // 8. Saved simple custom presets override 30x30, 80x30, and 50x30 built-ins
  const overrideProfiles = [
    {
      id: 'custom-30x30-preset',
      name: '30×30 Simples',
      type: 'simple',
      canvasSize: { w: 240, h: 240 },
      labelType: 1,
      printDirection: 'top',
      custom: true,
      widthMm: 30,
      heightMm: 30,
    },
    {
      id: 'custom-80x30-preset',
      name: '80×30 Faixa',
      type: 'simple',
      canvasSize: { w: 640, h: 240 },
      labelType: 1,
      printDirection: 'left',
      custom: true,
      widthMm: 80,
      heightMm: 30,
    },
    {
      id: 'custom-50x30-preset',
      name: '50×30 Loja',
      type: 'simple',
      canvasSize: { w: 400, h: 240 },
      labelType: 1,
      printDirection: 'top',
      custom: true,
      widthMm: 50,
      heightMm: 30,
    },
  ]

  const custom30x30 = telemetryHelpers.resolveRfidProfileMatch(30, 30, overrideProfiles, 'top')
  assert.equal(custom30x30.profileId, 'custom-30x30-preset')
  assert.equal(custom30x30.matchedExisting, true)
  assert.equal(custom30x30.matchedName, '30×30 Simples')
  assert.equal(custom30x30.exceedsPrinthead, false)

  const custom80x30 = telemetryHelpers.resolveRfidProfileMatch(80, 30, overrideProfiles, 'top')
  assert.equal(custom80x30.profileId, 'custom-80x30-preset')
  assert.equal(custom80x30.matchedExisting, true)
  assert.equal(custom80x30.matchedName, '80×30 Faixa')
  assert.equal(custom80x30.printDirection, 'left')
  assert.equal(custom80x30.exceedsPrinthead, false)

  const custom50x30 = telemetryHelpers.resolveRfidProfileMatch(50, 30, overrideProfiles, 'top')
  assert.equal(custom50x30.profileId, 'custom-50x30-preset')
  assert.equal(custom50x30.matchedExisting, true)
  assert.equal(custom50x30.matchedName, '50×30 Loja')

  // 9. Non-simple custom profiles (double / cable) are skipped during RFID matching
  const nonSimpleCustomProfiles = [
    {
      id: 'custom-double-30x30',
      name: '30×30 Dupla Custom',
      type: 'double',
      canvasSize: { w: 240, h: 240 },
      labelType: 1,
      printDirection: 'top',
      custom: true,
      widthMm: 30,
      heightMm: 30,
    },
    {
      id: 'custom-cable-80x30',
      name: '80×30 Cabo Custom',
      type: 'cable',
      canvasSize: { w: 640, h: 240 },
      labelType: 1,
      printDirection: 'left',
      custom: true,
      widthMm: 80,
      heightMm: 30,
    },
    {
      id: 'custom-double-50x30',
      name: '50×30 Dupla Custom',
      type: 'double',
      canvasSize: { w: 400, h: 240 },
      labelType: 1,
      printDirection: 'top',
      custom: true,
      widthMm: 50,
      heightMm: 30,
    },
  ]

  const skipDouble30x30 = telemetryHelpers.resolveRfidProfileMatch(30, 30, nonSimpleCustomProfiles, 'top')
  assert.equal(skipDouble30x30.profileId, 'custom-30x30-top')
  assert.equal(skipDouble30x30.matchedExisting, false)

  const skipCable80x30 = telemetryHelpers.resolveRfidProfileMatch(80, 30, nonSimpleCustomProfiles, 'top')
  assert.equal(skipCable80x30.profileId, 'custom-80x30-top')
  assert.equal(skipCable80x30.matchedExisting, false)
  assert.equal(skipCable80x30.exceedsPrinthead, true)
  assert.equal(skipCable80x30.alternateDirectionFits, true)
  assert.equal(skipCable80x30.alternateDirection, 'left')

  const skipDouble50x30 = telemetryHelpers.resolveRfidProfileMatch(50, 30, nonSimpleCustomProfiles, 'top')
  assert.equal(skipDouble50x30.profileId, 'simple-50x30')
  assert.equal(skipDouble50x30.matchedExisting, true)

  // 10. Optional RFID media type is encoded in newly generated inline custom profile IDs
  const inlineBlackMark = telemetryHelpers.resolveRfidProfileMatch(35, 25, [], 'top', 2)
  assert.equal(inlineBlackMark.profileId, 'custom-35x25-top-t2')
  const inlineTransparent = telemetryHelpers.resolveRfidProfileMatch(35, 25, [], 'left', 5)
  assert.equal(inlineTransparent.profileId, 'custom-35x25-left-t5')
  const inlineGap = telemetryHelpers.resolveRfidProfileMatch(35, 25, [], 'top', 1)
  assert.equal(inlineGap.profileId, 'custom-35x25-top')
  const inlineUnsupported = telemetryHelpers.resolveRfidProfileMatch(35, 25, [], 'top', 3)
  assert.equal(inlineUnsupported.profileId, 'custom-35x25-top')
})

test('resolveEffectiveLabelType pre-fills from RFID consumablesType and preserves manual override', () => {
  // Pre-fills from RFID when manual override is absent
  assert.equal(
    telemetryHelpers.resolveEffectiveLabelType({
      manualOverride: null,
      rfidConsumablesType: 3,
      profileLabelType: 1,
    }),
    3,
  )

  // Keeps manual override intact even when RFID changes
  assert.equal(
    telemetryHelpers.resolveEffectiveLabelType({
      manualOverride: 5,
      rfidConsumablesType: 3,
      profileLabelType: 1,
    }),
    5,
  )

  // Falls back to profile labelType when RFID is absent
  assert.equal(
    telemetryHelpers.resolveEffectiveLabelType({
      manualOverride: null,
      rfidConsumablesType: undefined,
      profileLabelType: 2,
    }),
    2,
  )
})

test('PrinterPanel, LabelSettings, PrintDialog, and pt-BR expose required telemetry, heartbeat warning, and one-click RFID sizing UI', async () => {
  const printerPanelSrc = await readFile(
    new URL('../src/components/printer/PrinterPanel.tsx', import.meta.url),
    'utf8',
  )
  const labelSettingsSrc = await readFile(
    new URL('../src/components/designer/LabelSettings.tsx', import.meta.url),
    'utf8',
  )
  const printDialogSrc = await readFile(
    new URL('../src/components/printer/PrintDialog.tsx', import.meta.url),
    'utf8',
  )

  // PrinterPanel inline + header battery & heartbeat warning & popover
  assert.match(printerPanelSrc, /data-testid="inline-printer-battery"/)
  assert.match(printerPanelSrc, /data-testid="inline-heartbeat-warning"/)
  assert.match(printerPanelSrc, /data-testid="header-printer-battery"/)
  assert.match(printerPanelSrc, /data-testid="header-heartbeat-warning"/)
  assert.match(printerPanelSrc, /data-testid="printer-details-popover"/)
  assert.match(printerPanelSrc, /data-testid="popover-refresh-rfid-btn"/)
  assert.match(printerPanelSrc, /data-testid="popover-apply-rfid-size-btn"/)
  assert.match(printerPanelSrc, /ptBR\.printer\.rfidNoTag/)

  // LabelSettings RFID card & one-click apply (never auto-resizes in useEffect)
  assert.match(labelSettingsSrc, /data-testid="label-settings-rfid-card"/)
  assert.match(labelSettingsSrc, /data-testid="apply-rfid-dimensions-btn"/)
  assert.match(labelSettingsSrc, /resolveRfidProfileMatch/)
  assert.doesNotMatch(labelSettingsSrc, /useEffect[\s\S]*?onProfileChange/)

  // PrintDialog labelType pre-fill with manual override state
  assert.match(printDialogSrc, /const \[manualLabelType, setManualLabelType\] = useState<number \| null>\(null\)/)
  assert.match(printDialogSrc, /resolveEffectiveLabelType/)
  assert.match(printDialogSrc, /data-testid="print-dialog-label-type"/)

  // pt-BR strings present
  assert.equal(typeof ptBR.printer.heartbeatWarning, 'string')
  assert.equal(typeof ptBR.printer.rfidNoTag, 'string')
  assert.equal(telemetryHelpers.getConsumablesTypeLabel(1), ptBR.printer.consumablesTypes.withGaps)
  assert.equal(telemetryHelpers.getConsumablesTypeLabel(3), ptBR.printer.consumablesTypes.continuous)
})
