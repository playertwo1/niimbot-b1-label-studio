import { useEffect, useRef, useState } from 'react'
import type * as MonacoType from 'monaco-editor'
import { getProfileById } from '../../types/label'
import { htmlTo1BitBitmap } from '../../lib/html-renderer'
import {
  createHtmlRenderController,
  type HtmlRenderController,
} from '../../lib/editor-render-lifecycle'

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

export function HtmlEditor({
  templateId,
  html,
  profileId,
  variableValues,
  onChange,
  onBitmapUpdate,
}: HtmlEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<MonacoType.editor.IStandaloneCodeEditor | null>(null)
  const [rendering, setRendering] = useState(false)

  const templateIdRef = useRef(templateId)
  const profileIdRef = useRef(profileId)
  const variableValuesRef = useRef(variableValues)
  const htmlRef = useRef(html)
  const onChangeRef = useRef(onChange)
  const onBitmapUpdateRef = useRef(onBitmapUpdate)

  templateIdRef.current = templateId
  profileIdRef.current = profileId
  variableValuesRef.current = variableValues
  htmlRef.current = html
  onChangeRef.current = onChange
  onBitmapUpdateRef.current = onBitmapUpdate

  const renderControllerRef = useRef<HtmlRenderController | null>(null)
  if (!renderControllerRef.current) {
    renderControllerRef.current = createHtmlRenderController({
      debounceMs: 600,
      getTemplateId: () => templateIdRef.current,
      getProfileId: () => profileIdRef.current,
      getVariableValues: () => variableValuesRef.current,
      getCanvasSize: (id) => getProfileById(id).canvasSize,
      renderHtml: htmlTo1BitBitmap,
      onBitmapUpdate: (bitmap, w, h, renderContext) => {
        onBitmapUpdateRef.current(bitmap, w, h, renderContext)
      },
      onRenderingChange: setRendering,
      onError: (e) => console.error('html render error', e),
    })
  }

  // Mount Monaco
  useEffect(() => {
    if (!containerRef.current) return

    let disposed = false
    const controller = renderControllerRef.current!
    controller.mount()

    import('monaco-editor').then((monaco) => {
      if (disposed || !containerRef.current) return

      const editor = monaco.editor.create(containerRef.current, {
        value: htmlRef.current,
        language: 'html',
        theme: 'vs-dark',
        wordWrap: 'on',
        minimap: { enabled: false },
        automaticLayout: true,
        fontSize: 13,
        lineNumbers: 'on',
        scrollBeyondLastLine: false,
      })

      editorRef.current = editor

      editor.onDidChangeModelContent(() => {
        const value = editor.getValue()
        onChangeRef.current(value)
        controller.triggerRender(value)
      })

      // Initial render
      controller.triggerRender(editor.getValue())
    })

    return () => {
      disposed = true
      controller.dispose()
      editorRef.current?.dispose()
      editorRef.current = null
    }
  }, [])

  // Sync external html prop into editor if it differs (e.g. template switch)
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    if (editor.getValue() !== html) {
      editor.setValue(html)
    }
  }, [html])

  // Re-render when variableValues, profileId, or templateId change
  useEffect(() => {
    const value = editorRef.current?.getValue() ?? htmlRef.current
    renderControllerRef.current?.triggerRender(value)
  }, [variableValues, profileId, templateId])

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
