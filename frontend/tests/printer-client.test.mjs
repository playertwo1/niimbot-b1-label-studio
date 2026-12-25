import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as realRenderer from '../src/lib/label-renderer.ts'
import { importWithOverrides } from './helpers/module-overrides.mjs'
import { encodedCanvases as __encodedCanvases, encoderOverride as __encoderOverride } from './helpers/niimbluelib-stub.mjs'
import { prepareCalls as __prepareCalls } from './helpers/label-renderer-canvas-stub.mjs'

const niimbluelibStubUrl = new URL('./helpers/niimbluelib-stub.mjs', import.meta.url).href
const labelRendererStubUrl = new URL('./helpers/label-renderer-canvas-stub.mjs', import.meta.url).href

const { PrinterClient, PrinterClientError } = await importWithOverrides(
  '../src/lib/printer-client.ts',
  {
    '@mmote/niimbluelib': niimbluelibStubUrl,
    './label-renderer': labelRendererStubUrl,
  },
  import.meta.url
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
    this.listeners.set(
      event,
      list.filter((fn) => fn !== listener)
    )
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

  modelMetadata = { printheadPixels: 384 }

  getModelMetadata() {
    return this.modelMetadata
  }

  abstraction = {
    send: async () => ({}),
    getPrintStatus: async () => ({ page: 1, pagePrintProgress: 100, pageFeedProgress: 100 }),
    setPacketTimeout: () => {},
    setDefaultPacketTimeout: () => {},
    printEnd: async () => true,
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
    statusPollIntervalMs: 5,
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

test('PrinterClient.print sends exact B1 packet sequence, computes heartbeat-immune sending progress, polls status, and restores default timeout', async () => {
  const transport = new MockTransportClient('BLE-Progress')
  const operations = []
  let printEndCalls = 0
  let pollCalls = 0

  transport.abstraction = {
    send: async (packet, forceTimeout) => {
      operations.push({ op: 'send', packet, forceTimeout })
      // Simulate periodic heartbeat packets emitted by startHeartbeat() during transfer
      transport.emit('packetsent', { packet: { kind: 'heartbeat' } })
      transport.emit('packetsent', { packet: { kind: 'heartbeat' } })
      return {}
    },
    setPacketTimeout: (ms) => {
      operations.push({ op: 'setPacketTimeout', ms })
    },
    setDefaultPacketTimeout: () => {
      operations.push({ op: 'setDefaultPacketTimeout' })
    },
    getPrintStatus: async (tries) => {
      pollCalls += 1
      operations.push({ op: 'getPrintStatus', tries, pollCalls })
      if (pollCalls === 1) {
        return { page: 1, pagePrintProgress: 50, pageFeedProgress: 50 }
      }
      return { page: 2, pagePrintProgress: 100, pageFeedProgress: 100 }
    },
    printEnd: async () => {
      printEndCalls += 1
      operations.push({ op: 'printEnd' })
      return true
    },
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
    statusPollIntervalMs: 5,
  })
  await client.connectBluetooth()

  const baselineDisconnectListeners = transport.listenerCount('disconnect')
  const eventsRun1 = []
  // 2x2 bitmap => 2 image rows => pagePackets = [pageStart, setPageSize6b, row0, row1, pageEnd] (5 packets)
  await client.print(
    new Uint8Array(4).fill(255),
    2,
    2,
    { density: 3, quantity: 2 },
    {
      onProgress: (progress) => eventsRun1.push(progress),
    }
  )

  assert.equal(printEndCalls, 1)

  // Verify exact B1 packet order and timeouts
  const sentOps = operations.filter((entry) => entry.op === 'send')
  assert.deepEqual(
    sentOps.map((entry) => ({ kind: entry.packet.kind, forceTimeout: entry.forceTimeout })),
    [
      { kind: 'setDensity', forceTimeout: undefined },
      { kind: 'setLabelType', forceTimeout: undefined },
      { kind: 'printStart7b', forceTimeout: undefined },
      { kind: 'pageStart', forceTimeout: 10_000 },
      { kind: 'setPageSize6b', forceTimeout: 10_000 },
      { kind: 'imageRow', forceTimeout: 10_000 },
      { kind: 'imageRow', forceTimeout: 10_000 },
      { kind: 'pageEnd', forceTimeout: 10_000 },
    ]
  )
  assert.equal(sentOps[0].packet.density, 3)
  assert.equal(sentOps[1].packet.labelType, 1) // LabelType.WithGaps
  assert.deepEqual(sentOps[2].packet, { kind: 'printStart7b', totalPages: 2, color: 0 })
  assert.deepEqual(sentOps[4].packet, { kind: 'setPageSize6b', rows: 2, cols: 2, quantity: 2 })
  assert.equal(sentOps[5].packet.printheadPixels, 384)

  // Verify timeout scoping: setPacketTimeout(5000) before polls, setDefaultPacketTimeout() before printEnd()
  const timeoutSetIdx = operations.findIndex((entry) => entry.op === 'setPacketTimeout' && entry.ms === 5_000)
  const firstPollIdx = operations.findIndex((entry) => entry.op === 'getPrintStatus' && entry.tries === 2)
  const timeoutResetIdx = operations.findIndex((entry) => entry.op === 'setDefaultPacketTimeout')
  const printEndIdx = operations.findIndex((entry) => entry.op === 'printEnd')
  assert.ok(timeoutSetIdx > 0 && timeoutSetIdx < firstPollIdx)
  assert.ok(timeoutResetIdx > firstPollIdx && timeoutResetIdx < printEndIdx)

  // Verify exact sending progress percentages (0, 20, 40, 60, 80, 100) unaffected by heartbeat packetsent events
  const sendingPercents = eventsRun1.filter((e) => e.phase === 'sending').map((e) => e.percent)
  assert.deepEqual(sendingPercents, [0, 20, 40, 60, 80, 100])

  // Verify printing progress from status polling
  assert.ok(eventsRun1.some((e) => e.phase === 'printing' && e.page === 1 && e.totalPages === 2 && e.percent === 25))
  assert.ok(eventsRun1.some((e) => e.phase === 'printing' && e.page === 2 && e.totalPages === 2 && e.percent === 100))

  // No stale or temporary listeners remain
  assert.equal(transport.listenerCount('printpacketprogress'), 0)
  assert.equal(transport.listenerCount('printprogress'), 0)
  assert.equal(transport.listenerCount('packetsent'), 0)
  assert.equal(transport.listenerCount('disconnect'), baselineDisconnectListeners)

  // Second run must emit identical progress without duplicate events
  pollCalls = 0
  const eventsRun2 = []
  await client.print(
    new Uint8Array(4).fill(255),
    2,
    2,
    { density: 3, quantity: 2 },
    {
      onProgress: (progress) => eventsRun2.push(progress),
    }
  )
  assert.deepEqual(eventsRun2, eventsRun1)
  assert.equal(transport.listenerCount('disconnect'), baselineDisconnectListeners)
})

test('PrinterClient.print sending progress ignores periodic heartbeat packetsent events during slow transfers', async () => {
  const transport = new MockTransportClient('BLE-Heartbeat')
  let releaseSecondRow
  let imageRowCount = 0

  transport.abstraction = {
    send: async (packet) => {
      if (packet.kind === 'imageRow') {
        imageRowCount += 1
        if (imageRowCount === 2) {
          await new Promise((resolve) => {
            releaseSecondRow = resolve
          })
        }
      }
      return {}
    },
    setPacketTimeout: () => {},
    setDefaultPacketTimeout: () => {},
    getPrintStatus: async () => ({ page: 1, pagePrintProgress: 100, pageFeedProgress: 100 }),
    printEnd: async () => true,
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
    statusPollIntervalMs: 5,
  })
  await client.connectBluetooth()

  const events = []
  // 2x4 bitmap => 4 image rows => 7 page packets (pageStart, setPageSize6b, 4 rows, pageEnd)
  const printPromise = client.print(
    new Uint8Array(8).fill(255),
    2,
    4,
    { density: 3, quantity: 1 },
    {
      onProgress: (progress) => events.push(progress),
    }
  )

  await new Promise((r) => setTimeout(r, 15))
  const sendingBeforeHeartbeats = events.filter((e) => e.phase === 'sending').map((e) => e.percent)
  // Delivered so far: pageStart (1/7=14%), setPageSize6b (2/7=29%), row0 (3/7=43%)
  assert.deepEqual(sendingBeforeHeartbeats, [0, 14, 29, 43])

  // Emit 10 periodic heartbeat packets while row 1 is paused
  for (let i = 0; i < 10; i += 1) {
    transport.emit('packetsent', { packet: { kind: 'heartbeat', seq: i } })
  }
  const sendingAfterHeartbeats = events.filter((e) => e.phase === 'sending').map((e) => e.percent)
  assert.deepEqual(sendingAfterHeartbeats, sendingBeforeHeartbeats)

  releaseSecondRow()
  await printPromise
  const finalSending = events.filter((e) => e.phase === 'sending').map((e) => e.percent)
  assert.deepEqual(finalSending, [0, 14, 29, 43, 57, 71, 86, 100])
})

