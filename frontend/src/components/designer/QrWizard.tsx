import { useState, useMemo } from 'react'
import { createPortal } from 'react-dom'
import type {
  QrErrorCorrection,
  QrPayloadMode,
  QrWifiAuth,
  QrWizardState,
} from '../../types/qr-wizard'
import {
  analyzeQrViability,
  buildQrPayload,
  validateQrState,
} from '../../lib/qr-payload'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'
import { ptBR } from '../../i18n/pt-BR'

interface QrWizardProps {
  initialPayload?: string
  maxCanvasHeight?: number
  onClose: () => void
  onApply: (payload: string, sizeDots: number) => void
}

export function QrWizard({
  initialPayload = '',
  maxCanvasHeight = 240,
  onClose,
  onApply,
}: QrWizardProps) {
  const { dialogRef } = useDialogAccessibility<HTMLDivElement>({ onClose })
  // Detect initial mode from payload if provided
  const initialMode: QrPayloadMode = initialPayload.startsWith('WIFI:')
    ? 'wifi'
    : initialPayload.startsWith('MECARD:') || initialPayload.includes('BEGIN:VCARD')
    ? 'contact'
    : 'url'

  const [mode, setMode] = useState<QrPayloadMode>(initialMode)
  const [url, setUrl] = useState(initialMode === 'url' && initialPayload ? initialPayload : 'https://')

  // Wi-Fi
  const [ssid, setSsid] = useState('')
  const [password, setPassword] = useState('')
  const [authType, setAuthType] = useState<QrWifiAuth>('WPA')
  const [hidden, setHidden] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  // Contact
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [org, setOrg] = useState('')
  const [note, setNote] = useState('')
  const [contactFormat, setContactFormat] = useState<'mecard' | 'vcard'>('mecard')

  const [errorCorrection, setErrorCorrection] = useState<QrErrorCorrection>('M')
  const [targetSizeDots, setTargetSizeDots] = useState<number>(120)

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
    onApply(payload, targetSizeDots)
    onClose()
  }

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-wizard-title"
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
    >
      <div className="bg-[#222] border border-white/10 rounded-lg max-w-lg w-full flex flex-col max-h-[90vh] shadow-2xl overflow-hidden text-gray-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-white/10 bg-[#1c1c1c]">
          <h2 id="qr-wizard-title" className="text-sm font-semibold text-white flex items-center gap-2">
            <span>📱</span> {ptBR.qrWizard.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white text-lg font-bold p-1 rounded transition-colors"
            title="Fechar"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        {/* Mode Selector Tabs */}
        <div className="flex border-b border-white/10 bg-[#181818] px-4 pt-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setMode('url')}
            className={`px-3 py-1.5 rounded-t font-medium transition-colors ${
              mode === 'url'
                ? 'bg-[#222] text-white border-t border-x border-white/10 -mb-[1px]'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            🔗 Link / URL
          </button>
          <button
            type="button"
            onClick={() => setMode('wifi')}
            className={`px-3 py-1.5 rounded-t font-medium transition-colors ${
              mode === 'wifi'
                ? 'bg-[#222] text-white border-t border-x border-white/10 -mb-[1px]'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            📶 Rede Wi-Fi
          </button>
          <button
            type="button"
            onClick={() => setMode('contact')}
            className={`px-3 py-1.5 rounded-t font-medium transition-colors ${
              mode === 'contact'
                ? 'bg-[#222] text-white border-t border-x border-white/10 -mb-[1px]'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            👤 Contato
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Mode Form Fields */}
          {mode === 'url' && (
            <div className="space-y-2">
              <label className="block text-gray-300 font-medium">
                Endereço Web (URL):
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://exemplo.com.br/item/123"
                className="w-full bg-[#181818] border border-white/10 rounded px-3 py-2 text-white font-mono focus:outline-none focus:border-blue-500"
              />
              <span className="text-[11px] text-gray-400 block">
                URLs curtas geram QR Codes com menos módulos e maior legibilidade no papel térmico.
              </span>
            </div>
          )}

          {mode === 'wifi' && (
            <div className="space-y-3">
              <div>
                <label className="block text-gray-400 mb-1">Nome da Rede (SSID):</label>
                <input
                  type="text"
                  value={ssid}
                  onChange={(e) => setSsid(e.target.value)}
                  placeholder="Nome do Wi-Fi"
                  className="w-full bg-[#181818] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Segurança:</label>
                  <select
                    value={authType}
                    onChange={(e) => setAuthType(e.target.value as QrWifiAuth)}
                    className="w-full bg-[#181818] border border-white/10 rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="WPA">WPA / WPA2 / WPA3</option>
                    <option value="WEP">WEP</option>
                    <option value="nopass">Rede Aberta (Sem senha)</option>
                  </select>
                </div>

                {authType !== 'nopass' && (
                  <div>
                    <label className="block text-gray-400 mb-1">Senha:</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Senha da rede"
                        className="w-full bg-[#181818] border border-white/10 rounded px-2.5 py-1.5 pr-8 text-white font-mono focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2 top-1.5 text-gray-400 hover:text-white"
                        title={showPassword ? 'Ocultar' : 'Exibir'}
                      >
                        {showPassword ? '👁️' : '🔒'}
                      </button>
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
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-gray-300 font-medium">Dados do Contato:</label>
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
                  <label className="block text-gray-400 mb-1">Nome completo:</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nome"
                    className="w-full bg-[#181818] border border-white/10 rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Telefone:</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+55 11 99999-8888"
                    className="w-full bg-[#181818] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">E-mail:</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contato@empresa.com"
                    className="w-full bg-[#181818] border border-white/10 rounded px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Empresa / Organização:</label>
                  <input
                    type="text"
                    value={org}
                    onChange={(e) => setOrg(e.target.value)}
                    placeholder="Empresa Ltda"
                    className="w-full bg-[#181818] border border-white/10 rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Nota adicional:</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Cargo, setor ou observação"
                  className="w-full bg-[#181818] border border-white/10 rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          )}

          {/* Size & Error correction */}
          <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3">
            <div>
              <label className="block text-gray-400 mb-1">
                Tamanho no Canvas: <strong className="text-white">{targetSizeDots} px</strong>
              </label>
              <input
                type="range"
                min="64"
                max={Math.min(maxCanvasHeight, 240)}
                step="4"
                value={targetSizeDots}
                onChange={(e) => setTargetSizeDots(parseInt(e.target.value, 10))}
                className="w-full accent-blue-500 cursor-pointer"
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">Correção de Erro:</label>
              <select
                value={errorCorrection}
                onChange={(e) => setErrorCorrection(e.target.value as QrErrorCorrection)}
                className="w-full bg-[#181818] border border-white/10 rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-blue-500"
              >
                <option value="L">L (7% recuperação - mais compacto)</option>
                <option value="M">M (15% recuperação - padrão recomendado)</option>
                <option value="Q">Q (25% recuperação)</option>
                <option value="H">H (30% recuperação - maior redundância)</option>
              </select>
            </div>
          </div>

          {/* Viability & Metrics Card (§3.4) */}
          <div className="bg-[#181818] border border-white/10 rounded p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-gray-300 font-semibold">Análise de Leitura (§3.4):</span>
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
                <span className="text-gray-500 block">Matriz:</span>
                {viability.moduleCount}×{viability.moduleCount} mód.
              </div>
              <div>
                <span className="text-gray-500 block">Quiet Zone:</span>
                +8 mód. (4x4)
              </div>
              <div>
                <span className="text-gray-500 block">Densidade:</span>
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
              <span className="text-gray-500 block text-[10px] mb-0.5">Payload bruto:</span>
              <div className="font-mono text-[11px] text-gray-300 bg-[#111] px-2 py-1 rounded truncate">
                {payload || '(vazio)'}
              </div>
            </div>
          </div>

          {/* Validation Errors */}
          {!validation.valid && (
            <div className="p-2.5 bg-red-900/30 border border-red-500/30 rounded text-red-300 text-xs space-y-1">
              {validation.errors.map((err, i) => (
                <div key={i}>• {err}</div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-white/10 bg-[#1c1c1c]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-transparent hover:bg-white/5 text-gray-300 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!validation.valid || !viability.isViable}
            onClick={handleApply}
            className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:hover:bg-blue-600 text-white font-medium transition-colors shadow"
          >
            Inserir QR Code
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
