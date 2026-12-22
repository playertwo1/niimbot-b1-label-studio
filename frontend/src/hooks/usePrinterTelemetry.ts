import { useSyncExternalStore } from 'react'
import { printerClient, type PrinterTelemetry } from '../lib/printer-client'

const subscribeTelemetry = (listener: () => void) =>
  printerClient.subscribeTelemetry(listener)

const getTelemetrySnapshot = (): PrinterTelemetry =>
  printerClient.getTelemetrySnapshot()

export function usePrinterTelemetry(): PrinterTelemetry {
  return useSyncExternalStore(
    subscribeTelemetry,
    getTelemetrySnapshot,
    getTelemetrySnapshot,
  )
}
