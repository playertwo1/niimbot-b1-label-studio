import type { Variable } from '../types/project'

// CSV format (RFC 4180):
//   line 0 = variable names
//   lines 1+ = data rows (all are print rows; line 1 drives canvas preview by default)

export function quoteField(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n') || val.includes('\r')) {
    return '"' + val.replace(/"/g, '""') + '"'
  }
  return val
}

export function serializeRowsToCsv(
  variableNames: string[],
  rows: Array<Record<string, string>>,
): string {
  const header = variableNames.map(quoteField).join(',')
  if (rows.length === 0) {
    return header
  }
  const lines = rows.map((row) =>
    variableNames.map((name) => quoteField(row[name] ?? '')).join(','),
  )
  return `${header}\n${lines.join('\n')}`
}

export const CSV_TIMES_COLUMN = '$times'
export const MAX_BATCH_ROW_COPIES = 999

export function isCsvControlColumn(columnName: string): boolean {
  return columnName.trim() === CSV_TIMES_COLUMN
}

export function stripCsvControlColumns(
  row: Record<string, string> | undefined | null,
): Record<string, string> {
  if (!row) return {}
  const cleaned: Record<string, string> = {}
  for (const [key, value] of Object.entries(row)) {
    if (!isCsvControlColumn(key)) {
      cleaned[key] = value
    }
  }
  return cleaned
}

export function parseRowTimesValue(raw: string | undefined): { copies: number; isInvalid: boolean } {
  if (raw === undefined) {
    return { copies: 1, isInvalid: false }
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return { copies: 1, isInvalid: false }
  }
  if (!/^\d+$/.test(trimmed)) {
    return { copies: 1, isInvalid: true }
  }
  const parsed = Number(trimmed)
  return {
    copies: Math.min(MAX_BATCH_ROW_COPIES, parsed),
    isInvalid: false,
  }
}

export function computeEffectiveRowCopies(
  rowCopies: number,
  globalCopies: number,
  overrideZeroToOne = false,
): number {
  const safeRowCopies = Number.isFinite(rowCopies) ? Math.max(0, Math.floor(rowCopies)) : 1
  const effectiveBase = safeRowCopies === 0 ? (overrideZeroToOne ? 1 : 0) : safeRowCopies
  if (effectiveBase === 0) {
    return 0
  }
  const safeGlobal = Number.isFinite(globalCopies) ? Math.max(1, Math.floor(globalCopies)) : 1
  return Math.min(MAX_BATCH_ROW_COPIES, effectiveBase * safeGlobal)
}

export function extractBatchRowCopies(rows: readonly Record<string, string>[]): {
  rowCopies: number[]
  hasTimesColumn: boolean
  invalidTimesRows: number[]
} {
  const hasTimesColumn = rows.some((row) => Object.prototype.hasOwnProperty.call(row, CSV_TIMES_COLUMN))
  const rowCopies: number[] = []
  const invalidTimesRows: number[] = []
  for (let i = 0; i < rows.length; i++) {
    if (!hasTimesColumn) {
      rowCopies.push(1)
      continue
    }
    const { copies, isInvalid } = parseRowTimesValue(rows[i][CSV_TIMES_COLUMN])
    rowCopies.push(copies)
    if (isInvalid) {
      invalidTimesRows.push(i + 1)
    }
  }
  return { rowCopies, hasTimesColumn, invalidTimesRows }
}

export function serialize(variables: Variable[], printRows: Record<string, string>[]): string {
  const columnNames = variables.map((v) => v.name)
  const hasTimes =
    !columnNames.includes(CSV_TIMES_COLUMN) &&
    printRows.some((row) => Object.prototype.hasOwnProperty.call(row, CSV_TIMES_COLUMN))
  if (hasTimes) {
    columnNames.push(CSV_TIMES_COLUMN)
  }
  return serializeRowsToCsv(columnNames, printRows)
}

interface CsvRecord {
  fields: string[]
  startOffset: number
  endOffset: number
  startLine: number
  lineCount: number
  isEmpty: boolean
}

export interface CsvRowLineBounds {
  startLine: number
  lineCount: number
}

export interface CsvDataRowIndexEntry extends CsvRowLineBounds {
  startOffset: number
  endOffset: number
}

