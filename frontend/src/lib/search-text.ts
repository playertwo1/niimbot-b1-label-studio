/** Minúsculas, sem acentos e sem espaços nas pontas, para buscas em português. */
export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
}
