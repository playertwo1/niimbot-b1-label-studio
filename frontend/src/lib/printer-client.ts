import {
  NiimbotBluetoothClient,
  NiimbotSerialClient,
  ImageEncoder,
  LabelType,
  PacketGenerator,
  type CombinedRfidInfo,
  type HeartbeatData,
  type NiimbotPacket,
  type PaperInfo,
  type PrinterInfo,
  type RfidInfo,
} from '@mmote/niimbluelib'
import { B1_MAX_PRINT_WIDTH, bitmapToCanvas, prepareB1PrintBitmap, resolveB1CalibrationOffsets } from './label-renderer'

const B1_DEFAULT_LABEL_TYPE = LabelType.WithGaps
const B1_DEFAULT_COLOR = 0
const B1_PAGE_TIMEOUT_MS = 10_000
const B1_STATUS_TIMEOUT_MS = 5_000
const B1_STATUS_POLL_INTERVAL_MS = 300

export type ConnectionType = 'bluetooth' | 'serial'

export interface PrinterRfidSummary {
  tagPresent: boolean
  uuid?: string
  barCode?: string
  serialNumber?: string
  allPaper?: number
  usedPaper?: number
  remainingPaper?: number
  consumablesType?: number
  paperWidthMm?: number
  paperHeightMm?: number
  paperDirection?: number
}

export interface PrinterTelemetry {
  batteryPercent: number | null
  heartbeatHealthy: boolean
  heartbeatFailedAttempts: number
  paperInserted: boolean | null
  lidClosed: boolean | null
  hardwareVersion: string | null
  softwareVersion: string | null
  serialNumber: string | null
  modelId: number | null
  rfid: PrinterRfidSummary | null
  rfidLoading: boolean
  rfidError: boolean
}

export function createEmptyPrinterTelemetry(): PrinterTelemetry {
  return {
    batteryPercent: null,
    heartbeatHealthy: true,
    heartbeatFailedAttempts: 0,
    paperInserted: null,
    lidClosed: null,
    hardwareVersion: null,
    softwareVersion: null,
    serialNumber: null,
    modelId: null,
    rfid: null,
    rfidLoading: false,
    rfidError: false,
  }
}

function arePrinterRfidSummariesEqual(
  a: PrinterRfidSummary | null,
  b: PrinterRfidSummary | null,
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.tagPresent === b.tagPresent &&
    a.uuid === b.uuid &&
    a.barCode === b.barCode &&
    a.serialNumber === b.serialNumber &&
    a.allPaper === b.allPaper &&
    a.usedPaper === b.usedPaper &&
    a.remainingPaper === b.remainingPaper &&
    a.consumablesType === b.consumablesType &&
    a.paperWidthMm === b.paperWidthMm &&
    a.paperHeightMm === b.paperHeightMm &&
    a.paperDirection === b.paperDirection
  )
}

function arePrinterTelemetryEqual(
  a: PrinterTelemetry,
  b: PrinterTelemetry,
): boolean {
  return (
    a.batteryPercent === b.batteryPercent &&
    a.heartbeatHealthy === b.heartbeatHealthy &&
    a.heartbeatFailedAttempts === b.heartbeatFailedAttempts &&
    a.paperInserted === b.paperInserted &&
    a.lidClosed === b.lidClosed &&
    a.hardwareVersion === b.hardwareVersion &&
    a.softwareVersion === b.softwareVersion &&
    a.serialNumber === b.serialNumber &&
    a.modelId === b.modelId &&
    a.rfidLoading === b.rfidLoading &&
    a.rfidError === b.rfidError &&
    arePrinterRfidSummariesEqual(a.rfid, b.rfid)
  )
}

interface BatterySourceLike {
  batteryPercents?: number
  chargeLevel?: number
  charge?: number
}

