import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { TabList } from '../ui/TabList'
import { ptBR } from '../../i18n/pt-BR'
import {
  calculateBackupSummary,
  createBackupPackage,
  downloadBackupPackage,
  formatByteSize,
  getBackupFilename,
} from '../../lib/backup'
import {
  analyzeRestoreConflicts,
  prepareRestorePayload,
  validateBackupForRestore,
} from '../../lib/restore'
import { executeDatabaseRestore, getBackupSnapshot, type RawDbSnapshot } from '../../lib/db'
import type { BackupExportOptions, BackupPackage } from '../../types/backup'
import type { RestoreMode, RestorePreview } from '../../types/restore'

interface BackupPanelProps {
  onClose: () => void
  onRestoreSuccess?: () => void | Promise<void>
}

type TabKey = 'export' | 'restore'

function formatCollisionIdPreview(ids: readonly string[], limit = 3): string {
  const visible = ids.slice(0, limit).join(', ')
  const remaining = ids.length - limit
  return remaining > 0 ? `${visible} (+${remaining})` : visible
}

export function BackupPanel({ onClose, onRestoreSuccess }: BackupPanelProps) {
  const tabIdPrefix = useId()
  const exportTabId = `${tabIdPrefix}-tab-export`
  const restoreTabId = `${tabIdPrefix}-tab-restore`
  const exportPanelId = `${tabIdPrefix}-panel-export`
  const restorePanelId = `${tabIdPrefix}-panel-restore`

  const [activeTab, setActiveTab] = useState<TabKey>('export')

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<RawDbSnapshot | null>(null)

  // Export state
  const [includePrintHistory, setIncludePrintHistory] = useState(false)
  const [printHistoryLoaded, setPrintHistoryLoaded] = useState(false)
  const [templateVersionsLoaded, setTemplateVersionsLoaded] = useState(false)
  const [loadingPrintHistory, setLoadingPrintHistory] = useState(false)
  const [includeRelayUrl, setIncludeRelayUrl] = useState(false)
  const [busyExport, setBusyExport] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportSuccessInfo, setExportSuccessInfo] = useState<{ filename: string; bytes: number } | null>(null)
  const mountedRef = useRef(true)
  const historyRequestIdRef = useRef(0)

  // Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [restoreFilename, setRestoreFilename] = useState<string | null>(null)
  const [restorePackage, setRestorePackage] = useState<BackupPackage | null>(null)
  const [restorePreview, setRestorePreview] = useState<RestorePreview | null>(null)
  const [restoreParseError, setRestoreParseError] = useState<string | null>(null)
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('add-copies')
  const [restoreIncludeHistory, setRestoreIncludeHistory] = useState(true)
  const [restoreIncludeRelay, setRestoreIncludeRelay] = useState(false)
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false)
  const [busyRestore, setBusyRestore] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [restoreSuccessInfo, setRestoreSuccessInfo] = useState<{ templates: number; icons: number; mode: RestoreMode } | null>(null)

  const loadData = async (withPrintHistory = false, options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false
    const requestId = ++historyRequestIdRef.current
    if (!silent) {
      setLoading(true)
      setLoadError(null)
    }
    setLoadingPrintHistory(false)
    try {
      const snap = await getBackupSnapshot({
        includePrintHistory: withPrintHistory,
        includeTemplateVersions: false,
      })
      if (!mountedRef.current || requestId !== historyRequestIdRef.current) return
      setSnapshot(snap)
      setPrintHistoryLoaded(withPrintHistory)
      setTemplateVersionsLoaded(false)
    } catch (e) {
      if (!mountedRef.current || requestId !== historyRequestIdRef.current) return
      if (!silent) {
        setLoadError(e instanceof Error ? e.message : 'Falha ao carregar os dados locais para backup.')
      }
    } finally {
      if (!silent && mountedRef.current && requestId === historyRequestIdRef.current) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    mountedRef.current = true
    void loadData(false)
    return () => {
      mountedRef.current = false
    }
  }, [])

  const handleToggleIncludePrintHistory = async (checked: boolean) => {
    setIncludePrintHistory(checked)
    setExportError(null)
    if (!checked || printHistoryLoaded) return

    const requestId = ++historyRequestIdRef.current
    setLoadingPrintHistory(true)
    try {
      const fullSnap = await getBackupSnapshot({
        includePrintHistory: true,
        includeTemplateVersions: templateVersionsLoaded,
      })
      if (!mountedRef.current || requestId !== historyRequestIdRef.current) return
      setSnapshot(fullSnap)
      setPrintHistoryLoaded(true)
    } catch (e) {
      if (!mountedRef.current || requestId !== historyRequestIdRef.current) return
      setIncludePrintHistory(false)
      setExportError(e instanceof Error ? e.message : 'Não foi possível carregar o histórico de impressão.')
    } finally {
      if (mountedRef.current && requestId === historyRequestIdRef.current) {
        setLoadingPrintHistory(false)
      }
    }
  }

  const exportOptions: BackupExportOptions = useMemo(
    () => ({ includePrintHistory, includeRelayUrl }),
    [includePrintHistory, includeRelayUrl],
  )

  const exportSummary = useMemo(() => {
    if (!snapshot) return null
    return calculateBackupSummary(snapshot, exportOptions)
  }, [snapshot, exportOptions])

  const handleDownload = async () => {
    if (!snapshot) return
    setBusyExport(true)
    setExportError(null)
    setExportSuccessInfo(null)
    try {
      let activeSnapshot = snapshot
      const needsPrintHistory = includePrintHistory && !printHistoryLoaded
      const needsTemplateVersions = !templateVersionsLoaded
      if (needsPrintHistory || needsTemplateVersions) {
        activeSnapshot = await getBackupSnapshot({
          includePrintHistory: includePrintHistory || printHistoryLoaded,
          includeTemplateVersions: true,
        })
        if (!mountedRef.current) return
        setSnapshot(activeSnapshot)
        if (includePrintHistory) {
          setPrintHistoryLoaded(true)
        }
        setTemplateVersionsLoaded(true)
      }
      const pkg = createBackupPackage(activeSnapshot, exportOptions)
      const filename = getBackupFilename()
      const result = await downloadBackupPackage(pkg, filename)
      setExportSuccessInfo(result)
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      setExportError(e instanceof Error ? e.message : 'Não foi possível gerar o download do backup.')
    } finally {
      setBusyExport(false)
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setRestoreParseError(null)
    setRestoreFilename(null)
    setRestorePackage(null)
    setRestorePreview(null)
    setRestoreSuccessInfo(null)
    setRestoreError(null)
    setConfirmReplaceOpen(false)

    try {
      const text = await file.text()
      let parsedJson: unknown
      try {
        parsedJson = JSON.parse(text)
      } catch {
        throw new Error('O arquivo selecionado não contém um JSON válido ou está corrompido.')
      }

      const validation = validateBackupForRestore(parsedJson)
      if (!validation.valid) {
        throw new Error(validation.error)
      }

      if (!snapshot) {
        throw new Error('Armazenamento local ainda não inicializado. Tente novamente.')
      }

      const preview = analyzeRestoreConflicts(validation.package, snapshot)
      setRestoreFilename(file.name)
      setRestorePackage(validation.package)
      setRestorePreview(preview)
      setRestoreIncludeHistory(Boolean(preview.printHistoryCount > 0))
      setRestoreIncludeRelay(false)
    } catch (err) {
      setRestoreParseError(err instanceof Error ? err.message : 'Erro ao processar o arquivo de backup.')
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleRequestRestore = () => {
    if (!restorePackage || !snapshot || busyRestore) return
    if (restoreMode === 'replace') {
      setConfirmReplaceOpen(true)
      return
    }
    void handleExecuteRestore()
  }

  const handleExecuteRestore = async () => {
    if (!restorePackage || !snapshot) return

    setBusyRestore(true)
    setRestoreError(null)
    setRestoreSuccessInfo(null)

    try {
      const payload = prepareRestorePayload(restorePackage, snapshot, {
        mode: restoreMode,
        includePrintHistory: restoreIncludeHistory,
        includeRelayUrl: restoreIncludeRelay,
      })

      const res = await executeDatabaseRestore(payload)
      await onRestoreSuccess?.()
      if (!mountedRef.current) return
      setRestoreSuccessInfo({
        templates: res.templatesRestored,
        icons: res.iconsRestored,
        mode: restoreMode,
      })
      setRestorePackage(null)
      setRestorePreview(null)
      setRestoreFilename(null)
      setRestoreMode('add-copies')
      setRestoreIncludeHistory(true)
      setRestoreIncludeRelay(false)
      await loadData(includePrintHistory, { silent: true })
    } catch (err) {
      if (!mountedRef.current) return
      setRestoreError(err instanceof Error ? err.message : 'Falha durante a gravação atômica da restauração.')
    } finally {
      if (mountedRef.current) {
        setConfirmReplaceOpen(false)
        setBusyRestore(false)
      }
    }
  }

  const isBusy = busyRestore || busyExport

  const modalFooter = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {!loading && snapshot && activeTab === 'export' && exportSummary ? (
        <>
          <Button variant="ghost" onClick={onClose} disabled={isBusy}>
            Fechar
          </Button>
          <Button onClick={() => void handleDownload()} disabled={isBusy || loadingPrintHistory}>
            {busyExport ? 'Gerando backup...' : 'Baixar backup (.json)'}
          </Button>
        </>
      ) : !loading && snapshot && activeTab === 'restore' ? (
        <>
          <Button variant="ghost" onClick={onClose} disabled={isBusy}>
            Fechar
          </Button>
          {restorePackage && (
            <Button
              variant={restoreMode === 'replace' ? 'danger' : 'primary'}
              onClick={handleRequestRestore}
              disabled={isBusy}
            >
              {busyRestore
                ? 'Restaurando dados...'
                : restoreMode === 'replace'
                  ? 'Substituir dados atuais'
                  : 'Restaurar Dados Agora'}
            </Button>
          )}
        </>
      ) : (
        <Button variant="ghost" onClick={onClose} disabled={isBusy}>
          Fechar
        </Button>
      )}
    </div>
  )

  return (
    <Modal title="Backup e Restauração" onClose={onClose} size="lg" footer={modalFooter} canClose={!busyRestore && !busyExport}>
      <div className="flex flex-col gap-3 text-xs w-full">
        {/* Navigation Tabs */}
        <TabList
          ariaLabel="Modo de backup e restauração"
          idPrefix={tabIdPrefix}
          value={activeTab}
          onChange={(nextTab) => {
            if (!isBusy) setActiveTab(nextTab)
          }}
          tabs={[
            { value: 'export', label: 'Exportar backup', id: exportTabId, panelId: exportPanelId, disabled: isBusy },
            { value: 'restore', label: 'Restaurar backup', id: restoreTabId, panelId: restorePanelId, disabled: isBusy },
          ]}
        />

        {loading && (
          <div className="flex items-center justify-center p-6 text-gray-400">
            <span>Carregando dados locais...</span>
          </div>
        )}

        {loadError && (
          <div role="alert" className="rounded border border-red-500/30 bg-red-900/20 p-3 text-red-200">
            <p className="font-semibold">Erro ao acessar dados locais:</p>
            <p className="mt-1">{loadError}</p>
            <Button variant="ghost" className="mt-2 text-xs" onClick={() => void loadData(includePrintHistory)}>
              Tentar novamente
            </Button>
          </div>
        )}

        {!loading && snapshot && activeTab === 'export' && exportSummary && (
          <div id={exportPanelId} role="tabpanel" aria-labelledby={exportTabId} className="space-y-4">
            <p className="text-gray-300 leading-relaxed">
              Exporte um pacote JSON versionado contendo todos os seus modelos de etiquetas, imagens, rascunhos e biblioteca de ícones pessoais para armazenamento seguro ou uso offline.
            </p>

            {/* Resumo dos dados a serem exportados */}
            <div className="rounded border border-white/10 bg-[#222] p-3 space-y-2">
              <span className="font-semibold text-gray-200 block border-b border-white/10 pb-1">
                Conteúdo do pacote
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-gray-300">
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Modelos:</span>
                  <span className="font-mono font-bold text-white">{exportSummary.templatesCount}</span>
                </div>
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Meus ícones:</span>
                  <span className="font-mono font-bold text-white">{exportSummary.personalIconsCount}</span>
                </div>
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Rascunhos:</span>
                  <span className="font-mono font-bold text-white">{exportSummary.draftsCount}</span>
                </div>
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Versões:</span>
                  <span className="font-mono font-bold text-white">{exportSummary.versionsCount}</span>
                </div>
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Materiais:</span>
                  <span className="font-mono font-bold text-white">{exportSummary.materialConfigsCount}</span>
                </div>
                <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                  <span className="text-gray-400">Perfis personalizados:</span>
                  <span className="font-mono font-bold text-white">{exportSummary.customLabelProfilesCount ?? 0}</span>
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
                  disabled={busyExport}
                  onChange={(e) => void handleToggleIncludePrintHistory(e.target.checked)}
                  className="mt-0.5 rounded border-white/20 bg-[#1a1a1a] text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                />
                <div className="space-y-0.5">
                  <span className="font-medium text-gray-200">
                    Incluir histórico de impressão ({exportSummary.printHistoryCount} registros)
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
                  disabled={busyExport}
                  onChange={(e) => setIncludeRelayUrl(e.target.checked)}
                  className="mt-0.5 rounded border-white/20 bg-[#1a1a1a] text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                />
                <div className="min-w-0 space-y-0.5 break-words">
                  <span className="font-medium text-gray-200">
                    Incluir endereço do relay backend {exportSummary.hasRelayUrl ? `(${exportSummary.relayUrl})` : '(não configurado)'}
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
                {loadingPrintHistory ? 'Calculando...' : formatByteSize(exportSummary.estimatedBytes)}
              </span>
            </div>

            {exportError && (
              <div role="alert" className="rounded border border-red-500/30 bg-red-900/20 p-2 text-red-200">
                {exportError}
              </div>
            )}

            {exportSuccessInfo && (
              <div role="status" className="rounded border border-green-500/30 bg-green-900/20 p-2 text-green-200 space-y-1">
                <p className="font-semibold">Backup gerado com sucesso!</p>
                <p className="text-[11px] text-gray-300">
                  Arquivo: <code className="text-white break-all">{exportSuccessInfo.filename}</code> ({formatByteSize(exportSuccessInfo.bytes)})
                </p>
              </div>
            )}
          </div>
        )}

        {!loading && snapshot && activeTab === 'restore' && (
          <div id={restorePanelId} role="tabpanel" aria-labelledby={restoreTabId} className="space-y-4">
            <p className="text-gray-300 leading-relaxed">
              Restaure modelos, ícones e rascunhos a partir de um arquivo de backup JSON previamente exportado. O arquivo será integralmente validado antes de qualquer gravação.
            </p>

            {/* Seleção do arquivo */}
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                aria-hidden="true"
                tabIndex={-1}
                onChange={(e) => void handleFileChange(e)}
              />
              <button
                type="button"
                disabled={busyRestore}
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center border-2 border-dashed border-white/20 hover:border-white/40 bg-[#222] p-4 rounded-lg cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {restoreFilename ? (
                  <div className="flex w-full items-center justify-between gap-3">
                    <span className="min-w-0 truncate font-mono text-gray-100" title={restoreFilename}>
                      {restoreFilename}
                    </span>
                    <span className="shrink-0 text-[11px] font-medium text-gray-300">
                      Trocar arquivo
                    </span>
                  </div>
                ) : (
                  <>
                    <span className="text-gray-200 font-medium">Selecionar arquivo de backup (.json)</span>
                    <span className="text-[11px] text-gray-400 mt-1">Clique para escolher o arquivo local</span>
                  </>
                )}
              </button>
            </div>

            {restoreParseError && (
              <div role="alert" className="rounded border border-red-500/30 bg-red-900/20 p-3 text-red-200">
                <p className="font-semibold">Arquivo de backup inválido:</p>
                <p className="mt-1">{restoreParseError}</p>
              </div>
            )}

            {restorePreview && restorePackage && (
              <div className="space-y-3">
                {/* Prévia do conteúdo a restaurar */}
                <div className="rounded border border-white/10 bg-[#222] p-3 space-y-2">
                  <div className="flex flex-wrap justify-between items-center gap-1 border-b border-white/10 pb-1">
                    <div className="min-w-0 flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-gray-200">Prévia do Backup</span>
                      {restoreFilename && (
                        <span className="font-mono text-[11px] text-gray-300 truncate max-w-[260px]" title={restoreFilename}>
                          {restoreFilename}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-gray-400">
                      Exportado em: {new Date(restorePreview.exportedAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-gray-300">
                    <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                      <span className="text-gray-400">Modelos:</span>
                      <span className="font-mono font-bold text-white">{restorePreview.templatesCount}</span>
                    </div>
                    <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                      <span className="text-gray-400">Ícones:</span>
                      <span className="font-mono font-bold text-white">{restorePreview.personalIconsCount}</span>
                    </div>
                    <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                      <span className="text-gray-400">Rascunhos:</span>
                      <span className="font-mono font-bold text-white">{restorePreview.draftsCount}</span>
                    </div>
                    <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                      <span className="text-gray-400">Versões:</span>
                      <span className="font-mono font-bold text-white">{restorePreview.versionsCount}</span>
                    </div>
                    <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                      <span className="text-gray-400">Materiais:</span>
                      <span className="font-mono font-bold text-white">{restorePreview.materialConfigsCount ?? 0}</span>
                    </div>
                    <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                      <span className="text-gray-400">Perfis personalizados:</span>
                      <span className="font-mono font-bold text-white">{restorePreview.customLabelProfilesCount ?? 0}</span>
                    </div>
                    {restorePreview.printHistoryCount > 0 && (
                      <div className="flex justify-between bg-[#1a1a1a] px-2 py-1.5 rounded">
                        <span className="text-gray-400">Histórico:</span>
                        <span className="font-mono font-bold text-white">{restorePreview.printHistoryCount}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Relatório de Conflitos */}
                {(restorePreview.conflicts.templateNameCollisions.length > 0 ||
                  restorePreview.conflicts.templateIdCollisions.length > 0 ||
                  restorePreview.conflicts.personalIconNameCollisions.length > 0 ||
                  restorePreview.conflicts.personalIconIdCollisions.length > 0) && (
                  <div className="rounded border border-yellow-500/30 bg-yellow-900/20 p-2.5 text-yellow-200 text-[11px] space-y-1">
                    <p className="font-semibold">Conflitos de nomes/IDs detectados:</p>
                    {restorePreview.conflicts.templateNameCollisions.length > 0 && (
                      <p>
                        • {restorePreview.conflicts.templateNameCollisions.length} modelo(s) possuem nomes já existentes no banco.
                      </p>
                    )}
                    {restorePreview.conflicts.templateIdCollisions.length > 0 && (
                      <p>
                        • {restorePreview.conflicts.templateIdCollisions.length} modelo(s) possuem IDs já existentes no banco:{' '}
                        <span className="font-mono">
                          {formatCollisionIdPreview(restorePreview.conflicts.templateIdCollisions)}
                        </span>
                        .
                      </p>
                    )}
                    {restorePreview.conflicts.personalIconNameCollisions.length > 0 && (
                      <p>
                        • {restorePreview.conflicts.personalIconNameCollisions.length} ícone(s) possuem nomes já existentes na biblioteca.
                      </p>
                    )}
                    {restorePreview.conflicts.personalIconIdCollisions.length > 0 && (
                      <p>
                        • {restorePreview.conflicts.personalIconIdCollisions.length} ícone(s) possuem IDs já existentes na biblioteca:{' '}
                        <span className="font-mono">
                          {formatCollisionIdPreview(restorePreview.conflicts.personalIconIdCollisions)}
                        </span>
                        .
                      </p>
                    )}
                  </div>
                )}

                {/* Escolha do Modo de Restauração */}
                <div className="rounded border border-white/10 bg-[#222] p-3 space-y-2">
                  <span className="font-semibold text-gray-200 block border-b border-white/10 pb-1">
                    Como deseja restaurar?
                  </span>
                  <div className="space-y-2 pt-1">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="radio"
                        name="restore-mode"
                        value="add-copies"
                        checked={restoreMode === 'add-copies'}
                        disabled={busyRestore}
                        onChange={() => setRestoreMode('add-copies')}
                        className="mt-0.5 text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                      />
                      <div>
                        <span className="font-medium text-gray-200">Adicionar como novas cópias (Recomendado)</span>
                        <p className="text-[11px] text-gray-400">
                          Preserva 100% dos seus dados atuais. Novos IDs são gerados e itens conflitantes ganham o sufixo "(Cópia)".
                        </p>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="radio"
                        name="restore-mode"
                        value="replace"
                        checked={restoreMode === 'replace'}
                        disabled={busyRestore}
                        onChange={() => setRestoreMode('replace')}
                        className="mt-0.5 text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                      />
                      <div>
                        <span className="font-medium text-yellow-200">Substituir todos os dados atuais</span>
                        <p className="text-[11px] text-gray-400">
                          Substitui os dados atuais pelas versões do backup em uma única transação atômica.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Opções de inclusão na restauração */}
                {(restorePreview.printHistoryCount > 0 || restorePreview.hasRelayUrl) && (
                  <div className="rounded border border-white/10 bg-[#222] p-3 space-y-2">
                    <span className="font-semibold text-gray-200 block border-b border-white/10 pb-1">
                      Opções opcionais
                    </span>
                    {restorePreview.printHistoryCount > 0 && (
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={restoreIncludeHistory}
                          disabled={busyRestore}
                          onChange={(e) => setRestoreIncludeHistory(e.target.checked)}
                          className="mt-0.5 rounded border-white/20 bg-[#1a1a1a] text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                        />
                        <span className="text-gray-200">
                          Restaurar histórico de impressão ({restorePreview.printHistoryCount} registros)
                        </span>
                      </label>
                    )}
                    {restorePreview.hasRelayUrl && (
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={restoreIncludeRelay}
                          disabled={busyRestore}
                          onChange={(e) => setRestoreIncludeRelay(e.target.checked)}
                          className="mt-0.5 rounded border-white/20 bg-[#1a1a1a] text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                        />
                        <div className="min-w-0 space-y-0.5 break-words">
                          <span className="text-gray-200">
                            Restaurar endereço do relay ({restorePreview.relayUrl})
                          </span>
                          <p className="text-[10px] text-gray-400">
                            Apenas salva a URL configurada; não conecta nem imprime automaticamente.
                          </p>
                        </div>
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}

            {restoreError && (
              <div role="alert" className="rounded border border-red-500/30 bg-red-900/20 p-2.5 text-red-200">
                {restoreError}
              </div>
            )}

            {restoreSuccessInfo && (
              <div role="status" className="rounded border border-green-500/30 bg-green-900/20 p-2.5 text-green-200 space-y-1">
                <p className="font-semibold">Restauração concluída com sucesso!</p>
                <p className="text-[11px] text-gray-300">
                  {restoreSuccessInfo.templates} modelo(s) e {restoreSuccessInfo.icons} ícone(s) restaurados em modo{' '}
                  <span className="text-white font-medium">
                    {restoreSuccessInfo.mode === 'add-copies' ? 'novas cópias' : 'substituição'}
                  </span>.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
      {confirmReplaceOpen && restorePackage && exportSummary && (
        <ConfirmDialog
          title="Confirmar substituição total"
          confirmLabel={busyRestore ? 'Restaurando dados...' : 'Confirmar substituição'}
          cancelLabel={ptBR.common.cancel}
          confirmVariant="danger"
          canClose={!busyRestore}
          onCancel={() => setConfirmReplaceOpen(false)}
          onConfirm={() => void handleExecuteRestore()}
        >
          <p>
            Esta ação substituirá permanentemente{' '}
            <span className="font-mono text-white">{exportSummary.templatesCount}</span> modelos locais,{' '}
            <span className="font-mono text-white">{exportSummary.personalIconsCount}</span> ícones,{' '}
            <span className="font-mono text-white">{exportSummary.draftsCount}</span> rascunhos,{' '}
            <span className="font-mono text-white">{exportSummary.versionsCount}</span> versões,{' '}
            <span className="font-mono text-white">{exportSummary.materialConfigsCount}</span> materiais e{' '}
            <span className="font-mono text-white">{exportSummary.customLabelProfilesCount ?? 0}</span> perfis personalizados
            {restoreFilename ? (
              <>
                {' '}pelo conteúdo de{' '}
                <span className="font-mono text-white [overflow-wrap:anywhere]">{restoreFilename}</span>
              </>
            ) : null}
            .
          </p>
        </ConfirmDialog>
      )}
    </Modal>
  )
}
