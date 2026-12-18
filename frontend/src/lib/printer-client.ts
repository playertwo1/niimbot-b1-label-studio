import { NiimbotBluetoothClient, NiimbotSerialClient, ImageEncoder } from '@mmote/niimbluelib'
import { B1_MAX_PRINT_WIDTH, bitmapToCanvas, prepareB1PrintBitmap, resolveB1CalibrationOffsets } from './label-renderer'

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

interface PacketProgressEventLike {
  progress?: number
  percent?: number
  current?: number
  total?: number
  sent?: number
  packet?: number
  packetsTotal?: number
}

interface PrintProgressEventLike {
  page?: number
  pagesTotal?: number
  pagePrintProgress?: number
  pageFeedProgress?: number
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

function extractPacketProgressPercent(event: PacketProgressEventLike | undefined): number | null {
  if (!event || typeof event !== 'object') return null
  if (typeof event.progress === 'number') return clampPercent(event.progress)
  if (typeof event.percent === 'number') return clampPercent(event.percent)
  if (typeof event.current === 'number' && typeof event.total === 'number' && event.total > 0) {
    return clampPercent((event.current / event.total) * 100)
  }
  if (typeof event.sent === 'number' && typeof event.total === 'number' && event.total > 0) {
    return clampPercent((event.sent / event.total) * 100)
  }
  if (typeof event.packet === 'number' && typeof event.packetsTotal === 'number' && event.packetsTotal > 0) {
    return clampPercent((event.packet / event.packetsTotal) * 100)
  }
  return null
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
}

export class PrinterClient {
  private bleClient: NiimbotBluetoothClient | null = null
  private serialClient: NiimbotSerialClient | null = null
  private activeType: ConnectionType | null = null
  private deviceName: string | null = null
  private disconnectCallback: (() => void) | null = null
  private activePrintCancel: (() => Promise<void>) | null = null
  private readonly createBluetoothClient: () => NiimbotBluetoothClient
  private readonly createSerialClient: () => NiimbotSerialClient

  constructor(factories: PrinterTransportFactories = {}) {
    this.createBluetoothClient = factories.createBluetoothClient ?? (() => new NiimbotBluetoothClient())
    this.createSerialClient = factories.createSerialClient ?? (() => new NiimbotSerialClient())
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
    const printTaskOptions: {
      totalPages: number
      density: number
      labelType?: number
    } = {
      totalPages,
      density: options.density,
    }
    if (typeof options.labelType === 'number') {
      printTaskOptions.labelType = options.labelType
    }
    const printTask = client.abstraction.newPrintTask('B1', printTaskOptions)

    const emitter = client as unknown as EventEmitterLike
    const estimatedTotalPackets = Math.max(1, (encoded.rows ?? 1) + 3)
    let hasNativePacketProgress = false
    let phase: PrintProgressPhase = 'sending'
    let sentPackets = 0
    let settled = false
    let printFailed = false
    let printEndCalled = false
    let cancelPromise: Promise<void> | null = null
    let rejectInterrupt: ((reason: unknown) => void) | null = null

    const interruptPromise = new Promise<never>((_resolve, reject) => {
      rejectInterrupt = reject
    })
    interruptPromise.catch(() => undefined)

    const emitProgress = (progress: PrintProgress) => {
      if (settled || cancelPromise) return
      execution?.onProgress?.(progress)
    }

    const onPacketProgress = (rawEvent: unknown) => {
      const percent = extractPacketProgressPercent(rawEvent as PacketProgressEventLike)
      if (percent === null) return
      hasNativePacketProgress = true
      phase = 'sending'
      emitProgress({
        phase: 'sending',
        percent,
        page: 1,
        totalPages,
      })
    }

    const onPacketSent = () => {
      if (hasNativePacketProgress || phase !== 'sending') return
      sentPackets += 1
      emitProgress({
        phase: 'sending',
        percent: clampPercent((sentPackets / estimatedTotalPackets) * 100),
        page: 1,
        totalPages,
      })
    }

    const onPrintProgress = (rawEvent: unknown) => {
      const event = rawEvent as PrintProgressEventLike | undefined
      phase = 'printing'
      const evtTotal = Math.max(1, event?.pagesTotal ?? totalPages)
      const rawPage = Math.max(0, Math.min(evtTotal, event?.page ?? 1))
      const pagePrintProgress = clampPercent(event?.pagePrintProgress ?? 0)
      const pageFeedProgress = clampPercent(event?.pageFeedProgress ?? 0)
      const currentPagePercent = clampPercent((pagePrintProgress + pageFeedProgress) / 2)
      const completedPages = Math.max(0, rawPage - 1)
      const percent =
        evtTotal === 1
          ? currentPagePercent
          : clampPercent(((completedPages * 100) + currentPagePercent) / evtTotal)
      emitProgress({
        phase: 'printing',
        percent,
        page: Math.max(1, rawPage),
        totalPages: evtTotal,
        pagePrintProgress,
        pageFeedProgress,
      })
    }

    const onDisconnect = () => {
      rejectInterrupt?.(new PrinterClientError('PRINTER_NOT_CONNECTED', 'Printer not connected'))
    }

    const triggerCancel = (): Promise<void> => {
      if (cancelPromise) return cancelPromise
      printEndCalled = true
      cancelPromise = (async () => {
        try {
          await client.abstraction.printEnd()
        } catch (endError) {
          rejectInterrupt?.(endError)
          throw endError
        }
        rejectInterrupt?.(new PrinterClientError('PRINT_CANCELLED', 'Print cancelled'))
      })()
      cancelPromise.catch(() => undefined)
      return cancelPromise
    }

    const onAbort = () => {
      void triggerCancel()
    }

    const raceStep = async <T>(step: Promise<T>): Promise<T> => {
      step.catch(() => undefined)
      const result = await Promise.race([step, interruptPromise])
      if (cancelPromise) {
        await cancelPromise
        throw new PrinterClientError('PRINT_CANCELLED', 'Print cancelled')
      }
      return result
    }

    emitter.on('printpacketprogress', onPacketProgress)
    emitter.on('printprogress', onPrintProgress)
    emitter.on('packetsent', onPacketSent)
    emitter.on('disconnect', onDisconnect)
    execution?.signal?.addEventListener('abort', onAbort, { once: true })
    this.activePrintCancel = triggerCancel

    emitProgress({
      phase: 'sending',
      percent: 0,
      page: 1,
      totalPages,
    })

    try {
      await raceStep(printTask.printInit())
      await raceStep(printTask.printPage(encoded, totalPages))
      phase = 'printing'
      await raceStep(printTask.waitForPageFinished())
      await raceStep(printTask.waitForFinished())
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
      if (this.activePrintCancel === triggerCancel) {
        this.activePrintCancel = null
      }
      removeClientListener(emitter, 'printpacketprogress', onPacketProgress)
      removeClientListener(emitter, 'printprogress', onPrintProgress)
      removeClientListener(emitter, 'packetsent', onPacketSent)
      removeClientListener(emitter, 'disconnect', onDisconnect)
      execution?.signal?.removeEventListener('abort', onAbort)
      if (!printEndCalled) {
        printEndCalled = true
        if (printFailed) {
          await client.abstraction.printEnd().catch(() => undefined)
        } else {
          await client.abstraction.printEnd()
        }
      }
    }
  }
}

export const printerClient = new PrinterClient()
