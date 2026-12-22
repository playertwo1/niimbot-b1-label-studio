import QRCode from 'qrcode'
import type {
  QrAnalysisResult,
  QrContactFields,
  QrErrorCorrection,
  QrPayloadMode,
  QrUrlFields,
  QrValidationResult,
  QrWifiAuth,
  QrWifiFields,
  QrWizardState,
} from '../types/qr-wizard'

export interface ParsedQrPayload {
  mode: QrPayloadMode
  url: QrUrlFields
  wifi: QrWifiFields
  contact: QrContactFields
}

let qrCodeEngine: typeof QRCode | null = QRCode

export function setQrCodeEngine(engine: typeof QRCode) {
  qrCodeEngine = engine
}

export function escapeMecard(val: string): string {
  return val.replace(/([\\;,":])/g, '\\$1')
}

export function escapeWifi(val: string): string {
  return val.replace(/([\\;,":])/g, '\\$1')
}

function splitEscapedFields(body: string): string[] {
  const fields: string[] = []
  let current = ''
  let escaped = false
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    if (escaped) {
      current += '\\' + ch
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }
    if (ch === ';') {
      fields.push(current)
      current = ''
      continue
    }
    current += ch
  }
  if (escaped) {
    current += '\\'
  }
  if (current) {
    fields.push(current)
  }
  return fields
}

function unescapeDelimitedValue(val: string): string {
  let result = ''
  let escaped = false
  for (let i = 0; i < val.length; i += 1) {
    const ch = val[i]
    if (escaped) {
      result += ch
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }
    result += ch
  }
  if (escaped) {
    result += '\\'
  }
  return result
}

function unescapeVcardValue(val: string): string {
  let result = ''
  let escaped = false
  for (let i = 0; i < val.length; i += 1) {
    const ch = val[i]
    if (escaped) {
      result += ch === 'n' || ch === 'N' ? '\n' : ch
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }
    result += ch
  }
  if (escaped) {
    result += '\\'
  }
  return result
}

export function parseWifiPayload(payload: string): QrWifiFields | null {
  if (typeof payload !== 'string') return null
  const trimmed = payload.trim()
  if (!/^WIFI:/i.test(trimmed)) return null

  const body = trimmed.slice(5)
  const fields = splitEscapedFields(body)

  let ssid = ''
  let password = ''
  let rawAuth: string | undefined
  let hasAuthField = false
  let hidden = false
  let hasKnownField = false

  for (const field of fields) {
    if (!field) continue
    const colonIdx = field.indexOf(':')
    if (colonIdx <= 0) continue

    const key = field.slice(0, colonIdx).trim().toUpperCase()
    const value = unescapeDelimitedValue(field.slice(colonIdx + 1))

    if (key === 'S') {
      ssid = value
      hasKnownField = true
    } else if (key === 'T') {
      rawAuth = value.trim().toUpperCase()
      hasAuthField = true
      hasKnownField = true
    } else if (key === 'P') {
      password = value
      hasKnownField = true
    } else if (key === 'H') {
      hidden = value.trim().toLowerCase() === 'true'
      hasKnownField = true
    }
  }

  if (!hasKnownField) return null

  let authType: QrWifiAuth = 'WPA'
  if (rawAuth === 'WEP') {
    authType = 'WEP'
  } else if (rawAuth === 'NOPASS' || (hasAuthField && rawAuth === '')) {
    authType = 'nopass'
  } else if (!hasAuthField && !password) {
    authType = 'nopass'
  }

  return {
    ssid,
    password: authType === 'nopass' ? '' : password,
    authType,
    hidden,
  }
}

export function parseContactPayload(payload: string): QrContactFields | null {
  if (typeof payload !== 'string') return null
  const trimmed = payload.trim()

  if (/^MECARD:/i.test(trimmed)) {
    const body = trimmed.slice(7)
    const fields = splitEscapedFields(body)

    let name = ''
    let phone = ''
    let email = ''
    let org = ''
    let note = ''
    let hasKnownField = false

    for (const field of fields) {
      if (!field) continue
      const colonIdx = field.indexOf(':')
      if (colonIdx <= 0) continue

      const key = field.slice(0, colonIdx).trim().toUpperCase()
      const value = unescapeDelimitedValue(field.slice(colonIdx + 1))

      if (key === 'N') {
        name = value
        hasKnownField = true
      } else if (key === 'TEL') {
        if (!phone) phone = value
        hasKnownField = true
      } else if (key === 'EMAIL') {
        if (!email) email = value
        hasKnownField = true
      } else if (key === 'ORG') {
        org = value
        hasKnownField = true
      } else if (key === 'NOTE') {
        note = value
        hasKnownField = true
      }
    }

    if (!hasKnownField) return null

    return {
      name,
      phone,
      email,
      org,
      note,
      format: 'mecard',
    }
  }

  if (/(?:^|\r?\n)BEGIN:VCARD(?:\r?\n|$)/i.test(trimmed)) {
    const unfolded = trimmed.replace(/\r?\n[ \t]/g, '')
    const lines = unfolded.split(/\r?\n/)

    let inVcard = false
    let name = ''
    let phone = ''
    let email = ''
    let org = ''
    let note = ''
    let hasKnownField = false

    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line) continue
      if (/^BEGIN:VCARD$/i.test(line)) {
        inVcard = true
        continue
      }
      if (!inVcard) continue
      if (/^END:VCARD$/i.test(line)) break

      const colonIdx = line.indexOf(':')
      if (colonIdx <= 0) continue

      const propName = line.slice(0, colonIdx).split(';')[0].trim().toUpperCase()
      const rawValue = line.slice(colonIdx + 1)

      if (propName === 'FN') {
        name = unescapeVcardValue(rawValue).trim()
        hasKnownField = true
      } else if (propName === 'TEL') {
        if (!phone) phone = rawValue.trim()
        hasKnownField = true
      } else if (propName === 'EMAIL') {
        if (!email) email = rawValue.trim()
        hasKnownField = true
      } else if (propName === 'ORG') {
        org = unescapeVcardValue(rawValue).trim()
        hasKnownField = true
      } else if (propName === 'NOTE') {
        note = unescapeVcardValue(rawValue).trim()
        hasKnownField = true
      }
    }

    if (!hasKnownField) return null

    return {
      name,
      phone,
      email,
      org,
      note,
      format: 'vcard',
    }
  }

  return null
}

export function parseQrPayload(payload?: string | null): ParsedQrPayload {
  const defaultUrl: QrUrlFields = { url: 'https://' }
  const defaultWifi: QrWifiFields = {
    ssid: '',
    password: '',
    authType: 'WPA',
    hidden: false,
  }
  const defaultContact: QrContactFields = {
    name: '',
    phone: '',
    email: '',
    org: '',
    note: '',
    format: 'mecard',
  }

  if (typeof payload !== 'string' || !payload.trim()) {
    return {
      mode: 'url',
      url: defaultUrl,
      wifi: defaultWifi,
      contact: defaultContact,
    }
  }

  const parsedWifi = parseWifiPayload(payload)
  if (parsedWifi) {
    return {
      mode: 'wifi',
      url: defaultUrl,
      wifi: parsedWifi,
      contact: defaultContact,
    }
  }

  const parsedContact = parseContactPayload(payload)
  if (parsedContact) {
    return {
      mode: 'contact',
      url: defaultUrl,
      wifi: defaultWifi,
      contact: parsedContact,
    }
  }

  return {
    mode: 'url',
    url: { url: payload.trim() },
    wifi: defaultWifi,
    contact: defaultContact,
  }
}

export function buildUrlPayload(fields: QrUrlFields): string {
  return fields.url.trim()
}

export function buildWifiPayload(fields: QrWifiFields): string {
  const ssid = escapeWifi(fields.ssid.trim())
  const auth = fields.authType
  const pass = auth !== 'nopass' && fields.password ? escapeWifi(fields.password) : ''
  const hidden = fields.hidden ? 'true' : 'false'

  let payload = `WIFI:S:${ssid};T:${auth};`
  if (auth !== 'nopass') {
    payload += `P:${pass};`
  }
  if (fields.hidden) {
    payload += `H:${hidden};`
  }
  payload += ';'
  return payload
}

export function buildContactPayload(fields: QrContactFields): string {
  const format = fields.format ?? 'mecard'
  const name = fields.name.trim()
  const phone = (fields.phone ?? '').trim()
  const email = (fields.email ?? '').trim()
  const org = (fields.org ?? '').trim()
  const note = (fields.note ?? '').trim()

  if (format === 'vcard') {
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${name}`,
    ]
    if (org) lines.push(`ORG:${org.replace(/([;,])/g, '\\$1')}`)
    if (phone) lines.push(`TEL:${phone}`)
    if (email) lines.push(`EMAIL:${email}`)
    if (note) lines.push(`NOTE:${note.replace(/([;,])/g, '\\$1').replace(/\n/g, '\\n')}`)
    lines.push('END:VCARD')
    return lines.join('\n')
  }

  // MECARD format
  let payload = `MECARD:N:${escapeMecard(name)};`
  if (phone) payload += `TEL:${escapeMecard(phone)};`
  if (email) payload += `EMAIL:${escapeMecard(email)};`
  if (org) payload += `ORG:${escapeMecard(org)};`
  if (note) payload += `NOTE:${escapeMecard(note)};`
  payload += ';'
  return payload
}

export function buildQrPayload(state: QrWizardState): string {
  switch (state.mode) {
    case 'url':
      return buildUrlPayload(state.url)
    case 'wifi':
      return buildWifiPayload(state.wifi)
    case 'contact':
      return buildContactPayload(state.contact)
    default:
      return ''
  }
}

export function validateQrState(state: QrWizardState): QrValidationResult {
  const errors: string[] = []

  if (state.mode === 'url') {
    const url = state.url.url.trim()
    if (!url) {
      errors.push('O endereço URL é obrigatório.')
    } else if (!/^https?:\/\/.+/i.test(url)) {
      errors.push('O endereço URL deve iniciar com http:// ou https://.')
    }
  } else if (state.mode === 'wifi') {
    const ssid = state.wifi.ssid.trim()
    if (!ssid) {
      errors.push('O nome da rede Wi-Fi (SSID) é obrigatório.')
    } else if (ssid.length > 32) {
      errors.push('O nome da rede Wi-Fi (SSID) deve ter no máximo 32 caracteres.')
    }
    if (state.wifi.authType !== 'nopass') {
      const pass = state.wifi.password ?? ''
      if (!pass) {
        errors.push('A senha da rede Wi-Fi é obrigatória para redes protegidas.')
      } else if (state.wifi.authType === 'WPA' && pass.length < 8) {
        errors.push('A senha WPA/WPA2 deve conter pelo menos 8 caracteres.')
      }
    }
  } else if (state.mode === 'contact') {
    const name = state.contact.name.trim()
    if (!name) {
      errors.push('O nome do contato é obrigatório.')
    }
    if (state.contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.contact.email.trim())) {
      errors.push('O e-mail informado possui um formato inválido.')
    }
  }

  if (state.targetSizeDots < 48 || state.targetSizeDots > 400) {
    errors.push('O tamanho do QR no canvas deve estar entre 48 e 400 pontos.')
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

export function analyzeQrViability(
  payload: string,
  targetSizeDots: number,
  errorCorrection: QrErrorCorrection = 'M',
  maxCanvasHeight: number = 240,
): QrAnalysisResult {
  const warnings: string[] = []

  let moduleCount = 21
  try {
    const engine = qrCodeEngine ?? QRCode
    const qr = engine.create(payload || 'TEST', { errorCorrectionLevel: errorCorrection })
    moduleCount = qr.modules.size
  } catch {
    warnings.push('Não foi possível calcular os módulos do QR com o conteúdo informado.')
  }

  // DENSO WAVE spec: 4 modules quiet zone on each side = 8 modules total
  const totalModulesWithQuietZone = moduleCount + 8
  const minRecommendedDots = totalModulesWithQuietZone * 3
  const actualDotsPerModule = targetSizeDots / totalModulesWithQuietZone

  let isViable = true
  if (actualDotsPerModule < 2.5) {
    isViable = false
    warnings.push(
      `Densidade insuficiente (${actualDotsPerModule.toFixed(1)} dots/módulo). Mínimo recomendado é 3.0 dots/módulo (tamanho mínimo: ${minRecommendedDots} px).`,
    )
  }

  if (targetSizeDots > maxCanvasHeight) {
    isViable = false
    warnings.push(
      `O tamanho solicitado (${targetSizeDots} px) excede a altura útil da etiqueta (${maxCanvasHeight} px).`,
    )
  }

  return {
    payload,
    moduleCount,
    totalModulesWithQuietZone,
    minRecommendedDots,
    actualDotsPerModule: Math.round(actualDotsPerModule * 10) / 10,
    isViable,
    warnings,
  }
}
