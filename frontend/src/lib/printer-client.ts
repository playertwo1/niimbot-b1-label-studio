import { NiimbotBluetoothClient, NiimbotSerialClient, ImageEncoder } from '@mmote/niimbluelib'
import { B1_MAX_PRINT_WIDTH, bitmapToCanvas, prepareBitmapForB1 } from './label-renderer'

export type ConnectionType = 'bluetooth' | 'serial'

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
}


class PrinterClient {
  private bleClient: NiimbotBluetoothClient | null = null
  private serialClient: NiimbotSerialClient | null = null
  private activeType: ConnectionType | null = null
  private deviceName: string | null = null
  private disconnectCallback: (() => void) | null = null

  setDisconnectCallback(cb: () => void) {
    this.disconnectCallback = cb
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
    if (this.bleClient) {
      await this.bleClient.disconnect().catch(() => undefined)
    }
    this.bleClient = new NiimbotBluetoothClient()
    this.bleClient.on('disconnect', () => {
      this.activeType = null
      this.deviceName = null
      this.disconnectCallback?.()
    })
    const info = await this.bleClient.connect()
    this.activeType = 'bluetooth'
    this.deviceName = info.deviceName ?? 'Bluetooth Printer'
    return this.deviceName
  }

  async connectSerial(): Promise<string> {
    if (this.serialClient) {
      await this.serialClient.disconnect().catch(() => undefined)
    }
    this.serialClient = new NiimbotSerialClient()
    this.serialClient.on('disconnect', () => {
      this.activeType = null
      this.deviceName = null
      this.disconnectCallback?.()
    })
    const info = await this.serialClient.connect()
    this.activeType = 'serial'
    this.deviceName = info.deviceName ?? 'Serial Printer'
    return this.deviceName
  }

  async disconnect(): Promise<void> {
    if (this.activeType === 'bluetooth' && this.bleClient) {
      await this.bleClient.disconnect()
    } else if (this.activeType === 'serial' && this.serialClient) {
      await this.serialClient.disconnect()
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
      throw new Error('Printer not connected')
    }

    const printDirection = options.printDirection ?? 'top'
    const prepared = prepareBitmapForB1(bitmap, bitmapWidth, bitmapHeight, printDirection)
    let workBitmap = prepared.bitmap
    let workWidth = prepared.width
    let workHeight = prepared.height

    if (options.printHalf === 'top' || options.printHalf === 'bottom') {
      const isHorizontalSplit = printDirection === 'top'
      if (isHorizontalSplit) {
        const halfH = Math.floor(workHeight / 2)
        const cropped = new Uint8Array(workWidth * halfH)
        const startRow = options.printHalf === 'bottom' ? halfH : 0
        for (let row = 0; row < halfH; row++) {
          const srcStart = (startRow + row) * workWidth
          cropped.set(workBitmap.slice(srcStart, srcStart + workWidth), row * workWidth)
        }
        workBitmap = cropped; workHeight = halfH
      } else {
        const halfW = Math.floor(workWidth / 2)
        const cropped = new Uint8Array(halfW * workHeight)
        const startCol = options.printHalf === 'bottom' ? halfW : 0
        for (let row = 0; row < workHeight; row++) {
          for (let col = 0; col < halfW; col++) {
            cropped[row * halfW + col] = workBitmap[row * workWidth + startCol + col]
          }
        }
        workBitmap = cropped; workWidth = halfW
      }
    }

    const canvas = bitmapToCanvas(workBitmap, workWidth, workHeight)

    const encoded = ImageEncoder.encodeCanvas(canvas, printDirection)
    if (encoded.cols > B1_MAX_PRINT_WIDTH) {
      throw new Error(`B1 print width ${encoded.cols} exceeds ${B1_MAX_PRINT_WIDTH} dots`)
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
