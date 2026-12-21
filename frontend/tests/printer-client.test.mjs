import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const rendererSource = await readFile(new URL('../src/lib/label-renderer.ts', import.meta.url), 'utf8')
const rendererJs = transpileModule(rendererSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText
const rendererUrl = 'data:text/javascript;base64,' + Buffer.from(rendererJs).toString('base64')
const realRenderer = await import(rendererUrl)

const source = await readFile(new URL('../src/lib/printer-client.ts', import.meta.url), 'utf8')
const stubbedSource = source
  .replace(
    /import\s+\{[^}]+\}\s+from\s+'@mmote\/niimbluelib'/,
    'export const __encodedCanvases = []; export const __encoderOverride = { cols: null }; class NiimbotBluetoothClient {}; class NiimbotSerialClient {}; const ImageEncoder = { encodeCanvas: (canvas, printDirection) => { __encodedCanvases.push({ bitmap: canvas?.bitmap, width: canvas?.width ?? 0, height: canvas?.height ?? 0, printDirection }); const defaultCols = printDirection === "left" ? (canvas?.height ?? 0) : (canvas?.width ?? 0); return { cols: __encoderOverride.cols ?? defaultCols, rows: printDirection === "left" ? (canvas?.width ?? 0) : (canvas?.height ?? 0) }; } };'
  )
  .replace(
    /import\s+\{[^}]+\}\s+from\s+'\.\/label-renderer'/,
    `import { B1_MAX_PRINT_WIDTH, prepareB1PrintBitmap as __realPrepareB1PrintBitmap, resolveB1CalibrationOffsets } from '${rendererUrl}'; export const __prepareCalls = []; const bitmapToCanvas = (bitmap, width, height) => ({ bitmap, width, height }); const prepareB1PrintBitmap = (input) => { __prepareCalls.push(input); return __realPrepareB1PrintBitmap(input); };`
  )

const compiled = transpileModule(stubbedSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText

const { PrinterClient, PrinterClientError, __prepareCalls, __encodedCanvases, __encoderOverride } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled).toString('base64')
)

class MockTransportClient {
  deviceName
  connected = false
  disconnectCalls = 0
  listeners = new Map()

