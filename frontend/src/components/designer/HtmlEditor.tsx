import { useEffect, useRef, useState } from 'react'
import { EditorState, Prec } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { html as htmlLang } from '@codemirror/lang-html'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { oneDark } from '@codemirror/theme-one-dark'
import { getCanvasDims, getProfileById } from '../../types/label'
import type { LabelDisplayOrientation } from '../../types/label'
import { htmlTo1BitBitmap } from '../../lib/html-renderer'
import {
  createHtmlRenderController,
  type HtmlRenderController,
} from '../../lib/editor-render-lifecycle'
import { ptBR } from '../../i18n/pt-BR'
import { StatusText } from '../ui/StatusText'

interface HtmlEditorProps {
  templateId: string
  html: string
  profileId: string
  displayOrientation: LabelDisplayOrientation
  variableValues: Record<string, string>
  onChange: (html: string) => void
  onBitmapUpdate: (
    bitmap: Uint8Array,
    w: number,
    h: number,
    renderContext: { templateId: string; variableValues: Record<string, string> }
  ) => void
  onRenderError?: (error: string | null, renderContext?: { templateId: string }) => void
}

const DEFAULT_HTML_RENDER_ERROR = 'Não foi possível renderizar o HTML da etiqueta.'

function formatHtmlRenderError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }
  return DEFAULT_HTML_RENDER_ERROR
}

const editorLayoutTheme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: '13px',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  },
  '.cm-gutters': {
    color: '#9da5b4',
  },
  '.cm-gutterElement': {
    color: '#9da5b4',
  },
}, { dark: true })

const editorContrastHighlightStyle = HighlightStyle.define([
  { tag: [tags.comment, tags.meta, tags.link], color: '#9aa2b1' },
  {
    tag: [
      tags.tagName,
      tags.name,
      tags.deleted,
      tags.character,
      tags.propertyName,
      tags.macroName,
      tags.heading,
    ],
    color: '#f07178',
  },
])

export function HtmlEditor({
  templateId,
  html,
  profileId,
  displayOrientation,
  variableValues,
  onChange,
  onBitmapUpdate,
  onRenderError,
}: HtmlEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const suppressExternalRef = useRef(false)
  const [rendering, setRendering] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)

  const templateIdRef = useRef(templateId)
  const profileIdRef = useRef(profileId)
  const displayOrientationRef = useRef(displayOrientation)
  const variableValuesRef = useRef(variableValues)
  const onChangeRef = useRef(onChange)
  const onBitmapUpdateRef = useRef(onBitmapUpdate)
  const onRenderErrorRef = useRef(onRenderError)

  templateIdRef.current = templateId
  profileIdRef.current = profileId
  displayOrientationRef.current = displayOrientation
  variableValuesRef.current = variableValues
  onChangeRef.current = onChange
  onBitmapUpdateRef.current = onBitmapUpdate
  onRenderErrorRef.current = onRenderError

  const renderControllerRef = useRef<HtmlRenderController | null>(null)
  if (!renderControllerRef.current) {
    renderControllerRef.current = createHtmlRenderController({
      debounceMs: 600,
      getTemplateId: () => templateIdRef.current,
      getProfileId: () => profileIdRef.current,
      getVariableValues: () => variableValuesRef.current,
      getCanvasSize: (id) => getCanvasDims(getProfileById(id), displayOrientationRef.current),
      renderHtml: htmlTo1BitBitmap,
      onBitmapUpdate: (bitmap, w, h, renderContext) => {
        setRenderError(null)
        onRenderErrorRef.current?.(null, { templateId: renderContext.templateId })
        onBitmapUpdateRef.current(bitmap, w, h, renderContext)
      },
      onRenderingChange: setRendering,
      onError: (e) => {
        console.error('html render error', e)
        const message = formatHtmlRenderError(e)
        setRenderError(message)
        onRenderErrorRef.current?.(message, { templateId: templateIdRef.current })
      },
    })
  }

  // Clear error state when switching templates
  useEffect(() => {
    setRenderError(null)
  }, [templateId])

  // Mount CodeMirror 6
  useEffect(() => {
    if (!containerRef.current) return

    const controller = renderControllerRef.current!
    controller.mount()

    const updateListener = EditorView.updateListener.of((update) => {
      if (!update.docChanged || suppressExternalRef.current) return
      const value = update.state.doc.toString()
      onChangeRef.current(value)
      controller.triggerRender(value)
    })

    const state = EditorState.create({
      doc: html,
      extensions: [
        basicSetup,
        htmlLang(),
        oneDark,
        Prec.high(editorLayoutTheme),
        Prec.high(syntaxHighlighting(editorContrastHighlightStyle)),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          'aria-label': ptBR.htmlEditor.editorLabel,
          tabindex: '0',
        }),
        updateListener,
      ],
    })

    const view = new EditorView({
      state,
      parent: containerRef.current,
    })

    viewRef.current = view

    // Initial render
    controller.triggerRender(html)

    return () => {
      controller.dispose()
      view.destroy()
      viewRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync external html prop into editor if it differs (e.g. template switch)
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = view.state.doc.toString()
    if (current !== html) {
      suppressExternalRef.current = true
      view.dispatch({
        changes: { from: 0, to: current.length, insert: html },
      })
      suppressExternalRef.current = false
      renderControllerRef.current?.triggerRender(html)
    }
  }, [html])

  // Re-render when variableValues, profileId, templateId, or displayOrientation change
  useEffect(() => {
    const value = viewRef.current?.state.doc.toString() ?? html
    renderControllerRef.current?.triggerRender(value)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variableValues, profileId, templateId, displayOrientation])

  const handleRetryRender = () => {
    const value = viewRef.current?.state.doc.toString() ?? html
    setRenderError(null)
    renderControllerRef.current?.triggerRender(value)
  }

  return (
    <div className="flex flex-col flex-1 overflow-hidden relative">
      {renderError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-red-500/40 bg-red-950/60 px-3 py-2 text-xs text-red-200 shrink-0"
        >
          <span className="min-w-0 break-words">
            Não foi possível renderizar o HTML: {renderError}
          </span>
          <button
            type="button"
            onClick={handleRetryRender}
            className="shrink-0 underline font-medium text-red-100 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 rounded px-1"
          >
            Tentar novamente
          </button>
        </div>
      )}
      <StatusText
        as="div"
        text={rendering ? ptBR.htmlEditor.rendering : ''}
        className="absolute top-2 right-3 z-10 text-xs text-gray-400 bg-[#1e1e1e]/80 px-2 py-0.5 rounded pointer-events-none"
      />
      <div ref={containerRef} className="flex-1 overflow-hidden" />
    </div>
  )
}
