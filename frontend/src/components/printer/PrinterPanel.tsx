import { DIALOG_FOCUS_FALLBACK_CLASS } from '../ui/formControlStyles'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import Icon from '@mdi/react'
import { mdiAlertOutline, mdiChevronDown, mdiRefresh } from '@mdi/js'
import {
  getPrinterTransportSupport,
  type PrinterStatus,
  type PrinterTelemetry,
  type PrinterTransportSupport,
} from '../../lib/printer-client'
import {
  getBatteryIconPath,
  getBatteryLevelTone,
  getConsumablesTypeLabel,
} from '../../lib/printer-telemetry'
import { clampRightAlignedDropdownLeft } from '../../lib/viewport'
import { usePrinterTelemetry } from '../../hooks/usePrinterTelemetry'
import { ptBR } from '../../i18n/pt-BR'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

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
  telemetry?: PrinterTelemetry
  onRefreshRfid?: () => Promise<void>
  onApplyRfidDimensions?: (widthMm: number, heightMm: number, consumablesType?: number) => void
  requestedLabelCount?: number
  transportSupport?: PrinterTransportSupport
}

function getBleUnavailableReason(support: PrinterTransportSupport): string | null {
  if (support.bluetooth.supported) return null
  return support.bluetooth.reason === 'insecure-context'
    ? ptBR.printer.bleUnavailableInsecure
    : ptBR.printer.bleUnavailableBrowser
}

function getSerialUnavailableReason(support: PrinterTransportSupport): string | null {
  if (support.serial.supported) return null
  return support.serial.reason === 'insecure-context'
    ? ptBR.printer.usbUnavailableInsecure
    : ptBR.printer.usbUnavailableBrowser
}

function getBatteryTextColor(percent: number | null): string {
  const tone = getBatteryLevelTone(percent)
  if (tone === 'critical') return 'text-red-400'
  if (tone === 'warn') return 'text-amber-300'
  if (tone === 'good') return 'text-emerald-300'
  return 'text-gray-400'
}

function getBatteryBarColor(percent: number | null): string {
  const tone = getBatteryLevelTone(percent)
  if (tone === 'critical') return 'bg-red-500'
  if (tone === 'warn') return 'bg-amber-400'
  if (tone === 'good') return 'bg-emerald-500'
  return 'bg-gray-500'
}

const POPOVER_WIDTH_PX = 288

interface PrinterDetailsPopoverProps {
  anchorRef: RefObject<HTMLDivElement>
  onClose: () => void
  statusLabel: string
  dotColor: string
  heartbeatWarning: boolean
  telemetry: PrinterTelemetry | undefined
  batteryPercent: number | null
  rfid: PrinterTelemetry['rfid'] | null
  rfidLoading: boolean
  rfidError: boolean
  hasRfidCounts: boolean
  hasRfidDimensions: boolean
  remainingPercent: number | null
  buttonsDisabled: boolean
  reconnectDisabled: boolean
  onReconnect: () => Promise<void>
  onDisconnect?: () => Promise<void>
  connectionError?: string | null
  onDismissError?: () => void
  onRefreshRfid?: () => Promise<void>
  onApplyRfidDimensions?: (widthMm: number, heightMm: number, consumablesType?: number) => void
}

