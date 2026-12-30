import { Capacitor } from '@capacitor/core'
import {
  NiimbotBluetoothClient,
  NiimbotCapacitorBleClient,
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

export type TransportUnavailableReason = 'insecure-context' | 'unsupported-api'

export interface TransportCapability {
  supported: boolean
  reason: TransportUnavailableReason | null
}

export interface PrinterTransportSupport {
  isSecureContext: boolean
  bluetooth: TransportCapability
  serial: TransportCapability
  anySupported: boolean
}

export interface TransportSupportEnv {
  isSecureContext?: boolean
  hasBluetooth?: boolean
  hasSerial?: boolean
  isNativePlatform?: boolean
}

export function getPrinterTransportSupport(env?: TransportSupportEnv): PrinterTransportSupport {
  const win = typeof window !== 'undefined' ? window : undefined
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { bluetooth?: unknown; serial?: unknown }) : undefined
  const globalSecure =
    typeof globalThis !== 'undefined' && typeof (globalThis as { isSecureContext?: unknown }).isSecureContext === 'boolean'
      ? Boolean((globalThis as { isSecureContext?: unknown }).isSecureContext)
      : true

  const isSecureContext =
    typeof env?.isSecureContext === 'boolean'
      ? env.isSecureContext
      : typeof win?.isSecureContext === 'boolean'
        ? win.isSecureContext
        : globalSecure

  const isNativePlatform = typeof env?.isNativePlatform === 'boolean' ? env.isNativePlatform : Capacitor.isNativePlatform()
  if (isNativePlatform) {
    // Native shell: BLE goes through the Capacitor plugin; Web Serial does not exist in the Android WebView.
    return {
      isSecureContext,
      bluetooth: { supported: true, reason: null },
      serial: { supported: false, reason: 'unsupported-api' },
      anySupported: true,
    }
  }

  const hasBluetooth = typeof env?.hasBluetooth === 'boolean' ? env.hasBluetooth : Boolean(nav && 'bluetooth' in nav && nav.bluetooth)

  const hasSerial = typeof env?.hasSerial === 'boolean' ? env.hasSerial : Boolean(nav && 'serial' in nav && nav.serial)

  const bluetooth: TransportCapability = !isSecureContext
    ? { supported: false, reason: 'insecure-context' }
    : hasBluetooth
      ? { supported: true, reason: null }
      : { supported: false, reason: 'unsupported-api' }

  const serial: TransportCapability = !isSecureContext
    ? { supported: false, reason: 'insecure-context' }
    : hasSerial
      ? { supported: true, reason: null }
      : { supported: false, reason: 'unsupported-api' }

  return {
    isSecureContext,
    bluetooth,
    serial,
    anySupported: bluetooth.supported || serial.supported,
  }
}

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

