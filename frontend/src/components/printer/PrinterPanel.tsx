import type { PrinterStatus } from '../../lib/printer-client'
import { ptBR } from '../../i18n/pt-BR'

export interface PrinterPanelProps {
  status: PrinterStatus
  connecting: boolean
  onConnectBLE: () => Promise<void>
  onConnectSerial: () => Promise<void>
  onDisconnect?: () => Promise<void>
  variant?: 'header' | 'inline'
  disabled?: boolean
  connectionError?: string | null
  onDismissError?: () => void
}

export function PrinterPanel({
  status,
  connecting,
  onConnectBLE,
  onConnectSerial,
  onDisconnect,
  variant = 'header',
  disabled = false,
  connectionError = null,
  onDismissError,
}: PrinterPanelProps) {
  const buttonsDisabled = connecting || disabled

  if (variant === 'inline') {
    const dotColor = connecting
      ? 'bg-yellow-400 animate-pulse'
      : status.connected
      ? 'bg-green-400'
      : 'bg-amber-400'

    return (
      <div className="flex min-w-0 flex-col gap-2" data-testid="inline-printer-connection-bar">
        {status.connected ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
              <span className="text-green-300 min-w-0 break-words">
                {status.deviceName
                  ? `${ptBR.printer.connectedPrefix} ${status.deviceName}`
                  : ptBR.printer.connected}
              </span>
            </div>
            {onDisconnect && (
              <button
                type="button"
                onClick={onDisconnect}
                disabled={buttonsDisabled}
                className="px-2 py-0.5 bg-red-800 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-medium rounded transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              >
                {ptBR.printer.disconnect}
              </button>
            )}
          </div>
        ) : (
          <div className="bg-slate-800/70 border border-zinc-700/80 border-l-4 border-l-amber-500 rounded-md px-3 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
              <div className="flex flex-col leading-snug min-w-0">
                <span className="text-xs font-semibold text-white">
                  {connecting ? ptBR.printer.connecting : ptBR.printer.disconnectedTitle}
                </span>
                <span className="text-[11px] text-zinc-400 break-words">
                  {ptBR.printer.connectInlineHint}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onConnectBLE}
                disabled={buttonsDisabled}
                className="px-2 py-0.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-medium rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                title={ptBR.printer.connectBleTitle}
              >
                BLE
              </button>
              <button
                type="button"
                onClick={onConnectSerial}
                disabled={buttonsDisabled}
                className="px-2 py-0.5 bg-purple-700 hover:bg-purple-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-medium rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                title={ptBR.printer.connectUsbTitle}
              >
                USB
              </button>
            </div>
          </div>
        )}

        {connectionError && (
          <div
            role="alert"
            aria-live="assertive"
            className="flex items-start justify-between gap-2 rounded border border-red-500/50 bg-red-950/50 px-3 py-2 text-xs text-red-200"
          >
            <span className="min-w-0 flex-1 break-words">{connectionError}</span>
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                aria-label={ptBR.common.close}
                title={ptBR.common.close}
                className="shrink-0 text-red-200/80 hover:text-white font-semibold leading-none px-1 rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-red-300"
              >
                ×
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  const dotColor = connecting
    ? 'bg-yellow-400 animate-pulse'
    : status.connected
    ? 'bg-green-400'
    : 'bg-gray-500'

  const statusLabel = connecting
    ? ptBR.printer.connecting
    : status.connected && status.deviceName
    ? status.deviceName
    : ptBR.printer.disconnected

  return (
    <div
      className="flex items-center gap-1 sm:gap-2 px-1.5 sm:px-2.5 py-1 bg-[#222] rounded border border-white/10 shrink-0"
      title={`${ptBR.printer.title}: ${statusLabel}`}
      aria-label={`${ptBR.printer.title}: ${statusLabel}`}
      data-testid="header-printer-panel"
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
      <span className="hidden sm:inline text-xs text-gray-300 max-w-[120px] truncate">
        {statusLabel}
      </span>
      {!status.connected && (
        <>
          <button
            type="button"
            onClick={onConnectBLE}
            disabled={buttonsDisabled}
            className="hidden sm:inline-block text-xs px-2 py-0.5 bg-blue-700 hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
            title={ptBR.printer.connectBleTitle}
          >
            BLE
          </button>
          <button
            type="button"
            onClick={onConnectSerial}
            disabled={buttonsDisabled}
            className="hidden sm:inline-block text-xs px-2 py-0.5 bg-purple-700 hover:bg-purple-600 disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
            title={ptBR.printer.connectUsbTitle}
          >
            USB
          </button>
        </>
      )}
      {status.connected && onDisconnect && (
        <button
          type="button"
          onClick={onDisconnect}
          className="hidden sm:inline-block text-xs px-2 py-0.5 bg-red-800 hover:bg-red-700 rounded transition-colors"
        >
          {ptBR.printer.disconnect}
        </button>
      )}
    </div>
  )
}