  constructor(deviceName) {
    this.deviceName = deviceName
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

  listenerCount(event) {
    return (this.listeners.get(event) ?? []).length
  }

  isConnected() {
    return this.connected
  }

  async connect() {
    this.connected = true
    return { deviceName: this.deviceName }
  }

  async disconnect() {
    this.disconnectCalls += 1
    this.connected = false
  }

  abstraction = {
    newPrintTask: () => ({
      printInit: async () => {},
      printPage: async () => {},
      waitForPageFinished: async () => {},
      waitForFinished: async () => {},
    }),
    printEnd: async () => {},
  }
}

test('PrinterClient switches Bluetooth -> Serial -> Bluetooth, disconnects prior transports, and ignores stale disconnects', async () => {
  const bleInstances = []
  const serialInstances = []

  const client = new PrinterClient({
    createBluetoothClient: () => {
      const inst = new MockTransportClient(`BLE-${bleInstances.length + 1}`)
      bleInstances.push(inst)
      return inst
    },
    createSerialClient: () => {
      const inst = new MockTransportClient(`Serial-${serialInstances.length + 1}`)
      serialInstances.push(inst)
      return inst
    },
  })

  let disconnectCallbackCount = 0
  client.setDisconnectCallback(() => {
    disconnectCallbackCount += 1
  })

  // 1. Connect Bluetooth
  const bleName = await client.connectBluetooth()
  assert.equal(bleName, 'BLE-1')
  assert.deepEqual(client.getStatus(), {
    connected: true,
    deviceName: 'BLE-1',
    type: 'bluetooth',
  })

  // 2. Switch to Serial: BLE-1 must be disconnected
  const serialName = await client.connectSerial()
  assert.equal(serialName, 'Serial-1')
  assert.equal(bleInstances[0].disconnectCalls, 1)
  assert.deepEqual(client.getStatus(), {
    connected: true,
    deviceName: 'Serial-1',
    type: 'serial',
  })

  // Late disconnect event from replaced BLE-1 must be ignored
  bleInstances[0].emit('disconnect')
  assert.equal(disconnectCallbackCount, 0)
  assert.deepEqual(client.getStatus(), {
    connected: true,
    deviceName: 'Serial-1',
    type: 'serial',
  })

  // 3. Switch back to Bluetooth: Serial-1 must be disconnected
  const bleName2 = await client.connectBluetooth()
  assert.equal(bleName2, 'BLE-2')
  assert.equal(serialInstances[0].disconnectCalls, 1)
  assert.deepEqual(client.getStatus(), {
    connected: true,
    deviceName: 'BLE-2',
    type: 'bluetooth',
  })

  // Late disconnect event from replaced Serial-1 must be ignored
  serialInstances[0].emit('disconnect')
  assert.equal(disconnectCallbackCount, 0)
  assert.deepEqual(client.getStatus(), {
    connected: true,
    deviceName: 'BLE-2',
    type: 'bluetooth',
  })

  // 4. Genuine disconnect on active BLE-2 clears status and notifies callback
  bleInstances[1].connected = false
  bleInstances[1].emit('disconnect')
  assert.equal(disconnectCallbackCount, 1)
  assert.deepEqual(client.getStatus(), {
    connected: false,
    deviceName: null,
    type: null,
  })
})

test('PrinterClient same-transport reconnect ignores late disconnect from displaced client', async () => {
  const bleInstances = []
  const client = new PrinterClient({
    createBluetoothClient: () => {
      const inst = new MockTransportClient(`BLE-${bleInstances.length + 1}`)
      bleInstances.push(inst)
      return inst
    },
  })

  let disconnectCallbackCount = 0
  client.setDisconnectCallback(() => {
    disconnectCallbackCount += 1
  })

  await client.connectBluetooth()
  assert.equal(client.getStatus().deviceName, 'BLE-1')

  // Reconnect Bluetooth -> BLE-2 replaces BLE-1
  await client.connectBluetooth()
  assert.equal(bleInstances[0].disconnectCalls, 1)
  assert.deepEqual(client.getStatus(), {
    connected: true,
    deviceName: 'BLE-2',
    type: 'bluetooth',
  })

  // Late disconnect on BLE-1 must NOT drop BLE-2
  bleInstances[0].emit('disconnect')
  assert.equal(disconnectCallbackCount, 0)
  assert.deepEqual(client.getStatus(), {
    connected: true,
    deviceName: 'BLE-2',
    type: 'bluetooth',
  })
})

test('PrinterClient.print forwards offsetTransverseDots and offsetFeedDots into prepareB1PrintBitmap and encodes the shifted bitmap', async () => {
  __prepareCalls.length = 0
  __encodedCanvases.length = 0
  const client = new PrinterClient({
    createBluetoothClient: () => new MockTransportClient('BLE-Print'),
  })

  await client.connectBluetooth()

  const width = 400
  const height = 240
  const bitmap = new Uint8Array(width * height).fill(255)
  bitmap[50 * width + 100] = 0

  await client.print(bitmap, width, height, {
    density: 3,
    quantity: 1,
    printDirection: 'top',
    offsetTransverseDots: 8,
    offsetFeedDots: -4,
  })

  assert.equal(__prepareCalls.length, 1)
  assert.equal(__prepareCalls[0].printDirection, 'top')
  assert.equal(__prepareCalls[0].printHalf, 'both')
  assert.deepEqual(__prepareCalls[0].calibration, {
    offsetTransverseDots: 8,
    offsetFeedDots: -4,
  })

  const expected = realRenderer.prepareB1PrintBitmap({
    bitmap,
    width,
    height,
    printDirection: 'top',
    printHalf: 'both',
    calibration: { offsetTransverseDots: 8, offsetFeedDots: -4 },
  })
  assert.equal(__encodedCanvases.length, 1)
  assert.equal(__encodedCanvases[0].width, expected.width)
  assert.equal(__encodedCanvases[0].height, expected.height)
  assert.deepEqual(__encodedCanvases[0].bitmap, expected.bitmap)

  await client.print(bitmap, width, height, {
    density: 3,
    quantity: 1,
    printDirection: 'left',
    offsetTransverseDots: -6,
    offsetFeedDots: 12,
  })

  assert.equal(__prepareCalls.length, 2)
  assert.equal(__prepareCalls[1].printDirection, 'left')
  assert.deepEqual(__prepareCalls[1].calibration, {
    offsetTransverseDots: -6,
    offsetFeedDots: 12,
  })

  await client.print(bitmap, width, height, {
    density: 3,
    quantity: 1,
  })

  assert.equal(__prepareCalls.length, 3)
  assert.equal(__prepareCalls[2].printDirection, 'top')
  assert.deepEqual(__prepareCalls[2].calibration, {
    offsetTransverseDots: 0,
    offsetFeedDots: 0,
  })
})

test('PrinterClient throws typed PrinterClientError codes for disconnected, width overflow, and superseded connections', async () => {
  const client = new PrinterClient({
    createBluetoothClient: () => new MockTransportClient('BLE-Err'),
    createSerialClient: () => new MockTransportClient('Serial-Err'),
  })

  // 1. PRINTER_NOT_CONNECTED
  await assert.rejects(
    () => client.print(new Uint8Array(4), 2, 2, { density: 3, quantity: 1 }),
    (err) => err instanceof PrinterClientError && err.code === 'PRINTER_NOT_CONNECTED'
  )

  // 2. PRINT_WIDTH_EXCEEDED
  await client.connectBluetooth()
  const wideWidth = 384
  const wideHeight = 40
  __encoderOverride.cols = 420
  try {
    await assert.rejects(
      () =>
        client.print(new Uint8Array(wideWidth * wideHeight).fill(255), wideWidth, wideHeight, {
          density: 3,
          quantity: 1,
          printDirection: 'top',
        }),
      (err) =>
        err instanceof PrinterClientError &&
        err.code === 'PRINT_WIDTH_EXCEEDED' &&
        err.details?.widthDots === 420 &&
        err.details?.maxWidthDots === 384
    )
  } finally {
    __encoderOverride.cols = null
  }

  // 3. BLUETOOTH_CONNECTION_SUPERSEDED
  let resolveSlowBle
  const slowBle = new MockTransportClient('Slow-BLE')
  slowBle.connect = () =>
    new Promise((resolve) => {
      resolveSlowBle = () => {
        slowBle.connected = true
        resolve({ deviceName: 'Slow-BLE' })
      }
    })
  const fastBle = new MockTransportClient('Fast-BLE')
  let bleCall = 0
  const supersededBleClient = new PrinterClient({
    createBluetoothClient: () => (bleCall++ === 0 ? slowBle : fastBle),
  })
  const firstBlePromise = supersededBleClient.connectBluetooth()
  await supersededBleClient.connectBluetooth()
  resolveSlowBle()
  await assert.rejects(
    () => firstBlePromise,
    (err) => err instanceof PrinterClientError && err.code === 'BLUETOOTH_CONNECTION_SUPERSEDED'
  )

  // 4. SERIAL_CONNECTION_SUPERSEDED
  let resolveSlowSerial
  const slowSerial = new MockTransportClient('Slow-Serial')
  slowSerial.connect = () =>
    new Promise((resolve) => {
      resolveSlowSerial = () => {
        slowSerial.connected = true
        resolve({ deviceName: 'Slow-Serial' })
      }
    })
  const fastSerial = new MockTransportClient('Fast-Serial')
  let serialCall = 0
  const supersededSerialClient = new PrinterClient({
    createSerialClient: () => (serialCall++ === 0 ? slowSerial : fastSerial),
  })
  const firstSerialPromise = supersededSerialClient.connectSerial()
  await supersededSerialClient.connectSerial()
  resolveSlowSerial()
  await assert.rejects(
    () => firstSerialPromise,
    (err) => err instanceof PrinterClientError && err.code === 'SERIAL_CONNECTION_SUPERSEDED'
  )
})

test('PrinterClient.print forwards printpacketprogress and printprogress events and cleans up listeners across runs', async () => {
  const transport = new MockTransportClient('BLE-Progress')
  let printEndCalls = 0
  transport.abstraction = {
    newPrintTask: () => ({
      printInit: async () => {},
      printPage: async () => {
        transport.emit('printpacketprogress', { current: 5, total: 10 })
        transport.emit('printpacketprogress', { progress: 100 })
      },
      waitForPageFinished: async () => {},
      waitForFinished: async () => {
        transport.emit('printprogress', { page: 1, pagesTotal: 2, pagePrintProgress: 50, pageFeedProgress: 50 })
        transport.emit('printprogress', { page: 2, pagesTotal: 2, pagePrintProgress: 100, pageFeedProgress: 100 })
      },
    }),
    printEnd: async () => {
      printEndCalls += 1
    },
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
  })
  await client.connectBluetooth()

  const baselineDisconnectListeners = transport.listenerCount('disconnect')
  const eventsRun1 = []
  await client.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 2 }, {
    onProgress: (progress) => eventsRun1.push(progress),
  })

  assert.equal(printEndCalls, 1)
  assert.ok(eventsRun1.some((e) => e.phase === 'sending' && e.percent === 50))
  assert.ok(eventsRun1.some((e) => e.phase === 'sending' && e.percent === 100))
  assert.ok(eventsRun1.some((e) => e.phase === 'printing' && e.page === 1 && e.totalPages === 2 && e.percent === 25))
  assert.ok(eventsRun1.some((e) => e.phase === 'printing' && e.page === 2 && e.totalPages === 2 && e.percent === 100))

  // All temporary listeners must be removed in finally
  assert.equal(transport.listenerCount('printpacketprogress'), 0)
  assert.equal(transport.listenerCount('printprogress'), 0)
  assert.equal(transport.listenerCount('packetsent'), 0)
  assert.equal(transport.listenerCount('disconnect'), baselineDisconnectListeners)

  // Second run must not emit duplicate events
  const eventsRun2 = []
  await client.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 2 }, {
    onProgress: (progress) => eventsRun2.push(progress),
  })
  assert.equal(eventsRun2.length, eventsRun1.length)
  assert.equal(transport.listenerCount('printpacketprogress'), 0)
  assert.equal(transport.listenerCount('printprogress'), 0)
})

