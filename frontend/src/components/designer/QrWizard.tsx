import { useId, useState, useMemo } from 'react'
import type {
  QrContactFormat,
  QrErrorCorrection,
  QrPayloadMode,
  QrWifiAuth,
  QrWizardState,
} from '../../types/qr-wizard'
import {
  analyzeQrViability,
  buildQrPayload,
  parseQrPayload,
  validateQrState,
} from '../../lib/qr-payload'
import { Modal } from '../ui/Modal'
import { TabList } from '../ui/TabList'
import { ToggleButton } from '../ui/ToggleButtonGroup'
import { ptBR } from '../../i18n/pt-BR'

const MIN_QR_SIZE_DOTS = 48
const MAX_QR_SIZE_DOTS = 400
const DEFAULT_QR_SIZE_DOTS = 120
const VALID_ERROR_CORRECTIONS: readonly QrErrorCorrection[] = ['L', 'M', 'Q', 'H']

export interface QrWizardApplyResult {
  payload: string
  targetSizeDots: number
  errorCorrection: QrErrorCorrection
}

export interface QrWizardProps {
  initialPayload?: string
  initialErrorCorrection?: QrErrorCorrection
  initialSizeDots?: number
  maxCanvasHeight?: number
  onClose: () => void
  onApply: (result: QrWizardApplyResult) => void
}