test('PrinterClient cancels mid-transfer after in-flight packet settles, sends zero subsequent packets, and runs printEnd() once', async () => {
  const transport = new MockTransportClient('BLE-CancelTransfer')
  const timeline = []
  let sendCount = 0
  let printEndCalls = 0
  let releaseInFlightPacket

  transport.abstraction = {
    send: async (packet) => {
      sendCount += 1
      timeline.push(`send:${packet.kind}${packet.row !== undefined ? `:${packet.row}` : ''}`)
      if (packet.kind === 'imageRow' && packet.row === 1) {
        await new Promise((resolve) => {
          releaseInFlightPacket = resolve
        })
        timeline.push('settled:imageRow:1')
      }
      return {}
    },
    setPacketTimeout: () => {
      timeline.push('setPacketTimeout')
    },
    setDefaultPacketTimeout: () => {
      timeline.push('setDefaultPacketTimeout')
    },
    getPrintStatus: async () => {
      timeline.push('getPrintStatus')
      return { page: 1, pagePrintProgress: 100, pageFeedProgress: 100 }
    },
    printEnd: async () => {
      printEndCalls += 1
      timeline.push('printEnd')
      return true
    },
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
    statusPollIntervalMs: 10,
  })
  await client.connectBluetooth()

  // 1. Pre-aborted signal rejects immediately without sending any packets or calling printEnd()
  const preAborted = new AbortController()
  preAborted.abort()
  await assert.rejects(
    () => client.print(new Uint8Array(16).fill(255), 2, 8, { density: 3, quantity: 1 }, { signal: preAborted.signal }),
    (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
  )
  assert.equal(sendCount, 0)
  assert.equal(printEndCalls, 0)

  // 2. Abort while imageRow:1 is in-flight
  const controller = new AbortController()
  const activePrint = client.print(
    new Uint8Array(16).fill(255),
    2,
    8,
    { density: 3, quantity: 2 },
    {
      signal: controller.signal,
    }
  )

  await new Promise((r) => setTimeout(r, 15))
  assert.equal(typeof releaseInFlightPacket, 'function')
  const sendsAtAbort = sendCount

  controller.abort()
  await new Promise((r) => setTimeout(r, 15))
  // printEnd() must NOT run while the in-flight packet is still unsettled
  assert.equal(printEndCalls, 0)
  assert.equal(sendCount, sendsAtAbort)

  releaseInFlightPacket()
  await assert.rejects(
    () => activePrint,
    (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
  )

  // Zero post-cancel packets sent, zero status polls, and printEnd ran strictly after in-flight packet settled
  assert.equal(sendCount, sendsAtAbort)
  assert.equal(printEndCalls, 1)
  assert.ok(!timeline.includes('getPrintStatus'))
  assert.ok(!timeline.includes('send:imageRow:2'))
  assert.ok(!timeline.includes('send:pageEnd'))
  assert.equal(timeline.indexOf('printEnd'), timeline.indexOf('settled:imageRow:1') + 1)
})

test('PrinterClient cancels mid-polling via AbortSignal and cancelPrint(), clears polling timers immediately, and stops all getPrintStatus calls', async () => {
  const transport = new MockTransportClient('BLE-CancelPoll')
  let printEndCalls = 0
  let pollCalls = 0
  let timeoutSets = 0
  let timeoutResets = 0

  transport.abstraction = {
    send: async () => ({}),
    setPacketTimeout: () => {
      timeoutSets += 1
    },
    setDefaultPacketTimeout: () => {
      timeoutResets += 1
    },
    getPrintStatus: async () => {
      pollCalls += 1
      return { page: 1, pagePrintProgress: 30, pageFeedProgress: 0 }
    },
    printEnd: async () => {
      printEndCalls += 1
      return true
    },
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
    statusPollIntervalMs: 30,
  })
  await client.connectBluetooth()

  // Track active timers created by PrinterClient
  const realSetTimeout = globalThis.setTimeout
  const realClearTimeout = globalThis.clearTimeout
  const realSetInterval = globalThis.setInterval
  const realClearInterval = globalThis.clearInterval
  const activeTimeouts = new Set()
  const activeIntervals = new Set()

  globalThis.setTimeout = (fn, delay, ...args) => {
    const id = realSetTimeout(
      (...cbArgs) => {
        activeTimeouts.delete(id)
        fn(...cbArgs)
      },
      delay,
      ...args
    )
    activeTimeouts.add(id)
    return id
  }
  globalThis.clearTimeout = (id) => {
    activeTimeouts.delete(id)
    return realClearTimeout(id)
  }
  globalThis.setInterval = (fn, delay, ...args) => {
    const id = realSetInterval(fn, delay, ...args)
    activeIntervals.add(id)
    return id
  }
  globalThis.clearInterval = (id) => {
    activeIntervals.delete(id)
    return realClearInterval(id)
  }

  try {
    // 1. Mid-polling AbortSignal cancel
    const controller = new AbortController()
    const activePrint = client.print(
      new Uint8Array(4).fill(255),
      2,
      2,
      { density: 3, quantity: 5 },
      {
        signal: controller.signal,
      }
    )

    // Wait for first poll to complete and second poll timer to arm
    await new Promise((r) => realSetTimeout(r, 45))
    assert.ok(pollCalls >= 1)
    assert.equal(activeIntervals.size, 0)
    assert.equal(activeTimeouts.size, 1)

    controller.abort()
    // Timer must be cleared immediately upon abort
    assert.equal(activeTimeouts.size, 0)

    await assert.rejects(
      () => activePrint,
      (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
    )
    assert.equal(printEndCalls, 1)
    assert.equal(timeoutSets, 1)
    assert.equal(timeoutResets, 1)

    const pollsAfterCancel1 = pollCalls
    await new Promise((r) => realSetTimeout(r, 100))
    assert.equal(pollCalls, pollsAfterCancel1)
    assert.equal(activeTimeouts.size, 0)
    assert.equal(activeIntervals.size, 0)

    // 2. Direct cancelPrint() during polling
    const activePrint2 = client.print(new Uint8Array(4).fill(255), 2, 2, {
      density: 3,
      quantity: 5,
    })
    await new Promise((r) => realSetTimeout(r, 45))
    assert.equal(activeTimeouts.size, 1)

    await client.cancelPrint()
    assert.equal(activeTimeouts.size, 0)
    await assert.rejects(
      () => activePrint2,
      (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
    )
    assert.equal(printEndCalls, 2)
    assert.equal(timeoutSets, 2)
    assert.equal(timeoutResets, 2)

    const pollsAfterCancel2 = pollCalls
    await new Promise((r) => realSetTimeout(r, 100))
    assert.equal(pollCalls, pollsAfterCancel2)
    assert.equal(activeTimeouts.size, 0)
    assert.equal(activeIntervals.size, 0)
  } finally {
    globalThis.setTimeout = realSetTimeout
    globalThis.clearTimeout = realClearTimeout
    globalThis.setInterval = realSetInterval
    globalThis.clearInterval = realClearInterval
  }
})

test('PrinterClient serializes back-to-back print jobs after cancellation with zero interleaving or stale progress', async () => {
  const transport = new MockTransportClient('BLE-BackToBack')
  const timeline = []
  let currentJob = 1
  let releaseJob1Row
  let releaseJob1PrintEnd
  let job2Polls = 0

  transport.abstraction = {
    send: async (packet) => {
      timeline.push(`job${currentJob}:send:${packet.kind}${packet.row !== undefined ? `:${packet.row}` : ''}`)
      if (currentJob === 1 && packet.kind === 'imageRow' && packet.row === 0) {
        await new Promise((resolve) => {
          releaseJob1Row = resolve
        })
      }
      return {}
    },
    setPacketTimeout: (ms) => {
      timeline.push(`job${currentJob}:setPacketTimeout:${ms}`)
    },
    setDefaultPacketTimeout: () => {
      timeline.push(`job${currentJob}:setDefaultPacketTimeout`)
    },
    getPrintStatus: async () => {
      job2Polls += 1
      timeline.push(`job${currentJob}:poll:${job2Polls}`)
      return { page: 1, pagePrintProgress: 100, pageFeedProgress: 100 }
    },
    printEnd: async () => {
      const jobAtStart = currentJob
      timeline.push(`job${jobAtStart}:printEnd:start`)
      if (jobAtStart === 1) {
        await new Promise((resolve) => {
          releaseJob1PrintEnd = resolve
        })
      }
      timeline.push(`job${jobAtStart}:printEnd:done`)
      return true
    },
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
    statusPollIntervalMs: 10,
  })
  await client.connectBluetooth()

  const job1Progress = []
  const job2Progress = []
  const controller1 = new AbortController()

  const job1Promise = client.print(
    new Uint8Array(8).fill(255),
    2,
    4,
    { density: 2, quantity: 3 },
    {
      signal: controller1.signal,
      onProgress: (p) => job1Progress.push(p),
    }
  )

  await new Promise((r) => setTimeout(r, 15))
  controller1.abort()

  // Start job 2 immediately after requesting cancel on job 1, even before job 1 finishes teardown
  const job2Promise = client.print(
    new Uint8Array(4).fill(255),
    2,
    2,
    { density: 4, quantity: 1 },
    {
      onProgress: (p) => job2Progress.push(p),
    }
  )

  // Let job 1's in-flight row settle so it enters printEnd()
  releaseJob1Row()
  await new Promise((r) => setTimeout(r, 15))
  assert.equal(typeof releaseJob1PrintEnd, 'function')
  // Job 2 must still be waiting for job 1's printEnd() to complete
  assert.ok(!timeline.some((entry) => entry.startsWith('job2:')))

  // Finish job 1 teardown and allow job 2 to execute
  currentJob = 2
  releaseJob1PrintEnd()

  await assert.rejects(
    () => job1Promise,
    (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
  )
  await job2Promise

  // Verify strict ordering: job1:printEnd:done occurs before job2:send:setDensity
  const job1EndDoneIdx = timeline.indexOf('job1:printEnd:done')
  const job2FirstSendIdx = timeline.indexOf('job2:send:setDensity')
  assert.ok(job1EndDoneIdx >= 0 && job2FirstSendIdx > job1EndDoneIdx)
  assert.equal(job2Polls, 1)

  // Verify job2 progress only reflects job2 (totalPages: 1) and never receives stale job1 events
  assert.ok(job2Progress.length > 0)
  assert.ok(job2Progress.every((p) => p.totalPages === 1))
  assert.deepEqual(
    job2Progress.filter((p) => p.phase === 'sending').map((p) => p.percent),
    [0, 20, 40, 60, 80, 100]
  )
  assert.equal(job2Progress.at(-1)?.phase, 'printing')
  assert.equal(job2Progress.at(-1)?.percent, 100)
})

test('PrinterClient preserves PRINT_CANCELLED when printEnd fails during cancellation and cleans up listeners on mid-job disconnect', async () => {
  const transport = new MockTransportClient('BLE-Failure')
  transport.abstraction = {
    send: async () => ({}),
    setPacketTimeout: () => {},
    setDefaultPacketTimeout: () => {},
    getPrintStatus: () => new Promise(() => {}),
    printEnd: async () => {
      throw new Error('GATT Server is disconnected')
    },
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
    statusPollIntervalMs: 10,
  })
  await client.connectBluetooth()

  // 1. Cancellation preserves PRINT_CANCELLED even when printEnd() rejects
  const controller = new AbortController()
  const printPromise = client.print(
    new Uint8Array(4).fill(255),
    2,
    2,
    { density: 3, quantity: 3 },
    {
      signal: controller.signal,
    }
  )
  await new Promise((r) => setTimeout(r, 5))
  controller.abort()
  await assert.rejects(
    () => printPromise,
    (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
  )
  assert.equal(transport.listenerCount('printprogress'), 0)
  assert.equal(transport.listenerCount('printpacketprogress'), 0)

  // 2. Mid-job disconnect rejects with PRINTER_NOT_CONNECTED and detaches all listeners
  const printPromise2 = client.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 3 })
  await new Promise((r) => setTimeout(r, 20))
  transport.connected = false
  transport.emit('disconnect')
  await assert.rejects(
    () => printPromise2,
    (err) => err instanceof PrinterClientError && err.code === 'PRINTER_NOT_CONNECTED'
  )
  assert.equal(transport.listenerCount('printprogress'), 0)
  assert.equal(transport.listenerCount('disconnect'), 0)
})

