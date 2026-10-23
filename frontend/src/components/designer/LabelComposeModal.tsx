import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import {
  buildLabelCompositionPrompt,
  parseLabelComposition,
} from '../../lib/label-compose'

interface LabelComposeModalProps {
  profileName: string
  width: number
  height: number
  onInsert: (json: string, iconFiles: File[]) => Promise<void>
  onClose: () => void
}

export function LabelComposeModal({
  profileName,
  width,
  height,
  onInsert,
  onClose,
}: LabelComposeModalProps) {
  const [description, setDescription] = useState('')
  const [json, setJson] = useState('')
  const [iconFiles, setIconFiles] = useState<Array<File | null>>([])
  const [feedback, setFeedback] = useState('')
  const [actionError, setActionError] = useState('')
  const [isInserting, setIsInserting] = useState(false)

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [onClose])

  const prompt = useMemo(() => {
    try {
      return buildLabelCompositionPrompt({ description, profileName, width, height })
    } catch {
      return ''
    }
  }, [description, profileName, width, height])

  const validation = useMemo(() => {
    if (!json.trim()) return { composition: null, error: '' }
    try {
      return { composition: parseLabelComposition(json, { width, height }), error: '' }
    } catch (error) {
      return {
        composition: null,
        error: error instanceof Error ? error.message : 'JSON inválido. Revise a resposta e tente novamente.',
      }
    }
  }, [json, width, height])

  const iconCount = validation.composition?.objects.filter((object) => object.type === 'icon').length ?? 0
  const selectedFiles = iconFiles.slice(0, iconCount)
  const canInsert = !!validation.composition
    && selectedFiles.length === iconCount
    && selectedFiles.every((file) => file !== null)
    && !isInserting

  const handleCopyPrompt = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard indisponível')
      await navigator.clipboard.writeText(prompt)
      setFeedback('Prompt copiado. Use-o no ChatGPT fora do app.')
    } catch {
      setFeedback('Cópia indisponível. Selecione e copie o prompt exibido abaixo.')
    }
  }

  const handleJsonChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setJson(event.target.value)
    setIconFiles([])
    setActionError('')
  }

  const handleFileChange = (index: number, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0] ?? null
    event.currentTarget.value = ''
    setIconFiles((previous) => {
      const next = Array.from({ length: iconCount }, (_, slot) => previous[slot] ?? null)
      next[index] = file
      return next
    })
    setActionError('')
  }

  const handleInsert = async () => {
    if (!canInsert) return
    const files = selectedFiles.filter((file): file is File => file !== null)
    setIsInserting(true)
    setActionError('')
    try {
      await onInsert(json, files)
      onClose()
    } catch (error) {
      setActionError(error instanceof Error
        ? error.message
        : 'Não foi possível inserir. Revise os PNGs e tente novamente.')
    } finally {
      setIsInserting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="label-compose-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-white/10 bg-[#1a1a1a] text-white shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#2a2a2a] px-4 py-3">
          <div>
            <h2 id="label-compose-title" className="text-sm font-semibold">Compor etiqueta com ChatGPT</h2>
            <p className="mt-1 text-[11px] text-gray-400">{profileName} · canvas {width} × {height} px</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 items-center justify-center rounded text-xl text-gray-400 hover:bg-white/10 hover:text-white"
          >
            ×
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          <p className="text-gray-300">Descreva a etiqueta, copie o prompt para usar no ChatGPT fora do app e cole aqui o JSON retornado. O app não chama serviços externos.</p>

          <label className="block text-gray-300">
            Descrição da etiqueta
            <textarea
              value={description}
              maxLength={500}
              rows={2}
              onChange={(event) => { setDescription(event.target.value); setFeedback('') }}
              placeholder="Ex.: etiqueta para carregador USB-C, com raio e texto CARREGADOR"
              className="mt-1 w-full resize-y rounded border border-white/10 bg-[#111] px-2 py-1.5 text-white placeholder-gray-500 focus:border-blue-500 focus:outline-none"
            />
            <span className="mt-1 block text-right text-[10px] text-gray-500">{description.length}/500</span>
          </label>

          <div>
            <button
              type="button"
              disabled={!prompt}
              onClick={() => void handleCopyPrompt()}
              className="rounded bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Copiar prompt
            </button>
            {feedback && <span role="status" aria-live="polite" className="ml-2 text-gray-300">{feedback}</span>}
            {prompt && (
              <details className="mt-2">
                <summary className="cursor-pointer text-gray-400">Ver prompt</summary>
                <textarea
                  readOnly
                  rows={7}
                  value={prompt}
                  className="mt-2 w-full rounded border border-white/10 bg-[#111] px-2 py-1.5 font-mono text-[11px] leading-relaxed text-gray-200"
                />
              </details>
            )}
          </div>

          <label className="block text-gray-300">
            JSON da composição
            <textarea
              value={json}
              onChange={handleJsonChange}
              rows={9}
              spellCheck={false}
              placeholder="Cole aqui o JSON puro, sem cercas Markdown."
              className="mt-1 w-full resize-y rounded border border-white/10 bg-[#111] px-2 py-1.5 font-mono text-[11px] leading-relaxed text-white placeholder-gray-500 focus:border-blue-500 focus:outline-none"
            />
          </label>

          {validation.error && <p role="alert" className="rounded border border-red-500/40 bg-red-950/30 p-2 text-red-200">{validation.error}</p>}
          {validation.composition && (
            <p role="status" className="text-emerald-300">
              JSON validado: {validation.composition.objects.length} objetos e {iconCount} slots de PNG.
            </p>
          )}

          {validation.composition?.objects.filter((object) => object.type === 'icon').map((object, index) => (
            <label key={`${index}-${object.x}-${object.y}-${object.width}-${object.height}`} className="block text-gray-300">
              PNG para o ícone {index + 1}: {object.description}
              <input
                type="file"
                accept="image/png,.png"
                onChange={(event) => handleFileChange(index, event)}
                className="mt-1 block w-full rounded border border-white/10 bg-[#111] p-2 text-[11px] text-gray-200 file:mr-3 file:rounded file:border-0 file:bg-[#333] file:px-2 file:py-1 file:text-gray-100"
              />
              <span className="mt-1 block text-[10px] text-gray-500">
                {iconFiles[index]?.name ?? 'Selecione um PNG separado para este slot.'}
              </span>
            </label>
          ))}

          {actionError && <p role="alert" className="rounded border border-red-500/40 bg-red-950/30 p-2 text-red-200">{actionError}</p>}
          {json.trim() && !validation.error && validation.composition && iconCount > 0 && (
            <p className="text-[10px] text-gray-500">Se alterar o JSON, selecione novamente os PNGs dos ícones.</p>
          )}
        </div>

        <footer className="flex shrink-0 justify-end gap-2 border-t border-white/10 px-4 py-3">
          <button type="button" onClick={onClose} className="rounded border border-white/15 px-3 py-2 text-gray-200 hover:bg-white/10">Cancelar</button>
          <button
            type="button"
            disabled={!canInsert}
            onClick={() => void handleInsert()}
            className="rounded bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isInserting ? 'Validando PNGs…' : 'Inserir objetos no canvas'}
          </button>
        </footer>
      </section>
    </div>
  )
}
