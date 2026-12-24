import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WsClient } from '../src/lib/ws-client.ts'

class MockWebSocket {
  static instances = []
  url
  closed = false
  onopen = null
  onmessage = null
  onclose = null
  onerror = null

  constructor(url) {
    this.url = url
    MockWebSocket.instances.push(this)
  }

  close() {
    this.closed = true
  }
}

test('WsClient.connect closes prior socket and ignores stale socket callbacks', () => {
  const originalWebSocket = globalThis.WebSocket
  MockWebSocket.instances = []
  globalThis.WebSocket = MockWebSocket

  try {
    const client = new WsClient()
    const events = []
    const statuses = []

    client.connect(
      'ws://localhost:8000/ws/terminal',
      (e) => events.push(e),
      (s) => statuses.push(s)
    )
    assert.equal(MockWebSocket.instances.length, 1)
    const ws1 = MockWebSocket.instances[0]
    ws1.onopen?.()
    assert.equal(client.getStatus(), 'connected')

    // Reconnect while ws1 is active
    client.connect(
      'ws://localhost:8001/ws/terminal',
      (e) => events.push(e),
      (s) => statuses.push(s)
    )
    assert.equal(ws1.closed, true, 'prior socket should be closed before opening new socket')
    assert.equal(MockWebSocket.instances.length, 2)
    const ws2 = MockWebSocket.instances[1]
    ws2.onopen?.()
    assert.equal(client.getStatus(), 'connected')

    // Late callbacks from ws1 must be ignored
    ws1.onmessage?.({
      data: JSON.stringify({ type: 'queue:variables', template_id: 'stale', rows: [] }),
    })
    ws1.onerror?.()
    ws1.onclose?.()

    assert.equal(client.getStatus(), 'connected', 'stale onclose must not mark active connection disconnected')
    assert.equal(events.length, 0, 'stale onmessage must be ignored')

    // Active socket still delivers messages
    ws2.onmessage?.({
      data: JSON.stringify({ type: 'queue:variables', template_id: 'live', rows: [] }),
    })
    assert.equal(events.length, 1)
    assert.equal(events[0].template_id, 'live')

    client.disconnect()
  } finally {
    globalThis.WebSocket = originalWebSocket
  }
})

test('WsClient.connect cancels any pending reconnect timer', () => {
  const originalWebSocket = globalThis.WebSocket
  const originalSetTimeout = globalThis.setTimeout
  const originalClearTimeout = globalThis.clearTimeout
  MockWebSocket.instances = []
  globalThis.WebSocket = MockWebSocket

  const timers = new Map()
  let nextTimerId = 1
  const clearedIds = []

  globalThis.setTimeout = (fn, delay) => {
    const id = nextTimerId++
    timers.set(id, { fn, delay })
    return id
  }
  globalThis.clearTimeout = (id) => {
    clearedIds.push(id)
    timers.delete(id)
  }

  try {
    const client = new WsClient()
    client.connect('ws://localhost:8000/ws/terminal', () => {})
    const ws1 = MockWebSocket.instances[0]

    // Trigger close to schedule a reconnect timer
    ws1.onclose?.()
    assert.equal(timers.size, 1, 'onclose should schedule a reconnect timer')
    const [scheduledId] = timers.keys()

    // Explicit connect() must cancel the pending timer
    client.connect('ws://localhost:8002/ws/terminal', () => {})
    assert.equal(clearedIds.includes(scheduledId), true, 'pending reconnect timer should be cleared')
    assert.equal(timers.size, 0)
    assert.equal(MockWebSocket.instances.length, 2)

    client.disconnect()
  } finally {
    globalThis.WebSocket = originalWebSocket
    globalThis.setTimeout = originalSetTimeout
    globalThis.clearTimeout = originalClearTimeout
  }
})

