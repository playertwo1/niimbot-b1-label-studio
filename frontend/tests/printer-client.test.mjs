import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'

const source = await readFile(new URL('../src/lib/printer-client.ts', import.meta.url), 'utf8')
const stubbedSource = source
  .replace(
    /import\s+\{[^}]+\}\s+from\s+'@mmote\/niimbluelib'/,
    'class NiimbotBluetoothClient {}; class NiimbotSerialClient {}; const ImageEncoder = { encodeCanvas: (canvas) => ({ cols: canvas?.width ?? 0, rows: canvas?.height ?? 0 }) };'
  )
  .replace(
    /import\s+\{[^}]+\}\s+from\s+'\.\/label-renderer'/,
    'export const __prepareCalls = []; const B1_MAX_PRINT_WIDTH = 384; const bitmapToCanvas = (bitmap, width, height) => ({ bitmap, width, height }); const prepareBitmapForB1 = (bitmap, width, height, printDirection, options) => { __prepareCalls.push({ bitmap, width, height, printDirection, options }); return { bitmap, width, height }; }; const selectBitmapHalfForB1 = (bitmap, width, height) => ({ bitmap, width, height });'
  )

const compiled = transpileModule(stubbedSource, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText

const { PrinterClient, __prepareCalls } = await import(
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

  emit(event) {
    for (const listener of this.listeners.get(event) ?? []) {
      listener()
    }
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

test('PrinterClient.print forwards offsetTransverseDots and offsetFeedDots to prepareBitmapForB1', async () => {
  __prepareCalls.length = 0
  const client = new PrinterClient({
    createBluetoothClient: () => new MockTransportClient('BLE-Print'),
  })

  await client.connectBluetooth()

  const bitmap = new Uint8Array(16).fill(255)
  await client.print(bitmap, 4, 4, {
    density: 3,
    quantity: 1,
    printDirection: 'left',
    offsetTransverseDots: -6,
    offsetFeedDots: 12,
  })

  assert.equal(__prepareCalls.length, 1)
  assert.equal(__prepareCalls[0].printDirection, 'left')
  assert.deepEqual(__prepareCalls[0].options, {
    offsetTransverseDots: -6,
    offsetFeedDots: 12,
  })

  await client.print(bitmap, 4, 4, {
    density: 3,
    quantity: 1,
  })

  assert.equal(__prepareCalls.length, 2)
  assert.equal(__prepareCalls[1].printDirection, 'top')
  assert.deepEqual(__prepareCalls[1].options, {
    offsetTransverseDots: undefined,
    offsetFeedDots: undefined,
  })
})
