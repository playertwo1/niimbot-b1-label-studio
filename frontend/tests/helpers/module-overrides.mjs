import './ts-loader-register.mjs'
import { LOADER_CONTROL_PORT_SYMBOL } from './ts-loader-register.mjs'

const LOADER_SCOPE_PARAM = '__loaderScope'

let nextScopeCounter = 0
let nextRequestCounter = 0
const pendingAcks = new Map()
let listenerAttached = false

function getControlPort() {
  const port = globalThis[LOADER_CONTROL_PORT_SYMBOL]
  if (!port) {
    throw new Error('ts-loader control port is not initialized')
  }
  if (!listenerAttached) {
    listenerAttached = true
    port.on('message', (message) => {
      if (message?.type !== 'ack') return
      const resolveAck = pendingAcks.get(message.id)
      if (resolveAck) {
        pendingAcks.delete(message.id)
        if (pendingAcks.size === 0) {
          port.unref()
        }
        resolveAck()
      }
    })
  }
  return port
}

function sendLoaderCommand(payload) {
  const port = getControlPort()
  const id = ++nextRequestCounter
  return new Promise((resolve) => {
    pendingAcks.set(id, resolve)
    port.ref()
    port.postMessage({ ...payload, id })
  })
}

function normalizeOverrideUrl(target, parentUrl) {
  if (typeof target !== 'string') {
    throw new TypeError('Module override target must be a URL or path string')
  }
  if (target.startsWith('file:') || target.startsWith('node:')) {
    return target
  }
  return new URL(target, parentUrl).href
}

export async function createLoaderScope(overrides = {}, parentUrl = import.meta.url) {
  const scopeId = `scope-${++nextScopeCounter}`
  const normalizedOverrides = {}
  for (const [specifier, target] of Object.entries(overrides)) {
    normalizedOverrides[specifier] = normalizeOverrideUrl(target, parentUrl)
  }

  await sendLoaderCommand({
    type: 'setScope',
    scopeId,
    overrides: normalizedOverrides,
  })

  return {
    scopeId,
    import(specifier, baseUrl = parentUrl) {
      const targetUrl = new URL(specifier, baseUrl)
      targetUrl.searchParams.set(LOADER_SCOPE_PARAM, scopeId)
      return import(targetUrl.href)
    },
    async dispose() {
      await sendLoaderCommand({
        type: 'deleteScope',
        scopeId,
      })
    },
  }
}

export async function importWithOverrides(specifier, overrides = {}, parentUrl = import.meta.url) {
  const scope = await createLoaderScope(overrides, parentUrl)
  return scope.import(specifier, parentUrl)
}