test('PrinterClient.print forwards options.labelType (1, 2, 5) to PacketGenerator.setLabelType and defaults to WithGaps (1) when undefined', async () => {
  const capturedInitPackets = []
  let currentInitPackets = null
  const transport = new MockTransportClient('BLE-MediaType')
  transport.abstraction = {
    send: async (packet) => {
      if (packet.kind === 'setDensity') {
        currentInitPackets = [packet]
        capturedInitPackets.push(currentInitPackets)
      } else if (currentInitPackets && (packet.kind === 'setLabelType' || packet.kind === 'printStart7b')) {
        currentInitPackets.push(packet)
      }
      return {}
    },
    getPrintStatus: async () => ({ page: 2, pagePrintProgress: 100, pageFeedProgress: 100 }),
    setPacketTimeout: () => {},
    setDefaultPacketTimeout: () => {},
    printEnd: async () => true,
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
    statusPollIntervalMs: 5,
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

  assert.equal(capturedInitPackets.length, 4)
  assert.deepEqual(capturedInitPackets[0], [
    { kind: 'setDensity', density: 4 },
    { kind: 'setLabelType', labelType: 1 },
    { kind: 'printStart7b', totalPages: 2, color: 0 },
  ])
  assert.deepEqual(capturedInitPackets[1], [
    { kind: 'setDensity', density: 4 },
    { kind: 'setLabelType', labelType: 2 },
    { kind: 'printStart7b', totalPages: 2, color: 0 },
  ])
  assert.deepEqual(capturedInitPackets[2], [
    { kind: 'setDensity', density: 4 },
    { kind: 'setLabelType', labelType: 5 },
    { kind: 'printStart7b', totalPages: 2, color: 0 },
  ])
  assert.deepEqual(capturedInitPackets[3], [
    { kind: 'setDensity', density: 3 },
    { kind: 'setLabelType', labelType: 1 },
    { kind: 'printStart7b', totalPages: 1, color: 0 },
  ])
})

test('PrinterClient.print deduplicates sending progress on a 640-row bitmap to at most 101 strictly increasing emissions and resets per job', async () => {
  const transport = new MockTransportClient('BLE-640Rows')
  let pagePacketsSent = 0
  let pollCalls = 0
  transport.abstraction = {
    send: async (packet) => {
      if (packet.kind === 'pageStart' || packet.kind === 'setPageSize6b' || packet.kind === 'imageRow' || packet.kind === 'pageEnd') {
        pagePacketsSent += 1
      }
      return {}
    },
    setPacketTimeout: () => {},
    setDefaultPacketTimeout: () => {},
    getPrintStatus: async () => {
      pollCalls += 1
      if (pollCalls <= 2) {
        return { page: 0, pagePrintProgress: 50, pageFeedProgress: 50 }
      }
      return { page: 1, pagePrintProgress: 100, pageFeedProgress: 100 }
    },
    printEnd: async () => true,
  }

  const client = new PrinterClient({
    createBluetoothClient: () => transport,
    statusPollIntervalMs: 1,
  })
  await client.connectBluetooth()

  const bitmap640 = new Uint8Array(2 * 640).fill(255)
  const eventsJob1 = []
  await client.print(
    bitmap640,
    2,
    640,
    { density: 3, quantity: 1 },
    {
      onProgress: (progress) => eventsJob1.push(progress),
    }
  )

  // 640 raster rows + pageStart + setPageSize6b + pageEnd = 643 page packets (644 emissions without dedup)
  assert.equal(pagePacketsSent, 643)

  const sendingPercents = eventsJob1.filter((e) => e.phase === 'sending').map((e) => e.percent)
  assert.ok(sendingPercents.length <= 101, `Expected <= 101 sending emissions, got ${sendingPercents.length}`)
  assert.equal(sendingPercents[0], 0)
  assert.equal(sendingPercents[sendingPercents.length - 1], 100)
  for (let i = 1; i < sendingPercents.length; i += 1) {
    assert.ok(
      sendingPercents[i] > sendingPercents[i - 1],
      `Expected strictly increasing sending percentages at index ${i}: ${sendingPercents[i - 1]} -> ${sendingPercents[i]}`
    )
  }

  // Duplicate status poll payload (50/50 twice) should be deduplicated while preserving 0 -> 50 -> 100
  const printingPercents = eventsJob1.filter((e) => e.phase === 'printing').map((e) => e.percent)
  assert.deepEqual(printingPercents, [0, 50, 100])

  // Second job must reset deduplication state and emit the exact same sequence
  pollCalls = 0
  const eventsJob2 = []
  await client.print(
    bitmap640,
    2,
    640,
    { density: 3, quantity: 1 },
    {
      onProgress: (progress) => eventsJob2.push(progress),
    }
  )
  assert.deepEqual(eventsJob2, eventsJob1)
})

test('PrinterClient detaches all transport listeners on unexpected disconnect and ignores late telemetry events', async () => {
  const transport = new MockTransportClient('BLE-UnexpectedDrop')
  let disconnectCallbackCalls = 0
  const client = new PrinterClient({
    createBluetoothClient: () => transport,
  })
  client.setDisconnectCallback(() => {
    disconnectCallbackCalls += 1
  })

  await client.connectBluetooth()
  transport.emit('printerinfofetched', {
    info: {
      hardwareVersion: '1.0',
      softwareVersion: '2.0',
      serial: 'SN-123',
      modelId: 512,
      batteryPercents: 80,
    },
  })
  transport.emit('heartbeat', {
    data: { batteryPercents: 75, paperInserted: true, lidClosed: true },
  })
  assert.equal(client.getTelemetry().batteryPercent, 75)
  assert.equal(client.getTelemetry().serialNumber, 'SN-123')

  // Unexpected drop
  transport.connected = false
  transport.emit('disconnect')

  assert.equal(disconnectCallbackCalls, 1)
  assert.deepEqual(client.getStatus(), { connected: false, deviceName: null, type: null })
  assert.equal(transport.listenerCount('printerinfofetched'), 0)
  assert.equal(transport.listenerCount('heartbeat'), 0)
  assert.equal(transport.listenerCount('heartbeatfailed'), 0)
  assert.equal(transport.listenerCount('rfidinfofetched'), 0)
  assert.equal(transport.listenerCount('disconnect'), 0)

  const emptyTelemetry = client.getTelemetry()
  let telemetryEmissions = 0
  client.subscribeTelemetry(() => {
    telemetryEmissions += 1
  })

  // Late telemetry events from the dropped transport must not mutate disconnected state
  transport.emit('heartbeat', {
    data: { batteryPercents: 50, paperInserted: false, lidClosed: false },
  })
  transport.emit('printerinfofetched', {
    info: {
      hardwareVersion: '9.9',
      softwareVersion: '9.9',
      serial: 'LATE-SN',
      modelId: 999,
      batteryPercents: 10,
    },
  })
  transport.emit('heartbeatfailed', { failedAttempts: 4 })
  transport.emit('rfidinfofetched', {
    info: { labelRfidInfo: { tagPresent: true, allPaper: 100, usedPaper: 10 } },
  })

  assert.equal(telemetryEmissions, 0)
  assert.deepEqual(client.getTelemetry(), emptyTelemetry)
  assert.equal(client.getTelemetry().batteryPercent, null)
  assert.equal(client.getTelemetry().serialNumber, null)
  assert.equal(client.getTelemetry().heartbeatHealthy, true)
  assert.equal(client.getTelemetry().heartbeatFailedAttempts, 0)
  assert.equal(client.getTelemetry().rfid, null)
})

test('PrinterClient.disconnect() during an in-flight handshake clears the pending slot, disconnects the late-resolving client, and keeps status disconnected', async () => {
  let resolveBleConnect
  const pendingBle = new MockTransportClient('BLE-Pending')
  pendingBle.startHeartbeatCalls = 0
  pendingBle.stopHeartbeatCalls = 0
  pendingBle.startHeartbeat = () => {
    pendingBle.startHeartbeatCalls += 1
  }
  pendingBle.stopHeartbeat = () => {
    pendingBle.stopHeartbeatCalls += 1
  }
  pendingBle.connect = () =>
    new Promise((resolve) => {
      resolveBleConnect = () => {
        pendingBle.connected = true
        resolve({ deviceName: 'BLE-Pending' })
      }
    })

  let resolveSerialConnect
  const pendingSerial = new MockTransportClient('Serial-Pending')
  pendingSerial.startHeartbeatCalls = 0
  pendingSerial.stopHeartbeatCalls = 0
  pendingSerial.startHeartbeat = () => {
    pendingSerial.startHeartbeatCalls += 1
  }
  pendingSerial.stopHeartbeat = () => {
    pendingSerial.stopHeartbeatCalls += 1
  }
  pendingSerial.connect = () =>
    new Promise((resolve) => {
      resolveSerialConnect = () => {
        pendingSerial.connected = true
        resolve({ deviceName: 'Serial-Pending' })
      }
    })

  const client = new PrinterClient({
    createBluetoothClient: () => pendingBle,
    createSerialClient: () => pendingSerial,
  })

  // 1. Bluetooth handshake interrupted by disconnect()
  const bleConnectPromise = client.connectBluetooth()
  assert.equal(typeof resolveBleConnect, 'function')
  await client.disconnect()
  assert.deepEqual(client.getStatus(), { connected: false, deviceName: null, type: null })
  assert.equal(pendingBle.listenerCount('disconnect'), 0)

  resolveBleConnect()
  await assert.rejects(
    () => bleConnectPromise,
    (err) => err instanceof PrinterClientError && err.code === 'BLUETOOTH_CONNECTION_SUPERSEDED'
  )
  assert.deepEqual(client.getStatus(), { connected: false, deviceName: null, type: null })
  assert.equal(pendingBle.isConnected(), false)
  assert.ok(pendingBle.disconnectCalls >= 1)
  assert.equal(pendingBle.startHeartbeatCalls, 0)

  // 2. Serial handshake interrupted by disconnect()
  const serialConnectPromise = client.connectSerial()
  assert.equal(typeof resolveSerialConnect, 'function')
  await client.disconnect()

  resolveSerialConnect()
  await assert.rejects(
    () => serialConnectPromise,
    (err) => err instanceof PrinterClientError && err.code === 'SERIAL_CONNECTION_SUPERSEDED'
  )
  assert.deepEqual(client.getStatus(), { connected: false, deviceName: null, type: null })
  assert.equal(pendingSerial.isConnected(), false)
  assert.ok(pendingSerial.disconnectCalls >= 1)
  assert.equal(pendingSerial.startHeartbeatCalls, 0)
})

test('PrinterClient overlapping same-transport and cross-transport connects leave only the newest transport active and disconnect displaced clients', async () => {
  // 1. Cross-transport overlap during pending connect: BLE starts -> Serial supersedes -> BLE resolves late
  let resolveSlowBle
  const slowBle = new MockTransportClient('Slow-BLE')
  slowBle.connect = () =>
    new Promise((resolve) => {
      resolveSlowBle = () => {
        slowBle.connected = true
        resolve({ deviceName: 'Slow-BLE' })
      }
    })
  const fastSerial = new MockTransportClient('Fast-Serial')

  const crossClient = new PrinterClient({
    createBluetoothClient: () => slowBle,
    createSerialClient: () => fastSerial,
  })

  const bleAttempt = crossClient.connectBluetooth()
  const serialName = await crossClient.connectSerial()
  assert.equal(serialName, 'Fast-Serial')
  assert.deepEqual(crossClient.getStatus(), {
    connected: true,
    deviceName: 'Fast-Serial',
    type: 'serial',
  })

  resolveSlowBle()
  await assert.rejects(
    () => bleAttempt,
    (err) => err instanceof PrinterClientError && err.code === 'BLUETOOTH_CONNECTION_SUPERSEDED'
  )
  assert.equal(slowBle.isConnected(), false)
  assert.ok(slowBle.disconnectCalls >= 1)
  assert.equal(slowBle.listenerCount('disconnect'), 0)
  assert.deepEqual(crossClient.getStatus(), {
    connected: true,
    deviceName: 'Fast-Serial',
    type: 'serial',
  })

  // 2. Overlap while awaiting a slow disconnectTransport(): stale caller must not create a client or touch the new peer transport
  let resolveSlowDisconnect
  const ble0 = new MockTransportClient('BLE-0')
  ble0.disconnect = () => {
    ble0.disconnectCalls += 1
    ble0.connected = false
    return new Promise((resolve) => {
      resolveSlowDisconnect = resolve
    })
  }
  const ble1 = new MockTransportClient('BLE-1')
  let bleFactoryCalls = 0
  const serial1 = new MockTransportClient('Serial-1')

  const slowDisconnectClient = new PrinterClient({
    createBluetoothClient: () => (bleFactoryCalls++ === 0 ? ble0 : ble1),
    createSerialClient: () => serial1,
  })

  await slowDisconnectClient.connectBluetooth()
  assert.equal(slowDisconnectClient.getStatus().deviceName, 'BLE-0')

  // First call begins disconnecting BLE-0 and suspends on ble0.disconnect()
  const staleBleReconnect = slowDisconnectClient.connectBluetooth()
  assert.equal(typeof resolveSlowDisconnect, 'function')

  // Newer cross-transport call supersedes before ble0.disconnect() finishes
  const activeSerialName = await slowDisconnectClient.connectSerial()
  assert.equal(activeSerialName, 'Serial-1')

  // Now ble0.disconnect() finishes: staleBleReconnect must reject without creating BLE-1 or disconnecting Serial-1
  resolveSlowDisconnect()
  await assert.rejects(
    () => staleBleReconnect,
    (err) => err instanceof PrinterClientError && err.code === 'BLUETOOTH_CONNECTION_SUPERSEDED'
  )
  assert.equal(bleFactoryCalls, 1)
  assert.equal(serial1.disconnectCalls, 0)
  assert.deepEqual(slowDisconnectClient.getStatus(), {
    connected: true,
    deviceName: 'Serial-1',
    type: 'serial',
  })
})

test('PrinterClient executePrintJob preserves original errors on printEnd failure, throws printEnd errors on success, and settles hanging printEnd promptly on disconnect', async () => {
  // 1. Mid-print failure preserves original print error even when printEnd() also rejects
  const failTransport = new MockTransportClient('BLE-MidPrintFail')
  failTransport.abstraction = {
    send: async (packet) => {
      if (packet.kind === 'pageStart') {
        throw new Error('Packet write failed')
      }
      return {}
    },
    setPacketTimeout: () => {},
    setDefaultPacketTimeout: () => {},
    getPrintStatus: async () => ({ page: 1, pagePrintProgress: 100, pageFeedProgress: 100 }),
    printEnd: async () => {
      throw new Error('Secondary printEnd failure')
    },
  }
  const failClient = new PrinterClient({
    createBluetoothClient: () => failTransport,
    statusPollIntervalMs: 5,
  })
  await failClient.connectBluetooth()
  await assert.rejects(() => failClient.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 1 }), /Packet write failed/)

  // 2. Successful print still throws printEnd() error
  const successEndFailTransport = new MockTransportClient('BLE-SuccessEndFail')
  successEndFailTransport.abstraction = {
    send: async () => ({}),
    setPacketTimeout: () => {},
    setDefaultPacketTimeout: () => {},
    getPrintStatus: async () => ({ page: 1, pagePrintProgress: 100, pageFeedProgress: 100 }),
    printEnd: async () => {
      throw new Error('printEnd ACK failed')
    },
  }
  const successEndFailClient = new PrinterClient({
    createBluetoothClient: () => successEndFailTransport,
    statusPollIntervalMs: 5,
  })
  await successEndFailClient.connectBluetooth()
  await assert.rejects(
    () => successEndFailClient.print(new Uint8Array(4).fill(255), 2, 2, { density: 3, quantity: 1 }),
    /printEnd ACK failed/
  )

  // 3. Disconnecting while protocol.printEnd() hangs during cancellation settles promptly with PRINT_CANCELLED
  const hangCancelTransport = new MockTransportClient('BLE-HangCancelEnd')
  let resolveEnteredCancelPrintEnd
  const enteredCancelPrintEnd = new Promise((resolve) => {
    resolveEnteredCancelPrintEnd = resolve
  })
  hangCancelTransport.abstraction = {
    send: async () => ({}),
    setPacketTimeout: () => {},
    setDefaultPacketTimeout: () => {},
    getPrintStatus: async () => ({ page: 1, pagePrintProgress: 30, pageFeedProgress: 0 }),
    printEnd: () => {
      resolveEnteredCancelPrintEnd()
      return new Promise(() => {})
    },
  }
  const hangCancelClient = new PrinterClient({
    createBluetoothClient: () => hangCancelTransport,
    statusPollIntervalMs: 25,
  })
  await hangCancelClient.connectBluetooth()

  const cancelJob = hangCancelClient.print(new Uint8Array(4).fill(255), 2, 2, {
    density: 3,
    quantity: 2,
  })
  await new Promise((r) => setTimeout(r, 10))
  const cancelTeardown = hangCancelClient.cancelPrint()
  await enteredCancelPrintEnd

  hangCancelTransport.connected = false
  hangCancelTransport.emit('disconnect')

  await cancelTeardown
  await assert.rejects(
    () => cancelJob,
    (err) => err instanceof PrinterClientError && err.code === 'PRINT_CANCELLED'
  )
  assert.equal(hangCancelTransport.listenerCount('disconnect'), 0)

  // 4. Disconnecting while protocol.printEnd() hangs after successful print settles promptly with PRINTER_NOT_CONNECTED
  const hangSuccessTransport = new MockTransportClient('BLE-HangSuccessEnd')
  let resolveEnteredSuccessPrintEnd
  const enteredSuccessPrintEnd = new Promise((resolve) => {
    resolveEnteredSuccessPrintEnd = resolve
  })
  hangSuccessTransport.abstraction = {
    send: async () => ({}),
    setPacketTimeout: () => {},
    setDefaultPacketTimeout: () => {},
    getPrintStatus: async () => ({ page: 1, pagePrintProgress: 100, pageFeedProgress: 100 }),
    printEnd: () => {
      resolveEnteredSuccessPrintEnd()
      return new Promise(() => {})
    },
  }
  const hangSuccessClient = new PrinterClient({
    createBluetoothClient: () => hangSuccessTransport,
    statusPollIntervalMs: 5,
  })
  await hangSuccessClient.connectBluetooth()

  const successJob = hangSuccessClient.print(new Uint8Array(4).fill(255), 2, 2, {
    density: 3,
    quantity: 1,
  })
  await enteredSuccessPrintEnd

  hangSuccessTransport.connected = false
  hangSuccessTransport.emit('disconnect')

  await assert.rejects(
    () => successJob,
    (err) => err instanceof PrinterClientError && err.code === 'PRINTER_NOT_CONNECTED'
  )
  assert.equal(hangSuccessTransport.listenerCount('disconnect'), 0)
})
