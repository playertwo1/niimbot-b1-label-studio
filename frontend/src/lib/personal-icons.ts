export const MAX_PERSONAL_ICON_FILE_BYTES = 10 * 1024 * 1024
export const MAX_PERSONAL_ICON_SVG_BYTES = 2 * 1024 * 1024

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

export function normalizePersonalIconName(value: string): string {
  if (typeof value !== 'string') throw new TypeError('O nome do ícone precisa ser um texto.')
  const name = value.trim()
  if (!name) throw new Error('Informe um nome para o ícone.')
  if (name.length > 80) throw new Error('O nome do ícone deve ter no máximo 80 caracteres.')
  return name
}

export function normalizePersonalIconCategories(value: string | string[]): string[] {
  if (typeof value !== 'string' && !Array.isArray(value)) {
    throw new TypeError('As categorias precisam ser texto ou uma lista de textos.')
  }
  const values = typeof value === 'string' ? value.split(',') : value
  const categories: string[] = []
  const seen = new Set<string>()

  for (const item of values) {
    if (typeof item !== 'string') throw new TypeError('Cada categoria precisa ser um texto.')
    const category = item.trim()
    if (!category) continue
    if (category.length > 40) throw new Error('Cada categoria deve ter no máximo 40 caracteres.')
    const key = category.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    categories.push(category)
    if (categories.length > 10) throw new Error('Informe no máximo 10 categorias por ícone.')
  }

  return categories.length ? categories : ['Outros']
}

export function validatePersonalIconPng(size: number, signature: Uint8Array): void {
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_PERSONAL_ICON_FILE_BYTES) {
    throw new Error('O arquivo PNG deve ter entre 1 byte e 10 MB.')
  }
  if (signature.length < PNG_SIGNATURE.length ||
    !PNG_SIGNATURE.every((byte, index) => signature[index] === byte)) {
    throw new Error('O arquivo selecionado não tem uma assinatura PNG válida.')
  }
}

export function validatePersonalIconSvg(size: number, text: string): void {
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_PERSONAL_ICON_SVG_BYTES) {
    throw new Error('O arquivo SVG deve ter entre 1 byte e 2 MB.')
  }
  if (!text.toLowerCase().includes('<svg')) {
    throw new Error('O arquivo selecionado não contém uma tag <svg> válida.')
  }
}

export function assertUniquePersonalIconName(
  name: string,
  existing: Array<{ id: string; name: string }>,
  excludeId?: string,
): void {
  const normalizedName = normalizePersonalIconName(name).toLowerCase()
  if (existing.some((icon) => icon.id !== excludeId &&
    typeof icon.name === 'string' && icon.name.trim().toLowerCase() === normalizedName)) {
    throw new Error('Já existe um ícone pessoal com esse nome.')
  }
}