export interface ParsedCsvIndex {
  variables: Variable[]
  values: Record<string, string>
  printRows: Record<string, string>[]
  dataRows: CsvDataRowIndexEntry[]
  rowCopies: number[]
  hasTimesColumn: boolean
  invalidTimesRows: number[]
}

function scanCsvRecords(text: string): CsvRecord[] {
  if (text.length === 0) {
    return []
  }

  const records: CsvRecord[] = []
  let i = 0
  let line = 0

  while (i < text.length) {
    const startOffset = i
    const startLine = line

    // Empty unquoted line (immediately at a line break)
    if (text[i] === '\r' || text[i] === '\n') {
      records.push({
        fields: [],
        startOffset,
        endOffset: i,
        startLine,
        lineCount: 1,
        isEmpty: true,
      })
      if (text[i] === '\r' && text[i + 1] === '\n') {
        i += 2
      } else {
        i += 1
      }
      line += 1
      continue
    }

    const fields: string[] = []

    while (true) {
      if (i < text.length && text[i] === '"') {
        // Quoted field
        i += 1 // skip opening quote
        let segmentStart = i
        let field = ''
        let closed = false
        while (i < text.length) {
          const ch = text[i]
          if (ch === '"') {
            if (text[i + 1] === '"') {
              field += text.slice(segmentStart, i + 1)
              i += 2
              segmentStart = i
            } else {
              const segment = text.slice(segmentStart, i)
              field = field.length > 0 ? field + segment : segment
              i += 1 // skip closing quote
              closed = true
              break
            }
          } else if (ch === '\r') {
            if (text[i + 1] === '\n') {
              i += 2
            } else {
              i += 1
            }
            line += 1
          } else if (ch === '\n') {
            i += 1
            line += 1
          } else {
            i += 1
          }
        }
        if (!closed) {
          const segment = text.slice(segmentStart, i)
          field = field.length > 0 ? field + segment : segment
        }
        // Tolerantly consume any stray characters after closing quote until delimiter or line break
        if (i < text.length && text[i] !== ',' && text[i] !== '\r' && text[i] !== '\n') {
          const strayStart = i
          while (i < text.length && text[i] !== ',' && text[i] !== '\r' && text[i] !== '\n') {
            i += 1
          }
          field += text.slice(strayStart, i)
        }
        fields.push(field)
      } else {
        // Unquoted field
        const fieldStart = i
        while (i < text.length && text[i] !== ',' && text[i] !== '\r' && text[i] !== '\n') {
          i += 1
        }
        fields.push(text.slice(fieldStart, i))
      }

      if (i < text.length && text[i] === ',') {
        i += 1 // skip delimiter and parse next field (even if empty at EOL/EOF)
        continue
      }
      break
    }

    const endOffset = i
    const lineCount = line - startLine + 1
    records.push({
      fields,
      startOffset,
      endOffset,
      startLine,
      lineCount,
      isEmpty: false,
    })

    if (i < text.length) {
      if (text[i] === '\r' && text[i + 1] === '\n') {
        i += 2
      } else if (text[i] === '\r' || text[i] === '\n') {
        i += 1
      }
      line += 1
    }
  }

  return records
}

export function parseFields(line: string): string[] {
  if (line.length === 0) {
    return ['']
  }
  const records = scanCsvRecords(line)
  return records[0]?.fields ?? ['']
}

export function migrateTsvToCsv(text: string): string {
  const firstLine = text.split('\n')[0] ?? ''
  if (firstLine.includes('\t') && !firstLine.includes(',')) {
    return text.replace(/\t/g, ',')
  }
  return text
}

/**
 * Parses CSV text in a single pass, returning variables, preview values, printRows,
 * and an index of non-empty data row offsets and physical line bounds.
 */
