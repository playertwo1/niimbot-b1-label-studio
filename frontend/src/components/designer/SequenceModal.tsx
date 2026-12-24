import { useId, useRef, useState, useMemo } from 'react'
import type { Variable } from '../../types/project'
import type { SequenceApplyMode, SequenceOptions } from '../../types/sequence'
import {
  MAX_SEQUENCE_COUNT,
  generateSequenceValues,
  previewSequence,
  validateSequenceOptions,
} from '../../lib/sequence-generator'
import { Input } from '../ui/Input'
import { Modal, ModalActionFooter } from '../ui/Modal'
import { NumericDraftInput, type NumericDraftInputHandle } from '../ui/NumericDraftInput'
import { Select } from '../ui/Select'

interface SequenceModalProps {
  existingVariables: Variable[]
  existingRowCount: number
  onClose: () => void
  onApply: (
    sequenceValues: string[],
    targetVariable: string,
    mode: SequenceApplyMode,
  ) => void
}

export function SequenceModal({
  existingVariables,
  existingRowCount,
  onClose,
  onApply,
}: SequenceModalProps) {
  const formId = useId()
  const targetVarId = `${formId}-target-var`
  const prefixId = `${formId}-prefix`
  const suffixId = `${formId}-suffix`
  const startId = `${formId}-start`
  const stepId = `${formId}-step`
  const countId = `${formId}-count`
  const minDigitsId = `${formId}-min-digits`
  const defaultVar = existingVariables[0]?.name ?? 'codigo'

  const [isCustomVar, setIsCustomVar] = useState(existingVariables.length === 0)
  const [selectedVar, setSelectedVar] = useState(defaultVar)
  const [customVar, setCustomVar] = useState(existingVariables.length === 0 ? 'codigo' : '')

  const [prefix, setPrefix] = useState('CABO-')
  const [suffix, setSuffix] = useState('')
  const [start, setStart] = useState<number>(1)
  const [step, setStep] = useState<number>(1)
  const [count, setCount] = useState<number>(50)
  const [minDigits, setMinDigits] = useState<number>(3)
  const startInputRef = useRef<NumericDraftInputHandle>(null)
  const stepInputRef = useRef<NumericDraftInputHandle>(null)
  const countInputRef = useRef<NumericDraftInputHandle>(null)
  const minDigitsInputRef = useRef<NumericDraftInputHandle>(null)

  const [mode, setMode] = useState<SequenceApplyMode>(existingRowCount > 0 ? 'append' : 'replace')
  const [confirmReplace, setConfirmReplace] = useState(false)

  const targetVariable = isCustomVar ? customVar.trim() : selectedVar.trim()

  const currentOpts: SequenceOptions = {
    targetVariable,
    prefix,
    suffix,
    start,
    step,
    count,
    minDigits,
  }

  const validation = useMemo(() => validateSequenceOptions(currentOpts), [currentOpts])

  const preview = useMemo(() => {
    if (!validation.valid) return null
    return previewSequence(currentOpts)
  }, [currentOpts, validation.valid])

  const handleGenerate = () => {
    const committedStart = startInputRef.current ? startInputRef.current.commit() : start
    const committedStep = stepInputRef.current ? stepInputRef.current.commit() : step
    const committedCount = countInputRef.current ? countInputRef.current.commit() : count
    const committedMinDigits = minDigitsInputRef.current ? minDigitsInputRef.current.commit() : minDigits
    const committedOpts: SequenceOptions = {
      targetVariable,
      prefix,
      suffix,
      start: committedStart,
      step: committedStep,
      count: committedCount,
      minDigits: committedMinDigits,
    }
    const committedValidation = validateSequenceOptions(committedOpts)
    if (!committedValidation.valid) return
    if (existingRowCount > 0 && mode === 'replace' && !confirmReplace) {
      setConfirmReplace(true)
      return
    }

    const values = generateSequenceValues(committedOpts)
    onApply(values, targetVariable, mode)
    onClose()
  }

  const modalFooter = (
    <ModalActionFooter
      onCancel={onClose}
      onConfirm={handleGenerate}
      confirmDisabled={
        !validation.valid ||
        (existingRowCount > 0 && mode === 'replace' && !confirmReplace)
      }
      confirmLabel={
        existingRowCount > 0 && mode === 'replace' && !confirmReplace
          ? 'Confirmar substituição'
          : 'Gerar sequência'
      }
    />
  )

  return (
    <Modal
      title="🔢 Gerador de Numeração Sequencial"
      onClose={onClose}
      size="lg"
      dialogClassName="bg-[#222] border border-white/10 text-gray-200"
      bodyClassName="p-5"
      footer={modalFooter}
    >
      <div className="space-y-4 text-xs">
        {/* Target variable selection */}
        <div>
          <label htmlFor={targetVarId} className="block text-gray-400 font-medium mb-1">
            Variável de destino no lote:
          </label>
          {existingVariables.length > 0 && !isCustomVar ? (
            <div className="flex gap-2">
              <Select
                size="sm"
                id={targetVarId}
                value={selectedVar}
                onChange={(e) => setSelectedVar(e.target.value)}
                className="flex-1 bg-[#181818] px-2.5 py-1.5"
              >
                {existingVariables.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </Select>
              <button
                type="button"
                onClick={() => setIsCustomVar(true)}
                className="px-2.5 py-1.5 bg-[#333] hover:bg-[#444] text-gray-300 rounded border border-control transition-colors"
                title="Criar nova variável"
              >
                + Nova
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Input
                size="sm"
                id={targetVarId}
                type="text"
                value={customVar}
                onChange={(e) => setCustomVar(e.target.value)}
                placeholder="Nome da variável (ex: codigo, serial)"
                className="flex-1 bg-[#181818] px-2.5 py-1.5 font-mono"
              />
              {existingVariables.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsCustomVar(false)}
                  className="px-2.5 py-1.5 bg-[#333] hover:bg-[#444] text-gray-300 rounded border border-control transition-colors"
                >
                  Existentes
                </button>
              )}
            </div>
          )}
        </div>

        {/* Affixes */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={prefixId} className="block text-gray-400 mb-1">Prefixo (opcional):</label>
            <Input
              size="sm"
              id={prefixId}
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder="Ex: CABO-"
              className="w-full bg-[#181818] px-2.5 py-1.5 font-mono"
            />
          </div>
          <div>
            <label htmlFor={suffixId} className="block text-gray-400 mb-1">Sufixo (opcional):</label>
            <Input
              size="sm"
              id={suffixId}
              type="text"
              value={suffix}
              onChange={(e) => setSuffix(e.target.value)}
              placeholder="Ex: -A"
              className="w-full bg-[#181818] px-2.5 py-1.5 font-mono"
            />
          </div>
        </div>

        {/* Range & increment */}
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor={startId} className="block text-gray-400 mb-1">Início:</label>
            <NumericDraftInput
              ref={startInputRef}
              size="sm"
              id={startId}
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              allowNegative={false}
              normalize={Math.floor}
              value={start}
              onCommit={setStart}
              className="w-full bg-[#181818] px-2.5 py-1.5 font-mono"
            />
          </div>
          <div>
            <label htmlFor={stepId} className="block text-gray-400 mb-1">Incremento (+):</label>
            <NumericDraftInput
              ref={stepInputRef}
              size="sm"
              id={stepId}
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              allowNegative={false}
              normalize={Math.floor}
              value={step}
              onCommit={setStep}
              className="w-full bg-[#181818] px-2.5 py-1.5 font-mono"
            />
          </div>
          <div>
            <label htmlFor={countId} className="block text-gray-400 mb-1">Quantidade (máx {MAX_SEQUENCE_COUNT}):</label>
            <NumericDraftInput
              ref={countInputRef}
              size="sm"
              id={countId}
              min={1}
              max={MAX_SEQUENCE_COUNT}
              allowNegative={false}
              normalize={Math.floor}
              value={count}
              onCommit={setCount}
              className="w-full bg-[#181818] px-2.5 py-1.5 font-mono"
            />
          </div>
        </div>

        {/* Padding / digits */}
        <div>
          <label htmlFor={minDigitsId} className="block text-gray-400 mb-1">
            Mínimo de dígitos (preenche com zeros à esquerda):
          </label>
          <NumericDraftInput
            ref={minDigitsInputRef}
            size="sm"
            id={minDigitsId}
            min={0}
            max={10}
            allowNegative={false}
            normalize={Math.floor}
            value={minDigits}
            onCommit={setMinDigits}
            className="w-32 bg-[#181818] px-2.5 py-1.5 font-mono"
          />
          <span className="ml-2 text-ink-muted text-[11px]">
            Ex: 3 dígitos formata &quot;1&quot; como &quot;001&quot;
          </span>
        </div>

        {/* Live Preview Card */}
        <div className="bg-[#181818] border border-white/10 rounded p-3">
          <div className="text-gray-400 font-semibold mb-2 flex items-center justify-between">
            <span>Prévia da Sequência:</span>
            {preview && (
              <span className="text-accent-fg font-mono font-normal">
                {preview.count} etiquetas
              </span>
            )}
          </div>

          {preview ? (
            <div className="space-y-1 font-mono text-sm">
              <div className="flex items-center justify-between bg-[#111] px-2.5 py-1.5 rounded">
                <span className="text-ink-muted text-xs">Primeira:</span>
                <span className="text-green-400 font-bold">{preview.first}</span>
              </div>
              {preview.count > 1 && (
                <div className="flex items-center justify-between bg-[#111] px-2.5 py-1.5 rounded">
                  <span className="text-ink-muted text-xs">Última:</span>
                  <span className="text-green-400 font-bold">{preview.last}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="text-amber-400 text-xs">
              {validation.errors[0] ?? 'Parâmetros inválidos.'}
            </div>
          )}
        </div>

        {/* Mode when rows already exist */}
        {existingRowCount > 0 && (
          <div className="bg-[#1c1c1c] border border-white/10 rounded p-3 space-y-2">
            <span className="text-gray-300 font-semibold block">
              O lote atual já possui {existingRowCount} linhas:
            </span>
            <div className="flex gap-4">
              <label className="flex items-center gap-1.5 cursor-pointer text-gray-300">
                <input
                  type="radio"
                  name="seq-mode"
                  checked={mode === 'append'}
                  onChange={() => {
                    setMode('append')
                    setConfirmReplace(false)
                  }}
                />
                <span>Adicionar ao final (+{count})</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-gray-300">
                <input
                  type="radio"
                  name="seq-mode"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                />
                <span>Substituir linhas existentes</span>
              </label>
            </div>

            {mode === 'replace' && (
              <div className="mt-2 p-2 bg-red-950/40 border border-red-500/30 rounded text-red-200 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmReplace}
                    onChange={(e) => setConfirmReplace(e.target.checked)}
                  />
                  <span>Confirmo a substituição de todas as {existingRowCount} linhas existentes por esta sequência.</span>
                </label>
              </div>
            )}
          </div>
        )}

        {/* Error messages if any */}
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