test('PrinterClient.print falls back to packetsent progress when printpacketprogress is not emitted', async () => {
  const transport = new MockTransportClient('BLE-PacketFallback')
  transport.abstraction = {
    newPrintTask: () => ({
      printInit: async () => {},
      printPage: async () => {
        transport.emit('packetsent', {})
        transport.emit('packetsent', {})
      },
      waitForPageFinished: async () => {},
      waitForFinished: async () => {
        transport.emit('printprogress', { page: 1, pagesTotal: 1, pagePrintProgress: 60, pageFeedProgress: 40 })
      },
    }),
    printEnd: async () => {},
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
  })
  await client.connectBluetooth()

  const events = []
  await client.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 1 }, {
    onProgress: (progress) => events.push(progress),
  })

  assert.ok(events.some((e) => e.phase === 'sending' && e.percent > 0))
  assert.ok(events.some((e) => e.phase === 'printing' && e.percent === 50))
  assert.equal(transport.listenerCount('packetsent'), 0)
})

test('PrinterClient supports pre-abort, mid-job AbortSignal cancel, and cancelPrint() invoking printEnd()', async () => {
  const transport = new MockTransportClient('BLE-Cancel')
  let printInitCalls = 0
  let printEndCalls = 0
  let releaseWaitForFinished

  transport.abstraction = {
    newPrintTask: () => ({
      printInit: async () => { printInitCalls += 1 },
      printPage: async () => {},
      waitForPageFinished: async () => {},
      waitForFinished: () => new Promise((resolve) => { releaseWaitForFinished = resolve }),
    }),
    printEnd: async () => {
      printEndCalls += 1
    },
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
  })
  await client.connectBluetooth()

  // 1. Pre-aborted signal rejects immediately without touching printTask
  const preAborted = new AbortController()
  preAborted.abort()
  await assert.rejects(
    () => client.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 1 }, { signal: preAborted.signal }),
    (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
  )
  assert.equal(printInitCalls, 0)
  assert.equal(printEndCalls, 0)

  // 2. Mid-job AbortSignal invokes printEnd() once and rejects with PRINT_CANCELLED
  const controller = new AbortController()
  const activePrint = client.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 5 }, {
    signal: controller.signal,
  })
  await new Promise((r) => setTimeout(r, 10))
  controller.abort()
  await assert.rejects(
    () => activePrint,
    (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
  )
  assert.equal(printEndCalls, 1)
  assert.equal(transport.listenerCount('printprogress'), 0)
  assert.equal(transport.listenerCount('printpacketprogress'), 0)
  releaseWaitForFinished?.()

  // 3. Direct cancelPrint() invokes printEnd() and rejects active print with PRINT_CANCELLED
  const activePrint2 = client.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 5 })
  await new Promise((r) => setTimeout(r, 10))
  await client.cancelPrint()
  await assert.rejects(
    () => activePrint2,
    (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
  )
  assert.equal(printEndCalls, 2)
  assert.equal(transport.listenerCount('printprogress'), 0)
  releaseWaitForFinished?.()
})

