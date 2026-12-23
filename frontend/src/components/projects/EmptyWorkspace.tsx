import { useState, useMemo } from 'react'
import Icon from '@mdi/react'
import { mdiLabelOutline } from '@mdi/js'
import type { Template } from '../../types/project'
import { getProfileById } from '../../types/label'
import { STARTER_TEMPLATES_COUNT } from '../../data/starter-templates-meta'
import { ptBR } from '../../i18n/pt-BR'
import { sortRecentTemplates } from '../../lib/workspace-state'
import { PanelSectionHeading } from '../ui/PanelSectionHeading'

export interface EmptyWorkspaceProps {
  templates: Template[]
  onSelectTemplate: (id: string) => void
  onOpenGallery: () => void
  onOpenQuickLabel: () => void
  onCreateBlankTemplate: () => Promise<void>
  onOpenBackup: () => void
  readOnly?: boolean
  onError?: (message: string) => void
}

export function EmptyWorkspace({
  templates,
  onSelectTemplate,
  onOpenGallery,
  onOpenQuickLabel,
  onCreateBlankTemplate,
  onOpenBackup,
  readOnly = false,
  onError,
}: EmptyWorkspaceProps) {
  const [creatingBlank, setCreatingBlank] = useState(false)

  const recentTemplates = useMemo(
    () => sortRecentTemplates(templates, 6),
    [templates]
  )

  const hasSavedTemplates = recentTemplates.length > 0

  const handleCreateBlank = async () => {
    if (creatingBlank) return
    setCreatingBlank(true)
    try {
      await onCreateBlankTemplate()
    } catch (e: unknown) {
      onError?.(e instanceof Error ? e.message : 'Falha ao criar modelo em branco')
    } finally {
      setCreatingBlank(false)
    }
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex-1 flex items-center justify-center p-4 sm:p-6 bg-bg overflow-y-auto focus:outline-none"
    >
      <section
        aria-labelledby="empty-workspace-heading"
        className="w-full max-w-[560px] bg-panel border border-white/10 rounded-xl p-5 sm:p-8 flex flex-col items-center text-center my-auto shadow-lg"
      >
        <div
          aria-hidden="true"
          className="w-12 h-12 rounded-xl bg-[#333] border border-white/10 flex items-center justify-center mb-5 text-ink-secondary"
        >
          <Icon path={mdiLabelOutline} size={1} />
        </div>

        <h2
          id="empty-workspace-heading"
          className="text-lg font-semibold text-ink-primary mb-2"
        >
          {readOnly
            ? ptBR.emptyWorkspace.savedTitle
            : hasSavedTemplates
              ? ptBR.emptyWorkspace.savedTitle
              : ptBR.emptyWorkspace.title}
        </h2>

        <p className="text-sm text-ink-secondary max-w-md mb-6 leading-relaxed">
          {readOnly
            ? ptBR.header.emptyWorkspace
            : hasSavedTemplates
              ? ptBR.emptyWorkspace.savedSubtitle
              : ptBR.emptyWorkspace.subtitle}
        </p>

        {hasSavedTemplates && (
          <div className="w-full mb-5 text-left">
            <PanelSectionHeading as="h3" variant="subsection" className="mb-2 px-1">
              {ptBR.emptyWorkspace.savedListTitle}
            </PanelSectionHeading>
            <ul className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-0.5">
              {recentTemplates.map((tpl) => {
                const profile = getProfileById(tpl.label_profile)
                return (
                  <li key={tpl.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTemplate(tpl.id)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#333] hover:bg-[#3e3e3e] border border-white/10 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
                    >
                      <span className="text-sm font-medium text-ink-primary truncate">
                        {tpl.name}
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs text-ink-muted font-mono">
                          {profile.name}
                        </span>
                        <span
                          className={`text-[11px] px-1.5 py-0.5 rounded font-mono ${
                            tpl.mode === 'html'
                              ? 'bg-green-600/25 text-green-300'
                              : 'bg-blue-600/25 text-blue-200'
                          }`}
                        >
                          {tpl.mode === 'html' ? 'HTML' : 'Canvas'}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {!readOnly && (
          <>
            <div className="w-full flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onOpenGallery}
                className="w-full py-2.5 px-4 rounded-lg bg-accent hover:bg-blue-600 text-white text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
              >
                {ptBR.emptyWorkspace.exploreGallery(STARTER_TEMPLATES_COUNT)}
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                <button
                  type="button"
                  onClick={onOpenQuickLabel}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#333] hover:bg-[#444] text-ink-primary text-sm font-medium border border-white/10 transition-colors focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
                >
                  {ptBR.emptyWorkspace.quickLabel}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreateBlank()}
                  disabled={creatingBlank}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#333] hover:bg-[#444] text-ink-primary text-sm font-medium border border-white/10 transition-colors focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {creatingBlank
                    ? ptBR.emptyWorkspace.creatingBlank
                    : ptBR.emptyWorkspace.blankTemplate}
                </button>
              </div>
            </div>

            <div className="w-full border-t border-white/10 mt-6 pt-4 flex flex-wrap items-center justify-center gap-1.5">
              <span className="text-xs text-ink-muted">
                {ptBR.emptyWorkspace.backupPrompt}
              </span>
              <button
                type="button"
                onClick={onOpenBackup}
                className="inline-flex items-center justify-center min-h-6 min-w-6 px-1 text-xs font-medium text-blue-300 hover:text-blue-200 underline underline-offset-4 transition-colors rounded focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
              >
                {ptBR.emptyWorkspace.restoreBackup}
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
