import { useEffect, useMemo, useState } from 'react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import {
  calculateBackupSummary,
  createBackupPackage,
  downloadBackupPackage,
  formatByteSize,
  getBackupFilename,
} from '../../lib/backup'
import { getBackupSnapshot, type RawDbSnapshot } from '../../lib/db'
import type { BackupExportOptions } from '../../types/backup'

interface BackupPanelProps {
  onClose: () => void
}

export function BackupPanel({ onClose }: BackupPanelProps) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<RawDbSnapshot | null>(null)

  const [includePrintHistory, setIncludePrintHistory] = useState(false)
  const [includeRelayUrl, setIncludeRelayUrl] = useState(false)

  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [successInfo, setSuccessInfo] = useState<{ filename: string; bytes: number } | null>(null)

  const loadData = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const snap = await getBackupSnapshot()
      setSnapshot(snap)
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Falha ao carregar os dados locais para backup.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

  const options: BackupExportOptions = useMemo(
    () => ({ includePrintHistory, includeRelayUrl }),
    [includePrintHistory, includeRelayUrl],
  )

  const summary = useMemo(() => {
    if (!snapshot) return null
    return calculateBackupSummary(snapshot, options)
  }, [snapshot, options])

  const handleDownload = async () => {
    if (!snapshot) return
    setBusy(true)
    setActionError(null)
    setSuccessInfo(null)
    try {
      const pkg = createBackupPackage(snapshot, options)
      const filename = getBackupFilename()
      const result = await downloadBackupPackage(pkg, filename)
      setSuccessInfo(result)
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        // Usuário cancelou o seletor de arquivo; não registrar erro agressivo
        return
      }
      setActionError(e instanceof Error ? e.message : 'Não foi possível gerar o download do backup.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Backup Completo dos Dados" onClose={onClose}>
      <div className="flex flex-col gap-4 text-xs max-w-md">
        <p className="text-gray-300 leading-relaxed">
          Exporte um pacote JSON versionado contendo todos os seus modelos de etiquetas, imagens, rascunhos e biblioteca de ícones pessoais para armazenamento seguro ou uso offline.
        </p>

        {loading && (
          <div className="flex items-center justify-center p-6 text-gray-400">
            <span>Carregando dados locais...</span>
          </div>
        )}

        {loadError && (
          <div className="rounded border border-red-500/30 bg-red-900/20 p-3 text-red-200">
            <p className="font-semibold">Erro ao acessar dados locais:</p>
            <p className="mt-1">{loadError}</p>
            <Button variant="ghost" className="mt-2 text-xs" onClick={() => void loadData()}>
              Tentar novamente
            </Button>
          </div>
        )}

        {!loading && snapshot && summary && (
          <>
            {/* Resumo dos dados a serem exportados */}
            <div className="rounded border border-white/10 bg-[#222] p-3 space-y-2">
              <span className="font-semibold text-gray-200 block border-b border-white/10 pb-1">
                Conteúdo do pacote
              </span>
              <div className="grid grid-cols-2 gap-2 text-gray-300">
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Modelos:</span>
                  <span className="font-mono font-bold text-white">{summary.templatesCount}</span>
                </div>
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Meus ícones:</span>
                  <span className="font-mono font-bold text-white">{summary.personalIconsCount}</span>
                </div>
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Rascunhos:</span>
                  <span className="font-mono font-bold text-white">{summary.draftsCount}</span>
                </div>
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Versões (G7.3):</span>
                  <span className="font-mono font-bold text-gray-500">0</span>
                </div>
              </div>
            </div>

            {/* Opções de inclusão */}
            <div className="rounded border border-white/10 bg-[#222] p-3 space-y-3">
              <span className="font-semibold text-gray-200 block border-b border-white/10 pb-1">
                Opções adicionais
              </span>

              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includePrintHistory}
                  onChange={(e) => setIncludePrintHistory(e.target.checked)}
                  className="mt-0.5 rounded border-white/20 bg-[#1a1a1a] text-accent focus:ring-0"
                />
                <div className="space-y-0.5">
                  <span className="font-medium text-gray-200">
                    Incluir histórico de impressão ({summary.printHistoryCount} registros)
                  </span>
                  <p className="text-[11px] text-gray-400">
                    Armazena o registro de trabalhos impressos e suas miniaturas de prova.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeRelayUrl}
                  onChange={(e) => setIncludeRelayUrl(e.target.checked)}
                  className="mt-0.5 rounded border-white/20 bg-[#1a1a1a] text-accent focus:ring-0"
                />
                <div className="space-y-0.5">
                  <span className="font-medium text-gray-200">
                    Incluir endereço do relay backend {summary.hasRelayUrl ? `(${summary.relayUrl})` : '(não configurado)'}
                  </span>
                  <p className="text-[11px] text-gray-400">
                    Salva apenas o endereço do servidor. Nenhuma senha, token ou permissão de dispositivo é exportada.
                  </p>
                </div>
              </label>
            </div>

            {/* Estimativa de tamanho */}
            <div className="flex items-center justify-between px-1 text-gray-400">
              <span>Tamanho estimado do backup:</span>
              <span className="font-mono font-semibold text-gray-200">
                {formatByteSize(summary.estimatedBytes)}
              </span>
            </div>

            {actionError && (
              <div className="rounded border border-red-500/30 bg-red-900/20 p-2 text-red-200">
                {actionError}
              </div>
            )}

            {successInfo && (
              <div className="rounded border border-green-500/30 bg-green-900/20 p-2 text-green-200 space-y-1">
                <p className="font-semibold">Backup gerado com sucesso!</p>
                <p className="text-[11px] text-gray-300">
                  Arquivo: <code className="text-white">{successInfo.filename}</code> ({formatByteSize(successInfo.bytes)})
                </p>
              </div>
            )}

            {/* Botões de Ação */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <Button variant="ghost" onClick={onClose} disabled={busy}>
                Fechar
              </Button>
              <Button onClick={() => void handleDownload()} disabled={busy}>
                {busy ? 'Gerando backup...' : 'Baixar backup (.json)'}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