test('PrinterClient propagates errors when printer disconnects mid-job or printEnd fails during cancellation', async () => {
  const transport = new MockTransportClient('BLE-Failure')
  transport.abstraction = {
    newPrintTask: () => ({
      printInit: async () => {},
      printPage: async () => {},
      waitForPageFinished: async () => {},
      waitForFinished: () => new Promise(() => {}),
    }),
    printEnd: async () => {
      throw new Error('GATT Server is disconnected')
    },
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
  })
  await client.connectBluetooth()

  // 1. Cancellation failure surfaces actionable error instead of PRINT_CANCELLED
  const controller = new AbortController()
  const printPromise = client.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 3 }, {
    signal: controller.signal,
  })
  await new Promise((r) => setTimeout(r, 10))
  controller.abort()
  await assert.rejects(
    () => printPromise,
    /GATT Server is disconnected/
  )
  assert.equal(transport.listenerCount('printprogress'), 0)
  assert.equal(transport.listenerCount('printpacketprogress'), 0)

  // 2. Mid-job disconnect rejects with PRINTER_NOT_CONNECTED and cleans up listeners
  const baselineDisconnect = transport.listenerCount('disconnect')
  const printPromise2 = client.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 3 })
  await new Promise((r) => setTimeout(r, 10))
  transport.connected = false
  transport.emit('disconnect')
  await assert.rejects(
    () => printPromise2,
    (err) => err instanceof PrinterClientError && err.code === 'PRINTER_NOT_CONNECTED'
  )
  assert.equal(transport.listenerCount('printprogress'), 0)
  assert.equal(transport.listenerCount('disconnect'), baselineDisconnect)
})

