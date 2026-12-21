import { create } from 'zustand'
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type DiffMode,
  type MotionPreference,
  type Settings,
  type ThemePreference,
} from '../lib/storage'

interface SettingsState {
  settings: Settings
  setTheme: (theme: ThemePreference) => void
  setCodeFontSize: (size: number) => void
  setDiffMode: (mode: DiffMode) => void
  setMotion: (motion: MotionPreference) => void
  setShowLineNumbers: (show: boolean) => void
  setOnboardingDone: (done: boolean) => void
  replaceSettings: (settings: Settings) => void
  resetSettings: () => void
}

function apply(patch: Partial<Settings>, current: Settings): Settings {
  const next = { ...current, ...patch }
  saveSettings(next)
  return next
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: loadSettings(),
  setTheme: (theme) => set({ settings: apply({ theme }, get().settings) }),
  setCodeFontSize: (codeFontSize) =>
    set({ settings: apply({ codeFontSize: Math.min(20, Math.max(11, codeFontSize)) }, get().settings) }),
  setDiffMode: (defaultDiffMode) => set({ settings: apply({ defaultDiffMode }, get().settings) }),
  setMotion: (motion) => set({ settings: apply({ motion }, get().settings) }),
  setShowLineNumbers: (showLineNumbers) => set({ settings: apply({ showLineNumbers }, get().settings) }),
  setOnboardingDone: (onboardingDone) => set({ settings: apply({ onboardingDone }, get().settings) }),
  replaceSettings: (settings) => {
    saveSettings(settings)
    set({ settings })
  },
  resetSettings: () => {
    saveSettings(DEFAULT_SETTINGS)
    set({ settings: { ...DEFAULT_SETTINGS } })
  },
}))
