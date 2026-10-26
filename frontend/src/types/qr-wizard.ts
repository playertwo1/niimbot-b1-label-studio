export type QrPayloadMode = 'url' | 'wifi' | 'contact'
export type QrWifiAuth = 'WPA' | 'WEP' | 'nopass'
export type QrContactFormat = 'mecard' | 'vcard'
export type QrErrorCorrection = 'L' | 'M' | 'Q' | 'H'

export interface QrUrlFields {
  url: string
}

export interface QrWifiFields {
  ssid: string
  password?: string
  authType: QrWifiAuth
  hidden?: boolean
}

export interface QrContactFields {
  name: string
  phone?: string
  email?: string
  org?: string
  note?: string
  format?: QrContactFormat
}

export interface QrWizardState {
  mode: QrPayloadMode
  url: QrUrlFields
  wifi: QrWifiFields
  contact: QrContactFields
  errorCorrection: QrErrorCorrection
  targetSizeDots: number
}

export interface QrValidationResult {
  valid: boolean
  errors: string[]
}

export interface QrAnalysisResult {
  payload: string
  moduleCount: number
  totalModulesWithQuietZone: number
  minRecommendedDots: number
  actualDotsPerModule: number
  isViable: boolean
  warnings: string[]
}
