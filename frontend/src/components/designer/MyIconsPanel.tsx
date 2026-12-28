import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPersonalIcon, deletePersonalIcon, listPersonalIcons, updatePersonalIcon } from '../../lib/db'
import {
  assertUniquePersonalIconName,
  MAX_PERSONAL_ICON_FILE_BYTES,
  normalizePersonalIconCategories,
  normalizePersonalIconName,
  validatePersonalIconPng,
  validatePersonalIconSvg,
} from '../../lib/personal-icons'
import { sanitizeSvgIcon, rasterizeSvgToPng } from '../../lib/svg-icon'
import type { PersonalIcon } from '../../types/icon'
import type { IconGenerationMetadata } from '../../lib/icon-prompt'
import { ptBR } from '../../i18n/pt-BR'
import { ConfirmDialog } from '../ui/ConfirmDialog'

interface MyIconsPanelProps {
  generationForNextImport: IconGenerationMetadata | null
  onGenerationConsumed: () => void
  onCancelGeneration: () => void
  onUse: (icon: PersonalIcon) => void
}

const INITIAL_PROCESSING = { threshold: 128, thickening: 0 as const }

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Não foi possível ler o PNG. Tente selecionar o arquivo novamente.'))
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Não foi possível converter o PNG para armazenamento local.'))
    reader.readAsDataURL(file)
  })
}

function readImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) {
        reject(new Error('O PNG não contém dimensões válidas.'))
        return
      }
      resolve({ width: image.naturalWidth, height: image.naturalHeight })
    }
    image.onerror = () => reject(new Error('O navegador não conseguiu decodificar este PNG.'))
    image.src = dataUrl
  })
}

