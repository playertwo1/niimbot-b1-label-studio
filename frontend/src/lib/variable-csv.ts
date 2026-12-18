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

export function serialize(variables: Variable[], printRows: Record<string, string>[]): string {
  return serializeRowsToCsv(
    variables.map((v) => v.name),
    printRows,
  )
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
        let field = ''
        while (i < text.length) {
          const ch = text[i]
          if (ch === '"') {
            if (text[i + 1] === '"') {
              field += '"'
              i += 2
            } else {
              i += 1 // skip closing quote
              break
            }
          } else if (ch === '\r') {
            if (text[i + 1] === '\n') {
              field += '\r\n'
              i += 2
            } else {
              field += '\r'
              i += 1
            }
            line += 1
          } else if (ch === '\n') {
            field += '\n'
            i += 1
            line += 1
          } else {
            field += ch
            i += 1
          }
        }
        // Tolerantly consume any stray characters after closing quote until delimiter or line break
        while (i < text.length && text[i] !== ',' && text[i] !== '\r' && text[i] !== '\n') {
          field += text[i]
          i += 1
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

export function parseCSV(text: string): {
  variables: Variable[]
  values: Record<string, string>
  printRows: Record<string, string>[]
} {
  const records = scanCsvRecords(text)
  const [headerRecord, ...rowRecords] = records
  const varNames = (headerRecord?.fields ?? []).map((s) => s.trim()).filter(Boolean)
  const variables: Variable[] = varNames.map((name) => ({ name, type: 'text' as const, default: '' }))
  const printRows = rowRecords
    .filter((record) => !record.isEmpty)
    .map((record) => Object.fromEntries(varNames.map((n, i) => [n, record.fields[i] ?? ''])))
  const firstRow = printRows[0] ?? {}
  const values = Object.fromEntries(varNames.map((n) => [n, firstRow[n] ?? '']))
  return { variables, values, printRows }
}

/**
 * Computes the 0-based active print row index from a textarea's selectionStart offset.
 * Maps selectionStart to the containing parsed CSV data record (skipping empty unquoted lines).
 */
export function getActivePrintRowFromSelection(text: string, selectionStart: number): number {
  const records = scanCsvRecords(text)
  const dataRecords = records.slice(1).filter((record) => !record.isEmpty)
  if (dataRecords.length === 0) {
    return 0
  }

  const clamped = Math.max(0, Math.min(selectionStart, text.length))
  let activeIndex = 0
  for (let i = 0; i < dataRecords.length; i++) {
    if (clamped >= dataRecords[i].startOffset) {
      activeIndex = i
    } else {
      break
    }
  }
  return activeIndex
}

/**
 * Returns the 0-based physical startLine and physical lineCount of a parsed data row
 * (excluding the header record and empty unquoted lines).
 */
export function getCsvRowLineBounds(text: string, rowIndex: number): CsvRowLineBounds {
  const records = scanCsvRecords(text)
  const dataRecords = records.slice(1).filter((record) => !record.isEmpty)
  if (dataRecords.length === 0) {
    return { startLine: 1, lineCount: 1 }
  }
  const clampedIndex = Math.max(0, Math.min(rowIndex, dataRecords.length - 1))
  const record = dataRecords[clampedIndex]
  return {
    startLine: record.startLine,
    lineCount: record.lineCount,
  }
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