test('PrinterClient.print forwards options.labelType (1, 2, 5) to abstraction.newPrintTask and omits when undefined', async () => {
  const capturedPrintTasks = []
  const transport = new MockTransportClient('BLE-MediaType')
  transport.abstraction = {
    newPrintTask: (model, options) => {
      capturedPrintTasks.push({ model, options })
      return {
        printInit: async () => {},
        printPage: async () => {},
        waitForPageFinished: async () => {},
        waitForFinished: async () => {},
      }
    },
    printEnd: async () => {},
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
  })
  await client.connectBluetooth()

  const bitmap = new Uint8Array(40 * 20).fill(255)
  for (const labelType of [1, 2, 5]) {
    await client.print(bitmap, 40, 20, {
      density: 4,
      quantity: 2,
      labelType,
    })
  }
  await client.print(bitmap, 40, 20, {
    density: 3,
    quantity: 1,
  })

  assert.equal(capturedPrintTasks.length, 4)
  assert.deepEqual(capturedPrintTasks[0], { model: 'B1', options: { totalPages: 2, density: 4, labelType: 1 } })
  assert.deepEqual(capturedPrintTasks[1], { model: 'B1', options: { totalPages: 2, density: 4, labelType: 2 } })
  assert.deepEqual(capturedPrintTasks[2], { model: 'B1', options: { totalPages: 2, density: 4, labelType: 5 } })
  assert.deepEqual(capturedPrintTasks[3], { model: 'B1', options: { totalPages: 1, density: 3 } })
  assert.equal('labelType' in capturedPrintTasks[3].options, false)
})
