import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { listPersonalIcons } from '../../lib/db'
import type { PersonalIcon, ImageB1Preparation } from '../../types/icon'
import type { IconGenerationMetadata } from '../../lib/icon-prompt'
import { buildLabelCompositionIconPrompt, buildLabelCompositionPrompt, parseLabelComposition } from '../../lib/label-compose'
import { Select } from '../ui/Select'
import { Textarea } from '../ui/Textarea'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

export type ComposeIconInput =
  | File
  | {
      dataUrl: string
      name: string
      b1Preparation?: ImageB1Preparation
      iconGeneration?: IconGenerationMetadata
    }

interface LabelComposeModalProps {
  profileName: string
  width: number
  height: number
  onInsert: (json: string, iconInputs: ComposeIconInput[]) => Promise<void>
  onClose: () => void
}

export function LabelComposeModal({ profileName, width, height, onInsert, onClose }: LabelComposeModalProps) {
  const { dialogRef } = useDialogAccessibility<HTMLElement>({ onClose })
  const [description, setDescription] = useState('')
  const [json, setJson] = useState('')
  const [iconInputs, setIconInputs] = useState<Array<ComposeIconInput | null>>([])
  const [personalIcons, setPersonalIcons] = useState<PersonalIcon[]>([])
  const [feedback, setFeedback] = useState('')
  const [iconPromptFeedback, setIconPromptFeedback] = useState<Record<number, string>>({})
  const [actionError, setActionError] = useState('')
  const [isInserting, setIsInserting] = useState(false)

  useEffect(() => {
    void listPersonalIcons()
      .then(setPersonalIcons)
      .catch(() => {})
  }, [])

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
  const selectedInputs = iconInputs.slice(0, iconCount)
  const canInsert =
    !!validation.composition && selectedInputs.length === iconCount && selectedInputs.every((input) => input !== null) && !isInserting

  const handleCopyPrompt = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard indisponível')
      await navigator.clipboard.writeText(prompt)
      setFeedback('Prompt copiado. Use-o no ChatGPT fora do app.')
    } catch {
      setFeedback('Cópia indisponível. Selecione e copie o prompt exibido abaixo.')
    }
  }

  const handleCopyIconPrompt = async (iconPrompt: string, index: number) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard indisponível')
      await navigator.clipboard.writeText(iconPrompt)
      setIconPromptFeedback((previous) => ({
        ...previous,
        [index]: 'Prompt do PNG copiado. Cole-o no ChatGPT fora do app.',
      }))
    } catch {
      setIconPromptFeedback((previous) => ({
        ...previous,
        [index]: 'Cópia indisponível. Abra “Ver prompt do PNG” para selecionar e copiar manualmente.',
      }))
    }
  }

  const handleJsonChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setJson(event.target.value)
    setIconInputs([])
    setIconPromptFeedback({})
    setActionError('')
  }

  const handleFileChange = (index: number, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0] ?? null
    event.currentTarget.value = ''
    setIconInputs((previous) => {
      const next = Array.from({ length: iconCount }, (_, slot) => previous[slot] ?? null)
      next[index] = file
      return next
    })
    setActionError('')
  }

  const handlePersonalIconChange = (index: number, iconId: string) => {
    const selected = personalIcons.find((item) => item.id === iconId)
    setIconInputs((previous) => {
      const next = Array.from({ length: iconCount }, (_, slot) => previous[slot] ?? null)
      next[index] = selected
        ? {
            dataUrl: selected.originalPng,
            name: selected.name,
            b1Preparation: {
              crop: { x: 0, y: 0, width: 1, height: 1 },
              threshold: selected.processingParameters?.threshold ?? 128,
              thickening: selected.processingParameters?.thickening ?? 0,
            },
            iconGeneration: selected.generation,
          }
        : null
      return next
    })
    setActionError('')
  }

  const handleInsert = async () => {
    if (!canInsert) return
    const inputs = selectedInputs.filter((input): input is ComposeIconInput => input !== null)
    setIsInserting(true)
    setActionError('')
    try {
      await onInsert(json, inputs)
      onClose()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível inserir. Revise os PNGs e tente novamente.')
    } finally {
      setIsInserting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="label-compose-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-white/10 bg-[#1a1a1a] text-white shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#2a2a2a] px-4 py-3">
          <div>
            <h2 id="label-compose-title" className="text-sm font-semibold">
              Compor etiqueta com ChatGPT
            </h2>
            <p className="mt-1 text-[11px] text-gray-400">
              {profileName} · canvas {width} × {height} px
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 items-center justify-center rounded text-xl text-gray-400 hover:bg-white/10 hover:text-white"
          >
            ×
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          <ol className="list-decimal space-y-1 pl-5 text-gray-300">
            <li>Descreva a etiqueta e copie o prompt completo de composição.</li>
            <li>
              Cole-o uma vez no ChatGPT fora do app. Ele deve retornar um bloco JSON puro de layout e anexar um PNG gerado para cada slot de
              ícone, identificados pela ordem e descrição.
            </li>
            <li>
              Copie somente o bloco JSON puro (sem cercas Markdown ou texto ao redor) e cole-o aqui; o app valida o layout e identifica os
              slots de PNG. Os anexos nunca fazem parte do JSON.
            </li>
            <li>
              Salve manualmente cada PNG anexado na resposta e importe-o no slot correspondente, conferindo a ordem/descrição indicada.
            </li>
            <li>
              Se o ChatGPT não gerar ou anexar algum PNG, use o prompt alternativo desse slot para pedir a imagem, salve-a e importe-a aqui.
            </li>
          </ol>
          <p className="text-ink-muted">
            O app não chama o ChatGPT nem qualquer serviço externo. O prompt principal solicita JSON e PNGs no mesmo uso; geração, anexos e
            salvamento acontecem manualmente no ChatGPT externo.
          </p>

          <label className="block text-gray-300">
            Descrição da etiqueta
            <Textarea
              size="sm"
              value={description}
              maxLength={500}
              rows={2}
              onChange={(event) => {
                setDescription(event.target.value)
                setFeedback('')
              }}
              placeholder="Ex.: etiqueta para carregador USB-C, com raio e texto CARREGADOR"
              className="mt-1 w-full resize-y bg-[#111] py-1.5"
            />
            <span className="mt-1 block text-right text-[10px] text-ink-muted">{description.length}/500</span>
          </label>

          <div>
            <button
              type="button"
              disabled={!prompt}
              onClick={() => void handleCopyPrompt()}
              aria-label="Copiar prompt de composição e geração de PNGs"
              title="Copiar prompt de composição e geração de PNGs"
              className="rounded bg-accent px-3 py-2 font-medium text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
            >
              Copiar prompt completo
            </button>
            {feedback && (
              <span role="status" aria-live="polite" className="ml-2 text-gray-300">
                {feedback}
              </span>
            )}
            {prompt && (
              <details className="mt-2">
                <summary className="cursor-pointer text-gray-400">Ver prompt</summary>
                <Textarea
                  size="sm"
                  readOnly
                  rows={7}
                  value={prompt}
                  className="mt-2 w-full border-white/10 bg-[#111] py-1.5 font-mono text-[11px] leading-relaxed text-gray-200"
                />
              </details>
            )}
          </div>

          <label className="block text-gray-300">
            JSON da composição
            <Textarea
              size="sm"
              value={json}
              onChange={handleJsonChange}
              rows={9}
              spellCheck={false}
              placeholder="Cole aqui o JSON puro, sem cercas Markdown."
              className="mt-1 w-full resize-y bg-[#111] py-1.5 font-mono text-[11px] leading-relaxed"
            />
          </label>

          {validation.error && (
            <p role="alert" className="rounded border border-red-500/40 bg-red-950/30 p-2 text-red-200">
              {validation.error}
            </p>
          )}
          {validation.composition && (
            <p role="status" className="text-emerald-300">
              JSON validado: {validation.composition.objects.length} objetos e {iconCount} slots de PNG.
            </p>
          )}

          {validation.composition?.objects
            .filter((object) => object.type === 'icon')
            .map((object, index) => {
              const slotId = `label-icon-png-${index}`
              const iconPrompt = buildLabelCompositionIconPrompt({
                description: object.description,
                width: object.width,
                height: object.height,
              })
              return (
                <section
                  key={`${index}-${object.x}-${object.y}-${object.width}-${object.height}`}
                  role="group"
                  aria-label={`Slot ${index + 1} de PNG: ${object.description}`}
                  className="space-y-2 rounded border border-white/10 bg-[#222] p-3"
                >
                  <div>
                    <p className="font-medium text-gray-200">
                      Slot de PNG {index + 1}: {object.description}
                    </p>
                    <p className="mt-1 text-[10px] text-ink-muted">
                      Área do ícone no layout: {object.width} × {object.height} px.
                    </p>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => void handleCopyIconPrompt(iconPrompt, index)}
                      aria-label={`Copiar prompt alternativo do PNG para ${object.description}`}
                      title={`Prompt alternativo para gerar o PNG do slot ${index + 1}: ${object.description}`}
                      className="rounded border border-white/15 bg-[#333] px-3 py-2 font-medium text-gray-100 hover:bg-[#444]"
                    >
                      Copiar prompt alternativo do PNG
                    </button>
                    {iconPromptFeedback[index] && (
                      <p role="status" aria-live="polite" className="mt-1 text-[10px] text-gray-400">
                        {iconPromptFeedback[index]}
                      </p>
                    )}
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[10px] text-gray-400">Ver prompt do PNG para cópia manual</summary>
                      <Textarea
                        size="sm"
                        readOnly
                        rows={6}
                        value={iconPrompt}
                        aria-label={`Prompt manual do PNG para ${object.description}`}
                        className="mt-2 w-full border-white/10 bg-[#111] py-1.5 font-mono text-[10px] leading-relaxed text-gray-200"
                      />
                    </details>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label htmlFor={slotId} className="block text-gray-300">
                        Importar PNG local para este slot
                      </label>
                      <input
                        id={slotId}
                        type="file"
                        accept="image/png,.png"
                        onChange={(event) => handleFileChange(index, event)}
                        className="mt-1 block w-full rounded border border-white/10 bg-[#111] p-2 text-[11px] text-gray-200 file:mr-3 file:rounded file:border-0 file:bg-[#333] file:px-2 file:py-1 file:text-gray-100"
                      />
                    </div>
                    {personalIcons.length > 0 && (
                      <div>
                        <label htmlFor={`${slotId}-personal`} className="block text-[11px] text-gray-400">
                          Ou escolher de Meus ícones
                        </label>
                        <Select
                          size="sm"
                          id={`${slotId}-personal`}
                          value={
                            iconInputs[index] && !(iconInputs[index] instanceof File)
                              ? (personalIcons.find((item) => item.originalPng === (iconInputs[index] as { dataUrl: string }).dataUrl)
                                  ?.id ?? '')
                              : ''
                          }
                          onChange={(event) => handlePersonalIconChange(index, event.target.value)}
                          className="mt-1 block w-full border-white/10 bg-[#111] py-1.5"
                        >
                          <option value="">Selecionar ícone da biblioteca…</option>
                          {personalIcons.map((pi) => (
                            <option key={pi.id} value={pi.id}>
                              {pi.name} ({pi.width}×{pi.height} px)
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}
                    <span className="mt-1 block text-[10px] text-gray-400">
                      {iconInputs[index]
                        ? `Selecionado: ${iconInputs[index]?.name}`
                        : 'Depois de salvar o PNG manualmente ou selecionar da biblioteca, defina o ícone deste slot.'}
                    </span>
                  </div>
                </section>
              )
            })}

          {actionError && (
            <p role="alert" className="rounded border border-red-500/40 bg-red-950/30 p-2 text-red-200">
              {actionError}
            </p>
          )}
          {json.trim() && !validation.error && validation.composition && iconCount > 0 && (
            <p className="text-[10px] text-ink-muted">Se alterar o JSON, selecione novamente os PNGs dos ícones.</p>
          )}
        </div>

        <footer className="flex shrink-0 justify-end gap-2 border-t border-white/10 px-4 py-3">
          <button type="button" onClick={onClose} className="rounded border border-control px-3 py-2 text-gray-200 hover:bg-white/10">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canInsert}
            onClick={() => void handleInsert()}
            className="rounded bg-accent px-3 py-2 font-medium text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isInserting ? 'Validando PNGs…' : 'Inserir objetos no canvas'}
          </button>
        </footer>
      </section>
    </div>
  )
}