export function MyIconsPanel({ generationForNextImport, onGenerationConsumed, onCancelGeneration, onUse }: MyIconsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [icons, setIcons] = useState<PersonalIcon[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [iconPendingDelete, setIconPendingDelete] = useState<PersonalIcon | null>(null)
  const [isDeletingIcon, setIsDeletingIcon] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('Todas')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [name, setName] = useState('')
  const [categories, setCategories] = useState('Pessoal')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editCategories, setEditCategories] = useState('')

  const loadIcons = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      setIcons(await listPersonalIcons())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Não foi possível abrir Meus ícones.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadIcons()
  }, [loadIcons])

  const allCategories = useMemo(() => [...new Set(icons.flatMap((icon) => icon.categories))].sort((a, b) => a.localeCompare(b)), [icons])
  const visibleIcons = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return icons.filter((icon) => {
      if (favoritesOnly && !icon.favorite) return false
      if (categoryFilter !== 'Todas' && !icon.categories.includes(categoryFilter)) return false
      return !query || [icon.name, ...icon.categories].some((value) => value.toLocaleLowerCase().includes(query))
    })
  }, [categoryFilter, favoritesOnly, icons, search])

  const handleFile = (file: File | undefined) => {
    setError('')
    setStatus('')
    if (!file) return
    setSelectedFile(file)
    if (!name.trim()) setName(file.name.replace(/\.(png|svg)$/i, ''))
  }

  const handleSave = async () => {
    if (!selectedFile || isSaving) return
    setIsSaving(true)
    setError('')
    setStatus('')
    try {
      const isSvg = selectedFile.name.toLowerCase().endsWith('.svg') || selectedFile.type === 'image/svg+xml'
      let originalPng: string
      let originalSvg: string | undefined = undefined
      let dimensions: { width: number; height: number }

      if (isSvg) {
        const svgText = await selectedFile.text()
        validatePersonalIconSvg(selectedFile.size, svgText)
        const sanitizeResult = sanitizeSvgIcon(svgText)
        if (!sanitizeResult.valid) {
          throw new Error(sanitizeResult.error ?? 'Arquivo SVG incompatível ou inválido.')
        }
        originalSvg = sanitizeResult.sanitizedSvg
        const raster = await rasterizeSvgToPng(sanitizeResult.sanitizedSvg)
        originalPng = raster.pngDataUrl
        dimensions = { width: raster.width, height: raster.height }
      } else {
        const signature = new Uint8Array(await selectedFile.slice(0, 8).arrayBuffer())
        validatePersonalIconPng(selectedFile.size, signature)
        originalPng = await fileToDataUrl(selectedFile)
        dimensions = await readImageDimensions(originalPng)
      }

      const normalizedName = normalizePersonalIconName(name)
      const normalizedCategories = normalizePersonalIconCategories(categories)
      assertUniquePersonalIconName(normalizedName, icons)
      const generation = generationForNextImport ?? undefined
      const created = await createPersonalIcon({
        name: normalizedName,
        categories: normalizedCategories,
        favorite: false,
        originalPng,
        ...(originalSvg ? { originalSvg, sourceFormat: 'svg' } : { sourceFormat: 'png' }),
        ...dimensions,
        source: generation ? 'chatgpt-manual' : 'local',
        ...(generation ? { generation } : {}),
        processingParameters: INITIAL_PROCESSING,
      })
      setIcons((current) => [created, ...current])
      setName('')
      setCategories('Pessoal')
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      if (generation) onGenerationConsumed()
      setStatus(`Ícone “${created.name}” salvo em Meus ícones.`)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar o ícone no armazenamento local.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleFavorite = async (icon: PersonalIcon) => {
    setError('')
    try {
      const updated = await updatePersonalIcon(icon.id, { favorite: !icon.favorite })
      setIcons((current) => current.map((item) => (item.id === updated.id ? updated : item)))
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Não foi possível atualizar o favorito.')
    }
  }

  const startEditing = (icon: PersonalIcon) => {
    setEditingId(icon.id)
    setEditName(icon.name)
    setEditCategories(icon.categories.join(', '))
    setError('')
  }

  const handleRename = async (icon: PersonalIcon) => {
    setError('')
    try {
      const normalizedName = normalizePersonalIconName(editName)
      const normalizedCategories = normalizePersonalIconCategories(editCategories)
      assertUniquePersonalIconName(normalizedName, icons, icon.id)
      const updated = await updatePersonalIcon(icon.id, {
        name: normalizedName,
        categories: normalizedCategories,
      })
      setIcons((current) => current.map((item) => (item.id === updated.id ? updated : item)))
      setEditingId(null)
      setStatus(`Ícone “${updated.name}” atualizado.`)
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Não foi possível atualizar o ícone.')
    }
  }

  const handleDelete = (icon: PersonalIcon) => {
    setIconPendingDelete(icon)
  }

  const handleConfirmDelete = async () => {
    if (!iconPendingDelete || isDeletingIcon) return
    const icon = iconPendingDelete
    setIsDeletingIcon(true)
    setError('')
    try {
      await deletePersonalIcon(icon.id)
      setIcons((current) => current.filter((item) => item.id !== icon.id))
      setStatus(`Ícone “${icon.name}” excluído da biblioteca.`)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Não foi possível excluir o ícone.')
    } finally {
      setIsDeletingIcon(false)
      setIconPendingDelete(null)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 text-xs">
      {generationForNextImport && (
        <div
          className="flex items-center justify-between gap-3 rounded border border-blue-500/30 bg-blue-950/30 px-3 py-2 text-blue-100"
          role="status"
        >
          <span>Salvar PNG do ChatGPT: o prompt e as opções atuais serão guardados com o próximo arquivo importado.</span>
          <button
            type="button"
            onClick={onCancelGeneration}
            className="shrink-0 rounded border border-blue-200/30 px-2 py-1 hover:bg-blue-900/50"
          >
            Cancelar
          </button>
        </div>
      )}

      <section
        className="grid gap-2 rounded border border-white/10 bg-[#222] p-3 md:grid-cols-[minmax(12rem,1fr)_minmax(10rem,1fr)_auto_auto] md:items-end"
        aria-label="Adicionar ícone pessoal"
      >
        <label className="text-gray-300">
          Arquivo PNG ou SVG (até {Math.round(MAX_PERSONAL_ICON_FILE_BYTES / (1024 * 1024))} MB)
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,image/png,.svg,image/svg+xml"
            onChange={(event) => handleFile(event.target.files?.[0])}
            className="mt-1 block w-full text-[11px] text-gray-300 file:mr-2 file:rounded file:border-0 file:bg-[#444] file:px-2 file:py-1 file:text-gray-100"
          />
        </label>
        <label className="text-gray-300">
          Nome
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            className="mt-1 w-full rounded border border-control bg-[#111] px-2 py-1.5 text-white focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
          />
        </label>
        <label className="text-gray-300">
          Categorias
          <input
            value={categories}
            onChange={(event) => setCategories(event.target.value)}
            placeholder="Ex.: Casa, Oficina"
            className="mt-1 w-full rounded border border-control bg-[#111] px-2 py-1.5 text-white placeholder:text-ink-muted focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
          />
        </label>
        <button
          type="button"
          disabled={!selectedFile || isSaving}
          onClick={() => void handleSave()}
          className="rounded bg-accent px-3 py-2 font-medium text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {isSaving ? 'Salvando…' : 'Salvar ícone'}
        </button>
      </section>

      {selectedFile && <p className="text-gray-400">Selecionado: {selectedFile.name}</p>}

      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-48 flex-1 text-gray-300">
          Buscar por nome ou categoria
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Ex.: caixa, oficina"
            className="mt-1 w-full rounded border border-control bg-[#111] px-2 py-1.5 text-white placeholder:text-ink-muted focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
          />
        </label>
        <label className="text-gray-300">
          Categoria
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className="mt-1 block rounded border border-control bg-[#111] px-2 py-1.5 text-white focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
          >
            <option value="Todas">Todas</option>
            {allCategories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2 text-gray-300">
          <input type="checkbox" checked={favoritesOnly} onChange={(event) => setFavoritesOnly(event.target.checked)} />
          Somente favoritos
        </label>
      </div>

      {error && (
        <div
          className="flex items-center justify-between gap-3 rounded border border-red-500/30 bg-red-950/30 px-3 py-2 text-red-100"
          role="alert"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadIcons()}
            className="shrink-0 rounded border border-red-300/30 px-2 py-1 hover:bg-red-900/50"
          >
            Tentar novamente
          </button>
        </div>
      )}
      {status && (
        <p role="status" aria-live="polite" className="text-green-300">
          {status}
        </p>
      )}

      {isLoading ? (
        <p className="py-8 text-center text-gray-400" role="status">
          Carregando seus ícones…
        </p>
      ) : error && icons.length === 0 ? null : visibleIcons.length === 0 ? (
        <div className="py-8 text-center text-gray-400" role="status">
          {icons.length === 0
            ? 'Sua biblioteca está vazia. Importe um PNG para começar.'
            : 'Nenhum ícone corresponde à busca e aos filtros.'}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleIcons.map((icon) => (
            <article key={icon.id} className="flex gap-3 rounded border border-white/10 bg-[#222] p-3">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded bg-white p-2">
                <img src={icon.originalPng} alt={`Prévia de ${icon.name}`} className="max-h-full max-w-full object-contain" />
              </div>
              <div className="min-w-0 flex-1">
                {editingId === icon.id ? (
                  <div className="space-y-2">
                    <label className="block text-gray-300">
                      Nome
                      <input
                        value={editName}
                        onChange={(event) => setEditName(event.target.value)}
                        maxLength={80}
                        className="mt-1 w-full rounded border border-control bg-[#111] px-2 py-1 text-white focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
                      />
                    </label>
                    <label className="block text-gray-300">
                      Categorias
                      <input
                        value={editCategories}
                        onChange={(event) => setEditCategories(event.target.value)}
                        className="mt-1 w-full rounded border border-control bg-[#111] px-2 py-1 text-white focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRename(icon)}
                        className="rounded bg-accent px-2 py-1 text-white hover:bg-accent-hover"
                      >
                        Salvar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded border border-control px-2 py-1 text-gray-200 hover:bg-white/10"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <h3 className="truncate font-medium text-white" title={icon.name}>
                      {icon.name}
                    </h3>
                    <p className="mt-1 truncate text-ink-muted" title={icon.categories.join(', ')}>
                      {icon.categories.join(' · ')}
                    </p>
                    <p className="mt-1 text-[10px] text-ink-muted">
                      {icon.width} × {icon.height} px · {icon.source === 'chatgpt-manual' ? 'PNG importado do fluxo ChatGPT' : 'PNG local'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUse(icon)}
                        className="rounded bg-accent px-2 py-1 text-white hover:bg-accent-hover"
                      >
                        Usar no canvas
                      </button>
                      <button
                        type="button"
                        aria-label={icon.favorite ? `Remover ${icon.name} dos favoritos` : `Favoritar ${icon.name}`}
                        onClick={() => void handleFavorite(icon)}
                        className="rounded border border-control px-2 py-1 text-gray-200 hover:bg-white/10"
                        aria-pressed={icon.favorite}
                      >
                        {icon.favorite ? '★ Favorito' : '☆ Favoritar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditing(icon)}
                        className="rounded border border-control px-2 py-1 text-gray-200 hover:bg-white/10"
                      >
                        Renomear
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(icon)}
                        className="rounded border border-red-400/30 px-2 py-1 text-red-200"
                      >
                        Excluir
                      </button>
                    </div>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {iconPendingDelete && (
        <ConfirmDialog
          title={ptBR.confirmDialogs.deletePersonalIcon.title}
          confirmLabel={ptBR.confirmDialogs.deletePersonalIcon.confirm}
          cancelLabel={ptBR.common.cancel}
          confirmVariant="danger"
          canClose={!isDeletingIcon}
          onCancel={() => setIconPendingDelete(null)}
          onConfirm={() => void handleConfirmDelete()}
        >
          <p>{ptBR.confirmDialogs.deletePersonalIcon.message(iconPendingDelete.name)}</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
