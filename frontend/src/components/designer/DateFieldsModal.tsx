import { useId, useRef, useState, useMemo } from 'react'
import type { Variable } from '../../types/project'
import type { CalendarDate, DateFieldsOptions } from '../../types/label-dates'
import {
  buildDynamicDateToken,
  calculateDateFields,
  formatCalendarDateToIso,
  getTodayCalendarDate,
  getUserTimezone,
  parseIsoDate,
  resolveDynamicDateTokens,
  validateDateFieldsOptions,
} from '../../lib/label-dates'
import { Input } from '../ui/Input'
import { Modal, ModalActionFooter } from '../ui/Modal'
import { NumericDraftInput, type NumericDraftInputHandle } from '../ui/NumericDraftInput'

interface DateFieldsModalProps {
  existingVariables: Variable[]
  existingRowsCount: number
  onClose: () => void
  onApply: (dateEntries: Record<string, string>, applyToAllRows: boolean) => void
}

export function DateFieldsModal({
  existingRowsCount,
  onClose,
  onApply,
}: DateFieldsModalProps) {
  const formId = useId()
  const baseDateId = `${formId}-base-date`
  const baseVarId = `${formId}-base-var`
  const expiryDaysId = `${formId}-expiry-days`
  const expiryVarId = `${formId}-expiry-var`
  const reviewDaysId = `${formId}-review-days`
  const reviewVarId = `${formId}-review-var`
  const today = getTodayCalendarDate()
  const [dateMode, setDateMode] = useState<'fixed' | 'dynamic'>('fixed')
  const [includeTime, setIncludeTime] = useState(false)
  const [baseDate, setBaseDate] = useState<CalendarDate>(today)
  const [targetBaseVar, setTargetBaseVar] = useState('fabricacao')

  const [includeExpiry, setIncludeExpiry] = useState(true)
  const [expiryDays, setExpiryDays] = useState(30)
  const [targetExpiryVar, setTargetExpiryVar] = useState('validade')
  const expiryDaysInputRef = useRef<NumericDraftInputHandle>(null)

  const [includeReview, setIncludeReview] = useState(false)
  const [reviewDays, setReviewDays] = useState(180)
  const [targetReviewVar, setTargetReviewVar] = useState('revisao')
  const reviewDaysInputRef = useRef<NumericDraftInputHandle>(null)

  const [applyToAllRows, setApplyToAllRows] = useState(true)

  const timeZone = getUserTimezone()

  const currentOpts: DateFieldsOptions = useMemo(() => ({
    baseDate,
    targetBaseVar,
    includeExpiry,
    expiryDays,
    targetExpiryVar,
    includeReview,
    reviewDays,
    targetReviewVar,
  }), [baseDate, targetBaseVar, includeExpiry, expiryDays, targetExpiryVar, includeReview, reviewDays, targetReviewVar])

  const validation = useMemo(() => validateDateFieldsOptions(currentOpts), [currentOpts])
  const result = useMemo(() => {
    if (!validation.valid) return null
    return calculateDateFields(currentOpts)
  }, [currentOpts, validation.valid])

  const previewNow = useMemo(() => new Date(), [])
  const dynamicTokens = useMemo(() => {
    const baseToken = buildDynamicDateToken(0, includeTime)
    const expiryToken = includeExpiry ? buildDynamicDateToken(expiryDays, includeTime) : undefined
    const reviewToken = includeReview ? buildDynamicDateToken(reviewDays, includeTime) : undefined
    return {
      baseToken,
      basePreview: resolveDynamicDateTokens(baseToken, previewNow),
      expiryToken,
      expiryPreview: expiryToken ? resolveDynamicDateTokens(expiryToken, previewNow) : undefined,
      reviewToken,
      reviewPreview: reviewToken ? resolveDynamicDateTokens(reviewToken, previewNow) : undefined,
    }
  }, [includeTime, includeExpiry, expiryDays, includeReview, reviewDays, previewNow])

  const handleApply = () => {
    const committedExpiryDays = expiryDaysInputRef.current ? expiryDaysInputRef.current.commit() : expiryDays
    const committedReviewDays = reviewDaysInputRef.current ? reviewDaysInputRef.current.commit() : reviewDays
    const committedOpts: DateFieldsOptions = {
      ...currentOpts,
      expiryDays: committedExpiryDays,
      reviewDays: committedReviewDays,
    }
    const committedValidation = validateDateFieldsOptions(committedOpts)
    if (!committedValidation.valid) return

    if (dateMode === 'dynamic') {
      const baseToken = buildDynamicDateToken(0, includeTime)
      const expiryToken = includeExpiry ? buildDynamicDateToken(committedExpiryDays, includeTime) : undefined
      const reviewToken = includeReview ? buildDynamicDateToken(committedReviewDays, includeTime) : undefined
      const entries: Record<string, string> = {
        [targetBaseVar.trim()]: baseToken,
        ...(includeExpiry && expiryToken ? { [targetExpiryVar.trim()]: expiryToken } : {}),
        ...(includeReview && reviewToken ? { [targetReviewVar.trim()]: reviewToken } : {}),
      }
      onApply(entries, applyToAllRows)
      onClose()
      return
    }

    const committedResult = calculateDateFields(committedOpts)
    const entries: Record<string, string> = {
      [targetBaseVar.trim()]: committedResult.baseDateFormatted,
      ...(includeExpiry && committedResult.expiryDateFormatted ? { [targetExpiryVar.trim()]: committedResult.expiryDateFormatted } : {}),
      ...(includeReview && committedResult.reviewDateFormatted ? { [targetReviewVar.trim()]: committedResult.reviewDateFormatted } : {}),
    }
    onApply(entries, applyToAllRows)
    onClose()
  }

  const modalFooter = (
    <ModalActionFooter
      onCancel={onClose}
      onConfirm={handleApply}
      confirmDisabled={!validation.valid}
      confirmLabel="Aplicar datas"
    />
  )

  return (
    <Modal
      title="📅 Assistente de Datas (Fabricação e Validade)"
      onClose={onClose}
      size="lg"
      dialogClassName="bg-[#222] border border-white/10 text-gray-200"
      bodyClassName="p-5"
      footer={modalFooter}
    >
      <div className="space-y-4 text-xs">
        {/* Timezone badge */}
        <div className="flex items-center justify-between text-[11px] text-gray-400 bg-[#181818] px-3 py-1.5 rounded border border-white/5">
          <span>Fuso local detectado: <strong className="text-gray-200">{timeZone}</strong></span>
          <span className="text-emerald-400">Sem deslocamento UTC</span>
        </div>

        {/* Mode toggle: dynamic vs fixed */}
        <div className="space-y-2 border border-white/10 bg-[#191919] p-3 rounded">
          <span className="text-gray-300 font-semibold block">Modo de atualização</span>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Modo de atualização das datas">
            <button
              type="button"
              aria-pressed={dateMode === 'dynamic'}
              onClick={() => setDateMode('dynamic')}
              className={`px-2.5 py-1.5 rounded border text-left transition-colors ${
                dateMode === 'dynamic'
                  ? 'border-blue-500/70 bg-blue-600/20 text-white'
                  : 'border-white/10 bg-[#141414] text-gray-300 hover:bg-[#1e1e1e]'
              }`}
            >
              <span className="block font-medium">Dinâmica (ao imprimir)</span>
              <span className="block text-[10px] text-gray-400">Grava tokens como {'{{now}}'} e atualiza todo dia</span>
            </button>
            <button
              type="button"
              aria-pressed={dateMode === 'fixed'}
              onClick={() => setDateMode('fixed')}
              className={`px-2.5 py-1.5 rounded border text-left transition-colors ${
                dateMode === 'fixed'
                  ? 'border-blue-500/70 bg-blue-600/20 text-white'
                  : 'border-white/10 bg-[#141414] text-gray-300 hover:bg-[#1e1e1e]'
              }`}
            >
              <span className="block font-medium">Fixa (data congelada)</span>
              <span className="block text-[10px] text-gray-400">Grava o texto DD/MM/AAAA escolhido abaixo</span>
            </button>
          </div>
          {dateMode === 'dynamic' && (
            <label className="flex items-center gap-2 pt-1 cursor-pointer text-gray-300">
              <input
                type="checkbox"
                checked={includeTime}
                onChange={(e) => setIncludeTime(e.target.checked)}
              />
              <span>Incluir hora atual (HH:mm) nos tokens dinâmicos</span>
            </label>
          )}
        </div>

        {/* Base date / Fabricação */}
        <div className="space-y-2 border border-white/10 bg-[#191919] p-3 rounded">
          <span className="text-gray-300 font-semibold block">Data-Base / Fabricação</span>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={baseDateId} className="block text-gray-400 mb-1">
                {dateMode === 'dynamic' ? 'Referência:' : 'Data:'}
              </label>
              {dateMode === 'dynamic' ? (
                <div className="w-full bg-[#141414] border border-white/10 rounded px-2.5 py-1.5 text-emerald-400 font-mono">
                  {dynamicTokens.baseToken}
                </div>
              ) : (
                <Input
                  size="sm"
                  id={baseDateId}
                  type="date"
                  value={formatCalendarDateToIso(baseDate)}
                  onChange={(e) => {
                    const parsed = parseIsoDate(e.target.value)
                    if (parsed) setBaseDate(parsed)
                  }}
                  className="w-full bg-[#141414] px-2.5 py-1.5 font-mono"
                />
              )}
            </div>
            <div>
              <label htmlFor={baseVarId} className="block text-gray-400 mb-1">Variável de destino:</label>
              <Input
                size="sm"
                id={baseVarId}
                type="text"
                value={targetBaseVar}
                onChange={(e) => setTargetBaseVar(e.target.value)}
                placeholder="fabricacao"
                className="w-full bg-[#141414] px-2.5 py-1.5 font-mono"
              />
            </div>
          </div>
          {dateMode === 'fixed' && (
            <button
              type="button"
              onClick={() => setBaseDate(getTodayCalendarDate())}
              className="text-[11px] text-accent-fg hover:underline"
            >
              Definir para hoje ({today.day}/{today.month}/{today.year})
            </button>
          )}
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
                <label htmlFor={expiryDaysId} className="block text-gray-400 mb-1">Prazo (dias corridos):</label>
                <NumericDraftInput
                  ref={expiryDaysInputRef}
                  size="sm"
                  id={expiryDaysId}
                  min={0}
                  max={36500}
                  allowNegative={false}
                  normalize={Math.floor}
                  value={expiryDays}
                  onCommit={setExpiryDays}
                  className="w-full bg-[#141414] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label htmlFor={expiryVarId} className="block text-gray-400 mb-1">Variável de destino:</label>
                <Input
                  size="sm"
                  id={expiryVarId}
                  type="text"
                  value={targetExpiryVar}
                  onChange={(e) => setTargetExpiryVar(e.target.value)}
                  placeholder="validade"
                  className="w-full bg-[#141414] px-2.5 py-1.5 font-mono"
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
                <label htmlFor={reviewDaysId} className="block text-gray-400 mb-1">Prazo (dias corridos):</label>
                <NumericDraftInput
                  ref={reviewDaysInputRef}
                  size="sm"
                  id={reviewDaysId}
                  min={0}
                  max={36500}
                  allowNegative={false}
                  normalize={Math.floor}
                  value={reviewDays}
                  onCommit={setReviewDays}
                  className="w-full bg-[#141414] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label htmlFor={reviewVarId} className="block text-gray-400 mb-1">Variável de destino:</label>
                <Input
                  size="sm"
                  id={reviewVarId}
                  type="text"
                  value={targetReviewVar}
                  onChange={(e) => setTargetReviewVar(e.target.value)}
                  placeholder="revisao"
                  className="w-full bg-[#141414] px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
          )}
        </div>

        {/* Preview card */}
        <div className="bg-[#181818] border border-white/10 rounded p-3 space-y-2">
          <span className="text-gray-400 font-semibold block">
            {dateMode === 'dynamic' ? 'Prévia dos Tokens Dinâmicos:' : 'Prévia das Datas Calculadas:'}
          </span>
          {result ? (
            <div className="space-y-1 font-mono text-xs">
              <div className="flex items-center justify-between gap-2 bg-[#111] px-2.5 py-1.5 rounded">
                <span className="text-gray-400">{targetBaseVar.trim()}:</span>
                {dateMode === 'dynamic' ? (
                  <span className="flex items-center gap-2">
                    <span className="text-blue-300">{dynamicTokens.baseToken}</span>
                    <span className="text-gray-500">→</span>
                    <span className="text-emerald-400 font-bold">{dynamicTokens.basePreview}</span>
                  </span>
                ) : (
                  <span className="text-emerald-400 font-bold">{result.baseDateFormatted}</span>
                )}
              </div>
              {includeExpiry && result.expiryDateFormatted && (
                <div className="flex items-center justify-between gap-2 bg-[#111] px-2.5 py-1.5 rounded">
                  <span className="text-gray-400">{targetExpiryVar.trim()}:</span>
                  {dateMode === 'dynamic' && dynamicTokens.expiryToken ? (
                    <span className="flex items-center gap-2">
                      <span className="text-blue-300">{dynamicTokens.expiryToken}</span>
                      <span className="text-gray-500">→</span>
                      <span className="text-emerald-400 font-bold">{dynamicTokens.expiryPreview}</span>
                    </span>
                  ) : (
                    <span className="text-emerald-400 font-bold">{result.expiryDateFormatted}</span>
                  )}
                </div>
              )}
              {includeReview && result.reviewDateFormatted && (
                <div className="flex items-center justify-between gap-2 bg-[#111] px-2.5 py-1.5 rounded">
                  <span className="text-gray-400">{targetReviewVar.trim()}:</span>
                  {dateMode === 'dynamic' && dynamicTokens.reviewToken ? (
                    <span className="flex items-center gap-2">
                      <span className="text-blue-300">{dynamicTokens.reviewToken}</span>
                      <span className="text-gray-500">→</span>
                      <span className="text-emerald-400 font-bold">{dynamicTokens.reviewPreview}</span>
                    </span>
                  ) : (
                    <span className="text-emerald-400 font-bold">{result.reviewDateFormatted}</span>
                  )}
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
          <div role="alert" className="p-2.5 bg-red-900/30 border border-red-500/30 rounded text-red-300 text-xs space-y-1">
            {validation.errors.map((err, i) => (
              <div key={i}>• {err}</div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