function PrinterDetailsPopover({
  anchorRef,
  onClose,
  statusLabel,
  dotColor,
  heartbeatWarning,
  telemetry,
  batteryPercent,
  rfid,
  rfidLoading,
  rfidError,
  hasRfidCounts,
  hasRfidDimensions,
  remainingPercent,
  buttonsDisabled,
  reconnectDisabled,
  onReconnect,
  onDisconnect,
  connectionError,
  onDismissError,
  onRefreshRfid,
  onApplyRfidDimensions,
}: PrinterDetailsPopoverProps) {
  const { dialogRef } = useDialogAccessibility<HTMLDivElement>({ onClose })
  const [position, setPosition] = useState({ top: 0, left: 0 })

  // Portaled so the header cannot clip it: follow the anchor and stay inside the viewport.
  useLayoutEffect(() => {
    const updatePosition = () => {
      if (!anchorRef.current) return
      const rect = anchorRef.current.getBoundingClientRect()
      const width = dialogRef.current?.offsetWidth || POPOVER_WIDTH_PX
      setPosition({
        top: rect.bottom + 6,
        left: clampRightAlignedDropdownLeft(rect.right, width, window.innerWidth),
      })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [anchorRef, dialogRef])

  // Portal events skip the DOM parent, so outside clicks are checked against both boxes.
  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (!anchorRef.current?.contains(target) && !dialogRef.current?.contains(target)) {
        onClose()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
    }
  }, [anchorRef, dialogRef, onClose])

  return createPortal(
    <div
      ref={dialogRef}
      style={position}
      tabIndex={-1}
      role="dialog"
      aria-label={ptBR.printer.detailsTitle}
      data-testid="printer-details-popover"
      className={`fixed z-[100] w-[min(18rem,calc(100vw-1rem))] whitespace-normal rounded-lg border border-white/15 bg-[#1e1e1e] p-3 text-xs text-gray-200 shadow-2xl flex flex-col gap-3 ${DIALOG_FOCUS_FALLBACK_CLASS}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div className="min-w-0">
          <div className="font-semibold text-white truncate">{statusLabel}</div>
          <div className={`text-[11px] flex items-center gap-1 ${heartbeatWarning ? 'text-amber-300' : 'text-emerald-300'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
            <span>{heartbeatWarning ? ptBR.printer.heartbeatWarning : ptBR.printer.healthOk}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={ptBR.common.close}
          className="inline-flex items-center justify-center min-h-6 min-w-6 rounded px-1.5 py-0.5 text-gray-400 hover:text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          ×
        </button>
      </div>

      {heartbeatWarning && (
        <div
          role="alert"
          data-testid="popover-heartbeat-warning"
          className="flex flex-col gap-2 rounded border border-amber-500/50 bg-amber-950/50 px-2.5 py-2 text-[11px] text-amber-200 break-words"
        >
          <span>{ptBR.printer.heartbeatWarningDetail(telemetry?.heartbeatFailedAttempts ?? 1)}</span>
          <button
            type="button"
            onClick={() => void onReconnect()}
            disabled={reconnectDisabled}
            data-testid="popover-heartbeat-reconnect-btn"
            className="self-start inline-flex items-center justify-center min-h-6 min-w-6 rounded border border-amber-400/50 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 disabled:cursor-not-allowed px-2.5 py-1 text-[11px] font-medium text-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            {ptBR.printer.reconnect}
          </button>
        </div>
      )}

      {connectionError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded border border-red-500/50 bg-red-950/50 px-2.5 py-2 text-[11px] text-red-200"
        >
          <span className="min-w-0 flex-1 break-words">{connectionError}</span>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              aria-label={ptBR.common.close}
              title={ptBR.common.close}
              className="shrink-0 inline-flex items-center justify-center min-h-6 min-w-6 text-red-200/80 hover:text-white font-semibold leading-none px-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
            >
              ×
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-gray-400">{ptBR.printer.batteryLabel}</span>
          <span className={`font-medium inline-flex items-center gap-1 ${getBatteryTextColor(batteryPercent)}`}>
            <Icon path={getBatteryIconPath(batteryPercent)} size={0.62} aria-hidden="true" />
            {batteryPercent !== null ? ptBR.printer.batteryValue(batteryPercent) : ptBR.printer.batteryUnknown}
          </span>
        </div>
        {batteryPercent !== null && (
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${getBatteryBarColor(batteryPercent)}`}
              style={{ width: `${batteryPercent}%` }}
            />
          </div>
        )}
      </div>

      {(telemetry?.hardwareVersion || telemetry?.softwareVersion) && (
        <div className="grid grid-cols-2 gap-2 rounded bg-black/25 border border-white/5 px-2.5 py-1.5 text-[11px]">
          {telemetry.hardwareVersion && (
            <div>
              <div className="text-gray-400">{ptBR.printer.hardwareLabel}</div>
              <div className="font-mono text-gray-200">{telemetry.hardwareVersion}</div>
            </div>
          )}
          {telemetry.softwareVersion && (
            <div>
              <div className="text-gray-400">{ptBR.printer.firmwareLabel}</div>
              <div className="font-mono text-gray-200">{telemetry.softwareVersion}</div>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-white/10 pt-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-gray-200">{ptBR.printer.rfidSectionTitle}</span>
          {onRefreshRfid && (
            <button
              type="button"
              onClick={() => void onRefreshRfid()}
              disabled={rfidLoading || buttonsDisabled}
              data-testid="popover-refresh-rfid-btn"
              className="inline-flex items-center justify-center gap-1 min-h-6 min-w-6 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] text-gray-200 hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Icon
                path={mdiRefresh}
                size={0.55}
                className={rfidLoading ? 'animate-spin' : ''}
                aria-hidden="true"
              />
              <span>{rfidLoading ? ptBR.printer.rfidRefreshing : ptBR.printer.rfidRefresh}</span>
            </button>
          )}
        </div>

        {rfid?.tagPresent ? (
          <div className="flex flex-col gap-2 rounded bg-black/25 border border-white/10 p-2.5 text-[11px]">
            {hasRfidCounts && (
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-gray-200">
                  <span>{ptBR.printer.rfidRemaining(rfid.remainingPaper!, rfid.allPaper!)}</span>
                  {typeof rfid.usedPaper === 'number' && (
                    <span className="text-gray-400">{ptBR.printer.rfidUsed(rfid.usedPaper)}</span>
                  )}
                </div>
                {remainingPercent !== null && (
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        remainingPercent <= 15
                          ? 'bg-red-500'
                          : remainingPercent <= 30
                          ? 'bg-amber-400'
                          : 'bg-blue-500'
                      }`}
                      style={{ width: `${remainingPercent}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-gray-400">{ptBR.printer.rfidConsumablesLabel}</span>
              <span className="text-gray-100 font-medium">
                {getConsumablesTypeLabel(rfid.consumablesType)}
              </span>
            </div>

            {hasRfidDimensions && (
              <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-gray-400">{ptBR.printer.rfidDetectedSizeLabel}</span>
                  <span className="font-mono font-semibold text-white">
                    {rfid.paperWidthMm}×{rfid.paperHeightMm} mm
                  </span>
                </div>
                {onApplyRfidDimensions && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyRfidDimensions(rfid.paperWidthMm!, rfid.paperHeightMm!, rfid.consumablesType)
                      onClose()
                    }}
                    data-testid="popover-apply-rfid-size-btn"
                    className="w-full rounded bg-accent hover:bg-accent-hover px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    {ptBR.printer.rfidApplySize(rfid.paperWidthMm!, rfid.paperHeightMm!)}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded bg-black/25 border border-white/5 px-2.5 py-2 text-[11px] text-gray-400 leading-relaxed break-words">
            {rfidError ? ptBR.printer.rfidReadFailed : ptBR.printer.rfidNoTag}
          </div>
        )}
      </div>

      <div
        className="flex items-center gap-2 border-t border-white/10 pt-2.5"
        data-testid="popover-connection-actions"
      >
        <button
          type="button"
          onClick={() => void onReconnect()}
          disabled={reconnectDisabled}
          data-testid="popover-reconnect-btn"
          className="flex-1 inline-flex items-center justify-center min-h-6 min-w-6 rounded border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed px-2.5 py-1.5 text-[11px] font-medium text-gray-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          {ptBR.printer.reconnect}
        </button>
        {onDisconnect && (
          <button
            type="button"
            onClick={() => {
              void onDisconnect()
              onClose()
            }}
            disabled={buttonsDisabled}
            data-testid="popover-disconnect-btn"
            className="flex-1 inline-flex items-center justify-center min-h-6 min-w-6 rounded bg-red-800 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            {ptBR.printer.disconnect}
          </button>
        )}
      </div>
    </div>,
    document.body
  )
}

export const PrinterPanel = memo(function PrinterPanel({
  status,
  connecting,
  onConnectBLE,
  onConnectSerial,
  onDisconnect,
  variant = 'header',
  disabled = false,
  connectionError = null,
  onDismissError,
  telemetry: telemetryProp,
  onRefreshRfid,
  onApplyRfidDimensions,
  requestedLabelCount,
  transportSupport: transportSupportProp,
}: PrinterPanelProps) {
  const liveTelemetry = usePrinterTelemetry()
  const telemetry = telemetryProp ?? liveTelemetry
  const transportSupport = useMemo(
    () => transportSupportProp ?? getPrinterTransportSupport(),
    [transportSupportProp],
  )
  const bleUnavailableReason = getBleUnavailableReason(transportSupport)
  const serialUnavailableReason = getSerialUnavailableReason(transportSupport)
  const buttonsDisabled = connecting || disabled
  const bleDisabled = buttonsDisabled || !transportSupport.bluetooth.supported
  const serialDisabled = buttonsDisabled || !transportSupport.serial.supported
  const bleTitle = bleUnavailableReason ?? ptBR.printer.connectBleTitle
  const serialTitle = serialUnavailableReason ?? ptBR.printer.connectUsbTitle
  const handleReconnect = useCallback(async () => {
    if (status.type === 'serial') {
      await onConnectSerial()
    } else {
      await onConnectBLE()
    }
  }, [status.type, onConnectBLE, onConnectSerial])
  const reconnectDisabled =
    buttonsDisabled ||
    (status.type === 'serial' ? !transportSupport.serial.supported : !transportSupport.bluetooth.supported)
  const [popoverOpen, setPopoverOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const heartbeatWarning = Boolean(
    status.connected && telemetry && !telemetry.heartbeatHealthy
  )
  const batteryPercent = status.connected ? (telemetry?.batteryPercent ?? null) : null
  const rfid = status.connected ? (telemetry?.rfid ?? null) : null
  const rfidLoading = Boolean(status.connected && telemetry?.rfidLoading)
  const rfidError = Boolean(status.connected && telemetry?.rfidError)
  const hasRfidDimensions = Boolean(
    rfid?.tagPresent &&
      typeof rfid.paperWidthMm === 'number' &&
      typeof rfid.paperHeightMm === 'number'
  )
  const hasRfidCounts = Boolean(
    rfid?.tagPresent &&
      typeof rfid.allPaper === 'number' &&
      rfid.allPaper > 0 &&
      typeof rfid.remainingPaper === 'number'
  )
  const remainingPercent = hasRfidCounts
    ? Math.max(0, Math.min(100, Math.round(((rfid!.remainingPaper ?? 0) / (rfid!.allPaper ?? 1)) * 100)))
    : null
  const isSupplyInsufficient = Boolean(
    hasRfidCounts &&
      typeof requestedLabelCount === 'number' &&
      requestedLabelCount > 0 &&
      (rfid!.remainingPaper ?? 0) < requestedLabelCount
  )
  const isSupplyLow = Boolean(
    hasRfidCounts &&
      !isSupplyInsufficient &&
      remainingPercent !== null &&
      remainingPercent <= 15
  )

  useEffect(() => {
    if (!status.connected) {
      setPopoverOpen(false)
    }
  }, [status.connected])

  const closePopover = useCallback(() => setPopoverOpen(false), [])

  if (variant === 'inline') {
    const dotColor = connecting
      ? 'bg-yellow-400 animate-pulse'
      : heartbeatWarning
      ? 'bg-amber-400 animate-pulse'
      : status.connected
      ? 'bg-green-400'
      : 'bg-amber-400'
    const rfidCountBadgeClass = isSupplyInsufficient
      ? 'bg-red-950/70 border border-red-500/50 text-red-200'
      : isSupplyLow
      ? 'bg-amber-950/70 border border-amber-500/50 text-amber-200'
      : 'bg-white/10 text-gray-200'

    return (
      <div className="flex min-w-0 flex-col gap-2" data-testid="inline-printer-connection-bar">
        {status.connected ? (
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
                <span className={`${heartbeatWarning ? 'text-amber-200' : 'text-green-300'} min-w-0 break-words`}>
                  {status.deviceName
                    ? `${ptBR.printer.connectedPrefix} ${status.deviceName}`
                    : ptBR.printer.connected}
                </span>
                {batteryPercent !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${getBatteryTextColor(batteryPercent)}`}
                    title={`${ptBR.printer.batteryLabel}: ${ptBR.printer.batteryValue(batteryPercent)}`}
                    data-testid="inline-printer-battery"
                  >
                    <Icon path={getBatteryIconPath(batteryPercent)} size={0.62} aria-hidden="true" />
                    <span>{ptBR.printer.batteryValue(batteryPercent)}</span>
                  </span>
                )}
                {hasRfidDimensions && (
                  <span
                    className="inline-flex items-center rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-gray-200"
                    title={`${ptBR.printer.rfidDetectedSizeLabel}: ${rfid!.paperWidthMm}×${rfid!.paperHeightMm} mm`}
                    data-testid="inline-printer-rfid-size"
                  >
                    {rfid!.paperWidthMm}×{rfid!.paperHeightMm} mm
                  </span>
                )}
                {hasRfidCounts && (
                  <span
                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] ${rfidCountBadgeClass}`}
                    data-testid="inline-printer-rfid-count"
                  >
                    {ptBR.printer.rfidRemaining(rfid!.remainingPaper!, rfid!.allPaper!)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onRefreshRfid && (
                  <button
                    type="button"
                    onClick={() => void onRefreshRfid()}
                    disabled={rfidLoading || buttonsDisabled}
                    data-testid="inline-refresh-rfid-btn"
                    title={ptBR.printer.rfidRefresh}
                    className="inline-flex items-center justify-center gap-1 min-h-6 min-w-6 px-2 py-0.5 rounded border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed text-[11px] text-gray-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    <Icon
                      path={mdiRefresh}
                      size={0.55}
                      className={rfidLoading ? 'animate-spin' : ''}
                      aria-hidden="true"
                    />
                    <span>{rfidLoading ? ptBR.printer.rfidRefreshing : ptBR.printer.rfidRefresh}</span>
                  </button>
                )}
                {onDisconnect && (
                  <button
                    type="button"
                    onClick={onDisconnect}
                    disabled={buttonsDisabled}
                    className="inline-flex items-center justify-center min-h-6 min-w-6 px-2 py-0.5 bg-red-800 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-medium rounded transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                  >
                    {ptBR.printer.disconnect}
                  </button>
                )}
              </div>
            </div>

            {heartbeatWarning && (
              <div
                role="alert"
                data-testid="inline-heartbeat-warning"
                className="flex flex-wrap items-center gap-2 rounded border border-amber-500/50 bg-amber-950/50 px-2.5 py-1.5 text-[11px] text-amber-200"
              >
                <Icon path={mdiAlertOutline} size={0.65} className="shrink-0 text-amber-300" aria-hidden="true" />
                <span className="min-w-0 flex-1 break-words">
                  <strong className="font-semibold text-amber-100">{ptBR.printer.heartbeatWarning}:</strong>{' '}
                  {ptBR.printer.heartbeatWarningDetail(telemetry?.heartbeatFailedAttempts ?? 1)}
                </span>
                <button
                  type="button"
                  onClick={() => void handleReconnect()}
                  disabled={reconnectDisabled}
                  data-testid="inline-heartbeat-reconnect-btn"
                  className="shrink-0 inline-flex items-center justify-center min-h-6 min-w-6 rounded border border-amber-400/50 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 disabled:cursor-not-allowed px-2 py-0.5 text-[11px] font-medium text-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  {ptBR.printer.reconnect}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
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
                  disabled={bleDisabled}
                  aria-label={bleUnavailableReason ? `BLE — ${bleUnavailableReason}` : ptBR.printer.connectBleTitle}
                  className="inline-flex items-center justify-center min-h-6 min-w-6 px-2 py-0.5 bg-accent hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-medium rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  title={bleTitle}
                >
                  BLE
                </button>
                <button
                  type="button"
                  onClick={onConnectSerial}
                  disabled={serialDisabled}
                  aria-label={serialUnavailableReason ? `USB — ${serialUnavailableReason}` : ptBR.printer.connectUsbTitle}
                  className="inline-flex items-center justify-center min-h-6 min-w-6 px-2 py-0.5 bg-purple-700 hover:bg-purple-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-medium rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                  title={serialTitle}
                >
                  USB
                </button>
              </div>
            </div>
            {!transportSupport.anySupported && (
              <div
                role="status"
                data-testid="inline-transport-compatibility-notice"
                className="rounded border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200 break-words"
              >
                {!transportSupport.isSecureContext
                  ? ptBR.printer.noTransportInsecureNotice
                  : ptBR.printer.noTransportBrowserNotice}
              </div>
            )}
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
                className="shrink-0 inline-flex items-center justify-center min-h-6 min-w-6 text-red-200/80 hover:text-white font-semibold leading-none px-1 rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-red-300"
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
    : heartbeatWarning
    ? 'bg-amber-400 animate-pulse'
    : status.connected
    ? 'bg-green-400'
    : 'bg-gray-500'

  const statusLabel = connecting
    ? ptBR.printer.connecting
    : status.connected && status.deviceName
    ? status.deviceName
    : ptBR.printer.disconnected

  const headerBorderClass = heartbeatWarning
    ? 'border-amber-500/60 bg-amber-950/30'
    : 'border-white/10 bg-[#222]'

  return (
    <div
      ref={containerRef}
      role="group"
      className={`relative flex items-center gap-1 sm:gap-2 px-1.5 sm:px-2.5 py-1 sm:py-0.5 rounded border shrink-0 ${headerBorderClass}`}
      title={`${ptBR.printer.title}: ${statusLabel}`}
      aria-label={`${ptBR.printer.title}: ${statusLabel}`}
      data-testid="header-printer-panel"
    >
      {status.connected ? (
        <button
          type="button"
          onClick={() => setPopoverOpen((prev) => !prev)}
          aria-expanded={popoverOpen}
          aria-haspopup="dialog"
          aria-label={ptBR.printer.detailsButtonAccessibleName(statusLabel, batteryPercent)}
          data-testid="header-printer-details-toggle"
          className="flex items-center justify-center gap-1.5 min-h-6 min-w-6 rounded px-0.5 py-0.5 text-left hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
          <span className="hidden sm:inline text-xs text-gray-200 max-w-[120px] truncate">
            {statusLabel}
          </span>
          {heartbeatWarning && (
            <span
              className="inline-flex items-center gap-0.5 text-amber-300 text-[11px] font-medium"
              title={ptBR.printer.heartbeatWarning}
              data-testid="header-heartbeat-warning"
            >
              <Icon path={mdiAlertOutline} size={0.62} aria-hidden="true" />
            </span>
          )}
          {batteryPercent !== null && (
            <span
              className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${getBatteryTextColor(batteryPercent)}`}
              title={`${ptBR.printer.batteryLabel}: ${ptBR.printer.batteryValue(batteryPercent)}`}
              data-testid="header-printer-battery"
            >
              <Icon path={getBatteryIconPath(batteryPercent)} size={0.65} aria-hidden="true" />
              <span className="hidden md:inline">{ptBR.printer.batteryValue(batteryPercent)}</span>
            </span>
          )}
          <Icon
            path={mdiChevronDown}
            size={0.55}
            className={`text-gray-400 transition-transform ${popoverOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      ) : (
        <>
          <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
          <span className="hidden sm:inline text-xs text-gray-300 max-w-[120px] truncate">
            {statusLabel}
          </span>
        </>
      )}

      {!status.connected && (
        <>
          <button
            type="button"
            onClick={onConnectBLE}
            disabled={bleDisabled}
            aria-label={bleUnavailableReason ? `BLE — ${bleUnavailableReason}` : ptBR.printer.connectBleTitle}
            className="hidden sm:inline-flex items-center justify-center min-h-6 min-w-6 text-xs px-2 py-0.5 bg-accent hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded transition-colors"
            title={bleTitle}
          >
            BLE
          </button>
          <button
            type="button"
            onClick={onConnectSerial}
            disabled={serialDisabled}
            aria-label={serialUnavailableReason ? `USB — ${serialUnavailableReason}` : ptBR.printer.connectUsbTitle}
            className="hidden sm:inline-flex items-center justify-center min-h-6 min-w-6 text-xs px-2 py-0.5 bg-purple-700 hover:bg-purple-600 disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
            title={serialTitle}
          >
            USB
          </button>
        </>
      )}
      {status.connected && onDisconnect && (
        <button
          type="button"
          onClick={onDisconnect}
          disabled={buttonsDisabled}
          className="hidden sm:inline-flex items-center justify-center min-h-6 min-w-6 text-xs px-2 py-0.5 bg-red-800 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
        >
          {ptBR.printer.disconnect}
        </button>
      )}

      {!status.connected && connectionError && (
        <span
          className="inline-flex items-center text-red-400"
          title={connectionError}
          aria-label={connectionError}
          data-testid="header-printer-error-indicator"
        >
          <Icon path={mdiAlertOutline} size={0.62} aria-hidden="true" />
        </span>
      )}

      {status.connected && popoverOpen && (
        <PrinterDetailsPopover
          anchorRef={containerRef}
          onClose={closePopover}
          statusLabel={statusLabel}
          dotColor={dotColor}
          heartbeatWarning={heartbeatWarning}
          telemetry={telemetry}
          batteryPercent={batteryPercent}
          rfid={rfid}
          rfidLoading={rfidLoading}
          rfidError={rfidError}
          hasRfidCounts={hasRfidCounts}
          hasRfidDimensions={hasRfidDimensions}
          remainingPercent={remainingPercent}
          buttonsDisabled={buttonsDisabled}
          reconnectDisabled={reconnectDisabled}
          onReconnect={handleReconnect}
          onDisconnect={onDisconnect}
          connectionError={connectionError}
          onDismissError={onDismissError}
          onRefreshRfid={onRefreshRfid}
          onApplyRfidDimensions={onApplyRfidDimensions}
        />
      )}
    </div>
  )
})
