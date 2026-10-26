import QRCode from 'qrcode'
import type {
  QrAnalysisResult,
  QrContactFields,
  QrErrorCorrection,
  QrUrlFields,
  QrValidationResult,
  QrWifiFields,
  QrWizardState,
} from '../types/qr-wizard'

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