export function normalizeBatteryPercent(source: BatterySourceLike | null | undefined): number | null {
  if (!source || typeof source !== 'object') return null
  if (typeof source.batteryPercents === 'number' && Number.isFinite(source.batteryPercents)) {
    return Math.max(0, Math.min(100, Math.round(source.batteryPercents)))
  }
  const legacyLevel =
    typeof source.chargeLevel === 'number' && Number.isFinite(source.chargeLevel)
      ? source.chargeLevel
      : typeof source.charge === 'number' && Number.isFinite(source.charge)
      ? source.charge
      : null
  if (legacyLevel === null) return null
  if (legacyLevel >= 0 && legacyLevel <= 4) {
    return Math.max(0, Math.min(100, Math.round(legacyLevel * 25)))
  }
  return Math.max(0, Math.min(100, Math.round(legacyLevel)))
}

function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

export function normalizeCombinedRfidInfo(
  raw: CombinedRfidInfo | RfidInfo | null | undefined,
): PrinterRfidSummary | null {
  if (!raw || typeof raw !== 'object') return null
  const combined = raw as CombinedRfidInfo & Partial<RfidInfo>
  const labelInfo: Partial<RfidInfo> | undefined =
    combined.labelRfidInfo ??
    ('tagPresent' in combined ? (combined as Partial<RfidInfo>) : undefined)
  const paperInfo: Partial<PaperInfo> | undefined = combined.paperInfo

  if (!labelInfo && !paperInfo) return null

  const tagPresent = Boolean(labelInfo?.tagPresent)
  if (!tagPresent) {
    return { tagPresent: false }
  }

  const allPaper = isNonNegativeInteger(labelInfo?.allPaper) ? labelInfo.allPaper : undefined
  const usedPaper = isNonNegativeInteger(labelInfo?.usedPaper) ? labelInfo.usedPaper : undefined
  const remainingPaper =
    allPaper !== undefined && usedPaper !== undefined
      ? Math.max(0, allPaper - usedPaper)
      : undefined

  const rawConsumables =
    isPositiveFiniteNumber(labelInfo?.consumablesType)
      ? Math.round(labelInfo.consumablesType)
      : isPositiveFiniteNumber(paperInfo?.paperType)
      ? Math.round(paperInfo.paperType)
      : undefined

  const validPaperInfo = paperInfo && paperInfo.valid !== false ? paperInfo : undefined
  const paperWidthMm = isPositiveFiniteNumber(validPaperInfo?.paperWidth)
    ? Math.round(validPaperInfo.paperWidth * 10) / 10
    : undefined
  const paperHeightMm = isPositiveFiniteNumber(validPaperInfo?.paperHeight)
    ? Math.round(validPaperInfo.paperHeight * 10) / 10
    : undefined

  return {
    tagPresent: true,
    uuid: typeof labelInfo?.uuid === 'string' && labelInfo.uuid ? labelInfo.uuid : undefined,
    barCode: typeof labelInfo?.barCode === 'string' && labelInfo.barCode ? labelInfo.barCode : undefined,
    serialNumber:
      typeof labelInfo?.serialNumber === 'string' && labelInfo.serialNumber
        ? labelInfo.serialNumber
        : undefined,
    allPaper,
    usedPaper,
    remainingPaper,
    consumablesType: rawConsumables,
    paperWidthMm,
    paperHeightMm,
    paperDirection:
      typeof validPaperInfo?.direction === 'number' && Number.isFinite(validPaperInfo.direction)
        ? validPaperInfo.direction
        : undefined,
  }
}

interface ProtocolLike {
  send: (packet: NiimbotPacket, forceTimeout?: number) => Promise<unknown>
  getPrintStatus: (tries?: number) => Promise<{
    page: number
    pagePrintProgress: number
    pageFeedProgress: number
  }>
  setPacketTimeout: (value: number) => void
  setDefaultPacketTimeout: () => void
  printEnd: () => Promise<unknown>
}

