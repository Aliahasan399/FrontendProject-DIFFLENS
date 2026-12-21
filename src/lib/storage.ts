import type { ActivityEvent, QueueItem, ReviewRecord } from './types'

export const SCHEMA_VERSION = 2
export const REVIEWS_KEY = 'difflens.reviews.v2'
export const SETTINGS_KEY = 'difflens.settings.v2'
export const LEGACY_KEYS = ['difflens.reviews.v1', 'difflens.settings.v1']

export interface PersistedReviews {
  schemaVersion: number
  savedAt: string
  reviews: Record<string, ReviewRecord>
  queue: QueueItem[]
  activity: ActivityEvent[]
}

export type ThemePreference = 'dark' | 'light' | 'system'
export type DiffMode = 'split' | 'unified'
export type MotionPreference = 'full' | 'reduced' | 'system'

export interface Settings {
  schemaVersion: number
  theme: ThemePreference
  codeFontSize: number
  defaultDiffMode: DiffMode
  motion: MotionPreference
  defaultSeverityFilter: string
  onboardingDone: boolean
  showLineNumbers: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: SCHEMA_VERSION,
  theme: 'dark',
  codeFontSize: 13,
  defaultDiffMode: 'split',
  motion: 'system',
  defaultSeverityFilter: 'all',
  onboardingDone: false,
  showLineNumbers: true,
}

function hasWindow(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

export function emptyReviews(): PersistedReviews {
  return {
    schemaVersion: SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    reviews: {},
    queue: [],
    activity: [],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Migrate older payloads forward. Unknown shapes are discarded, never trusted. */
export function migrateReviews(raw: unknown): PersistedReviews | null {
  if (!isRecord(raw)) return null
  const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0
  if (version > SCHEMA_VERSION) return null
  const reviews = isRecord(raw.reviews) ? (raw.reviews as Record<string, ReviewRecord>) : {}
  // Drop entries that do not at least look like a review record.
  for (const [id, record] of Object.entries(reviews)) {
    if (!isRecord(record) || !isRecord((record as unknown as Record<string, unknown>).pullRequest)) {
      delete reviews[id]
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : new Date().toISOString(),
    reviews,
    queue: Array.isArray(raw.queue) ? (raw.queue as QueueItem[]) : [],
    activity: Array.isArray(raw.activity) ? (raw.activity as ActivityEvent[]) : [],
  }
}

export function loadReviews(): PersistedReviews {
  if (!hasWindow()) return emptyReviews()
  try {
    const raw = window.localStorage.getItem(REVIEWS_KEY)
    if (!raw) return emptyReviews()
    return migrateReviews(JSON.parse(raw)) ?? emptyReviews()
  } catch {
    return emptyReviews()
  }
}

export type SaveResult = { ok: true } | { ok: false; error: string }

export function saveReviews(state: PersistedReviews): SaveResult {
  if (!hasWindow()) return { ok: false, error: 'No browser storage available.' }
  try {
    window.localStorage.setItem(REVIEWS_KEY, JSON.stringify({ ...state, savedAt: new Date().toISOString() }))
    return { ok: true }
  } catch (err) {
    const quota = err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22)
    return {
      ok: false,
      error: quota
        ? 'Local storage is full. Remove old reviews from History to free space.'
        : 'Could not save review data locally.',
    }
  }
}

export function loadSettings(): Settings {
  if (!hasWindow()) return DEFAULT_SETTINGS
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return DEFAULT_SETTINGS
    const merged = { ...DEFAULT_SETTINGS, ...parsed, schemaVersion: SCHEMA_VERSION } as Settings
    if (!['dark', 'light', 'system'].includes(merged.theme)) merged.theme = 'dark'
    if (!['split', 'unified'].includes(merged.defaultDiffMode)) merged.defaultDiffMode = 'split'
    merged.codeFontSize = Math.min(20, Math.max(11, Number(merged.codeFontSize) || 13))
    return merged
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: Settings) {
  if (!hasWindow()) return
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Settings are small; a quota error here means storage is unusable.
  }
}

export interface AppExport {
  app: 'difflens'
  exportedAt: string
  schemaVersion: number
  reviews: PersistedReviews
  settings: Settings
}

export function buildExport(reviews: PersistedReviews, settings: Settings): AppExport {
  return {
    app: 'difflens',
    exportedAt: new Date().toISOString(),
    schemaVersion: SCHEMA_VERSION,
    reviews,
    settings,
  }
}

export function parseImport(text: string): { ok: true; data: AppExport } | { ok: false; error: string } {
  try {
    const raw: unknown = JSON.parse(text)
    if (!isRecord(raw) || raw.app !== 'difflens') {
      return { ok: false, error: 'This file is not a DiffLens export.' }
    }
    const reviews = migrateReviews(raw.reviews)
    if (!reviews) return { ok: false, error: 'The export has an unsupported schema version.' }
    const settings = isRecord(raw.settings) ? ({ ...DEFAULT_SETTINGS, ...raw.settings } as Settings) : DEFAULT_SETTINGS
    return { ok: true, data: { app: 'difflens', exportedAt: String(raw.exportedAt ?? ''), schemaVersion: SCHEMA_VERSION, reviews, settings } }
  } catch {
    return { ok: false, error: 'The file is not valid JSON.' }
  }
}

export function clearAllStorage() {
  if (!hasWindow()) return
  for (const key of [REVIEWS_KEY, SETTINGS_KEY, ...LEGACY_KEYS]) {
    try { window.localStorage.removeItem(key) } catch { /* ignore */ }
  }
}

export function storageFootprintBytes(): number {
  if (!hasWindow()) return 0
  let total = 0
  for (const key of [REVIEWS_KEY, SETTINGS_KEY]) {
    const value = window.localStorage.getItem(key)
    if (value) total += key.length + value.length
  }
  return total
}
