import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  REVIEWS_KEY,
  SETTINGS_KEY,
  buildExport,
  clearAllStorage,
  emptyReviews,
  loadReviews,
  loadSettings,
  migrateReviews,
  parseImport,
  saveReviews,
  saveSettings,
} from './storage'

beforeEach(() => {
  window.localStorage.clear()
})

describe('reviews persistence', () => {
  it('returns empty state when nothing is stored', () => {
    const state = loadReviews()
    expect(state.reviews).toEqual({})
    expect(state.queue).toEqual([])
    expect(state.activity).toEqual([])
  })

  it('round-trips reviews through localStorage', () => {
    const state = emptyReviews()
    state.reviews['a/b#1'] = { id: 'a/b#1', pullRequest: { id: 'a/b#1' } } as never
    const result = saveReviews(state)
    expect(result.ok).toBe(true)
    const loaded = loadReviews()
    expect(loaded.reviews['a/b#1']).toBeDefined()
  })

  it('drops records that are not review-shaped', () => {
    const state = emptyReviews()
    state.reviews['bad'] = { id: 'bad' } as never
    saveReviews(state)
    expect(loadReviews().reviews['bad']).toBeUndefined()
  })

  it('migrates a v1 payload to the current schema', () => {
    const legacy = {
      schemaVersion: 1,
      savedAt: '2025-01-01T00:00:00.000Z',
      reviews: { 'x/y#2': { id: 'x/y#2', pullRequest: { id: 'x/y#2' } } },
      queue: [],
      activity: [],
    }
    const migrated = migrateReviews(legacy)
    expect(migrated).not.toBeNull()
    expect(migrated?.schemaVersion).toBe(2)
    expect(migrated?.reviews['x/y#2']).toBeDefined()
  })

  it('rejects future schema versions instead of guessing', () => {
    expect(migrateReviews({ schemaVersion: 999, reviews: {} })).toBeNull()
    expect(migrateReviews('not an object')).toBeNull()
  })

  it('returns empty state for corrupt JSON', () => {
    window.localStorage.setItem(REVIEWS_KEY, '{broken')
    expect(loadReviews().reviews).toEqual({})
  })

  it('reports a quota error instead of throwing', () => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError')
    }
    try {
      const result = saveReviews(emptyReviews())
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error).toMatch(/full/i)
    } finally {
      Storage.prototype.setItem = original
    }
  })
})

describe('settings persistence', () => {
  it('returns defaults when nothing is stored', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it('clamps font size and rejects invalid theme values', () => {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ theme: 'neon', codeFontSize: 999, defaultDiffMode: 'weird' }))
    const s = loadSettings()
    expect(s.theme).toBe('dark')
    expect(s.codeFontSize).toBe(20)
    expect(s.defaultDiffMode).toBe('split')
  })

  it('saves and loads settings', () => {
    saveSettings({ ...DEFAULT_SETTINGS, theme: 'light', codeFontSize: 16 })
    const s = loadSettings()
    expect(s.theme).toBe('light')
    expect(s.codeFontSize).toBe(16)
  })
})

describe('export / import', () => {
  it('builds an export and parses it back', () => {
    const state = emptyReviews()
    state.reviews['o/r#3'] = { id: 'o/r#3', pullRequest: { id: 'o/r#3' } } as never
    const exported = buildExport(state, { ...DEFAULT_SETTINGS, theme: 'light' })
    const parsed = parseImport(JSON.stringify(exported))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.data.reviews.reviews['o/r#3']).toBeDefined()
      expect(parsed.data.settings.theme).toBe('light')
    }
  })

  it('rejects foreign or invalid JSON', () => {
    expect(parseImport('{"app":"other"}').ok).toBe(false)
    expect(parseImport('not json').ok).toBe(false)
  })

  it('clears all storage keys', () => {
    saveReviews(emptyReviews())
    saveSettings(DEFAULT_SETTINGS)
    clearAllStorage()
    expect(window.localStorage.getItem(REVIEWS_KEY)).toBeNull()
    expect(window.localStorage.getItem(SETTINGS_KEY)).toBeNull()
  })
})
