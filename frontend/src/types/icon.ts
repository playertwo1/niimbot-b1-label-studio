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