export function parseCsvWithIndex(text: string): ParsedCsvIndex {
  const records = scanCsvRecords(text)
  const headerRecord = records[0]
  const headerColumns = (headerRecord?.fields ?? []).map((s) => s.trim()).filter(Boolean)
  const hasTimesColumn = headerColumns.includes(CSV_TIMES_COLUMN)
  const varNames = headerColumns.filter((name) => name !== CSV_TIMES_COLUMN)
  const variables: Variable[] = varNames.map((name) => ({ name, type: 'text' as const, default: '' }))
  const printRows: Record<string, string>[] = []
  const dataRows: CsvDataRowIndexEntry[] = []
  const rowCopies: number[] = []
  const invalidTimesRows: number[] = []

  for (let r = 1; r < records.length; r++) {
    const record = records[r]
    if (record.isEmpty) {
      continue
    }
    const row: Record<string, string> = {}
    for (let c = 0; c < headerColumns.length; c++) {
      row[headerColumns[c]] = record.fields[c] ?? ''
    }
    if (hasTimesColumn) {
      const { copies, isInvalid } = parseRowTimesValue(row[CSV_TIMES_COLUMN])
      rowCopies.push(copies)
      if (isInvalid) {
        invalidTimesRows.push(printRows.length + 1)
      }
    } else {
      rowCopies.push(1)
    }
    printRows.push(row)
    dataRows.push({
      startOffset: record.startOffset,
      endOffset: record.endOffset,
      startLine: record.startLine,
      lineCount: record.lineCount,
    })
  }

  const firstRow = printRows[0] ?? {}
  const values: Record<string, string> = {}
  for (let c = 0; c < varNames.length; c++) {
    const name = varNames[c]
    values[name] = firstRow[name] ?? ''
  }

  return { variables, values, printRows, dataRows, rowCopies, hasTimesColumn, invalidTimesRows }
}

export function parseCSV(text: string): {
  variables: Variable[]
  values: Record<string, string>
  printRows: Record<string, string>[]
  rowCopies: number[]
  hasTimesColumn: boolean
  invalidTimesRows: number[]
} {
  const { variables, values, printRows, rowCopies, hasTimesColumn, invalidTimesRows } = parseCsvWithIndex(text)
  return { variables, values, printRows, rowCopies, hasTimesColumn, invalidTimesRows }
}

/**
 * Computes the 0-based active print row index from a precomputed CSV index in O(log N) time.
 */
export function getActivePrintRowFromIndex(
  index: Pick<ParsedCsvIndex, 'dataRows'>,
  selectionStart: number,
): number {
  const { dataRows } = index
  if (dataRows.length === 0) {
    return 0
  }
  if (selectionStart <= dataRows[0].startOffset) {
    return 0
  }
  const lastIndex = dataRows.length - 1
  if (selectionStart >= dataRows[lastIndex].startOffset) {
    return lastIndex
  }

  let lo = 0
  let hi = lastIndex
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1
    if (dataRows[mid].startOffset <= selectionStart) {
      lo = mid
    } else {
      hi = mid - 1
    }
  }
  return lo
}

/**
 * Computes the 0-based active print row index from a textarea's selectionStart offset.
 * Maps selectionStart to the containing parsed CSV data record (skipping empty unquoted lines).
 */
export function getActivePrintRowFromSelection(text: string, selectionStart: number): number {
  return getActivePrintRowFromIndex(parseCsvWithIndex(text), selectionStart)
}

/**
 * Returns the 0-based physical startLine and physical lineCount of a parsed data row
 * from a precomputed CSV index in O(1) time.
 */
export function getCsvRowLineBoundsFromIndex(
  index: Pick<ParsedCsvIndex, 'dataRows'>,
  rowIndex: number,
): CsvRowLineBounds {
  const { dataRows } = index
  if (dataRows.length === 0) {
    return { startLine: 1, lineCount: 1 }
  }
  const clampedIndex = Math.max(0, Math.min(rowIndex, dataRows.length - 1))
  const row = dataRows[clampedIndex]
  return {
    startLine: row.startLine,
    lineCount: row.lineCount,
  }
}

/**
 * Returns the 0-based physical startLine and physical lineCount of a parsed data row
 * (excluding the header record and empty unquoted lines).
 */
export function getCsvRowLineBounds(text: string, rowIndex: number): CsvRowLineBounds {
  return getCsvRowLineBoundsFromIndex(parseCsvWithIndex(text), rowIndex)
}

/**
 * Returns true when a template has any declared variables, print rows, or non-empty CSV text.
 */
export function hasTemplateVariablesContent(template: {
  variables?: readonly unknown[] | null
  print_rows?: readonly unknown[] | null
  variable_text?: string | null
}): boolean {
  return (
    (template.variables?.length ?? 0) > 0 ||
    (template.print_rows?.length ?? 0) > 0 ||
    (template.variable_text?.trim().length ?? 0) > 0
  )
}
