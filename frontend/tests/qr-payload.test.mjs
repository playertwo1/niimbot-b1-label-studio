import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import QRCode from 'qrcode'

const source = await readFile(new URL('../src/lib/qr-payload.ts', import.meta.url), 'utf8')
const stripped = source.replace(/import QRCode from 'qrcode'/, 'let QRCode = null')
const compiled = transpileModule(stripped, {
  compilerOptions: { module: ModuleKind.ES2022, target: ScriptTarget.ES2022 },
}).outputText

const {
  analyzeQrViability,
  buildContactPayload,
  buildQrPayload,
  buildUrlPayload,
  buildWifiPayload,
  escapeMecard,
  escapeWifi,
  setQrCodeEngine,
  validateQrState,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

setQrCodeEngine(QRCode)

test('formata e valida payload de URL para esquemas http e https', () => {
  const url = 'https://exemplo.com.br/produto/123?origem=etiqueta'
  const payload = buildUrlPayload({ url })
  assert.equal(payload, url)

  const validState = {
    mode: 'url',
    url: { url },
    wifi: { ssid: '', authType: 'WPA' },
    contact: { name: '' },
    errorCorrection: 'M',
    targetSizeDots: 120,
  }
  const v = validateQrState(validState)
  assert.equal(v.valid, true)

  // URL sem protocolo http/https é rejeitada
  const badState = { ...validState, url: { url: 'ftp://ftp.exemplo.com' } }
  const vBad = validateQrState(badState)
  assert.equal(vBad.valid, false)
  assert.ok(vBad.errors.some(e => e.includes('http://')))
})

test('formata payload Wi-Fi com escape de caracteres especiais e senha protegida', () => {
  const wifiFields = {
    ssid: 'Minha;Rede\\Casa:5G',
    password: 'senha"secreta,123',
    authType: 'WPA',
    hidden: true,
  }

  const payload = buildWifiPayload(wifiFields)
  assert.equal(payload, 'WIFI:S:Minha\\;Rede\\\\Casa\\:5G;T:WPA;P:senha\\"secreta\\,123;H:true;;')

  // Rede aberta nopass não inclui campo de senha P:
  const openPayload = buildWifiPayload({ ssid: 'Visitantes', authType: 'nopass' })
  assert.equal(openPayload, 'WIFI:S:Visitantes;T:nopass;;')
})

test('validação Wi-Fi bloqueia senha WPA com menos de 8 caracteres', () => {
  const shortPassState = {
    mode: 'wifi',
    url: { url: '' },
    wifi: { ssid: 'Office', password: '12345', authType: 'WPA' },
    contact: { name: '' },
    errorCorrection: 'M',
    targetSizeDots: 120,
  }
  const v = validateQrState(shortPassState)
  assert.equal(v.valid, false)
  assert.ok(v.errors.some(e => e.includes('8 caracteres')))
})

test('formata contato em formato MECARD compacto com delimitadores escapados', () => {
  const contact = {
    name: 'Silva, João',
    phone: '+55 11 99999-8888',
    email: 'joao@empresa.com.br',
    org: 'ACME; Ltda',
    note: 'Suporte Técnico',
    format: 'mecard',
  }

  const payload = buildContactPayload(contact)
  assert.equal(
    payload,
    'MECARD:N:Silva\\, João;TEL:+55 11 99999-8888;EMAIL:joao@empresa.com.br;ORG:ACME\\; Ltda;NOTE:Suporte Técnico;;',
  )
})

test('formata contato em formato vCard 3.0', () => {
  const contact = {
    name: 'Maria Santos',
    phone: '11988887777',
    email: 'maria@empresa.com',
    org: 'Empresa',
    format: 'vcard',
  }

  const payload = buildContactPayload(contact)
  assert.ok(payload.startsWith('BEGIN:VCARD\nVERSION:3.0'))
  assert.ok(payload.includes('FN:Maria Santos'))
  assert.ok(payload.includes('TEL:11988887777'))
  assert.ok(payload.endsWith('END:VCARD'))
})

test('análise de viabilidade conforme §3.4: calcula módulos, quiet zone e dots/módulo', () => {
  const payload = 'https://exemplo.com.br'
  const analysis = analyzeQrViability(payload, 120, 'M', 240)

  assert.equal(analysis.isViable, true)
  assert.equal(analysis.warnings.length, 0)
  assert.ok(analysis.moduleCount >= 21)
  assert.equal(analysis.totalModulesWithQuietZone, analysis.moduleCount + 8)
  assert.ok(analysis.actualDotsPerModule >= 2.5)
})

test('análise detecta QR inviável quando a densidade fica abaixo de 2.5 dots/módulo', () => {
  // Payload longo (gera versão com muitos módulos) em tamanho de canvas minúsculo (48px)
  const longPayload = 'https://exemplo.com.br/caminho/muito/longo/com/muitos/parametros/de/rastreamento/1234567890/abcdefghijklmnopqrstuvwxyz'
  const analysis = analyzeQrViability(longPayload, 60, 'M', 240)

  assert.equal(analysis.isViable, false)
  assert.ok(analysis.warnings.some(w => w.includes('Densidade insuficiente')))
})
