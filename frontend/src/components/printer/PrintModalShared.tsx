import { usePrinterTelemetry } from '../../hooks/usePrinterTelemetry'
import { ptBR } from '../../i18n/pt-BR'
import type { PrinterStatus, PrinterTelemetry, PrintProgress } from '../../lib/printer-client'
import { PrinterPanel } from './PrinterPanel'

export interface PrintModalConnectionProps {
  printerStatus: PrinterStatus
  printerTelemetry?: PrinterTelemetry
  connecting?: boolean
  onConnectBLE?: () => Promise<void>
  onConnectSerial?: () => Promise<void>
  onDisconnect?: () => Promise<void>
  printerConnectionError?: string | null
  onDismissPrinterConnectionError?: () => void
  onRefreshRfid?: () => Promise<void>
}

export const noopAsync = async () => {}

export function useResolvedPrinterTelemetry(
  printerTelemetryProp?: PrinterTelemetry,
): PrinterTelemetry {
  const livePrinterTelemetry = usePrinterTelemetry()
  return printerTelemetryProp ?? livePrinterTelemetry
}

export interface InlinePrinterConnectionBarProps extends PrintModalConnectionProps {
  disabled?: boolean
  requestedLabelCount?: number
}

export function InlinePrinterConnectionBar({
  printerStatus,
  printerTelemetry: printerTelemetryProp,
  connecting = false,
  disabled = false,
  onConnectBLE,
  onConnectSerial,
  onDisconnect,
  printerConnectionError = null,
  onDismissPrinterConnectionError,
  onRefreshRfid,
  requestedLabelCount,
}: InlinePrinterConnectionBarProps) {
  const resolvedTelemetry = useResolvedPrinterTelemetry(printerTelemetryProp)
  return (
    <PrinterPanel
      variant="inline"
      status={printerStatus}
      telemetry={resolvedTelemetry}
      connecting={connecting}
      disabled={disabled}
      onConnectBLE={onConnectBLE ?? noopAsync}
      onConnectSerial={onConnectSerial ?? noopAsync}
      onDisconnect={onDisconnect}
      connectionError={printerConnectionError}
      onDismissError={onDismissPrinterConnectionError}
      onRefreshRfid={onRefreshRfid}
      requestedLabelCount={requestedLabelCount}
    />
  )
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
        ? ((progress.totalPages ?? fallbackTotalPages) > 1
            ? ptBR.printDialog.printingCopy(progress.page, progress.totalPages)
            : ptBR.printDialog.printingLabel)
        : ptBR.printDialog.sendingData
  return { activePercent, activePhaseLabel }
}

export interface PrintExecutionStatusBannersProps {
  isActive: boolean
  cancelling: boolean
  phase: PrintProgress['phase'] | undefined
  activePercent: number
  activePhaseLabel: string
  prefixLabel?: string | null
  progressAriaLabel: string
  cancelledNotice: string | null
  hasError: boolean
  progressCardClassName: string
  cancelledBannerClassName: string
}

export function PrintExecutionStatusBanners({
  isActive,
  cancelling,
  phase,
  activePercent,
  activePhaseLabel,
  prefixLabel,
  progressAriaLabel,
  cancelledNotice,
  hasError,
  progressCardClassName,
  cancelledBannerClassName,
}: PrintExecutionStatusBannersProps) {
  return (
    <>
      {isActive && (
        <div
          role="status"
          aria-live="polite"
          className={progressCardClassName}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate text-gray-200 font-medium">
              {prefixLabel ? `${prefixLabel} · ${activePhaseLabel}` : activePhaseLabel}
            </span>
            <span className="shrink-0 tabular-nums text-gray-300 font-medium">
              {activePercent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={progressAriaLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={activePercent}
            className="h-2 w-full overflow-hidden rounded-full bg-white/10"
          >
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                cancelling
                  ? 'bg-amber-500'
                  : phase === 'printing'
                    ? 'bg-emerald-500'
                    : 'bg-blue-500'
              }`}
              style={{ width: `${activePercent}%` }}
            />
          </div>
        </div>
      )}

      {cancelledNotice && !isActive && !hasError && (
        <div
          role="status"
          aria-live="polite"
          className={cancelledBannerClassName}
        >
          {cancelledNotice}
        </div>
      )}
    </>
  )
}
