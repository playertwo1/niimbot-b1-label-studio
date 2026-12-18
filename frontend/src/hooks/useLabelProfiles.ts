import { useSyncExternalStore } from 'react'
import {
  LABEL_PROFILES,
  getAllProfiles,
  getCustomProfiles,
  subscribeCustomProfiles,
  type LabelProfile,
} from '../types/label'

export function useLabelProfiles(): {
  builtInProfiles: LabelProfile[]
  customProfiles: LabelProfile[]
  allProfiles: LabelProfile[]
} {
  const customProfiles = useSyncExternalStore(
    subscribeCustomProfiles,
    getCustomProfiles,
    getCustomProfiles,
  )
  const allProfiles = useSyncExternalStore(
    subscribeCustomProfiles,
    getAllProfiles,
    getAllProfiles,
  )

  return {
    builtInProfiles: LABEL_PROFILES,
    customProfiles,
    allProfiles,
  }
}
