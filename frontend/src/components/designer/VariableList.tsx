import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, ClipboardEvent, SyntheticEvent, UIEvent } from 'react'
import type { Variable } from '../../types/project'
import { ptBR } from '../../i18n/pt-BR'
import {
  appendMissingCsvHeaders,
  getActivePrintRowFromIndex,
  getActivePrintRowFromSelection,
  getCsvRowLineBoundsFromIndex,
  migrateTsvToCsv,
  normalizeTabularToCsv,
  parseCsvWithIndex,
  serialize,
  type ParsedCsvIndex,
} from '../../lib/variable-csv'

const CSV_LINE_HEIGHT_PX = 18
const CSV_PADDING_TOP_PX = 4

interface VariableListProps {
  variables: Variable[]
  values: Record<string, string>
  onChange: (vars: Variable[]) => void
  onValuesChange: (values: Record<string, string>) => void
  onTextChange: (text: string) => void
  printRows: Record<string, string>[]
  activePrintRow: number
  onPrintRowsChange: (rows: Record<string, string>[]) => void
  onActivePrintRowChange: (index: number) => void
  initialText: string
  syncKey: string
  templatePlaceholders?: readonly string[]
}

export function VariableList({
  variables,
  values,
  onChange,
  onValuesChange,
  onTextChange,
  printRows,
  activePrintRow,
  onPrintRowsChange,
  onActivePrintRowChange,
  initialText,
  syncKey,
  templatePlaceholders = [],
}: VariableListProps) {
  const [text, setText] = useState(() =>
    migrateTsvToCsv(initialText || serialize(variables, printRows))
  )
  const [scrollTop, setScrollTop] = useState(0)
  const [pasteNotice, setPasteNotice] = useState<string | null>(null)
  const pasteNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const prevSyncKeyRef = useRef(syncKey)
  const dataRef = useRef({ variables, values, printRows })
  dataRef.current = { variables, values, printRows }
  const parsedCacheRef = useRef<{ text: string; index: ParsedCsvIndex } | null>(null)

  const getOrParseIndex = (csvText: string): ParsedCsvIndex => {
    const cached = parsedCacheRef.current
    if (cached && cached.text === csvText) {
      return cached.index
    }
    const index = parseCsvWithIndex(csvText)
    parsedCacheRef.current = { text: csvText, index }
    return index
  }

  const parsedIndex = useMemo(() => getOrParseIndex(text), [text])

  // Keep handler refs current so the mount effect never captures stale closures
  const onChangeRef = useRef(onChange)
  const onValuesChangeRef = useRef(onValuesChange)
  const onTextChangeRef = useRef(onTextChange)
  const onPrintRowsChangeRef = useRef(onPrintRowsChange)
  const onActivePrintRowChangeRef = useRef(onActivePrintRowChange)

  useEffect(() => { onChangeRef.current = onChange }, [onChange])
  useEffect(() => { onValuesChangeRef.current = onValuesChange }, [onValuesChange])
  useEffect(() => { onTextChangeRef.current = onTextChange }, [onTextChange])
  useEffect(() => { onPrintRowsChangeRef.current = onPrintRowsChange }, [onPrintRowsChange])
  useEffect(() => { onActivePrintRowChangeRef.current = onActivePrintRowChange }, [onActivePrintRowChange])

  useEffect(() => () => {
    if (pasteNoticeTimerRef.current) clearTimeout(pasteNoticeTimerRef.current)
  }, [])

  // Parse initial CSV once on mount (skip no-op sync when toggling open an empty pane)
  useEffect(() => {
    const { variables: latestVars, printRows: latestRows } = dataRef.current
    if (!text.trim() && latestVars.length === 0 && latestRows.length === 0) return
    onChangeRef.current(parsedIndex.variables)
    onValuesChangeRef.current(parsedIndex.values)
    onPrintRowsChangeRef.current(parsedIndex.printRows)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Only reset editor on template switch or explicit syncKey change, not on every user edit
  useEffect(() => {
    if (prevSyncKeyRef.current === syncKey) return
    prevSyncKeyRef.current = syncKey
    const { variables: latestVars, printRows: latestRows } = dataRef.current
    setText(serialize(latestVars, latestRows))
    setScrollTop(textareaRef.current?.scrollTop ?? 0)
    setPasteNotice(null)
  }, [syncKey])

  const commitText = (nextText: string, selectionStart?: number) => {
    const parsed = getOrParseIndex(nextText)
    setText(nextText)
    onTextChangeRef.current(nextText)
    onChangeRef.current(parsed.variables)
    onValuesChangeRef.current(parsed.values)
    onPrintRowsChangeRef.current(parsed.printRows)
    if (selectionStart !== undefined) {
      const row = getActivePrintRowFromIndex(parsed, selectionStart)
      onActivePrintRowChangeRef.current(row)
    }
  }

  const updateActiveRowFromTarget = (el: HTMLTextAreaElement) => {
    const selectionStart = el.selectionStart ?? 0
    const cached = parsedCacheRef.current
    const row = cached && cached.text === el.value
      ? getActivePrintRowFromIndex(cached.index, selectionStart)
      : getActivePrintRowFromSelection(el.value, selectionStart)
    onActivePrintRowChangeRef.current(row)
  }

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const nextText = e.target.value
    commitText(nextText)
    updateActiveRowFromTarget(e.target)
  }

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const rawPaste = e.clipboardData.getData('text/plain')
    if (!rawPaste || (!rawPaste.includes('\t') && !rawPaste.includes(';'))) return

    const normalized = normalizeTabularToCsv(rawPaste)
    if (!normalized.converted) return

    e.preventDefault()
    const el = e.currentTarget
    const start = el.selectionStart ?? 0
    const end = el.selectionEnd ?? start
    const nextText = text.slice(0, start) + normalized.text + text.slice(end)
    const nextCursor = start + normalized.text.length

    commitText(nextText, nextCursor)

    const notice =
      normalized.delimiter === '\t'
        ? ptBR.variables.delimiterConvertedTsv
        : ptBR.variables.delimiterConvertedSemicolon
    setPasteNotice(notice)
    if (pasteNoticeTimerRef.current) clearTimeout(pasteNoticeTimerRef.current)
    pasteNoticeTimerRef.current = setTimeout(() => setPasteNotice(null), 4000)

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.selectionStart = nextCursor
        textareaRef.current.selectionEnd = nextCursor
      }
    })
  }

  const handleCursorMove = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    updateActiveRowFromTarget(e.currentTarget)
  }

  const handleScroll = (e: UIEvent<HTMLTextAreaElement>) => {
    setScrollTop(e.currentTarget.scrollTop)
  }

  const missingPlaceholders = useMemo(() => {
    if (templatePlaceholders.length === 0) return []
    const defined = new Set(parsedIndex.variables.map((v) => v.name))
    return templatePlaceholders.filter((name) => !defined.has(name))
  }, [templatePlaceholders, parsedIndex.variables])

  const handleAddMissingColumns = () => {
    if (missingPlaceholders.length === 0) return
    const nextText = appendMissingCsvHeaders(text, missingPlaceholders)
    commitText(nextText, 0)
  }

  const hasValidationWarnings =
    parsedIndex.invalidTimesRows.length > 0 ||
    parsedIndex.mismatchedColumnRows.length > 0 ||
    missingPlaceholders.length > 0

  const clampedActiveRow = printRows.length > 0
    ? Math.max(0, Math.min(activePrintRow, printRows.length - 1))
    : -1
  const activeRowBounds = clampedActiveRow >= 0
    ? getCsvRowLineBoundsFromIndex(parsedIndex, clampedActiveRow)
    : null
  const activeHighlightTop = activeRowBounds
    ? CSV_PADDING_TOP_PX + activeRowBounds.startLine * CSV_LINE_HEIGHT_PX - scrollTop
    : 0
  const activeHighlightHeight = activeRowBounds
    ? activeRowBounds.lineCount * CSV_LINE_HEIGHT_PX
    : CSV_LINE_HEIGHT_PX

  return (
    <div className="flex flex-col shrink-0 bg-[#1e1e1e]">
      <div className="relative shrink-0 bg-[#1e1e1e] overflow-hidden" style={{ height: 110 }}>
        {printRows.length > 0 && activeRowBounds && (
          <div
            aria-hidden="true"
            data-testid="active-csv-row-highlight"
            data-active-row={clampedActiveRow}
            className="pointer-events-none absolute inset-x-0 bg-blue-500/15 border-l-2 border-blue-400 transition-[top,height] duration-75"
            style={{
              top: `${activeHighlightTop}px`,
              height: `${activeHighlightHeight}px`,
            }}
          />
        )}
        <textarea
          ref={textareaRef}
          value={text}
          onChange={handleChange}
          onPaste={handlePaste}
          onClick={handleCursorMove}
          onKeyUp={handleCursorMove}
          onSelect={handleCursorMove}
          onFocus={handleCursorMove}
          onScroll={handleScroll}
          placeholder={ptBR.variables.csvPlaceholder}
          wrap="off"
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          aria-label="Variáveis CSV"
          className="relative z-10 w-full h-full resize-none bg-transparent text-[#d4d4d4] placeholder:text-ink-muted font-mono text-[12px] leading-[18px] px-2.5 py-1 border-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 whitespace-pre overflow-x-auto overflow-y-auto"
        />
      </div>
      {(pasteNotice || hasValidationWarnings) && (
        <div
          role="status"
          aria-live="polite"
          data-testid="csv-validation-bar"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#232323] px-2.5 py-1 text-[11px]"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            {pasteNotice && (
              <span className="text-emerald-300" data-testid="csv-paste-notice">
                {pasteNotice}
              </span>
            )}
            {parsedIndex.invalidTimesRows.length > 0 && (
              <span className="text-amber-300" data-testid="csv-invalid-times-warning">
                {ptBR.variables.validationInvalidTimes(parsedIndex.invalidTimesRows)}
              </span>
            )}
            {parsedIndex.mismatchedColumnRows.length > 0 && (
              <span className="text-amber-300" data-testid="csv-column-mismatch-warning">
                {ptBR.variables.validationColumnMismatch(parsedIndex.mismatchedColumnRows)}
              </span>
            )}
            {missingPlaceholders.length > 0 && (
              <span className="text-amber-200" data-testid="csv-missing-placeholders-warning">
                {ptBR.variables.validationMissingPlaceholders(missingPlaceholders)}
              </span>
            )}
          </div>
          {missingPlaceholders.length > 0 && (
            <button
              type="button"
              onClick={handleAddMissingColumns}
              data-testid="csv-add-missing-columns-btn"
              className="inline-flex items-center justify-center min-h-6 shrink-0 rounded border border-amber-400/50 bg-amber-900/40 hover:bg-amber-800/50 px-2 py-0.5 text-[11px] font-medium text-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              {ptBR.variables.addMissingColumns}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
