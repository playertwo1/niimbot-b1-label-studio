import { usePrinterTelemetry } from '../../hooks/usePrinterTelemetry'
import { ptBR } from '../../i18n/pt-BR'
import type { PrinterTelemetry, PrintProgress } from '../../lib/printer-client'

export const noopAsync = async () => {}

export function useResolvedPrinterTelemetry(printerTelemetryProp?: PrinterTelemetry): PrinterTelemetry {
  const livePrinterTelemetry = usePrinterTelemetry()
  return printerTelemetryProp ?? livePrinterTelemetry
}

export interface PrintProgressDisplayInput {
  cancelling: boolean
  preparing?: boolean
  progress: PrintProgress | null | undefined
  fallbackTotalPages: number
}

export interface PrintProgressDisplay {
  activePercent: number
  activePhaseLabel: string
}

export function getPrintProgressDisplay({
  cancelling,
  preparing = false,
  progress,
  fallbackTotalPages,
}: PrintProgressDisplayInput): PrintProgressDisplay {
  const activePercent = progress?.percent ?? 0
  const activePhaseLabel = cancelling
    ? ptBR.printDialog.cancellingStatus
    : preparing
      ? 'Preparando revisão…'
      : progress?.phase === 'printing'
        ? (progress.totalPages ?? fallbackTotalPages) > 1
          ? ptBR.printDialog.printingCopy(progress.page, progress.totalPages)
          : ptBR.printDialog.printingLabel
        : ptBR.printDialog.sendingData
  return { activePercent, activePhaseLabel }
}
