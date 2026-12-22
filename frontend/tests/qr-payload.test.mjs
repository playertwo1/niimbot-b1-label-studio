import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import QRCode from 'qrcode'
import { ptBR } from '../src/i18n/pt-BR.ts'
import {
  analyzeQrViability,
  buildContactPayload,
  buildQrPayload,
  buildUrlPayload,
  buildWifiPayload,
  escapeMecard,
  escapeWifi,
  parseContactPayload,
  parseQrPayload,
  parseWifiPayload,
  setQrCodeEngine,
  validateQrState,
} from '../src/lib/qr-payload.ts'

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

test('parseWifiPayload e parseQrPayload fazem round-trip completo de Wi-Fi com caracteres escapados', () => {
  const original = {
    ssid: 'Minha;Rede\\Casa:5G\\',
    password: 'senha"secreta,123:45;\\',
    authType: 'WPA',
    hidden: true,
  }
  const payload = buildWifiPayload(original)
  const parsedWifi = parseWifiPayload(payload)
  assert.deepEqual(parsedWifi, original)

  const parsedQr = parseQrPayload(payload)
  assert.equal(parsedQr.mode, 'wifi')
  assert.deepEqual(parsedQr.wifi, original)
  assert.equal(buildQrPayload({
    mode: parsedQr.mode,
    url: parsedQr.url,
    wifi: parsedQr.wifi,
    contact: parsedQr.contact,
    errorCorrection: 'L',
    targetSizeDots: 120,
  }), payload)

  // Rede aberta nopass e ordem alternativa de campos (T antes de S)
  const openPayload = buildWifiPayload({ ssid: 'Visitantes', authType: 'nopass' })
  assert.deepEqual(parseWifiPayload(openPayload), {
    ssid: 'Visitantes',
    password: '',
    authType: 'nopass',
    hidden: false,
  })

  assert.deepEqual(parseWifiPayload('WIFI:T:WEP;S:Lab\\;01;P:abc\\:123;H:false;;'), {
    ssid: 'Lab;01',
    password: 'abc:123',
    authType: 'WEP',
    hidden: false,
  })
})

test('parseContactPayload e parseQrPayload fazem round-trip completo de MECARD e vCard 3.0', () => {
  const mecardContact = {
    name: 'Silva, João',
    phone: '+55 11 99999-8888',
    email: 'joao@empresa.com.br',
    org: 'ACME; "Ltda": BR\\1',
    note: 'Suporte, Técnico; Nível 2',
    format: 'mecard',
  }
  const mecardPayload = buildContactPayload(mecardContact)
  assert.deepEqual(parseContactPayload(mecardPayload), mecardContact)

  const parsedMecardQr = parseQrPayload(mecardPayload)
  assert.equal(parsedMecardQr.mode, 'contact')
  assert.deepEqual(parsedMecardQr.contact, mecardContact)

  const vcardContact = {
    name: 'Maria Santos',
    phone: '+55 11 98888-7777',
    email: 'maria@empresa.com',
    org: 'Empresa; Ltda, SA',
    note: 'Cargo: Gerente; Setor, TI\nRamal 42',
    format: 'vcard',
  }
  const vcardPayload = buildContactPayload(vcardContact)
  assert.deepEqual(parseContactPayload(vcardPayload), vcardContact)

  const parsedVcardQr = parseQrPayload(vcardPayload)
  assert.equal(parsedVcardQr.mode, 'contact')
  assert.deepEqual(parsedVcardQr.contact, vcardContact)

  // vCard com CRLF e parâmetros de tipo (TEL;TYPE=CELL)
  const externalVcard = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:Carlos Lima',
    'ORG:Oficina\\; Central',
    'TEL;TYPE=CELL:+55 21 97777-6666',
    'EMAIL;TYPE=WORK:carlos@oficina.br',
    'NOTE:Plantão\\, 24h',
    'END:VCARD',
  ].join('\r\n')
  assert.deepEqual(parseContactPayload(externalVcard), {
    name: 'Carlos Lima',
    phone: '+55 21 97777-6666',
    email: 'carlos@oficina.br',
    org: 'Oficina; Central',
    note: 'Plantão, 24h',
    format: 'vcard',
  })
})

test('parseQrPayload trata URL, vazio e entradas malformadas com fallback seguro sem lançar exceção', () => {
  const urlParsed = parseQrPayload('https://exemplo.com.br/etiqueta')
  assert.equal(urlParsed.mode, 'url')
  assert.equal(urlParsed.url.url, 'https://exemplo.com.br/etiqueta')

  for (const emptyInput of ['', '   ', null, undefined]) {
    const res = parseQrPayload(emptyInput)
    assert.equal(res.mode, 'url')
    assert.equal(res.url.url, 'https://')
    assert.equal(res.wifi.ssid, '')
    assert.equal(res.contact.name, '')
    assert.equal(res.contact.format, 'mecard')
  }

  for (const malformed of ['WIFI:', 'WIFI:;;;', 'MECARD:', 'MECARD:sem-dois-pontos', 'BEGIN:VCARD\nEND:VCARD']) {
    assert.equal(parseWifiPayload(malformed), null)
    assert.equal(parseContactPayload(malformed), null)
    const fallback = parseQrPayload(malformed)
    assert.equal(fallback.mode, 'url')
    assert.equal(fallback.url.url, malformed.trim())
  }
})

test('QrWizard e PropertiesPanel sincronizam errorCorrectionLevel, tamanho e não exibem referência interna §3.4', async () => {
  const wizardSrc = await readFile(
    new URL('../src/components/designer/QrWizard.tsx', import.meta.url),
    'utf8',
  )
  const panelSrc = await readFile(
    new URL('../src/components/designer/PropertiesPanel.tsx', import.meta.url),
    'utf8',
  )

  assert.doesNotMatch(wizardSrc, /§3\.4/, 'QrWizard não deve expor referência interna §3.4')
  assert.equal(ptBR.qrWizard.readabilityAnalysisHeading, 'Análise de Leitura:')
  assert.match(wizardSrc, /ptBR\.qrWizard\.readabilityAnalysisHeading/)
  assert.match(wizardSrc, /initialErrorCorrection\?: QrErrorCorrection/)
  assert.match(wizardSrc, /initialSizeDots\?: number/)
  assert.match(wizardSrc, /onApply\(\{\s*payload,\s*targetSizeDots,\s*errorCorrection\s*\}\)/)

  assert.match(panelSrc, /initialErrorCorrection=\{state\.errorCorrectionLevel\}/)
  assert.match(panelSrc, /initialSizeDots=\{state\.width\}/)
  assert.match(panelSrc, /errorCorrectionLevel:\s*errorCorrection/)
})
