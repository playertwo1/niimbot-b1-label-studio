import type { NormalizedIconCrop } from '../lib/icon-b1'
import type { IconGenerationMetadata } from '../lib/icon-prompt'

export interface ImageB1Preparation {
  crop: NormalizedIconCrop
  threshold: number
  thickening: 0 | 1 | 2
}

export interface PersonalIcon {
  id: string
  name: string
  categories: string[]
  favorite: boolean
  originalPng: string
  /** Código fonte SVG original sanitizado, preservado como dado inerte (E17 - G10.2). */
  originalSvg?: string
  /** Formato de origem do ícone. */
  sourceFormat?: 'png' | 'svg'
  width: number
  height: number
  source: 'local' | 'chatgpt-manual'
  generation?: IconGenerationMetadata
  processingParameters: {
    threshold: number
    thickening: 0 | 1 | 2
  }
  createdAt: string
  updatedAt: string
}
