import type { PrinterClientErrorCode, PrinterClientErrorDetails } from '../lib/printer-client'
import { ptBR } from './pt-BR'

interface CodedPrinterError {
  code: PrinterClientErrorCode
  details?: PrinterClientErrorDetails
}

const KNOWN_PRINTER_CODES: ReadonlySet<PrinterClientErrorCode> = new Set([
  'BLUETOOTH_CONNECTION_SUPERSEDED',
  'SERIAL_CONNECTION_SUPERSEDED',
  'PRINTER_NOT_CONNECTED',
  'PRINT_WIDTH_EXCEEDED',
  'PRINT_CANCELLED',
  'INSECURE_CONTEXT',
  'BLUETOOTH_UNSUPPORTED',
  'SERIAL_UNSUPPORTED',
])

function isCodedPrinterError(error: unknown): error is CodedPrinterError {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false
  }
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' && KNOWN_PRINTER_CODES.has(code as PrinterClientErrorCode)
}

function mapPrinterErrorCode(code: PrinterClientErrorCode, details?: PrinterClientErrorDetails): string {
  switch (code) {
    case 'BLUETOOTH_CONNECTION_SUPERSEDED':
      return ptBR.errors.printer.bluetoothConnectionSuperseded
    case 'SERIAL_CONNECTION_SUPERSEDED':
      return ptBR.errors.printer.serialConnectionSuperseded
    case 'PRINTER_NOT_CONNECTED':
      return ptBR.errors.printer.notConnected
    case 'PRINT_WIDTH_EXCEEDED':
      if (typeof details?.widthDots === 'number' && typeof details?.maxWidthDots === 'number') {
        return ptBR.errors.printer.printWidthExceeded(details.widthDots, details.maxWidthDots)
      }
      return ptBR.errors.printer.printWidthExceededGeneric
    case 'PRINT_CANCELLED':
      return ptBR.errors.printer.printCancelled
    case 'INSECURE_CONTEXT':
      return ptBR.errors.printer.insecureContext
    case 'BLUETOOTH_UNSUPPORTED':
      return ptBR.errors.printer.bluetoothUnsupported
    case 'SERIAL_UNSUPPORTED':
      return ptBR.errors.printer.serialUnsupported
  }
}

function mapDomExceptionName(name: string): string | null {
  switch (name) {
    case 'SecurityError':
      return ptBR.errors.printer.securityError
    case 'NotAllowedError':
      return ptBR.errors.printer.permissionDenied
    case 'NotFoundError':
      return ptBR.errors.printer.deviceNotFound
    case 'NetworkError':
      return ptBR.errors.printer.transportNetworkError
    default:
      return null
  }
}

const PRINT_WIDTH_REGEX = /^B1 print width (\d+) exceeds (\d+) dots$/

function mapKnownRawMessage(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  if (trimmed === 'Bluetooth connection superseded') {
    return ptBR.errors.printer.bluetoothConnectionSuperseded
  }
  if (trimmed === 'Serial connection superseded') {
    return ptBR.errors.printer.serialConnectionSuperseded
  }
  if (trimmed === 'Printer not connected') {
    return ptBR.errors.printer.notConnected
  }

  // Raw messages from @mmote/niimbluelib (capacitor_ble_impl.js) and @capacitor-community/bluetooth-le (Android).
  if (trimmed === 'Bluetooth is not enabled') {
    return ptBR.errors.printer.bluetoothNotEnabled
  }
  if (trimmed === 'Permission denied.') {
    return ptBR.errors.printer.nativePermissionDenied
  }
  if (trimmed === 'Unable to find suitable channel characteristic') {
    return ptBR.errors.printer.incompatiblePrinter
  }

  const widthMatch = trimmed.match(PRINT_WIDTH_REGEX)
  if (widthMatch) {
    return ptBR.errors.printer.printWidthExceeded(Number(widthMatch[1]), Number(widthMatch[2]))
  }

  if (
    /user cancelled the requestDevice\(\) chooser/i.test(trimmed) ||
    /no port selected by the user/i.test(trimmed) ||
    trimmed === 'requestDevice cancelled.'
  ) {
    return ptBR.errors.printer.deviceSelectionCancelled
  }

  if (/gatt server is disconnected/i.test(trimmed)) {
    return ptBR.errors.printer.connectionLost
  }

  if (/secure.*context|https.*required|only available in secure contexts/i.test(trimmed)) {
    return ptBR.errors.printer.insecureContext
  }

  if (/web bluetooth.*not supported|navigator\.bluetooth.*undefined|bluetooth.*not available/i.test(trimmed)) {
    return ptBR.errors.printer.bluetoothUnsupported
  }

  if (/web serial.*not supported|navigator\.serial.*undefined|serial.*not available/i.test(trimmed)) {
    return ptBR.errors.printer.serialUnsupported
  }

  if (/^securityerror\b/i.test(trimmed)) {
    return ptBR.errors.printer.securityError
  }

  if (/^notallowederror\b/i.test(trimmed)) {
    return ptBR.errors.printer.permissionDenied
  }

  if (/^notfounderror\b/i.test(trimmed)) {
    return ptBR.errors.printer.deviceNotFound
  }

  if (/^failed to fetch$/i.test(trimmed)) {
    return ptBR.errors.networkFailed
  }

  if (/^networkerror\b/i.test(trimmed)) {
    return ptBR.errors.printer.transportNetworkError
  }

  return null
}

export function formatErrorMessage(message: string | null | undefined, fallbackMessage: string = ptBR.errors.unexpected): string {
  if (typeof message !== 'string') {
    return fallbackMessage
  }
  const trimmed = message.trim()
  if (!trimmed) {
    return fallbackMessage
  }
  return mapKnownRawMessage(trimmed) ?? trimmed
}

export function formatUiError(error: unknown, fallbackMessage: string = ptBR.errors.unexpected): string {
  if (isCodedPrinterError(error)) {
    return mapPrinterErrorCode(error.code, error.details)
  }

  if (typeof error === 'object' && error !== null && 'name' in error) {
    const rawMessage =
      'message' in error && typeof (error as { message?: unknown }).message === 'string' ? (error as { message: string }).message : ''
    const mappedRaw = rawMessage ? mapKnownRawMessage(rawMessage) : null
    if (mappedRaw) {
      return mappedRaw
    }
    const name = (error as { name?: unknown }).name
    if (typeof name === 'string') {
      const mappedDom = mapDomExceptionName(name)
      if (mappedDom) {
        return mappedDom
      }
    }
  }

  if (error instanceof Error) {
    return formatErrorMessage(error.message, fallbackMessage)
  }

  if (typeof error === 'string') {
    return formatErrorMessage(error, fallbackMessage)
  }

  return fallbackMessage
}
