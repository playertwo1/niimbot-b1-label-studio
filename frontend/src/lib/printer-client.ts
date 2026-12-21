import {
  NiimbotBluetoothClient,
  NiimbotSerialClient,
  ImageEncoder,
  LabelType,
  PacketGenerator,
  type NiimbotPacket,
} from '@mmote/niimbluelib'
import { B1_MAX_PRINT_WIDTH, bitmapToCanvas, prepareB1PrintBitmap, resolveB1CalibrationOffsets } from './label-renderer'

const B1_DEFAULT_LABEL_TYPE = LabelType.WithGaps
const B1_DEFAULT_COLOR = 0
const B1_PAGE_TIMEOUT_MS = 10_000
const B1_STATUS_TIMEOUT_MS = 5_000
const B1_STATUS_POLL_INTERVAL_MS = 300

export type ConnectionType = 'bluetooth' | 'serial'

export type PrinterClientErrorCode =
  | 'BLUETOOTH_CONNECTION_SUPERSEDED'
  | 'SERIAL_CONNECTION_SUPERSEDED'
  | 'PRINTER_NOT_CONNECTED'
  | 'PRINT_WIDTH_EXCEEDED'
  | 'PRINT_CANCELLED'

export interface PrinterClientErrorDetails {
  widthDots?: number
  maxWidthDots?: number
  completedRows?: number
}

export class PrinterClientError extends Error {
  readonly code: PrinterClientErrorCode
  readonly details?: PrinterClientErrorDetails

  constructor(
    code: PrinterClientErrorCode,
    message: string,
    details?: PrinterClientErrorDetails,
  ) {
    super(message)
    this.name = 'PrinterClientError'
    this.code = code
    this.details = details
  }
}

export function isPrintCancelledError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'PRINT_CANCELLED'
  )
}

export type PrintProgressPhase = 'sending' | 'printing'

export interface PrintProgress {
  phase: PrintProgressPhase
  percent: number
  page: number
  totalPages: number
  pagePrintProgress?: number
  pageFeedProgress?: number
}

export interface PrintExecutionOptions {
  signal?: AbortSignal
  onProgress?: (progress: PrintProgress) => void
}

interface EventEmitterLike {
  on: (event: string, listener: (...args: unknown[]) => void) => unknown
  off?: (event: string, listener: (...args: unknown[]) => void) => unknown
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => unknown
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

function removeClientListener(
  emitter: EventEmitterLike,
  event: string,
  listener: (...args: unknown[]) => void,
): void {
  if (typeof emitter.off === 'function') {
    emitter.off(event, listener)
  } else if (typeof emitter.removeListener === 'function') {
    emitter.removeListener(event, listener)
  }
}

export type PrinterStatus = {
  connected: boolean
  deviceName: string | null
  type: ConnectionType | null
}

export type PrintOptions = {
  density: number
  quantity: number
  labelType?: number
  printHalf?: 'both' | 'top' | 'bottom'
  printDirection?: 'top' | 'left'
  offsetTransverseDots?: number
  offsetFeedDots?: number
}


export interface PrinterTransportFactories {
  createBluetoothClient?: () => NiimbotBluetoothClient
  createSerialClient?: () => NiimbotSerialClient
  statusPollIntervalMs?: number
}

export class PrinterClient {
  private bleClient: NiimbotBluetoothClient | null = null
  private serialClient: NiimbotSerialClient | null = null
  private activeType: ConnectionType | null = null
  private deviceName: string | null = null
  private disconnectCallback: (() => void) | null = null
  private activePrintCancel: (() => Promise<void>) | null = null
  private printQueue: Promise<void> = Promise.resolve()
  private readonly createBluetoothClient: () => NiimbotBluetoothClient
  private readonly createSerialClient: () => NiimbotSerialClient
  private readonly statusPollIntervalMs: number

  constructor(factories: PrinterTransportFactories = {}) {
    this.createBluetoothClient = factories.createBluetoothClient ?? (() => new NiimbotBluetoothClient())
    this.createSerialClient = factories.createSerialClient ?? (() => new NiimbotSerialClient())
    this.statusPollIntervalMs = factories.statusPollIntervalMs ?? B1_STATUS_POLL_INTERVAL_MS
  }

  setDisconnectCallback(cb: () => void) {
    this.disconnectCallback = cb
  }