interface TransportClientExtras {
  protocol?: ProtocolLike
  abstraction?: ProtocolLike
  startHeartbeat?: () => void
  stopHeartbeat?: () => void
  isHeartbeatStarted?: () => boolean
  fetchRfidInfo?: () => Promise<CombinedRfidInfo>
  getPrinterInfo?: () => PrinterInfo
  getRfidInfo?: () => CombinedRfidInfo
}

function getClientProtocol(client: NiimbotBluetoothClient | NiimbotSerialClient): ProtocolLike {
  const extras = client as unknown as TransportClientExtras
  const protocol = extras.protocol ?? extras.abstraction
  if (!protocol) {
    throw new PrinterClientError('PRINTER_NOT_CONNECTED', 'Printer protocol unavailable')
  }
  return protocol
}

function encodeCanvasSingleColor(
  canvas: HTMLCanvasElement,
  printDirection: 'top' | 'left',
): ReturnType<typeof ImageEncoder.encodeCanvas> {
  const encodeFn = ImageEncoder.encodeCanvas as unknown as (
    ...args: unknown[]
  ) => ReturnType<typeof ImageEncoder.encodeCanvas>
  if (ImageEncoder.encodeCanvas.length === 2) {
    return encodeFn(canvas, printDirection)
  }
  // PageColorType.SingleColor === 0 in @mmote/niimbluelib >= 0.47
  return encodeFn(canvas, 0, printDirection)
}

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
  private telemetry: PrinterTelemetry = createEmptyPrinterTelemetry()
  private telemetryListeners = new Set<(telemetry: PrinterTelemetry) => void>()
  private detachBleListeners: (() => void) | null = null
  private detachSerialListeners: (() => void) | null = null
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

  getTelemetry(): PrinterTelemetry {
    return {
      ...this.telemetry,
      rfid: this.telemetry.rfid ? { ...this.telemetry.rfid } : null,
    }
  }

  getTelemetrySnapshot(): PrinterTelemetry {
    return this.telemetry
  }

  subscribeTelemetry(listener: (telemetry: PrinterTelemetry) => void): () => void {
    this.telemetryListeners.add(listener)
    return () => {
      this.telemetryListeners.delete(listener)
    }
  }

  private emitTelemetry(): void {
    const snapshot = this.getTelemetry()
    for (const listener of this.telemetryListeners) {
      listener(snapshot)
    }
  }

  private updateTelemetry(patch: Partial<PrinterTelemetry>): void {
    const nextRfid =
      patch.rfid !== undefined
        ? (patch.rfid ? { ...patch.rfid } : null)
        : this.telemetry.rfid
    const candidate: PrinterTelemetry = {
      ...this.telemetry,
      ...patch,
      rfid: nextRfid,
    }
    if (arePrinterTelemetryEqual(this.telemetry, candidate)) {
      return
    }
    this.telemetry = candidate
    this.emitTelemetry()
  }

  private resetTelemetry(): void {
    const empty = createEmptyPrinterTelemetry()
    if (arePrinterTelemetryEqual(this.telemetry, empty)) {
      return
    }
    this.telemetry = empty
    this.emitTelemetry()
  }

  private isTransportCurrent(
    type: ConnectionType,
    client: NiimbotBluetoothClient | NiimbotSerialClient,
  ): boolean {
    return type === 'bluetooth' ? this.bleClient === client : this.serialClient === client
  }

  private isActiveConnectedClient(client: NiimbotBluetoothClient | NiimbotSerialClient): boolean {
    const active = this.activeType === 'bluetooth' ? this.bleClient : this.serialClient
    return active === client && client.isConnected()
  }

  private applyPrinterInfo(info: PrinterInfo | undefined): void {
    if (!info || typeof info !== 'object') return
    const battery = normalizeBatteryPercent(info as BatterySourceLike)
    this.updateTelemetry({
      hardwareVersion:
        typeof info.hardwareVersion === 'string' && info.hardwareVersion.trim()
          ? info.hardwareVersion.trim()
          : this.telemetry.hardwareVersion,
      softwareVersion:
        typeof info.softwareVersion === 'string' && info.softwareVersion.trim()
          ? info.softwareVersion.trim()
          : this.telemetry.softwareVersion,
      serialNumber:
        typeof info.serial === 'string' && info.serial.trim()
          ? info.serial.trim()
          : this.telemetry.serialNumber,
      modelId:
        typeof info.modelId === 'number' && Number.isFinite(info.modelId)
          ? info.modelId
          : this.telemetry.modelId,
      batteryPercent: battery !== null ? battery : this.telemetry.batteryPercent,
    })
  }

  private applyHeartbeat(data: HeartbeatData | undefined): void {
    if (!data || typeof data !== 'object') return
    const battery = normalizeBatteryPercent(data as BatterySourceLike)
    this.updateTelemetry({
      heartbeatHealthy: true,
      heartbeatFailedAttempts: 0,
      batteryPercent: battery !== null ? battery : this.telemetry.batteryPercent,
      paperInserted:
        typeof data.paperInserted === 'boolean' ? data.paperInserted : this.telemetry.paperInserted,
      lidClosed:
        typeof data.lidClosed === 'boolean' ? data.lidClosed : this.telemetry.lidClosed,
    })
  }

  private applyRfidInfo(raw: CombinedRfidInfo | RfidInfo | undefined): void {
    const normalized = normalizeCombinedRfidInfo(raw)
    this.updateTelemetry({
      rfid: normalized,
      rfidLoading: false,
      rfidError: false,
    })
  }

  private attachClientListeners(
    client: NiimbotBluetoothClient | NiimbotSerialClient,
    type: ConnectionType,
  ): () => void {
    const emitter = client as unknown as EventEmitterLike

    const onPrinterInfoFetched = (rawEvent: unknown) => {
      if (!this.isTransportCurrent(type, client)) return
      const evt = rawEvent as { info?: PrinterInfo } | PrinterInfo | undefined
      const info = evt && typeof evt === 'object' && 'info' in evt ? evt.info : (evt as PrinterInfo | undefined)
      this.applyPrinterInfo(info)
    }

    const onHeartbeat = (rawEvent: unknown) => {
      if (!this.isTransportCurrent(type, client)) return
      const evt = rawEvent as { data?: HeartbeatData } | HeartbeatData | undefined
      const data = evt && typeof evt === 'object' && 'data' in evt ? evt.data : (evt as HeartbeatData | undefined)
      this.applyHeartbeat(data)
    }

    const onHeartbeatFailed = (rawEvent: unknown) => {
      if (!this.isTransportCurrent(type, client)) return
      const evt = rawEvent as { failedAttempts?: number } | undefined
      const failedAttempts =
        typeof evt?.failedAttempts === 'number' && Number.isFinite(evt.failedAttempts) && evt.failedAttempts > 0
          ? Math.round(evt.failedAttempts)
          : this.telemetry.heartbeatFailedAttempts + 1
      this.updateTelemetry({
        heartbeatHealthy: false,
        heartbeatFailedAttempts: failedAttempts,
      })
    }

    const onRfidInfoFetched = (rawEvent: unknown) => {
      if (!this.isTransportCurrent(type, client)) return
      const evt = rawEvent as { info?: CombinedRfidInfo } | CombinedRfidInfo | undefined
      const info =
        evt && typeof evt === 'object' && 'info' in evt
          ? evt.info
          : (evt as CombinedRfidInfo | undefined)
      this.applyRfidInfo(info)
    }

    const onDisconnect = () => {
      if (this.activeType !== type || !this.isTransportCurrent(type, client)) return
      const extras = client as unknown as TransportClientExtras
      extras.stopHeartbeat?.()
      this.activeType = null
      this.deviceName = null
      this.resetTelemetry()
      this.disconnectCallback?.()
    }

    emitter.on('printerinfofetched', onPrinterInfoFetched)
    emitter.on('heartbeat', onHeartbeat)
    emitter.on('heartbeatfailed', onHeartbeatFailed)
    emitter.on('rfidinfofetched', onRfidInfoFetched)
    emitter.on('disconnect', onDisconnect)

    return () => {
      removeClientListener(emitter, 'printerinfofetched', onPrinterInfoFetched)
      removeClientListener(emitter, 'heartbeat', onHeartbeat)
      removeClientListener(emitter, 'heartbeatfailed', onHeartbeatFailed)
      removeClientListener(emitter, 'rfidinfofetched', onRfidInfoFetched)
      removeClientListener(emitter, 'disconnect', onDisconnect)
    }
  }

  private seedInitialTelemetryAndStartHeartbeat(
    client: NiimbotBluetoothClient | NiimbotSerialClient,
  ): void {
    const extras = client as unknown as TransportClientExtras
    if (typeof extras.getPrinterInfo === 'function') {
      try {
        this.applyPrinterInfo(extras.getPrinterInfo())
      } catch {
        // ignore if unavailable
      }
    }
    if (this.telemetry.rfid === null && typeof extras.getRfidInfo === 'function') {
      try {
        const existingRfid = extras.getRfidInfo()
        if (existingRfid && (existingRfid.labelRfidInfo || existingRfid.paperInfo)) {
          this.applyRfidInfo(existingRfid)
        }
      } catch {
        // ignore if unavailable
      }
    }
    if (typeof extras.startHeartbeat === 'function') {
      const alreadyStarted =
        typeof extras.isHeartbeatStarted === 'function' ? extras.isHeartbeatStarted() : false
      if (!alreadyStarted) {
        extras.startHeartbeat()
      }
    }
  }

  private async disconnectTransport(type: ConnectionType): Promise<void> {
    if (type === 'bluetooth') {
      const previous = this.bleClient
      const detach = this.detachBleListeners
      this.bleClient = null
      this.detachBleListeners = null
      detach?.()
      if (this.activeType === 'bluetooth') {
        this.activeType = null
        this.deviceName = null
        this.resetTelemetry()
      }
      if (previous) {
        const extras = previous as unknown as TransportClientExtras
        extras.stopHeartbeat?.()
        await previous.disconnect().catch(() => undefined)
      }
      return
    }
    const previous = this.serialClient
    const detach = this.detachSerialListeners
    this.serialClient = null
    this.detachSerialListeners = null
    detach?.()
    if (this.activeType === 'serial') {
      this.activeType = null
      this.deviceName = null
      this.resetTelemetry()
    }
    if (previous) {
      const extras = previous as unknown as TransportClientExtras
      extras.stopHeartbeat?.()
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
    this.resetTelemetry()
    const detach = this.attachClientListeners(client, 'bluetooth')
    this.detachBleListeners = detach

    try {
      const info = await client.connect()
      if (this.bleClient !== client) {
        detach()
        const extras = client as unknown as TransportClientExtras
        extras.stopHeartbeat?.()
        await client.disconnect().catch(() => undefined)
        throw new PrinterClientError(
          'BLUETOOTH_CONNECTION_SUPERSEDED',
          'Bluetooth connection superseded',
        )
      }
      this.activeType = 'bluetooth'
      this.deviceName = info.deviceName ?? 'Bluetooth Printer'
      this.seedInitialTelemetryAndStartHeartbeat(client)
      return this.deviceName
    } catch (error) {
      if (this.bleClient === client) {
        this.bleClient = null
        this.detachBleListeners = null
        detach()
        const extras = client as unknown as TransportClientExtras
        extras.stopHeartbeat?.()
        this.resetTelemetry()
      }
      throw error
    }
  }

  async connectSerial(): Promise<string> {
    await this.disconnectTransport('serial')
    await this.disconnectTransport('bluetooth')

    const client = this.createSerialClient()
    this.serialClient = client
    this.resetTelemetry()
    const detach = this.attachClientListeners(client, 'serial')
    this.detachSerialListeners = detach

    try {
      const info = await client.connect()
      if (this.serialClient !== client) {
        detach()
        const extras = client as unknown as TransportClientExtras
        extras.stopHeartbeat?.()
        await client.disconnect().catch(() => undefined)
        throw new PrinterClientError(
          'SERIAL_CONNECTION_SUPERSEDED',
          'Serial connection superseded',
        )
      }
      this.activeType = 'serial'
      this.deviceName = info.deviceName ?? 'Serial Printer'
      this.seedInitialTelemetryAndStartHeartbeat(client)
      return this.deviceName
    } catch (error) {
      if (this.serialClient === client) {
        this.serialClient = null
        this.detachSerialListeners = null
        detach()
        const extras = client as unknown as TransportClientExtras
        extras.stopHeartbeat?.()
        this.resetTelemetry()
      }
      throw error
    }
  }

  async disconnect(): Promise<void> {
    if (this.activeType === 'bluetooth' && this.bleClient) {
      const client = this.bleClient
      const detach = this.detachBleListeners
      this.bleClient = null
      this.detachBleListeners = null
      detach?.()
      this.activeType = null
      this.deviceName = null
      this.resetTelemetry()
      const extras = client as unknown as TransportClientExtras
      extras.stopHeartbeat?.()
      await client.disconnect()
      return
    }
    if (this.activeType === 'serial' && this.serialClient) {
      const client = this.serialClient
      const detach = this.detachSerialListeners
      this.serialClient = null
      this.detachSerialListeners = null
      detach?.()
      this.activeType = null
      this.deviceName = null
      this.resetTelemetry()
      const extras = client as unknown as TransportClientExtras
      extras.stopHeartbeat?.()
      await client.disconnect()
      return
    }
    this.activeType = null
    this.deviceName = null
    this.resetTelemetry()
  }

  async refreshRfidInfo(): Promise<PrinterRfidSummary | null> {
    const client =
      this.activeType === 'bluetooth' ? this.bleClient : this.serialClient
    if (!client || !client.isConnected()) {
      return null
    }
    const extras = client as unknown as TransportClientExtras
    if (typeof extras.fetchRfidInfo !== 'function') {
      return this.telemetry.rfid ? { ...this.telemetry.rfid } : null
    }

    this.updateTelemetry({ rfidLoading: true, rfidError: false })
    try {
      const info = await extras.fetchRfidInfo()
      if (!this.isActiveConnectedClient(client)) {
        return null
      }
      const normalized = normalizeCombinedRfidInfo(info)
      this.updateTelemetry({
        rfid: normalized,
        rfidLoading: false,
        rfidError: false,
      })
      return normalized
    } catch {
      if (this.isActiveConnectedClient(client)) {
        this.updateTelemetry({
          rfidLoading: false,
          rfidError: true,
        })
      }
      return null
    }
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

    const encoded = encodeCanvasSingleColor(canvas, printDirection)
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
    const protocol = getClientProtocol(client)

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
    const clientExtras = client as unknown as TransportClientExtras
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
              ? protocol.send(packet)
              : protocol.send(packet, forceTimeout),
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

      protocol.setPacketTimeout(B1_STATUS_TIMEOUT_MS)
      try {
        while (true) {
          throwIfInterrupted()
          await sleepAbortable(this.statusPollIntervalMs)
          throwIfInterrupted()

          let status: { page: number; pagePrintProgress: number; pageFeedProgress: number }
          try {
            status = await raceDisconnect(protocol.getPrintStatus(2))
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
        protocol.setDefaultPacketTimeout()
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

    const shouldResumeHeartbeat =
      typeof clientExtras.isHeartbeatStarted === 'function'
        ? clientExtras.isHeartbeatStarted()
        : typeof clientExtras.startHeartbeat === 'function'
    clientExtras.stopHeartbeat?.()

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
          await protocol.printEnd()
        } else {
          await protocol.printEnd().catch(() => undefined)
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
        if (shouldResumeHeartbeat && this.isActiveConnectedClient(client)) {
          clientExtras.startHeartbeat?.()
        }
      }
    }
  }
}

export const printerClient = new PrinterClient()
