import { useEffect, useRef, useState } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { html as htmlLang } from '@codemirror/lang-html'
import { oneDark } from '@codemirror/theme-one-dark'
import { getCanvasDims, getProfileById } from '../../types/label'
import type { LabelDisplayOrientation } from '../../types/label'
import { htmlTo1BitBitmap } from '../../lib/html-renderer'
import {
  createHtmlRenderController,
  type HtmlRenderController,
} from '../../lib/editor-render-lifecycle'
import { ptBR } from '../../i18n/pt-BR'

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
})

export function HtmlEditor({
  templateId,
  html,
  profileId,
  displayOrientation,
  variableValues,
  onChange,
  onBitmapUpdate,
}: HtmlEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const suppressExternalRef = useRef(false)
  const [rendering, setRendering] = useState(false)

  const templateIdRef = useRef(templateId)
  const profileIdRef = useRef(profileId)
  const displayOrientationRef = useRef(displayOrientation)
  const variableValuesRef = useRef(variableValues)
  const onChangeRef = useRef(onChange)
  const onBitmapUpdateRef = useRef(onBitmapUpdate)

  templateIdRef.current = templateId
  profileIdRef.current = profileId
  displayOrientationRef.current = displayOrientation
  variableValuesRef.current = variableValues
  onChangeRef.current = onChange
  onBitmapUpdateRef.current = onBitmapUpdate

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
        onBitmapUpdateRef.current(bitmap, w, h, renderContext)
      },
      onRenderingChange: setRendering,
      onError: (e) => console.error('html render error', e),
    })
  }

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
        EditorView.lineWrapping,
        editorLayoutTheme,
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

  return (
    <div className="flex flex-col flex-1 overflow-hidden relative">
      {rendering && (
        <div className="absolute top-2 right-3 z-10 text-xs text-gray-400 bg-[#1e1e1e]/80 px-2 py-0.5 rounded pointer-events-none">
          {ptBR.htmlEditor.rendering}
        </div>
      )}
      <div ref={containerRef} className="flex-1 overflow-hidden" />
    </div>
  )
}