function arePrinterRfidSummariesEqual(a: PrinterRfidSummary | null, b: PrinterRfidSummary | null): boolean {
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

function arePrinterTelemetryEqual(a: PrinterTelemetry, b: PrinterTelemetry): boolean {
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

export function normalizeCombinedRfidInfo(raw: CombinedRfidInfo | RfidInfo | null | undefined): PrinterRfidSummary | null {
  if (!raw || typeof raw !== 'object') return null
  const combined = raw as CombinedRfidInfo & Partial<RfidInfo>
  const labelInfo: Partial<RfidInfo> | undefined =
    combined.labelRfidInfo ?? ('tagPresent' in combined ? (combined as Partial<RfidInfo>) : undefined)
  const paperInfo: Partial<PaperInfo> | undefined = combined.paperInfo

  if (!labelInfo && !paperInfo) return null

  const tagPresent = Boolean(labelInfo?.tagPresent)
  if (!tagPresent) {
    return { tagPresent: false }
  }

  const allPaper = isNonNegativeInteger(labelInfo?.allPaper) ? labelInfo.allPaper : undefined
  const usedPaper = isNonNegativeInteger(labelInfo?.usedPaper) ? labelInfo.usedPaper : undefined
  const remainingPaper = allPaper !== undefined && usedPaper !== undefined ? Math.max(0, allPaper - usedPaper) : undefined

  const rawConsumables = isPositiveFiniteNumber(labelInfo?.consumablesType)
    ? Math.round(labelInfo.consumablesType)
    : isPositiveFiniteNumber(paperInfo?.paperType)
      ? Math.round(paperInfo.paperType)
      : undefined

  const validPaperInfo = paperInfo && paperInfo.valid !== false ? paperInfo : undefined
  const paperWidthMm = isPositiveFiniteNumber(validPaperInfo?.paperWidth) ? Math.round(validPaperInfo.paperWidth * 10) / 10 : undefined
  const paperHeightMm = isPositiveFiniteNumber(validPaperInfo?.paperHeight) ? Math.round(validPaperInfo.paperHeight * 10) / 10 : undefined

  return {
    tagPresent: true,
    uuid: typeof labelInfo?.uuid === 'string' && labelInfo.uuid ? labelInfo.uuid : undefined,
    barCode: typeof labelInfo?.barCode === 'string' && labelInfo.barCode ? labelInfo.barCode : undefined,
    serialNumber: typeof labelInfo?.serialNumber === 'string' && labelInfo.serialNumber ? labelInfo.serialNumber : undefined,
    allPaper,
    usedPaper,
    remainingPaper,
    consumablesType: rawConsumables,
    paperWidthMm,
    paperHeightMm,
    paperDirection:
      typeof validPaperInfo?.direction === 'number' && Number.isFinite(validPaperInfo.direction) ? validPaperInfo.direction : undefined,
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
  setHeartbeatAutoStart?: (value: boolean) => void
  startHeartbeat?: () => void
  stopHeartbeat?: () => void
  fetchRfidInfo?: () => Promise<CombinedRfidInfo>
  getPrinterInfo?: () => PrinterInfo
  getRfidInfo?: () => CombinedRfidInfo
}

function getClientProtocol(client: TransportClient): ProtocolLike {
  const extras = client as unknown as TransportClientExtras
  const protocol = extras.protocol ?? extras.abstraction
  if (!protocol) {
    throw new PrinterClientError('PRINTER_NOT_CONNECTED', 'Printer protocol unavailable')
  }
  return protocol
}

function encodeCanvasSingleColor(canvas: HTMLCanvasElement, printDirection: 'top' | 'left'): ReturnType<typeof ImageEncoder.encodeCanvas> {
  const encodeFn = ImageEncoder.encodeCanvas as unknown as (...args: unknown[]) => ReturnType<typeof ImageEncoder.encodeCanvas>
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
  | 'INSECURE_CONTEXT'
  | 'BLUETOOTH_UNSUPPORTED'
  | 'SERIAL_UNSUPPORTED'

export interface PrinterClientErrorDetails {
  widthDots?: number
  maxWidthDots?: number
  completedRows?: number
}

export class PrinterClientError extends Error {
  readonly code: PrinterClientErrorCode
  readonly details?: PrinterClientErrorDetails

  constructor(code: PrinterClientErrorCode, message: string, details?: PrinterClientErrorDetails) {
    super(message)
    this.name = 'PrinterClientError'
    this.code = code
    this.details = details
  }
}

export function isPrintCancelledError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: unknown }).code === 'PRINT_CANCELLED'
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

function isSamePrintProgress(left: PrintProgress, right: PrintProgress): boolean {
  return (
    left.phase === right.phase &&
    left.percent === right.percent &&
    left.page === right.page &&
    left.totalPages === right.totalPages &&
    left.pagePrintProgress === right.pagePrintProgress &&
    left.pageFeedProgress === right.pageFeedProgress
  )
}

function removeClientListener(emitter: EventEmitterLike, event: string, listener: (...args: unknown[]) => void): void {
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

/** Native Android shell uses the Capacitor BLE plugin; the browser uses Web Bluetooth. */
export function createDefaultBluetoothClient(): NiimbotBluetoothClient | NiimbotCapacitorBleClient {
  return Capacitor.isNativePlatform() ? new NiimbotCapacitorBleClient() : new NiimbotBluetoothClient()
}

export interface PrinterTransportFactories {
  createBluetoothClient?: () => NiimbotBluetoothClient | NiimbotCapacitorBleClient
  createSerialClient?: () => NiimbotSerialClient
  statusPollIntervalMs?: number
  getTransportSupport?: () => PrinterTransportSupport
}

type TransportClient = NiimbotBluetoothClient | NiimbotCapacitorBleClient | NiimbotSerialClient

interface TransportSlot {
  client: TransportClient | null
  detachListeners: (() => void) | null
}

interface TransportConfig {
  peerType: ConnectionType
  supersededErrorCode: PrinterClientErrorCode
  supersededErrorMessage: string
  defaultDeviceName: string
}

const TRANSPORT_CONFIG: Record<ConnectionType, TransportConfig> = {
  bluetooth: {
    peerType: 'serial',
    supersededErrorCode: 'BLUETOOTH_CONNECTION_SUPERSEDED',
    supersededErrorMessage: 'Bluetooth connection superseded',
    defaultDeviceName: 'Bluetooth Printer',
  },
  serial: {
    peerType: 'bluetooth',
    supersededErrorCode: 'SERIAL_CONNECTION_SUPERSEDED',
    supersededErrorMessage: 'Serial connection superseded',
    defaultDeviceName: 'Serial Printer',
  },
}

export class PrinterClient {
  private readonly transports: Record<ConnectionType, TransportSlot> = {
    bluetooth: { client: null, detachListeners: null },
    serial: { client: null, detachListeners: null },
  }
  private activeType: ConnectionType | null = null
  private deviceName: string | null = null
  private connectionGeneration = 0
  private disconnectCallback: (() => void) | null = null
  private telemetry: PrinterTelemetry = createEmptyPrinterTelemetry()
  private telemetryListeners = new Set<(telemetry: PrinterTelemetry) => void>()
  private activeHeartbeatClient: TransportClient | null = null
  private activePrintCancel: (() => Promise<void>) | null = null
  private printQueue: Promise<void> = Promise.resolve()
  private readonly createTransportClient: Record<ConnectionType, () => TransportClient>
  private readonly hasCustomFactory: Record<ConnectionType, boolean>
  private readonly getTransportSupportFn?: () => PrinterTransportSupport
  private readonly statusPollIntervalMs: number

  constructor(factories: PrinterTransportFactories = {}) {
    this.createTransportClient = {
      bluetooth: factories.createBluetoothClient ?? createDefaultBluetoothClient,
      serial: factories.createSerialClient ?? (() => new NiimbotSerialClient()),
    }
    this.hasCustomFactory = {
      bluetooth: Boolean(factories.createBluetoothClient),
      serial: Boolean(factories.createSerialClient),
    }
    this.getTransportSupportFn = factories.getTransportSupport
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
    const nextRfid = patch.rfid !== undefined ? (patch.rfid ? { ...patch.rfid } : null) : this.telemetry.rfid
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

  private getActiveClient(): TransportClient | null {
    return this.activeType ? this.transports[this.activeType].client : null
  }

  private isTransportCurrent(type: ConnectionType, client: TransportClient): boolean {
    return this.transports[type].client === client
  }

  private isActiveConnectedClient(client: TransportClient): boolean {
    return this.getActiveClient() === client && client.isConnected()
  }

  private isTransportHeartbeatActive(client: TransportClient): boolean {
    return this.activeHeartbeatClient === client
  }

  private startTransportHeartbeat(client: TransportClient): void {
    const extras = client as unknown as TransportClientExtras
    if (typeof extras.startHeartbeat === 'function') {
      extras.startHeartbeat()
      this.activeHeartbeatClient = client
    }
  }

  private stopTransportHeartbeat(client: TransportClient): void {
    const extras = client as unknown as TransportClientExtras
    extras.stopHeartbeat?.()
    if (this.activeHeartbeatClient === client) {
      this.activeHeartbeatClient = null
    }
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
      serialNumber: typeof info.serial === 'string' && info.serial.trim() ? info.serial.trim() : this.telemetry.serialNumber,
      modelId: typeof info.modelId === 'number' && Number.isFinite(info.modelId) ? info.modelId : this.telemetry.modelId,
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
      paperInserted: typeof data.paperInserted === 'boolean' ? data.paperInserted : this.telemetry.paperInserted,
      lidClosed: typeof data.lidClosed === 'boolean' ? data.lidClosed : this.telemetry.lidClosed,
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

  private attachClientListeners(client: TransportClient, type: ConnectionType): () => void {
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
      const info = evt && typeof evt === 'object' && 'info' in evt ? evt.info : (evt as CombinedRfidInfo | undefined)
      this.applyRfidInfo(info)
    }

    const onDisconnect = () => {
      if (this.activeType !== type || !this.isTransportCurrent(type, client)) return
      const slot = this.transports[type]
      const detach = slot.detachListeners
      slot.client = null
      slot.detachListeners = null
      detach?.()
      this.stopTransportHeartbeat(client)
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

  private seedInitialTelemetryAndStartHeartbeat(client: TransportClient): void {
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
    this.startTransportHeartbeat(client)
  }

  private disconnectTransport(type: ConnectionType): Promise<void> | void {
    const slot = this.transports[type]
    const previous = slot.client
    const detach = slot.detachListeners
    const wasActive = this.activeType === type
    slot.client = null
    slot.detachListeners = null
    detach?.()
    if (wasActive) {
      this.activeType = null
      this.deviceName = null
      this.resetTelemetry()
    }
    if (previous) {
      if (wasActive || this.isTransportHeartbeatActive(previous)) {
        this.stopTransportHeartbeat(previous)
      }
      return previous.disconnect().catch(() => undefined)
    }
  }

  getStatus(): PrinterStatus {
    const activeClient = this.getActiveClient()
    return {
      connected: activeClient?.isConnected() ?? false,
      deviceName: this.deviceName,
      type: this.activeType,
    }
  }

  private async connectTransport(type: ConnectionType): Promise<string> {
    if (this.getTransportSupportFn || !this.hasCustomFactory[type]) {
      const support = (this.getTransportSupportFn ?? getPrinterTransportSupport)()
      const capability = support[type]
      if (!capability.supported) {
        if (capability.reason === 'insecure-context') {
          throw new PrinterClientError('INSECURE_CONTEXT', 'Printer connection requires a secure HTTPS or localhost context')
        }
        throw new PrinterClientError(
          type === 'bluetooth' ? 'BLUETOOTH_UNSUPPORTED' : 'SERIAL_UNSUPPORTED',
          type === 'bluetooth' ? 'Web Bluetooth API is not supported in this browser' : 'Web Serial API is not supported in this browser'
        )
      }
    }

    const config = TRANSPORT_CONFIG[type]
    const generation = ++this.connectionGeneration

    const sameDisconnect = this.disconnectTransport(type)
    if (sameDisconnect) {
      await sameDisconnect
    }
    if (this.connectionGeneration !== generation) {
      throw new PrinterClientError(config.supersededErrorCode, config.supersededErrorMessage)
    }

    const peerDisconnect = this.disconnectTransport(config.peerType)
    if (peerDisconnect) {
      await peerDisconnect
    }
    if (this.connectionGeneration !== generation) {
      throw new PrinterClientError(config.supersededErrorCode, config.supersededErrorMessage)
    }

    const slot = this.transports[type]
    const client = this.createTransportClient[type]()
    ;(client as unknown as TransportClientExtras).setHeartbeatAutoStart?.(false)
    slot.client = client
    this.resetTelemetry()
    const detach = this.attachClientListeners(client, type)
    slot.detachListeners = detach

    try {
      const info = await client.connect()
      if (this.connectionGeneration !== generation || slot.client !== client) {
        if (slot.client === client) {
          slot.client = null
          slot.detachListeners = null
        }
        detach()
        this.stopTransportHeartbeat(client)
        await client.disconnect().catch(() => undefined)
        throw new PrinterClientError(config.supersededErrorCode, config.supersededErrorMessage)
      }
      this.activeType = type
      this.deviceName = info.deviceName ?? config.defaultDeviceName
      this.seedInitialTelemetryAndStartHeartbeat(client)
      return this.deviceName
    } catch (error) {
      if (slot.client === client) {
        slot.client = null
        slot.detachListeners = null
        detach()
        this.stopTransportHeartbeat(client)
        this.resetTelemetry()
      }
      throw error
    }
  }

  async connectBluetooth(): Promise<string> {
    return this.connectTransport('bluetooth')
  }

  async connectSerial(): Promise<string> {
    return this.connectTransport('serial')
  }

  async disconnect(): Promise<void> {
    this.connectionGeneration += 1
    this.activeType = null
    this.deviceName = null
    this.resetTelemetry()
    const pending: Promise<void>[] = []
    const bluetoothDisconnect = this.disconnectTransport('bluetooth')
    if (bluetoothDisconnect) {
      pending.push(bluetoothDisconnect)
    }
    const serialDisconnect = this.disconnectTransport('serial')
    if (serialDisconnect) {
      pending.push(serialDisconnect)
    }
    this.activeHeartbeatClient = null
    if (pending.length > 0) {
      await Promise.all(pending)
    }
  }

  async refreshRfidInfo(): Promise<PrinterRfidSummary | null> {
    const client = this.getActiveClient()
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

    const client = this.getActiveClient()
    if (!client || !client.isConnected()) {
      throw new PrinterClientError('PRINTER_NOT_CONNECTED', 'Printer not connected')
    }

    const printDirection = options.printDirection ?? 'top'
    const {
      bitmap: workBitmap,
      width: workWidth,
      height: workHeight,
    } = prepareB1PrintBitmap({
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
      throw new PrinterClientError('PRINT_WIDTH_EXCEEDED', `B1 print width ${encoded.cols} exceeds ${B1_MAX_PRINT_WIDTH} dots`, {
        widthDots: encoded.cols,
        maxWidthDots: B1_MAX_PRINT_WIDTH,
      })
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

    let lastEmittedProgress: PrintProgress | null = null

    const emitProgress = (progress: PrintProgress) => {
      if (settled || cancelRequested || disconnectRequested) return
      if (lastEmittedProgress && isSamePrintProgress(lastEmittedProgress, progress)) return
      lastEmittedProgress = progress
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
      onPacketDelivered?: (deliveredCount: number, totalCount: number) => void
    ): Promise<void> => {
      let delivered = 0
      for (const packet of packets) {
        throwIfInterrupted()
        try {
          await raceDisconnect(forceTimeout === undefined ? protocol.send(packet) : protocol.send(packet, forceTimeout))
        } catch (error) {
          throwIfInterrupted()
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
            throwIfInterrupted()
            throw error
          }
          throwIfInterrupted()

          const rawPage = Math.max(0, Math.min(totalPages, status.page))
          const pagePrintProgress = clampPercent(status.pagePrintProgress)
          const pageFeedProgress = clampPercent(status.pageFeedProgress)
          const currentPagePercent = clampPercent((pagePrintProgress + pageFeedProgress) / 2)
          const completedPages = Math.max(0, rawPage - 1)
          const percent = totalPages === 1 ? currentPagePercent : clampPercent((completedPages * 100 + currentPagePercent) / totalPages)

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

    const shouldResumeHeartbeat = this.isTransportHeartbeatActive(client)
    this.stopTransportHeartbeat(client)

    let teardownError: unknown = null
    let primaryError: unknown = null
    let hasPrimaryError = false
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
      hasPrimaryError = true
      primaryError = error
    } finally {
      settled = true
      wakeSleep()
      if (this.activePrintCancel === triggerCancel) {
        this.activePrintCancel = null
      }
      execution?.signal?.removeEventListener('abort', onAbort)
      let printEnded = false
      try {
        if (!printFailed && !cancelRequested && !disconnectRequested) {
          await raceDisconnect(protocol.printEnd())
          printEnded = true
        } else {
          try {
            await raceDisconnect(protocol.printEnd())
          } catch {
            // Preserve the original print/cancel/disconnect error during teardown
          }
        }
      } catch (endError) {
        teardownError = endError
      } finally {
        removeClientListener(emitter, 'disconnect', onDisconnect)
        if (teardownError) {
          rejectTeardown(teardownError)
        } else {
          resolveTeardown()
        }
        if (printEnded && !printFailed && !cancelRequested && !disconnectRequested && this.isActiveConnectedClient(client)) {
          await this.refreshRfidInfo()
        }
        if (shouldResumeHeartbeat && this.isActiveConnectedClient(client)) {
          this.startTransportHeartbeat(client)
        }
      }
    }
    if (teardownError) {
      throw teardownError
    }
    if (hasPrimaryError) {
      throw primaryError
    }
  }
}

export const printerClient = new PrinterClient()
