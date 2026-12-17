import type { Variable } from '../types/project'

// CSV format (RFC 4180):
//   line 0 = variable names
//   lines 1+ = data rows (all are print rows; line 1 drives canvas preview by default)

export function quoteField(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return '"' + val.replace(/"/g, '""') + '"'
  }
  return val
}

export function serialize(variables: Variable[], printRows: Record<string, string>[]): string {
  const header = variables.map((v) => quoteField(v.name)).join(',')
  const rows = printRows.map((row) => variables.map((v) => quoteField(row[v.name] ?? '')).join(','))
  return [header, ...rows].join('\n')
}

export function parseFields(line: string): string[] {
  const fields: string[] = []
  let i = 0
  while (i <= line.length) {
    if (line[i] === '"') {
      // Quoted field
      i++ // skip opening quote
      let field = ''
      while (i < line.length) {
        if (line[i] === '"') {
          if (line[i + 1] === '"') {
            field += '"'
            i += 2
          } else {
            i++ // skip closing quote
            break
          }
        } else {
          field += line[i]
          i++
        }
      }
      fields.push(field)
      if (line[i] === ',') i++ // skip delimiter
    } else {
      // Unquoted field - read until next comma or end
      const end = line.indexOf(',', i)
      if (end === -1) {
        fields.push(line.slice(i))
        break
      } else {
        fields.push(line.slice(i, end))
        i = end + 1
      }
    }
  }
  return fields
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
  const lines = text.split('\n')
  const [headerLine = '', ...rowLines] = lines
  const varNames = parseFields(headerLine).map((s) => s.trim()).filter(Boolean)
  const variables: Variable[] = varNames.map((name) => ({ name, type: 'text' as const, default: '' }))
  const printRows = rowLines
    .filter((line) => line.length > 0)
    .map((line) => {
      const parts = parseFields(line)
      return Object.fromEntries(varNames.map((n, i) => [n, parts[i] ?? '']))
    })
  const firstRow = printRows[0] ?? {}
  const values = Object.fromEntries(varNames.map((n) => [n, firstRow[n] ?? '']))
  return { variables, values, printRows }
}

/**
 * Computes the 0-based active print row index from a textarea's selectionStart offset.
 * Line 0 is the CSV header; lines 1+ correspond to printRows[0], printRows[1], etc.
 */
export function getActivePrintRowFromSelection(text: string, selectionStart: number): number {
  const clamped = Math.max(0, Math.min(selectionStart, text.length))
  let lineIndex = 0
  for (let i = 0; i < clamped; i++) {
    if (text.charCodeAt(i) === 10) {
      lineIndex++
    }
  }
  return Math.max(0, lineIndex - 1)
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
