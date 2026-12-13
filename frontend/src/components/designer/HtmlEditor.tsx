import { useEffect, useRef, useState } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { html as htmlLang } from '@codemirror/lang-html'
import { oneDark } from '@codemirror/theme-one-dark'
import { getProfileById } from '../../types/label'
import { htmlTo1BitBitmap } from '../../lib/html-renderer'

interface HtmlEditorProps {
  templateId: string
  html: string
  profileId: string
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
  variableValues,
  onChange,
  onBitmapUpdate,
}: HtmlEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suppressExternalRef = useRef(false)
  const [rendering, setRendering] = useState(false)

  const templateIdRef = useRef(templateId)
  const profileIdRef = useRef(profileId)
  const variableValuesRef = useRef(variableValues)
  const onChangeRef = useRef(onChange)
  const onBitmapUpdateRef = useRef(onBitmapUpdate)

  templateIdRef.current = templateId
  profileIdRef.current = profileId
  variableValuesRef.current = variableValues
  onChangeRef.current = onChange
  onBitmapUpdateRef.current = onBitmapUpdate

  const triggerRender = (value: string, vars: Record<string, string>) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      const preset = getProfileById(profileIdRef.current)
      const { w, h } = preset.canvasSize
      setRendering(true)
      try {
        const result = await htmlTo1BitBitmap(value, w, h, vars)
        onBitmapUpdateRef.current(result.bitmap, result.width, result.height, {
          templateId: templateIdRef.current,
          variableValues: { ...vars },
        })
      } catch (e) {
        console.error('html render error', e)
      } finally {
        setRendering(false)
      }
    }, 600)
  }

  // Mount CodeMirror 6
  useEffect(() => {
    if (!containerRef.current) return

    const updateListener = EditorView.updateListener.of((update) => {
      if (!update.docChanged || suppressExternalRef.current) return
      const value = update.state.doc.toString()
      onChangeRef.current(value)
      triggerRender(value, variableValuesRef.current)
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
    triggerRender(html, variableValuesRef.current)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      view.destroy()
      viewRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Re-render when variableValues or profileId change
  useEffect(() => {
    const value = viewRef.current?.state.doc.toString() ?? html
    triggerRender(value, variableValues)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variableValues, profileId])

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
      triggerRender(html, variableValuesRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html])

  return (
    <div className="flex flex-col flex-1 overflow-hidden relative">
      {rendering && (
        <div className="absolute top-2 right-3 z-10 text-xs text-gray-400 bg-[#1e1e1e]/80 px-2 py-0.5 rounded pointer-events-none">
          Rendering...
        </div>
      )}
      <div ref={containerRef} className="flex-1 overflow-hidden" />
    </div>
  )
}