  private async disconnectTransport(type: ConnectionType): Promise<void> {
    if (type === 'bluetooth') {
      const previous = this.bleClient
      this.bleClient = null
      if (this.activeType === 'bluetooth') {
        this.activeType = null
        this.deviceName = null
      }
      if (previous) {
        await previous.disconnect().catch(() => undefined)
      }
      return
    }
    const previous = this.serialClient
    this.serialClient = null
    if (this.activeType === 'serial') {
      this.activeType = null
      this.deviceName = null
    }
    if (previous) {
      await previous.disconnect().catch(() => undefined)
    }
  }

  getStatus(): PrinterStatus {
    const connected =
      this.activeType === 'bluetooth'
        ? (this.bleClient?.isConnected() ?? false)
        : (this.serialClient?.isConnected() ?? false)
    return {
      connected: this.activeType !== null && connected,
      deviceName: this.deviceName,
      type: this.activeType,
    }
  }

  async connectBluetooth(): Promise<string> {
    await this.disconnectTransport('bluetooth')
    await this.disconnectTransport('serial')

    const client = this.createBluetoothClient()
    this.bleClient = client
    client.on('disconnect', () => {
      if (this.activeType !== 'bluetooth' || this.bleClient !== client) return
      this.activeType = null
      this.deviceName = null
      this.disconnectCallback?.()
    })

    try {
      const info = await client.connect()
      if (this.bleClient !== client) {
        await client.disconnect().catch(() => undefined)
        throw new PrinterClientError(
          'BLUETOOTH_CONNECTION_SUPERSEDED',
          'Bluetooth connection superseded',
        )
      }
      this.activeType = 'bluetooth'
      this.deviceName = info.deviceName ?? 'Bluetooth Printer'
      return this.deviceName
    } catch (error) {
      if (this.bleClient === client) {
        this.bleClient = null
      }
      throw error
    }
  }

  async connectSerial(): Promise<string> {
    await this.disconnectTransport('serial')
    await this.disconnectTransport('bluetooth')

    const client = this.createSerialClient()
    this.serialClient = client
    client.on('disconnect', () => {
      if (this.activeType !== 'serial' || this.serialClient !== client) return
      this.activeType = null
      this.deviceName = null
      this.disconnectCallback?.()
    })

    try {
      const info = await client.connect()
      if (this.serialClient !== client) {
        await client.disconnect().catch(() => undefined)
        throw new PrinterClientError(
          'SERIAL_CONNECTION_SUPERSEDED',
          'Serial connection superseded',
        )
      }
      this.activeType = 'serial'
      this.deviceName = info.deviceName ?? 'Serial Printer'
      return this.deviceName
    } catch (error) {
      if (this.serialClient === client) {
        this.serialClient = null
      }
      throw error
    }
  }

  async disconnect(): Promise<void> {
    if (this.activeType === 'bluetooth' && this.bleClient) {
      const client = this.bleClient
      this.bleClient = null
      this.activeType = null
      this.deviceName = null
      await client.disconnect()
      return
    }
    if (this.activeType === 'serial' && this.serialClient) {
      const client = this.serialClient
      this.serialClient = null
      this.activeType = null
      this.deviceName = null
      await client.disconnect()
      return
    }
    this.activeType = null
    this.deviceName = null
  }

  async cancelPrint(): Promise<void> {
    if (!this.activePrintCancel) return
    await this.activePrintCancel()
  }

  async print(
    bitmap: Uint8Array,
    bitmapWidth: number,
    bitmapHeight: number,
    options: PrintOptions,
    execution?: PrintExecutionOptions
  ): Promise<void> {
    if (execution?.signal?.aborted) {
      throw new PrinterClientError('PRINT_CANCELLED', 'Print cancelled')
    }

    const previousJob = this.printQueue
    let releaseQueue!: () => void
    const currentJobDone = new Promise<void>((resolve) => {
      releaseQueue = resolve
    })
    this.printQueue = previousJob.catch(() => undefined).then(() => currentJobDone)

    await previousJob.catch(() => undefined)

    try {
      await this.executePrintJob(bitmap, bitmapWidth, bitmapHeight, options, execution)
    } finally {
      releaseQueue()
    }
  }