export function QrWizard({
  initialPayload = '',
  initialErrorCorrection = 'M',
  initialSizeDots,
  maxCanvasHeight = 240,
  onClose,
  onApply,
}: QrWizardProps) {
  const formId = useId()
  const tabIdPrefix = `${formId}-mode`
  const urlTabId = `${tabIdPrefix}-tab-url`
  const wifiTabId = `${tabIdPrefix}-tab-wifi`
  const contactTabId = `${tabIdPrefix}-tab-contact`
  const urlPanelId = `${tabIdPrefix}-panel-url`
  const wifiPanelId = `${tabIdPrefix}-panel-wifi`
  const contactPanelId = `${tabIdPrefix}-panel-contact`
  const urlId = `${formId}-url`
  const ssidId = `${formId}-ssid`
  const authTypeId = `${formId}-auth-type`
  const passwordId = `${formId}-password`
  const contactNameId = `${formId}-contact-name`
  const contactPhoneId = `${formId}-contact-phone`
  const contactEmailId = `${formId}-contact-email`
  const contactOrgId = `${formId}-contact-org`
  const contactNoteId = `${formId}-contact-note`
  const sizeId = `${formId}-size`
  const errorCorrectionId = `${formId}-error-correction`

  const safeMaxCanvasHeight =
    Number.isFinite(maxCanvasHeight) && maxCanvasHeight > 0 ? Math.round(maxCanvasHeight) : 240
  const maxSizeDots = Math.max(MIN_QR_SIZE_DOTS, Math.min(safeMaxCanvasHeight, MAX_QR_SIZE_DOTS))
  const resolvedInitialSizeDots =
    typeof initialSizeDots === 'number' && Number.isFinite(initialSizeDots) && initialSizeDots > 0
      ? Math.min(maxSizeDots, Math.max(MIN_QR_SIZE_DOTS, Math.round(initialSizeDots)))
      : Math.min(maxSizeDots, Math.max(MIN_QR_SIZE_DOTS, DEFAULT_QR_SIZE_DOTS))
  const resolvedInitialErrorCorrection: QrErrorCorrection = VALID_ERROR_CORRECTIONS.includes(
    initialErrorCorrection,
  )
    ? initialErrorCorrection
    : 'M'

  const parsedInitial = useMemo(() => parseQrPayload(initialPayload), [initialPayload])

  const [mode, setMode] = useState<QrPayloadMode>(parsedInitial.mode)
  const [url, setUrl] = useState(parsedInitial.url.url)

  // Wi-Fi
  const [ssid, setSsid] = useState(parsedInitial.wifi.ssid)
  const [password, setPassword] = useState(parsedInitial.wifi.password ?? '')
  const [authType, setAuthType] = useState<QrWifiAuth>(parsedInitial.wifi.authType)
  const [hidden, setHidden] = useState(parsedInitial.wifi.hidden ?? false)
  const [showPassword, setShowPassword] = useState(false)

  // Contact
  const [name, setName] = useState(parsedInitial.contact.name)
  const [phone, setPhone] = useState(parsedInitial.contact.phone ?? '')
  const [email, setEmail] = useState(parsedInitial.contact.email ?? '')
  const [org, setOrg] = useState(parsedInitial.contact.org ?? '')
  const [note, setNote] = useState(parsedInitial.contact.note ?? '')
  const [contactFormat, setContactFormat] = useState<QrContactFormat>(
    parsedInitial.contact.format ?? 'mecard',
  )

  const [errorCorrection, setErrorCorrection] = useState<QrErrorCorrection>(
    resolvedInitialErrorCorrection,
  )
  const [targetSizeDots, setTargetSizeDots] = useState<number>(resolvedInitialSizeDots)

  const state: QrWizardState = {
    mode,
    url: { url },
    wifi: { ssid, password, authType, hidden },
    contact: { name, phone, email, org, note, format: contactFormat },
    errorCorrection,
    targetSizeDots,
  }

  const payload = useMemo(() => buildQrPayload(state), [state])
  const validation = useMemo(() => validateQrState(state), [state])
  const viability = useMemo(
    () => analyzeQrViability(payload, targetSizeDots, errorCorrection, maxCanvasHeight),
    [payload, targetSizeDots, errorCorrection, maxCanvasHeight],
  )

  const handleApply = () => {
    if (!validation.valid || !viability.isViable) return
    onApply({ payload, targetSizeDots, errorCorrection })
    onClose()
  }

  const modalFooter = (
    <div className="flex items-center justify-between text-xs">
      <button
        type="button"
        onClick={onClose}
        className="px-3 py-1.5 rounded bg-transparent hover:bg-white/5 text-gray-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        Cancelar
      </button>
      <button
        type="button"
        disabled={!validation.valid || !viability.isViable}
        onClick={handleApply}
        className="px-4 py-1.5 rounded bg-accent hover:bg-accent-hover disabled:opacity-40 disabled:hover:bg-accent text-white font-medium transition-colors shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        Inserir QR Code
      </button>
    </div>
  )

  return (
    <Modal
      portal
      title={`📱 ${ptBR.qrWizard.title}`}
      onClose={onClose}
      size="lg"
      dialogClassName="bg-[#222] border border-white/10 text-gray-200"
      bodyClassName="p-0"
      footer={modalFooter}
    >
      {/* Mode Selector Tabs */}
      <TabList
        ariaLabel="Tipo de conteúdo do QR Code"
        idPrefix={tabIdPrefix}
        value={mode}
        onChange={setMode}
        className="flex border-b border-white/10 bg-[#181818] px-4 pt-2 gap-2 text-xs"
        tabClassName="px-3 py-1.5 rounded-t font-medium transition-colors"
        activeTabClassName="bg-[#222] text-white border-t border-x border-white/10 -mb-[1px]"
        inactiveTabClassName="text-gray-400 hover:text-gray-200"
        tabs={[
          { value: 'url', label: '🔗 Link / URL', id: urlTabId, panelId: urlPanelId },
          { value: 'wifi', label: '📶 Rede Wi-Fi', id: wifiTabId, panelId: wifiPanelId },
          { value: 'contact', label: '👤 Contato', id: contactTabId, panelId: contactPanelId },
        ]}
      />

      {/* Content */}
      <div className="p-5 space-y-4 text-xs">
        {/* Mode Form Fields */}
        {mode === 'url' && (
          <div id={urlPanelId} role="tabpanel" aria-labelledby={urlTabId} className="space-y-2">
            <label htmlFor={urlId} className="block text-gray-300 font-medium">
              Endereço Web (URL):
            </label>
            <input
              id={urlId}
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://exemplo.com.br/item/123"
              className="w-full bg-[#181818] border border-control rounded px-3 py-2 text-white font-mono placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
            />
            <span className="text-[11px] text-gray-400 block">
              URLs curtas geram QR Codes com menos módulos e maior legibilidade no papel térmico.
            </span>
          </div>
        )}

        {mode === 'wifi' && (
          <div id={wifiPanelId} role="tabpanel" aria-labelledby={wifiTabId} className="space-y-3">
            <div>
              <label htmlFor={ssidId} className="block text-gray-400 mb-1">Nome da Rede (SSID):</label>
              <input
                id={ssidId}
                type="text"
                value={ssid}
                onChange={(e) => setSsid(e.target.value)}
                placeholder="Nome do Wi-Fi"
                className="w-full bg-[#181818] border border-control rounded px-2.5 py-1.5 text-white font-mono placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={authTypeId} className="block text-gray-400 mb-1">Segurança:</label>
                <select
                  id={authTypeId}
                  value={authType}
                  onChange={(e) => setAuthType(e.target.value as QrWifiAuth)}
                  className="w-full bg-[#181818] border border-control rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="WEP">WEP</option>
                  <option value="nopass">Rede Aberta (Sem senha)</option>
                </select>
              </div>

              {authType !== 'nopass' && (
                <div>
                  <label htmlFor={passwordId} className="block text-gray-400 mb-1">Senha:</label>
                  <div className="relative">
                    <input
                      id={passwordId}
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Senha da rede"
                      className="w-full bg-[#181818] border border-control rounded px-2.5 py-1.5 pr-8 text-white font-mono placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
                    />
                    <ToggleButton
                      pressed={showPassword}
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Ocultar senha da rede Wi-Fi' : 'Exibir senha da rede Wi-Fi'}
                      title={showPassword ? 'Ocultar' : 'Exibir'}
                      activeClassName="text-white"
                      inactiveClassName="text-gray-400 hover:text-white"
                      className="absolute right-2 top-1.5 rounded px-0.5"
                    >
                      {showPassword ? '👁️' : '🔒'}
                    </ToggleButton>
                  </div>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-gray-300">
              <input
                type="checkbox"
                checked={hidden}
                onChange={(e) => setHidden(e.target.checked)}
              />
              <span>Rede oculta (não transmite SSID publicamente)</span>
            </label>

            <div className="p-2 bg-amber-950/40 border border-amber-500/30 rounded text-amber-200 text-[11px]">
              ⚠️ <strong>Aviso de Segurança:</strong> A senha fica codificada diretamente nos pontos do QR Code na etiqueta e pode ser exportada nos backups.
            </div>
          </div>
        )}

        {mode === 'contact' && (
          <div id={contactPanelId} role="tabpanel" aria-labelledby={contactTabId} className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-gray-300 font-medium">Dados do Contato:</span>
              <div className="flex gap-2">
                <label className="flex items-center gap-1 cursor-pointer text-gray-400">
                  <input
                    type="radio"
                    name="contactFormat"
                    checked={contactFormat === 'mecard'}
                    onChange={() => setContactFormat('mecard')}
                  />
                  <span>MECARD (Compacto)</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer text-gray-400">
                  <input
                    type="radio"
                    name="contactFormat"
                    checked={contactFormat === 'vcard'}
                    onChange={() => setContactFormat('vcard')}
                  />
                  <span>vCard 3.0</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={contactNameId} className="block text-gray-400 mb-1">Nome completo:</label>
                <input
                  id={contactNameId}
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nome"
                  className="w-full bg-[#181818] border border-control rounded px-2.5 py-1.5 text-white placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
                />
              </div>
              <div>
                <label htmlFor={contactPhoneId} className="block text-gray-400 mb-1">Telefone:</label>
                <input
                  id={contactPhoneId}
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+55 11 99999-8888"
                  className="w-full bg-[#181818] border border-control rounded px-2.5 py-1.5 text-white font-mono placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={contactEmailId} className="block text-gray-400 mb-1">E-mail:</label>
                <input
                  id={contactEmailId}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="contato@empresa.com"
                  className="w-full bg-[#181818] border border-control rounded px-2.5 py-1.5 text-white font-mono placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
                />
              </div>
              <div>
                <label htmlFor={contactOrgId} className="block text-gray-400 mb-1">Empresa / Organização:</label>
                <input
                  id={contactOrgId}
                  type="text"
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                  placeholder="Empresa Ltda"
                  className="w-full bg-[#181818] border border-control rounded px-2.5 py-1.5 text-white placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
                />
              </div>
            </div>

            <div>
              <label htmlFor={contactNoteId} className="block text-gray-400 mb-1">Nota adicional:</label>
              <input
                id={contactNoteId}
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Cargo, setor ou observação"
                className="w-full bg-[#181818] border border-control rounded px-2.5 py-1.5 text-white placeholder:text-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
              />
            </div>
          </div>
        )}

        {/* Size & Error correction */}
        <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3">
          <div>
            <label htmlFor={sizeId} className="block text-gray-400 mb-1">
              Tamanho no Canvas: <strong className="text-white">{targetSizeDots} px</strong>
            </label>
            <input
              id={sizeId}
              type="range"
              min={MIN_QR_SIZE_DOTS}
              max={maxSizeDots}
              step="4"
              value={targetSizeDots}
              onChange={(e) => setTargetSizeDots(parseInt(e.target.value, 10))}
              className="w-full accent-blue-500 cursor-pointer"
            />
          </div>
          <div>
            <label htmlFor={errorCorrectionId} className="block text-gray-400 mb-1">Correção de Erro:</label>
            <select
              id={errorCorrectionId}
              value={errorCorrection}
              onChange={(e) => setErrorCorrection(e.target.value as QrErrorCorrection)}
              className="w-full bg-[#181818] border border-control rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
            >
              <option value="L">L (7% recuperação - mais compacto)</option>
              <option value="M">M (15% recuperação - padrão recomendado)</option>
              <option value="Q">Q (25% recuperação)</option>
              <option value="H">H (30% recuperação - maior redundância)</option>
            </select>
          </div>
        </div>

        {/* Viability & Metrics Card */}
        <div className="bg-[#181818] border border-white/10 rounded p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-gray-300 font-semibold">{ptBR.qrWizard.readabilityAnalysisHeading}</span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                viability.isViable
                  ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-500/30'
                  : 'bg-red-950/60 text-red-400 border border-red-500/30'
              }`}
            >
              {viability.isViable ? '✓ Viável para B1' : '⚠️ Densidade Inviável'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-gray-300 bg-[#121212] p-2 rounded">
            <div>
              <span className="text-ink-muted block">Matriz:</span>
              {viability.moduleCount}×{viability.moduleCount} mód.
            </div>
            <div>
              <span className="text-ink-muted block">Quiet Zone:</span>
              +8 mód. (4x4)
            </div>
            <div>
              <span className="text-ink-muted block">Densidade:</span>
              <span className={viability.actualDotsPerModule >= 3.0 ? 'text-green-400 font-bold' : viability.actualDotsPerModule >= 2.5 ? 'text-amber-400' : 'text-red-400 font-bold'}>
                {viability.actualDotsPerModule} dots/mód.
              </span>
            </div>
          </div>

          {/* Warnings if any */}
          {viability.warnings.length > 0 && (
            <div className="text-amber-300 text-[11px] space-y-1">
              {viability.warnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          {/* Generated payload inspection */}
          <div className="pt-1">
            <span className="text-ink-muted block text-[10px] mb-0.5">Payload bruto:</span>
            <div className="font-mono text-[11px] text-gray-300 bg-[#111] px-2 py-1 rounded truncate">
              {payload || '(vazio)'}
            </div>
          </div>
        </div>

        {/* Validation Errors */}
        {!validation.valid && (
          <div role="alert" className="p-2.5 bg-red-900/30 border border-red-500/30 rounded text-red-300 text-xs space-y-1">
            {validation.errors.map((err, i) => (
              <div key={i}>• {err}</div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
