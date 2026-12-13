import { useState, useMemo } from 'react'
import type { Variable } from '../../types/project'
import type { CalendarDate, DateFieldsOptions } from '../../types/label-dates'
import {
  calculateDateFields,
  formatCalendarDateToIso,
  getTodayCalendarDate,
  getUserTimezone,
  parseIsoDate,
  validateDateFieldsOptions,
} from '../../lib/label-dates'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

interface DateFieldsModalProps {
  existingVariables: Variable[]
  existingRowsCount: number
  onClose: () => void
  onApply: (dateEntries: Record<string, string>, applyToAllRows: boolean) => void
}

export function DateFieldsModal({
  existingVariables: _existingVariables,
  existingRowsCount,
  onClose,
  onApply,
}: DateFieldsModalProps) {
  const { dialogRef } = useDialogAccessibility<HTMLDivElement>({ onClose })
  const today = getTodayCalendarDate()
  const [baseDate, setBaseDate] = useState<CalendarDate>(today)
  const [targetBaseVar, setTargetBaseVar] = useState('fabricacao')

  const [includeExpiry, setIncludeExpiry] = useState(true)
  const [expiryDays, setExpiryDays] = useState(30)
  const [targetExpiryVar, setTargetExpiryVar] = useState('validade')

  const [includeReview, setIncludeReview] = useState(false)
  const [reviewDays, setReviewDays] = useState(180)
  const [targetReviewVar, setTargetReviewVar] = useState('revisao')

  const [applyToAllRows, setApplyToAllRows] = useState(true)

  const timeZone = getUserTimezone()

  const currentOpts: DateFieldsOptions = {
    baseDate,
    targetBaseVar,
    includeExpiry,
    expiryDays,
    targetExpiryVar,
    includeReview,
    reviewDays,
    targetReviewVar,
  }

  const validation = useMemo(() => validateDateFieldsOptions(currentOpts), [currentOpts])
  const result = useMemo(() => {
    if (!validation.valid) return null
    return calculateDateFields(currentOpts)
  }, [currentOpts, validation.valid])

  const handleApply = () => {
    if (!validation.valid || !result) return
    const entries: Record<string, string> = {
      [targetBaseVar.trim()]: result.baseDateFormatted,
    }
    if (includeExpiry && result.expiryDateFormatted) {
      entries[targetExpiryVar.trim()] = result.expiryDateFormatted
    }
    if (includeReview && result.reviewDateFormatted) {
      entries[targetReviewVar.trim()] = result.reviewDateFormatted
    }
    onApply(entries, applyToAllRows)
    onClose()
  }

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="dates-modal-title"
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
    >
      <div className="bg-[#222] border border-white/10 rounded-lg max-w-lg w-full flex flex-col max-h-[90vh] shadow-2xl overflow-hidden text-gray-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-white/10 bg-[#1c1c1c]">
          <h2 id="dates-modal-title" className="text-sm font-semibold text-white flex items-center gap-2">
            <span>📅</span> Assistente de Datas (Fabricação e Validade)
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white text-lg font-bold p-1 rounded transition-colors"
            title="Fechar"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Timezone badge */}
          <div className="flex items-center justify-between text-[11px] text-gray-400 bg-[#181818] px-3 py-1.5 rounded border border-white/5">
            <span>Fuso local detectado: <strong className="text-gray-200">{timeZone}</strong></span>
            <span className="text-emerald-400">Sem deslocamento UTC</span>
          </div>

          {/* Base date / Fabricação */}
          <div className="space-y-2 border border-white/10 bg-[#191919] p-3 rounded">
            <span className="text-gray-300 font-semibold block">Data-Base / Fabricação</span>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-gray-400 mb-1">Data:</label>
                <input
                  type="date"
                  value={formatCalendarDateToIso(baseDate)}
                  onChange={(e) => {
                    const parsed = parseIsoDate(e.target.value)
                    if (parsed) setBaseDate(parsed)
                  }}
                  className="w-full bg-[#141414] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Variável de destino:</label>
                <input
                  type="text"
                  value={targetBaseVar}
                  onChange={(e) => setTargetBaseVar(e.target.value)}
                  placeholder="fabricacao"
                  className="w-full bg-[#141414] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBaseDate(getTodayCalendarDate())}
              className="text-[11px] text-blue-400 hover:underline"
            >
              Definir para hoje ({today.day}/{today.month}/{today.year})
            </button>
          </div>

          {/* Validade */}
          <div className="space-y-2 border border-white/10 bg-[#191919] p-3 rounded">
            <label className="flex items-center gap-2 cursor-pointer text-gray-300 font-semibold">
              <input
                type="checkbox"
                checked={includeExpiry}
                onChange={(e) => setIncludeExpiry(e.target.checked)}
              />
              <span>Calcular Data de Validade</span>
            </label>

            {includeExpiry && (
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-gray-400 mb-1">Prazo (dias corridos):</label>
                  <input
                    type="number"
                    min="0"
                    value={expiryDays}
                    onChange={(e) => setExpiryDays(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-[#141414] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Variável de destino:</label>
                  <input
                    type="text"
                    value={targetExpiryVar}
                    onChange={(e) => setTargetExpiryVar(e.target.value)}
                    placeholder="validade"
                    className="w-full bg-[#141414] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Revisão / Manutenção */}
          <div className="space-y-2 border border-white/10 bg-[#191919] p-3 rounded">
            <label className="flex items-center gap-2 cursor-pointer text-gray-300 font-semibold">
              <input
                type="checkbox"
                checked={includeReview}
                onChange={(e) => setIncludeReview(e.target.checked)}
              />
              <span>Calcular Data de Revisão / Calibração</span>
            </label>

            {includeReview && (
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-gray-400 mb-1">Prazo (dias corridos):</label>
                  <input
                    type="number"
                    min="0"
                    value={reviewDays}
                    onChange={(e) => setReviewDays(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-[#141414] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Variável de destino:</label>
                  <input
                    type="text"
                    value={targetReviewVar}
                    onChange={(e) => setTargetReviewVar(e.target.value)}
                    placeholder="revisao"
                    className="w-full bg-[#141414] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Preview card */}
          <div className="bg-[#181818] border border-white/10 rounded p-3 space-y-2">
            <span className="text-gray-400 font-semibold block">Prévia das Datas Calculadas:</span>
            {result ? (
              <div className="space-y-1 font-mono text-xs">
                <div className="flex items-center justify-between bg-[#111] px-2.5 py-1.5 rounded">
                  <span className="text-gray-400">{targetBaseVar.trim()}:</span>
                  <span className="text-emerald-400 font-bold">{result.baseDateFormatted}</span>
                </div>
                {includeExpiry && result.expiryDateFormatted && (
                  <div className="flex items-center justify-between bg-[#111] px-2.5 py-1.5 rounded">
                    <span className="text-gray-400">{targetExpiryVar.trim()}:</span>
                    <span className="text-emerald-400 font-bold">{result.expiryDateFormatted}</span>
                  </div>
                )}
                {includeReview && result.reviewDateFormatted && (
                  <div className="flex items-center justify-between bg-[#111] px-2.5 py-1.5 rounded">
                    <span className="text-gray-400">{targetReviewVar.trim()}:</span>
                    <span className="text-emerald-400 font-bold">{result.reviewDateFormatted}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-amber-400 text-xs">
                {validation.errors[0] ?? 'Parâmetros inválidos.'}
              </div>
            )}
          </div>

          {/* Multi-row batch option */}
          {existingRowsCount > 1 && (
            <div className="bg-[#1c1c1c] border border-white/10 rounded p-3">
              <label className="flex items-center gap-2 cursor-pointer text-gray-300">
                <input
                  type="checkbox"
                  checked={applyToAllRows}
                  onChange={(e) => setApplyToAllRows(e.target.checked)}
                />
                <span>Aplicar estas datas em todas as {existingRowsCount} linhas do lote atual</span>
              </label>
            </div>
          )}

          {/* Errors */}
          {!validation.valid && (
            <div className="p-2.5 bg-red-900/30 border border-red-500/30 rounded text-red-300 text-xs space-y-1">
              {validation.errors.map((err, i) => (
                <div key={i}>• {err}</div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-white/10 bg-[#1c1c1c]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-transparent hover:bg-white/5 text-gray-300 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!validation.valid}
            onClick={handleApply}
            className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:hover:bg-blue-600 text-white font-medium transition-colors shadow"
          >
            Aplicar datas
          </button>
        </div>
      </div>
    </div>
  )
}
