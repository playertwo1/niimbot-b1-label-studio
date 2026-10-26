import type {
  SequenceApplyMode,
  SequenceOptions,
  SequencePreview,
  SequenceValidationResult,
} from '../types/sequence'

export const MAX_SEQUENCE_COUNT = 1000

export function validateSequenceOptions(opts: Partial<SequenceOptions>): SequenceValidationResult {
  const errors: string[] = []

  const varName = (opts.targetVariable ?? '').trim()
  if (!varName) {
    errors.push('O nome da variável de destino é obrigatório.')
  } else if (!/^[a-zA-Z0-9_\-\u00C0-\u00FF]+$/.test(varName)) {
    errors.push('O nome da variável contém caracteres inválidos. Use apenas letras, números, hífens ou underscores.')
  }

  const start = opts.start
  if (start === undefined || start === null || typeof start !== 'number' || !Number.isInteger(start)) {
    errors.push('O valor inicial deve ser um número inteiro.')
  } else if (start < 0) {
    errors.push('O valor inicial não pode ser negativo.')
  } else if (start > Number.MAX_SAFE_INTEGER) {
    errors.push('O valor inicial excede o limite seguro de inteiros.')
  }

  const step = opts.step
  if (step === undefined || step === null || typeof step !== 'number' || !Number.isInteger(step)) {
    errors.push('O incremento deve ser um número inteiro.')
  } else if (step <= 0) {
    errors.push('O incremento deve ser um número positivo maior que zero.')
  } else if (step > Number.MAX_SAFE_INTEGER) {
    errors.push('O incremento excede o limite seguro de inteiros.')
  }

  const count = opts.count
  if (count === undefined || count === null || typeof count !== 'number' || !Number.isInteger(count)) {
    errors.push('A quantidade deve ser um número inteiro.')
  } else if (count <= 0) {
    errors.push('A quantidade deve ser maior que zero.')
  } else if (count > MAX_SEQUENCE_COUNT) {
    errors.push(`A quantidade máxima permitida por geração é de ${MAX_SEQUENCE_COUNT} etiquetas.`)
  }

  const minDigits = opts.minDigits ?? 0
  if (typeof minDigits !== 'number' || !Number.isInteger(minDigits)) {
    errors.push('O mínimo de dígitos deve ser um número inteiro.')
  } else if (minDigits < 0 || minDigits > 10) {
    errors.push('O mínimo de dígitos deve estar entre 0 e 10.')
  }

  if (
    typeof start === 'number' &&
    typeof step === 'number' &&
    typeof count === 'number' &&
    Number.isInteger(start) &&
    Number.isInteger(step) &&
    Number.isInteger(count) &&
    start >= 0 &&
    step > 0 &&
    count > 0
  ) {
    const end = start + (count - 1) * step
    if (end > Number.MAX_SAFE_INTEGER || !Number.isSafeInteger(end)) {
      errors.push('A sequência resultará em overflow numérico além dos limites seguros.')
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

export function formatSequenceValue(
  num: number,
  minDigits: number,
  prefix: string = '',
  suffix: string = '',
): string {
  const numStr = String(num).padStart(Math.max(0, minDigits), '0')
  return `${prefix}${numStr}${suffix}`
}

export function previewSequence(opts: SequenceOptions): SequencePreview {
  const prefix = opts.prefix ?? ''
  const suffix = opts.suffix ?? ''
  const minDigits = opts.minDigits ?? 0
  const start = opts.start
  const step = opts.step
  const count = opts.count

  const firstVal = formatSequenceValue(start, minDigits, prefix, suffix)
  const lastNum = start + (count - 1) * step
  const lastVal = formatSequenceValue(lastNum, minDigits, prefix, suffix)

  return {
    first: firstVal,
    last: lastVal,
    count,
  }
}

export function generateSequenceValues(opts: SequenceOptions): string[] {
  const prefix = opts.prefix ?? ''
  const suffix = opts.suffix ?? ''
  const minDigits = opts.minDigits ?? 0
  const start = opts.start
  const step = opts.step
  const count = opts.count

  const values: string[] = new Array(count)
  let current = start
  for (let i = 0; i < count; i++) {
    values[i] = formatSequenceValue(current, minDigits, prefix, suffix)
    current += step
  }
  return values
}

export function applySequenceToRows(
  existingRows: Array<Record<string, string>>,
  sequenceValues: string[],
  targetVariable: string,
  mode: SequenceApplyMode,
  defaultOtherValues: Record<string, string> = {},
): Array<Record<string, string>> {
  if (mode === 'replace') {
    return sequenceValues.map((val) => ({
      ...defaultOtherValues,
      [targetVariable]: val,
    }))
  }

  // mode === 'append'
  const newRows = sequenceValues.map((val) => ({
    ...defaultOtherValues,
    [targetVariable]: val,
  }))
  return [...existingRows, ...newRows]
}

function escapeCsvField(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n') || val.includes('\r')) {
    return `"${val.replace(/"/g, '""')}"`
  }
  return val
}

export function serializeRowsToCsv(
  variableNames: string[],
  rows: Array<Record<string, string>>,
): string {
  const header = variableNames.map(escapeCsvField).join(',')
  if (rows.length === 0) {
    return header
  }
  const lines = rows.map((row) =>
    variableNames.map((name) => escapeCsvField(row[name] ?? '')).join(','),
  )
  return `${header}\n${lines.join('\n')}`
}