  private async executePrintJob(
    bitmap: Uint8Array,
    bitmapWidth: number,
    bitmapHeight: number,
    options: PrintOptions,
    execution?: PrintExecutionOptions
  ): Promise<void> {
    if (execution?.signal?.aborted) {
      throw new PrinterClientError('PRINT_CANCELLED', 'Print cancelled')
    }

    const client =
      this.activeType === 'bluetooth' ? this.bleClient : this.serialClient
    if (!client || !client.isConnected()) {
      throw new PrinterClientError('PRINTER_NOT_CONNECTED', 'Printer not connected')
    }

    const printDirection = options.printDirection ?? 'top'
    const { bitmap: workBitmap, width: workWidth, height: workHeight } = prepareB1PrintBitmap({
      bitmap,
      width: bitmapWidth,
      height: bitmapHeight,
      printDirection,
      printHalf: options.printHalf ?? 'both',
      calibration: resolveB1CalibrationOffsets(options),
    })

    const canvas = bitmapToCanvas(workBitmap, workWidth, workHeight)

    const encoded = ImageEncoder.encodeCanvas(canvas, printDirection)
    if (encoded.cols > B1_MAX_PRINT_WIDTH) {
      throw new PrinterClientError(
        'PRINT_WIDTH_EXCEEDED',
        `B1 print width ${encoded.cols} exceeds ${B1_MAX_PRINT_WIDTH} dots`,
        { widthDots: encoded.cols, maxWidthDots: B1_MAX_PRINT_WIDTH },
      )
    }

    if (execution?.signal?.aborted) {
      throw new PrinterClientError('PRINT_CANCELLED', 'Print cancelled')
    }

    const totalPages = Math.max(1, options.quantity)
    const labelType = typeof options.labelType === 'number' ? options.labelType : B1_DEFAULT_LABEL_TYPE
    const printheadPixels = client.getModelMetadata?.()?.printheadPixels

    const initPackets: NiimbotPacket[] = [
      PacketGenerator.setDensity(options.density),
      PacketGenerator.setLabelType(labelType),
      PacketGenerator.printStart7b(totalPages, B1_DEFAULT_COLOR),
    ]
    const pagePackets: NiimbotPacket[] = [
      PacketGenerator.pageStart(),
      PacketGenerator.setPageSize6b(encoded.rows, encoded.cols, totalPages),
      ...PacketGenerator.writeImageData(encoded, { printheadPixels }),
      PacketGenerator.pageEnd(),
    ]

    const emitter = client as unknown as EventEmitterLike
    let settled = false
    let printFailed = false
    let cancelRequested = false
    let disconnectRequested = false
    let cancelSleep: (() => void) | null = null
    let rejectDisconnect: ((reason: unknown) => void) | null = null

    const wakeSleep = () => {
      const fn = cancelSleep
      cancelSleep = null
      fn?.()
    }

    let resolveTeardown!: () => void
    let rejectTeardown!: (reason: unknown) => void
    const teardownPromise = new Promise<void>((resolve, reject) => {
      resolveTeardown = resolve
      rejectTeardown = reject
    })
    teardownPromise.catch(() => undefined)

    const disconnectPromise = new Promise<never>((_resolve, reject) => {
      rejectDisconnect = reject
    })
    disconnectPromise.catch(() => undefined)

    const emitProgress = (progress: PrintProgress) => {
      if (settled || cancelRequested || disconnectRequested) return
      execution?.onProgress?.(progress)
    }

    const throwIfInterrupted = () => {
      if (disconnectRequested) {
        throw new PrinterClientError('PRINTER_NOT_CONNECTED', 'Printer not connected')
      }
      if (cancelRequested) {
        throw new PrinterClientError('PRINT_CANCELLED', 'Print cancelled')
      }
    }

    const onDisconnect = () => {
      disconnectRequested = true
      wakeSleep()
      rejectDisconnect?.(new PrinterClientError('PRINTER_NOT_CONNECTED', 'Printer not connected'))
    }

    const triggerCancel = (): Promise<void> => {
      cancelRequested = true
      wakeSleep()
      return teardownPromise
    }

    const onAbort = () => {
      void triggerCancel()
    }

    const raceDisconnect = async <T>(step: Promise<T>): Promise<T> => {
      step.catch(() => undefined)
      return Promise.race([step, disconnectPromise])
    }

    const sendPacketsSequentially = async (
      packets: NiimbotPacket[],
      forceTimeout?: number,
      onPacketDelivered?: (deliveredCount: number, totalCount: number) => void,
    ): Promise<void> => {
      let delivered = 0
      for (const packet of packets) {
        throwIfInterrupted()
        try {
          await raceDisconnect(
            forceTimeout === undefined
              ? client.abstraction.send(packet)
              : client.abstraction.send(packet, forceTimeout),
          )
        } catch (error) {
          if (disconnectRequested) {
            throw new PrinterClientError('PRINTER_NOT_CONNECTED', 'Printer not connected')
          }
          if (cancelRequested) {
            throw new PrinterClientError('PRINT_CANCELLED', 'Print cancelled')
          }
          throw error
        }
        throwIfInterrupted()
        delivered += 1
        onPacketDelivered?.(delivered, packets.length)
      }
    }

    const sleepAbortable = (delayMs: number): Promise<void> => {
      if (cancelRequested || disconnectRequested) {
        return Promise.resolve()
      }
      return new Promise<void>((resolve) => {
        let done = false
        const finish = () => {
          if (done) return
          done = true
          clearTimeout(timer)
          if (cancelSleep === finish) {
            cancelSleep = null
          }
          resolve()
        }
        const timer = setTimeout(finish, delayMs)
        cancelSleep = finish
      })
    }

    const pollPrintStatusUntilFinished = async (): Promise<void> => {
      emitProgress({
        phase: 'printing',
        percent: 0,
        page: 1,
        totalPages,
        pagePrintProgress: 0,
        pageFeedProgress: 0,
      })

      client.abstraction.setPacketTimeout(B1_STATUS_TIMEOUT_MS)
      try {
        while (true) {
          throwIfInterrupted()
          await sleepAbortable(this.statusPollIntervalMs)
          throwIfInterrupted()

          let status: { page: number; pagePrintProgress: number; pageFeedProgress: number }
          try {
            status = await raceDisconnect(client.abstraction.getPrintStatus(2))
          } catch (error) {
            if (disconnectRequested) {
              throw new PrinterClientError('PRINTER_NOT_CONNECTED', 'Printer not connected')
            }
            if (cancelRequested) {
              throw new PrinterClientError('PRINT_CANCELLED', 'Print cancelled')
            }
            throw error
          }
          throwIfInterrupted()

          const rawPage = Math.max(0, Math.min(totalPages, status.page))
          const pagePrintProgress = clampPercent(status.pagePrintProgress)
          const pageFeedProgress = clampPercent(status.pageFeedProgress)
          const currentPagePercent = clampPercent((pagePrintProgress + pageFeedProgress) / 2)
          const completedPages = Math.max(0, rawPage - 1)
          const percent =
            totalPages === 1
              ? currentPagePercent
              : clampPercent(((completedPages * 100) + currentPagePercent) / totalPages)

          emitProgress({
            phase: 'printing',
            percent,
            page: Math.max(1, rawPage),
            totalPages,
            pagePrintProgress,
            pageFeedProgress,
          })

          if (status.page >= totalPages) {
            break
          }
        }
      } finally {
        wakeSleep()
        client.abstraction.setDefaultPacketTimeout()
      }
    }

    emitter.on('disconnect', onDisconnect)
    execution?.signal?.addEventListener('abort', onAbort, { once: true })
    this.activePrintCancel = triggerCancel

    emitProgress({
      phase: 'sending',
      percent: 0,
      page: 1,
      totalPages,
    })

    let teardownError: unknown = null
    try {
      await sendPacketsSequentially(initPackets)
      await sendPacketsSequentially(pagePackets, B1_PAGE_TIMEOUT_MS, (delivered, total) => {
        emitProgress({
          phase: 'sending',
          percent: clampPercent((delivered / total) * 100),
          page: 1,
          totalPages,
        })
      })
      await pollPrintStatusUntilFinished()
      emitProgress({
        phase: 'printing',
        percent: 100,
        page: totalPages,
        totalPages,
        pagePrintProgress: 100,
        pageFeedProgress: 100,
      })
    } catch (error) {
      printFailed = true
      throw error
    } finally {
      settled = true
      wakeSleep()
      if (this.activePrintCancel === triggerCancel) {
        this.activePrintCancel = null
      }
      removeClientListener(emitter, 'disconnect', onDisconnect)
      execution?.signal?.removeEventListener('abort', onAbort)
      try {
        if (!disconnectRequested && (!printFailed || cancelRequested)) {
          await client.abstraction.printEnd()
        } else {
          await client.abstraction.printEnd().catch(() => undefined)
        }
      } catch (endError) {
        teardownError = endError
        throw endError
      } finally {
        if (teardownError) {
          rejectTeardown(teardownError)
        } else {
          resolveTeardown()
        }
      }
    }
  }
}

export const printerClient = new PrinterClient()
