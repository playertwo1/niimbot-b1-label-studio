import { NiimbotBluetoothClient, NiimbotSerialClient, ImageEncoder } from '@mmote/niimbluelib'
import { B1_MAX_PRINT_WIDTH, bitmapToCanvas, prepareB1PrintBitmap, resolveB1CalibrationOffsets } from './label-renderer'

export type ConnectionType = 'bluetooth' | 'serial'

export type PrinterClientErrorCode =
  | 'BLUETOOTH_CONNECTION_SUPERSEDED'
  | 'SERIAL_CONNECTION_SUPERSEDED'
  | 'PRINTER_NOT_CONNECTED'
  | 'PRINT_WIDTH_EXCEEDED'

export interface PrinterClientErrorDetails {
  widthDots?: number
  maxWidthDots?: number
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

  async print(
    bitmap: Uint8Array,
    bitmapWidth: number,
    bitmapHeight: number,
    options: PrintOptions
  ): Promise<void> {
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

    const printTaskOptions: {
      totalPages: number
      density: number
      labelType?: number
    } = {
      totalPages: options.quantity,
      density: options.density,
    }
    if (typeof options.labelType === 'number') {
      printTaskOptions.labelType = options.labelType
    }
    const printTask = client.abstraction.newPrintTask('B1', printTaskOptions)

    await printTask.printInit()
    try {
      await printTask.printPage(encoded, options.quantity)
      await printTask.waitForPageFinished()
      await printTask.waitForFinished()
    } finally {
      await client.abstraction.printEnd()
    }
  }
}

export const printerClient = new PrinterClient()
