import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { BitmapPreview } from './BitmapPreview'
import { listPersonalIcons } from '../../lib/db'
import type { PersonalIcon } from '../../types/icon'
import type { LabelCanvasNodeDraft } from '../../lib/label-compose'
import { QUICK_LABEL_LAYOUTS, QUICK_LABEL_PROFILE_ID, createQuickLabelOption, readQuickLabelIcon } from '../../lib/quick-label'
import type { QuickLabelIcon, QuickLabelLayoutId, QuickLabelOption } from '../../lib/quick-label'
import { getProfileById } from '../../types/label'
import { IconButton } from '../ui/IconButton'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { useDialogAccessibility } from '../ui/useDialogAccessibility'

interface QuickLabelModalProps {
  onCreate: (title: string, nodes: LabelCanvasNodeDraft[]) => Promise<void>
  onClose: () => void
}

const simpleProfile = getProfileById(QUICK_LABEL_PROFILE_ID)

interface QuickLabelPreviewSnapshot {
  revision: number
  options?: QuickLabelOption[]
  error?: string
}

export function QuickLabelModal({ onCreate, onClose }: QuickLabelModalProps) {
  const [title, setTitle] = useState('')
  const [complement, setComplement] = useState('')
  const [icon, setIcon] = useState<QuickLabelIcon | null>(null)
  const [iconName, setIconName] = useState('')
  const [iconError, setIconError] = useState('')
  const [personalIcons, setPersonalIcons] = useState<PersonalIcon[]>([])
  const [isReadingIcon, setIsReadingIcon] = useState(false)

  useEffect(() => {
    void listPersonalIcons()
      .then(setPersonalIcons)
      .catch(() => {})
  }, [])
  const [step, setStep] = useState<'fields' | 'options'>('fields')
  const [selectedLayout, setSelectedLayout] = useState<QuickLabelLayoutId>('icon-left')
  const [fieldsRevision, setFieldsRevision] = useState(0)
  const [previewSnapshot, setPreviewSnapshot] = useState<QuickLabelPreviewSnapshot | null>(null)
  const [isPreparing, setIsPreparing] = useState(false)
  const [isApplyingFit, setIsApplyingFit] = useState(false)
  const [actionError, setActionError] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const fieldsRevisionRef = useRef(0)
  const isCreatingRef = useRef(false)
  const onCloseRef = useRef(onClose)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const optionsFocusRef = useRef<HTMLButtonElement>(null)

  onCloseRef.current = onClose

  const invalidatePreview = () => {
    const nextRevision = fieldsRevisionRef.current + 1
    fieldsRevisionRef.current = nextRevision
    setFieldsRevision(nextRevision)
  }

  const requestClose = () => {
    if (!isCreatingRef.current) onCloseRef.current()
  }

  const { dialogRef, titleId } = useDialogAccessibility<HTMLElement>({
    onClose: requestClose,
    canClose: !isCreating,
  })

  useEffect(() => {
    if (step === 'fields') titleInputRef.current?.focus()
    else optionsFocusRef.current?.focus()
  }, [step])

  useEffect(() => {
    if (step !== 'options') return
    let cancelled = false
    const requestedRevision = fieldsRevision
    setIsPreparing(true)
    setActionError('')

    Promise.all(QUICK_LABEL_LAYOUTS.map((layout) => createQuickLabelOption({ title, complement, icon }, layout.id)))
      .then((nextOptions) => {
        if (cancelled || requestedRevision !== fieldsRevisionRef.current) return
        setPreviewSnapshot({ revision: requestedRevision, options: nextOptions })
      })
      .catch((error: unknown) => {
        if (cancelled || requestedRevision !== fieldsRevisionRef.current) return
        setPreviewSnapshot({
          revision: requestedRevision,
          options: [],
          error: error instanceof Error ? error.message : 'Não foi possível gerar as prévias locais.',
        })
      })
      .finally(() => {
        if (!cancelled && requestedRevision === fieldsRevisionRef.current) setIsPreparing(false)
      })

    return () => {
      cancelled = true
    }
  }, [step, title, complement, icon, fieldsRevision])

  const hasCurrentPreview = previewSnapshot?.revision === fieldsRevision
  const options = hasCurrentPreview ? (previewSnapshot.options ?? []) : []
  const previewError = hasCurrentPreview ? (previewSnapshot.error ?? '') : ''
  const isCurrentPreparing = step === 'options' && (!hasCurrentPreview || isPreparing)

  const handleIconChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    setIconError('')
    setIsReadingIcon(true)
    try {
      const loaded = await readQuickLabelIcon(file)
      invalidatePreview()
      setIcon(loaded.icon)
      setIconName(loaded.name)
    } catch (error) {
      setIconError(error instanceof Error ? error.message : 'Não foi possível carregar o PNG.')
    } finally {
      setIsReadingIcon(false)
    }
  }

  const handleContinue = () => {
    if (!title.trim()) {
      setActionError('O título é obrigatório. Digite um título para continuar.')
      return
    }
    if (title.length > 160) {
      setActionError('O título deve ter no máximo 160 caracteres.')
      return
    }
    if (complement.length > 160) {
      setActionError('O complemento deve ter no máximo 160 caracteres.')
      return
    }
    if (isReadingIcon) {
      setActionError('Aguarde o carregamento do ícone antes de continuar.')
      return
    }
    setActionError('')
    setStep('options')
  }

  const handleApplyTextFit = async (option: QuickLabelOption) => {
    const requestedRevision = fieldsRevisionRef.current
    const fontSizesByNodeIndex = Object.fromEntries(
      option.textFitSuggestions.flatMap(({ nodeIndex, sourceFontSize, result }) =>
        result.status === 'fit' && result.fontSize < sourceFontSize ? [[nodeIndex, result.fontSize]] : []
      )
    )
    if (Object.keys(fontSizesByNodeIndex).length === 0) return

    const fields = { title, complement, icon }
    setIsApplyingFit(true)
    setActionError('')
    try {
      const updated = await createQuickLabelOption(fields, option.id, fontSizesByNodeIndex)
      if (requestedRevision !== fieldsRevisionRef.current) return
      setPreviewSnapshot((current) =>
        current?.revision === requestedRevision
          ? {
              ...current,
              options: (current.options ?? []).map((candidate) => (candidate.id === option.id ? updated : candidate)),
            }
          : current
      )
      setSelectedLayout(option.id)
    } catch (error) {
      if (requestedRevision === fieldsRevisionRef.current) {
        setActionError(error instanceof Error ? error.message : 'Não foi possível preparar a sugestão de texto.')
      }
    } finally {
      setIsApplyingFit(false)
    }
  }

  const handleCreate = async () => {
    const option = options.find((candidate) => candidate.id === selectedLayout)
    if (!hasCurrentPreview || fieldsRevisionRef.current !== fieldsRevision) {
      setActionError('Os campos mudaram. Aguarde a geração das prévias atualizadas antes de criar.')
      return
    }
    if (!option) {
      setActionError('Aguarde a prévia da composição selecionada.')
      return
    }
    if (option.textOverflow) {
      setActionError('O texto não cabe nesta composição. Reduza o conteúdo antes de criar a etiqueta.')
      return
    }
    setActionError('')
    isCreatingRef.current = true
    setIsCreating(true)
    try {
      await onCreate(title.trim(), option.nodes)
      isCreatingRef.current = false
      requestClose()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível criar a nova etiqueta.')
    } finally {
      isCreatingRef.current = false
      setIsCreating(false)
    }
  }

  const selectedOption = options.find((option) => option.id === selectedLayout)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-white/10 bg-[#1a1a1a] shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h2 id={titleId} className="text-sm font-semibold">
              Criar etiqueta rápida
            </h2>
            <p className="mt-1 text-[11px] text-ink-muted">{step === 'fields' ? '1 de 2 · Conteúdo' : '2 de 2 · Escolha uma composição'}</p>
          </div>
          <IconButton
            onClick={requestClose}
            disabled={isCreating}
            aria-label="Fechar criação rápida"
            className="rounded px-2 text-xl leading-none text-gray-400 hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            ×
          </IconButton>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
          <p className="rounded border border-blue-500/20 bg-blue-950/20 p-3 text-xs text-blue-100">
            A etiqueta será criada como um novo modelo independente no perfil 50×30 mm. O modelo e o rascunho atualmente abertos serão
            preservados; nenhum serviço externo é chamado.
          </p>

          {step === 'fields' ? (
            <div className="mx-auto max-w-2xl space-y-4">
              <label className="block text-xs text-gray-300">
                Título <span className="text-red-300">(obrigatório)</span>
                <Input
                  ref={titleInputRef}
                  value={title}
                  maxLength={160}
                  onChange={(event) => {
                    invalidatePreview()
                    setTitle(event.target.value)
                    setActionError('')
                  }}
                  placeholder="CARREGADOR"
                  aria-required="true"
                  aria-invalid={!!actionError && !title.trim()}
                  className="mt-1 w-full bg-[#111] py-2"
                />
                <span className="mt-1 block text-[10px] text-ink-muted">{title.length}/160 caracteres</span>
              </label>

              <label className="block text-xs text-gray-300">
                Complemento <span className="text-ink-muted">(opcional)</span>
                <Input
                  value={complement}
                  maxLength={160}
                  onChange={(event) => {
                    invalidatePreview()
                    setComplement(event.target.value)
                    setActionError('')
                  }}
                  placeholder="USB-C · 65 W"
                  className="mt-1 w-full bg-[#111] py-2"
                />
                <span className="mt-1 block text-[10px] text-ink-muted">{complement.length}/160 caracteres</span>
              </label>

              <div className="rounded border border-white/10 bg-[#222] p-3">
                <label htmlFor="quick-label-icon" className="block text-xs text-gray-300">
                  Ícone PNG local <span className="text-ink-muted">(opcional)</span>
                </label>
                <input
                  id="quick-label-icon"
                  type="file"
                  accept="image/png,.png"
                  onChange={(event) => void handleIconChange(event)}
                  disabled={isReadingIcon}
                  aria-describedby="quick-label-icon-help"
                  className="mt-2 block w-full rounded border border-control bg-[#111] p-2 text-[11px] text-gray-200 file:mr-3 file:rounded file:border-0 file:bg-[#333] file:px-2 file:py-1 file:text-gray-100 focus:border-focus"
                />
                <p id="quick-label-icon-help" className="mt-2 text-[10px] text-ink-muted">
                  O arquivo é carregado localmente e mantém sua proporção. PNG de até 10 MB.
                </p>
                {personalIcons.length > 0 && (
                  <div className="mt-2">
                    <label htmlFor="quick-label-personal-icon" className="block text-[11px] text-gray-400">
                      Ou escolher de Meus ícones
                    </label>
                    <Select
                      size="sm"
                      id="quick-label-personal-icon"
                      value={personalIcons.find((item) => item.originalPng === icon?.src)?.id ?? ''}
                      onChange={(event) => {
                        const selected = personalIcons.find((item) => item.id === event.target.value)
                        if (!selected) return
                        invalidatePreview()
                        setIcon({
                          src: selected.originalPng,
                          width: selected.width,
                          height: selected.height,
                          b1Preparation: {
                            crop: { x: 0, y: 0, width: 1, height: 1 },
                            threshold: selected.processingParameters?.threshold ?? 128,
                            thickening: selected.processingParameters?.thickening ?? 0,
                          },
                          iconGeneration: selected.generation,
                        })
                        setIconName(selected.name)
                        setIconError('')
                      }}
                      className="mt-1 block w-full bg-[#111] py-1.5"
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
                {isReadingIcon && (
                  <p role="status" className="mt-1 text-[11px] text-gray-400">
                    Carregando ícone…
                  </p>
                )}
                {iconName && icon && (
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-gray-300">
                    <span className="min-w-0 truncate">
                      {iconName} · {icon.width}×{icon.height}px
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        invalidatePreview()
                        setIcon(null)
                        setIconName('')
                        setIconError('')
                      }}
                      className="shrink-0 rounded px-2 py-1 text-[11px] text-gray-400 hover:bg-white/10 hover:text-white"
                    >
                      Remover ícone
                    </button>
                  </div>
                )}
                {iconError && (
                  <p role="alert" className="mt-2 text-[11px] text-red-300">
                    {iconError}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={requestClose}
                  className="rounded border border-control bg-[#333] px-3 py-2 text-xs text-gray-200 hover:bg-[#444]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleContinue}
                  disabled={isReadingIcon}
                  className="rounded bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:cursor-wait disabled:opacity-50"
                >
                  Ver três composições
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-gray-200">
                    {title.trim()}
                    {complement.trim() ? ` / ${complement.trim()}` : ''}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    As três prévias são renderizadas localmente como bitmap B1.{' '}
                    {icon
                      ? 'Com ícone, a proporção do PNG é preservada.'
                      : 'Sem ícone, os textos usam a área livre sem reservar um espaço vazio.'}
                  </p>
                </div>
                <button
                  type="button"
                  ref={optionsFocusRef}
                  onClick={() => {
                    invalidatePreview()
                    setActionError('')
                    setStep('fields')
                  }}
                  disabled={isCreating}
                  className="rounded border border-control bg-[#333] px-3 py-2 text-xs text-gray-200 hover:bg-[#444] disabled:opacity-40"
                >
                  Voltar aos campos
                </button>
              </div>

              {isCurrentPreparing && (
                <p role="status" className="rounded bg-[#222] p-4 text-center text-xs text-gray-400">
                  Gerando prévias locais…
                </p>
              )}
              {previewError && (
                <p role="alert" className="rounded border border-red-500/30 bg-red-950/20 p-3 text-xs text-red-200">
                  {previewError}
                </p>
              )}

              {!isCurrentPreparing && hasCurrentPreview && !previewError && (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                  {options.map((option) => {
                    const selected = selectedLayout === option.id
                    return (
                      <article
                        key={option.id}
                        className={`min-w-0 overflow-hidden rounded border ${selected ? 'border-blue-400 bg-blue-950/20' : 'border-white/10 bg-[#222]'}`}
                      >
                        <label className="flex cursor-pointer items-start gap-2 p-3">
                          <input
                            type="radio"
                            name="quick-label-layout"
                            value={option.id}
                            checked={selected}
                            onChange={() => {
                              setSelectedLayout(option.id)
                              setActionError('')
                            }}
                            className="mt-0.5 accent-blue-500"
                          />
                          <span>
                            <span className="block text-xs font-semibold text-gray-100">{option.label}</span>
                            <span className="mt-1 block text-[10px] text-ink-muted">{option.description}</span>
                          </span>
                        </label>
                        <div className="px-1 pb-1">
                          <BitmapPreview
                            bitmap={option.bitmap}
                            width={option.width}
                            height={option.height}
                            labelProfile={simpleProfile}
                            displayOrientation="landscape"
                          />
                        </div>
                        {option.textOverflow && (
                          <div className="m-3 mt-0 space-y-2 rounded bg-amber-950/40 p-2 text-[10px] text-amber-200">
                            {option.textFitSuggestions.map(({ nodeIndex, sourceFontSize, result }) => {
                              if (result.status === 'fit' && result.fontSize < sourceFontSize) {
                                const label =
                                  option.nodes[nodeIndex]?.type === 'text' && option.nodes[nodeIndex].fontStyle === 'bold'
                                    ? 'título'
                                    : 'texto'
                                return (
                                  <p key={nodeIndex}>
                                    Sugestão para {label}: {result.fontSize} px, em {result.lineCount} linha(s). O conteúdo original será
                                    preservado.
                                  </p>
                                )
                              }
                              if (result.status === 'impossible') {
                                return (
                                  <p key={nodeIndex}>Este texto não cabe nem com 16 px. Simplifique o conteúdo; ele não será cortado.</p>
                                )
                              }
                              if (result.status === 'measurement-error') {
                                return (
                                  <p key={nodeIndex} role="alert">
                                    Não foi possível medir a fonte: {result.message}
                                  </p>
                                )
                              }
                              return null
                            })}
                            {option.textFitSuggestions.some(
                              ({ sourceFontSize, result }) => result.status === 'fit' && result.fontSize < sourceFontSize
                            ) && (
                              <button
                                type="button"
                                onClick={() => void handleApplyTextFit(option)}
                                disabled={isApplyingFit || isCreating}
                                className="rounded border border-amber-300/30 px-2 py-1 text-[10px] text-amber-100 hover:bg-amber-300/10 disabled:opacity-50"
                              >
                                {isApplyingFit ? 'Aplicando…' : 'Aplicar sugestão'}
                              </button>
                            )}
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}

              {actionError && (
                <p role="alert" className="rounded border border-red-500/40 bg-red-950/30 p-2 text-xs text-red-200">
                  {actionError}
                </p>
              )}
            </>
          )}
        </div>

        {step === 'options' && (
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-3">
            <p className="text-[10px] text-ink-muted">A criação aplica somente após confirmação e abre o novo modelo para edição.</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={requestClose}
                disabled={isCreating}
                className="rounded border border-control bg-[#333] px-3 py-2 text-xs text-gray-200 hover:bg-[#444] disabled:opacity-40"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleCreate()}
                disabled={
                  isCurrentPreparing || isApplyingFit || !!previewError || !selectedOption || selectedOption.textOverflow || isCreating
                }
                className="rounded bg-green-700 px-4 py-2 text-xs font-medium text-white hover:bg-green-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isCreating ? 'Criando…' : 'Criar novo modelo 50×30'}
              </button>
            </div>
          </footer>
        )}
      </section>
    </div>
  )
}
