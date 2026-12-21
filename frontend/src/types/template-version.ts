import type { Variable, Template } from './project'

export interface TemplateVersion {
  id: string
  template_id: string
  version_number: number
  name: string
  label_profile: string
  mode: 'canvas' | 'html'
  display_orientation: 'landscape' | 'portrait'
  density: number
  corner_style: 'rect' | 'rounded'
  material_config_id?: string | null
  canvas_json?: string | null
  html_content?: string | null
  variables?: Variable[]
  variable_text?: string | null
  print_rows?: Array<Record<string, string>>
  created_at: string
  reason?: 'save' | 'restore' | 'manual'
}

export function isSameVersionContent(
  a: Partial<Template>,
  b: Partial<TemplateVersion | Template>,
): boolean {
  if ((a.name ?? '').trim() !== (b.name ?? '').trim()) return false
  if (a.label_profile !== b.label_profile) return false
  if (a.mode !== b.mode) return false
  if (a.display_orientation !== b.display_orientation) return false
  if (a.density !== b.density) return false
  if (a.corner_style !== b.corner_style) return false
  if ((a.material_config_id ?? null) !== (b.material_config_id ?? null)) return false
  if ((a.canvas_json ?? '[]') !== (b.canvas_json ?? '[]')) return false

  const htmlA = a.html ?? (a as unknown as { html_content?: string | null }).html_content ?? ''
  const htmlB = (b as TemplateVersion).html_content ?? (b as Template).html ?? ''
  if (htmlA !== htmlB) return false

  const varsA = JSON.stringify(a.variables ?? [])
  const varsB = JSON.stringify(b.variables ?? [])
  if (varsA !== varsB) return false

  if ((a.variable_text ?? null) !== (b.variable_text ?? null)) return false

  const rowsA = JSON.stringify(a.print_rows ?? [])
  const rowsB = JSON.stringify(b.print_rows ?? [])
  if (rowsA !== rowsB) return false

  return true
}

export function createVersionSnapshot(
  template: Template,
  versionNumber: number,
  reason: 'save' | 'restore' | 'manual' = 'save',
  id: string = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 12) : Math.random().toString(36).slice(2, 14),
): TemplateVersion {
  return {
    id,
    template_id: template.id,
    version_number: versionNumber,
    name: template.name.trim(),
    label_profile: template.label_profile,
    mode: template.mode,
    display_orientation: template.display_orientation,
    density: template.density,
    corner_style: template.corner_style,
    material_config_id: template.material_config_id ?? null,
    canvas_json: template.canvas_json,
    html_content: template.html,
    variables: template.variables ? JSON.parse(JSON.stringify(template.variables)) : [],
    variable_text: template.variable_text,
    print_rows: template.print_rows ? JSON.parse(JSON.stringify(template.print_rows)) : [],
    created_at: new Date().toISOString(),
    reason,
  }
}

export function reconstructTemplateFromVersion(
  version: TemplateVersion,
  existingTemplate?: Template | null,
): Template {
  const now = new Date().toISOString()
  return {
    id: version.template_id,
    name: version.name,
    label_profile: version.label_profile,
    mode: version.mode,
    display_orientation: version.display_orientation,
    density: version.density,
    corner_style: version.corner_style,
    material_config_id: version.material_config_id ?? null,
    canvas_json: version.canvas_json ?? '[]',
    html: version.html_content ?? null,
    variables: version.variables ? JSON.parse(JSON.stringify(version.variables)) : [],
    variable_text: version.variable_text ?? null,
    print_rows: version.print_rows ? JSON.parse(JSON.stringify(version.print_rows)) : [],
    category: existingTemplate?.category ?? 'Outros',
    favorite: existingTemplate?.favorite ?? false,
    created_at: existingTemplate?.created_at ?? now,
    updated_at: now,
  }
}

export function calculateVersionsStorageBytes(versions: TemplateVersion[]): number {
  const json = JSON.stringify(versions)
  return typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(json).length
    : Buffer.byteLength(json, 'utf8')
}

export function countCanvasJsonObjects(canvasJson?: string | null): number {
  if (!canvasJson || typeof canvasJson !== 'string') return 0
  try {
    const parsed: unknown = JSON.parse(canvasJson)
    if (Array.isArray(parsed)) {
      return parsed.length
    }
    if (typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { nodes?: unknown }).nodes)) {
      return (parsed as { nodes: unknown[] }).nodes.length
    }
    return 0
  } catch {
    return 0
  }
}
