import { useEffect } from 'react'
import { ptBR } from '../i18n/pt-BR'

export interface DocumentTitleOptions {
  isPreview: boolean
  isPrint: boolean
  templateName?: string | null
}

export function formatDocumentTitle({
  isPreview,
  isPrint,
  templateName,
}: DocumentTitleOptions): string {
  const cleanName = typeof templateName === 'string' ? templateName.trim() : ''

  if (isPrint) {
    return cleanName
      ? ptBR.documentTitle.print(cleanName)
      : ptBR.documentTitle.print()
  }

  if (isPreview) {
    return cleanName
      ? ptBR.documentTitle.preview(cleanName)
      : ptBR.documentTitle.preview()
  }

  if (cleanName) {
    return ptBR.documentTitle.editor(cleanName)
  }

  return ptBR.documentTitle.home
}

export function useDocumentTitle({
  isPreview,
  isPrint,
  templateName,
}: DocumentTitleOptions): void {
  const title = formatDocumentTitle({ isPreview, isPrint, templateName })

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = title
    }
  }, [title])
}
