import { register } from 'node:module'
import { MessageChannel } from 'node:worker_threads'

export const LOADER_CONTROL_PORT_SYMBOL = Symbol.for('niimbot.tsLoaderControlPort')

if (!globalThis[LOADER_CONTROL_PORT_SYMBOL]) {
  const { port1, port2 } = new MessageChannel()
  port1.unref()
  globalThis[LOADER_CONTROL_PORT_SYMBOL] = port1
  register('./ts-loader-hooks.mjs', import.meta.url, {
    data: { port: port2 },
    transferList: [port2],
  })
}
