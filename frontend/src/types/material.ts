/**
 * Definições de Tipos e Validações para Configurações por Material
 * Requisito E15 - G10.1
 */

export const DEFAULT_AVAILABLE_PROFILES = ['simple-50x30', 'double-30x15', 'cable-40x30']

const CUSTOM_PROFILES_STORAGE_KEY = 'niimbot-custom-label-profiles'
const INLINE_CUSTOM_PROFILE_REGEX = /^custom-(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)-(top|left)$/

function isValidInlineCustomProfileId(profileId: string): boolean {
  const match = INLINE_CUSTOM_PROFILE_REGEX.exec(profileId)
  if (!match) return false
  const w = Number(match[1])
  const h = Number(match[2])
  return Number.isFinite(w) && Number.isFinite(h) && w >= 10 && w <= 200 && h >= 10 && h <= 200
}

function getDefaultAvailableProfileIds(): string[] {
  const ids = [...DEFAULT_AVAILABLE_PROFILES]
  if (typeof localStorage === 'undefined') return ids
  try {
    const raw = localStorage.getItem(CUSTOM_PROFILES_STORAGE_KEY)
    if (!raw) return ids
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return ids
    for (const item of parsed) {
      if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
        const id = (item as { id: string }).id.trim()
        if (id && !ids.includes(id)) ids.push(id)
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return ids
}

export type MaterialTestStatus = 'untested' | 'tested_ok' | 'tested_failed'

export interface MaterialConfig {
  id: string
  name: string
  profile_id: string
  density: number
  offset_x_dots: number
  offset_y_dots: number
  notes?: string
  origin: 'local_created' | 'imported_package' | 'default'
  test_status: MaterialTestStatus
  created_at: string
  updated_at: string
}

export const MAX_MATERIAL_NAME_LENGTH = 80
export const MAX_MATERIAL_NOTES_LENGTH = 500

/**
 * Limites físicos da cabeça térmica da NIIMBOT B1:
 * Largura útil transversal máxima de 384 pontos (~48 mm a 8 pontos/mm).
 * Offsets transversais não podem extravasar os 384 pontos úteis.
 */
export const B1_MAX_PRINT_WIDTH_DOTS = 384
export const MAX_OFFSET_X_DOTS = 32 // +/- 4 mm
export const MIN_OFFSET_X_DOTS = -32
export const MAX_OFFSET_Y_DOTS = 64 // +/- 8 mm
export const MIN_OFFSET_Y_DOTS = -64

export interface MaterialValidationResult {
  valid: boolean
  errors: string[]
}

export function validateMaterialConfig(
  input: Partial<MaterialConfig>,
  availableProfileIds?: string[]
): MaterialValidationResult {
  const errors: string[] = []
  const allowedProfileIds = availableProfileIds ?? getDefaultAvailableProfileIds()
  const allowInlineCustom = availableProfileIds === undefined

  // Nome
  const name = input.name?.trim() ?? ''
  if (!name) {
    errors.push('O nome do material é obrigatório.')
  } else if (name.length > MAX_MATERIAL_NAME_LENGTH) {
    errors.push(`O nome do material não pode exceder ${MAX_MATERIAL_NAME_LENGTH} caracteres.`)
  }

  // Perfil
  const profileId = input.profile_id?.trim() ?? ''
  if (!profileId) {
    errors.push('O perfil de etiqueta associado é obrigatório.')
  } else if (!allowedProfileIds.includes(profileId) && !(allowInlineCustom && isValidInlineCustomProfileId(profileId))) {
    errors.push(`Perfil de etiqueta desconhecido: "${profileId}".`)
  }

  // Densidade (1 a 5)
  const density = input.density
  if (typeof density !== 'number' || !Number.isInteger(density) || density < 1 || density > 5) {
    errors.push('A densidade de impressão deve ser um número inteiro entre 1 e 5.')
  }

  // Offset X (transversal)
  const offsetX = input.offset_x_dots
  if (typeof offsetX !== 'number' || !Number.isFinite(offsetX)) {
    errors.push('O deslocamento horizontal (X) deve ser um número válido.')
  } else if (offsetX < MIN_OFFSET_X_DOTS || offsetX > MAX_OFFSET_X_DOTS) {
    errors.push(`O deslocamento X deve estar entre ${MIN_OFFSET_X_DOTS} e ${MAX_OFFSET_X_DOTS} pontos.`)
  }

  // Offset Y (longitudinal)
  const offsetY = input.offset_y_dots
  if (typeof offsetY !== 'number' || !Number.isFinite(offsetY)) {
    errors.push('O deslocamento vertical (Y) deve ser um número válido.')
  } else if (offsetY < MIN_OFFSET_Y_DOTS || offsetY > MAX_OFFSET_Y_DOTS) {
    errors.push(`O deslocamento Y deve estar entre ${MIN_OFFSET_Y_DOTS} e ${MAX_OFFSET_Y_DOTS} pontos.`)
  }

  // Notas
  if (input.notes && input.notes.length > MAX_MATERIAL_NOTES_LENGTH) {
    errors.push(`As observações não podem exceder ${MAX_MATERIAL_NOTES_LENGTH} caracteres.`)
  }

  // Status de teste
  const testStatus = input.test_status
  if (!testStatus || !['untested', 'tested_ok', 'tested_failed'].includes(testStatus)) {
    errors.push('O status de teste informado deve ser "untested", "tested_ok" ou "tested_failed".')
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

/**
 * Cria uma cópia independente de configuração para duplicação ou aplicação
 */
export function cloneMaterialConfig(source: MaterialConfig, newName?: string): MaterialConfig {
  const now = new Date().toISOString()
  return {
    ...source,
    id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: (newName ?? `Cópia de ${source.name}`).slice(0, MAX_MATERIAL_NAME_LENGTH),
    origin: 'local_created',
    // Troca de material não herda automaticamente o aceite físico de outro (E15)
    test_status: 'untested',
    created_at: now,
    updated_at: now,
  }
}

/**
 * Materiais padrão pré-configurados
 */
export const DEFAULT_MATERIAL_CONFIGS: MaterialConfig[] = [
  {
    id: 'mat-default-thermal-50x30',
    name: 'Papel Térmico Padrão 50×30',
    profile_id: 'simple-50x30',
    density: 3,
    offset_x_dots: 0,
    offset_y_dots: 0,
    notes: 'Configuração padrão medida na calibração física G1.3 da B1.',
    origin: 'default',
    test_status: 'tested_ok',
    created_at: '2026-10-24T00:00:00.000Z',
    updated_at: '2026-10-24T00:00:00.000Z',
  },
  {
    id: 'mat-default-cable-40x30',
    name: 'Etiqueta Tipo Cabo 40×30',
    profile_id: 'cable-40x30',
    density: 3,
    offset_x_dots: 0,
    offset_y_dots: 0,
    notes: 'Material para identificação de cabos e fios de rede.',
    origin: 'default',
    test_status: 'untested',
    created_at: '2026-10-26T00:00:00.000Z',
    updated_at: '2026-10-26T00:00:00.000Z',
  },
]
