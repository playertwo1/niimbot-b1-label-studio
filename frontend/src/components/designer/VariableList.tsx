import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, SyntheticEvent, UIEvent } from 'react'
import type { Variable } from '../../types/project'
import { ptBR } from '../../i18n/pt-BR'
import {
  getActivePrintRowFromIndex,
  getActivePrintRowFromSelection,
  getCsvRowLineBoundsFromIndex,
  migrateTsvToCsv,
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
}: VariableListProps) {
  const [text, setText] = useState(() =>
    migrateTsvToCsv(initialText || serialize(variables, printRows))
  )
  const [scrollTop, setScrollTop] = useState(0)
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
  }, [syncKey])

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
    const parsed = getOrParseIndex(nextText)
    setText(nextText)
    onTextChangeRef.current(nextText)
    onChangeRef.current(parsed.variables)
    onValuesChangeRef.current(parsed.values)
    onPrintRowsChangeRef.current(parsed.printRows)
    updateActiveRowFromTarget(e.target)
  }

  const handleCursorMove = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    updateActiveRowFromTarget(e.currentTarget)
  }

  const handleScroll = (e: UIEvent<HTMLTextAreaElement>) => {
    setScrollTop(e.currentTarget.scrollTop)
  }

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
  )
}