test('WsClient auto-reconnects after unexpected close and ignores late callbacks from prior socket', () => {
  const originalWebSocket = globalThis.WebSocket
  const originalSetTimeout = globalThis.setTimeout
  const originalClearTimeout = globalThis.clearTimeout
  MockWebSocket.instances = []
  globalThis.WebSocket = MockWebSocket

  const timers = new Map()
  let nextTimerId = 1

  globalThis.setTimeout = (fn, delay) => {
    const id = nextTimerId++
    timers.set(id, { fn, delay })
    return id
  }
  globalThis.clearTimeout = (id) => {
    timers.delete(id)
  }

  try {
    const client = new WsClient()
    const events = []
    client.connect('ws://localhost:8000/ws/terminal', (e) => events.push(e))
    const ws1 = MockWebSocket.instances[0]
    ws1.onopen?.()
    assert.equal(client.getStatus(), 'connected')

    // Unexpected close schedules reconnect
    ws1.onclose?.()
    assert.equal(client.getStatus(), 'disconnected')
    assert.equal(timers.size, 1)

    // Execute scheduled reconnect timer -> opens ws2
    const [{ fn }] = timers.values()
    timers.clear()
    fn()
    assert.equal(MockWebSocket.instances.length, 2)
    const ws2 = MockWebSocket.instances[1]
    ws2.onopen?.()
    assert.equal(client.getStatus(), 'connected')

    // Stale events on ws1 after reconnect must not affect ws2
    ws1.onclose?.()
    ws1.onerror?.()
    assert.equal(client.getStatus(), 'connected')

    ws2.onmessage?.({
      data: JSON.stringify({ type: 'queue:variables', template_id: 'reconnected', rows: [] }),
    })
    assert.equal(events.length, 1)
    assert.equal(events[0].template_id, 'reconnected')

    client.disconnect()
  } finally {
    globalThis.WebSocket = originalWebSocket
    globalThis.setTimeout = originalSetTimeout
    globalThis.clearTimeout = originalClearTimeout
  }
})

test('WsClient.onmessage ignores malformed JSON but reports handler exceptions without disconnecting', () => {
  const originalWebSocket = globalThis.WebSocket
  const originalConsoleError = console.error
  MockWebSocket.instances = []
  globalThis.WebSocket = MockWebSocket

  const consoleErrors = []
  console.error = (...args) => {
    consoleErrors.push(args)
  }

  try {
    const client = new WsClient()
    const received = []
    const handlerErrors = []
    const statuses = []

    client.connect(
      'ws://localhost:8000/ws/terminal',
      (event) => {
        if (event.type === 'queue:bitmap' && event.bitmap_b64 === 'THROW') {
          throw new Error('boom in handler')
        }
        received.push(event)
      },
      (status) => statuses.push(status),
      (err, event) => handlerErrors.push({ err, event })
    )

    const ws = MockWebSocket.instances[0]
    ws.onopen?.()
    assert.equal(client.getStatus(), 'connected')

    // Malformed JSON frame is silently ignored
    ws.onmessage?.({ data: '{not valid json' })
    assert.equal(received.length, 0)
    assert.equal(handlerErrors.length, 0)
    assert.equal(consoleErrors.length, 0)
    assert.equal(client.getStatus(), 'connected')

    // Runtime exception thrown by handler is logged and forwarded, not swallowed
    ws.onmessage?.({
      data: JSON.stringify({
        type: 'queue:bitmap',
        bitmap_b64: 'THROW',
        width: 1,
        height: 1,
        density: 3,
      }),
    })
    assert.equal(consoleErrors.length, 1)
    assert.equal(handlerErrors.length, 1)
    assert.match(String(handlerErrors[0].err), /boom in handler/)
    assert.equal(handlerErrors[0].event.type, 'queue:bitmap')
    assert.equal(ws.closed, false)
    assert.equal(client.getStatus(), 'connected')

    // Subsequent valid messages still work on the same open socket
    ws.onmessage?.({
      data: JSON.stringify({
        type: 'queue:bitmap',
        bitmap_b64: 'AA==',
        width: 1,
        height: 1,
        density: 5,
      }),
    })
    assert.equal(received.length, 1)
    assert.equal(received[0].density, 5)

    client.disconnect()
  } finally {
    globalThis.WebSocket = originalWebSocket
    console.error = originalConsoleError
  }
})
