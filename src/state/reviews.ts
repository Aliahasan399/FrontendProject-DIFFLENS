import { create } from 'zustand'
import type {
  ActivityEvent,
  ChecklistItem,
  FindingStatus,
  PullRequest,
  QueueItem,
  ReviewFinding,
  ReviewRecord,
  ReviewStatus,
} from '../lib/types'
import { analyzePullRequest, type AnalysisStats } from '../lib/review/engine'
import { fetchFileContent, fetchPullRequestCommits, GitHubError } from '../lib/github/client'
import { loadReviews, saveReviews, type PersistedReviews } from '../lib/storage'

export const DEFAULT_CHECKLIST: Omit<ChecklistItem, 'id' | 'done'>[] = [
  { label: 'Understand the purpose of this pull request', custom: false },
  { label: 'Inspect the most important changed files', custom: false },
  { label: 'Inspect security findings', custom: false },
  { label: 'Inspect reliability and bug-risk findings', custom: false },
  { label: 'Inspect performance findings', custom: false },
  { label: 'Check unresolved review comments', custom: false },
  { label: 'Prepare the final review summary', custom: false },
]

export function makeChecklist(): ChecklistItem[] {
  return DEFAULT_CHECKLIST.map((item, index) => ({
    ...item,
    id: `chk_${index}`,
    done: false,
  }))
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

interface ReviewsState {
  reviews: Record<string, ReviewRecord>
  queue: QueueItem[]
  activity: ActivityEvent[]
  lastSaveError: string | null

  /** Import/analyze a pull request (demo, GitHub or patch) into a review record. */
  startReview: (pr: PullRequest) => { reviewId: string; findings: number; stats: AnalysisStats }
  /** Re-run the engine on an existing review, keeping manual statuses where findings still exist. */
  reanalyze: (reviewId: string) => AnalysisStats | null
  setReviewStatus: (reviewId: string, status: ReviewStatus) => void
  setFindingStatus: (reviewId: string, findingId: string, status: FindingStatus) => void
  setFindingNote: (reviewId: string, findingId: string, note: string) => void
  toggleChecklistItem: (reviewId: string, itemId: string) => void
  addChecklistItem: (reviewId: string, label: string) => void
  removeChecklistItem: (reviewId: string, itemId: string) => void
  addNote: (reviewId: string, body: string, findingId?: string) => void
  removeNote: (reviewId: string, noteId: string) => void
  toggleBookmark: (reviewId: string, key: string) => void
  enqueue: (pr: Pick<PullRequest, 'id' | 'title' | 'repo' | 'number' | 'owner'>, priority?: QueueItem['priority']) => void
  updateQueue: (id: string, patch: Partial<Pick<QueueItem, 'priority' | 'status'>>) => void
  removeFromQueue: (id: string) => void
  removeReview: (reviewId: string) => void
  clearHistory: () => void
  replaceAll: (data: PersistedReviews) => void
  recordEvent: (kind: ActivityEvent['kind'], message: string) => void
  /** Fetches full file contents for a GitHub review (on demand, capped). */
  loadFileContext: (reviewId: string, filePath: string) => Promise<boolean>
  loadAllFileContext: (reviewId: string, maxFiles?: number) => Promise<number>
  /**
   * Re-fetch the commit list for a GitHub review. Returns the refresh outcome;
   * on failure the previously stored commits are kept.
   */
  refreshCommits: (reviewId: string) => Promise<{ ok: boolean; error?: string; added?: number }>
  dismissSaveError: () => void
}

const initial = loadReviews()

/**
 * Full file contents are kept in memory only. Persisting them would blow the
 * localStorage quota, so drop `fileContext` from the snapshot that is written.
 * After a reload, gaps fall back to showing counts until re-fetched.
 */
function withoutFileContext(reviews: Record<string, ReviewRecord>): Record<string, ReviewRecord> {
  const slim: Record<string, ReviewRecord> = {}
  for (const [id, record] of Object.entries(reviews)) {
    if (record.fileContext) {
      const { fileContext: _fileContext, ...rest } = record
      slim[id] = rest
    } else {
      slim[id] = record
    }
  }
  return slim
}

function persist(next: { reviews: Record<string, ReviewRecord>; queue: QueueItem[]; activity: ActivityEvent[] }): string | null {
  const result = saveReviews({ schemaVersion: 2, savedAt: new Date().toISOString(), ...next, reviews: withoutFileContext(next.reviews) })
  return result.ok ? null : result.error
}

function event(kind: ActivityEvent['kind'], message: string): ActivityEvent {
  return { id: uid('evt'), at: new Date().toISOString(), kind, message }
}

export const useReviewsStore = create<ReviewsState>((set, get) => ({
  reviews: initial.reviews,
  queue: initial.queue,
  activity: initial.activity,
  lastSaveError: null,

  startReview: (pr) => {
    const reviewId = pr.id
    const { findings, stats } = analyzePullRequest(reviewId, pr.files)
    const now = new Date().toISOString()
    const existing = get().reviews[reviewId]
    const record: ReviewRecord = {
      id: reviewId,
      source: pr.source,
      addedAt: existing?.addedAt ?? now,
      updatedAt: now,
      status: existing?.status ?? 'in-progress',
      pullRequest: pr,
      findings,
      notes: existing?.notes ?? [],
      bookmarks: existing?.bookmarks ?? [],
      checklist: existing?.checklist ?? makeChecklist(),
      analysisMs: stats.durationMs,
      analysisRanAt: now,
      analysisFiles: stats.filesInspected,
      analysisRules: stats.rulesRun,
    }
    const reviews = { ...get().reviews, [reviewId]: record }
    const activity = [event('review-created', `Started review of ${pr.owner}/${pr.repo} #${pr.number}`), ...get().activity].slice(0, 200)
    const saveError = persist({ reviews, queue: get().queue, activity })
    set({ reviews, activity, lastSaveError: saveError })
    return { reviewId, findings: findings.length, stats }
  },

  reanalyze: (reviewId) => {
    const existing = get().reviews[reviewId]
    if (!existing) return null
    const { findings, stats } = analyzePullRequest(reviewId, existing.pullRequest.files)
    const previousByKey = new Map(existing.findings.map((f) => [`${f.ruleId}|${f.filePath}|${f.line}|${f.evidence}`, f]))
    const merged: ReviewFinding[] = findings.map((f) => {
      const prev = previousByKey.get(`${f.ruleId}|${f.filePath}|${f.line}|${f.evidence}`)
      return prev ? { ...f, status: prev.status, note: prev.note } : f
    })
    const record: ReviewRecord = {
      ...existing,
      findings: merged,
      updatedAt: new Date().toISOString(),
      analysisMs: stats.durationMs,
      analysisRanAt: new Date().toISOString(),
      analysisFiles: stats.filesInspected,
      analysisRules: stats.rulesRun,
    }
    const reviews = { ...get().reviews, [reviewId]: record }
    const activity = [event('analysis-run', `Re-ran analysis on ${reviewId} (${merged.length === 1 ? '1 finding' : `${merged.length} findings`})`), ...get().activity].slice(0, 200)
    set({ reviews, activity, lastSaveError: persist({ reviews, queue: get().queue, activity }) })
    return stats
  },

  setReviewStatus: (reviewId, status) => {
    const existing = get().reviews[reviewId]
    if (!existing) return
    const reviews = { ...get().reviews, [reviewId]: { ...existing, status, updatedAt: new Date().toISOString() } }
    const activity = status === 'completed'
      ? [event('review-completed', `Completed review of ${reviewId}`), ...get().activity].slice(0, 200)
      : get().activity
    set({ reviews, activity, lastSaveError: persist({ reviews, queue: get().queue, activity }) })
  },

  setFindingStatus: (reviewId, findingId, status) => {
    const existing = get().reviews[reviewId]
    if (!existing) return
    const findings = existing.findings.map((f) => (f.id === findingId ? { ...f, status } : f))
    const reviews = {
      ...get().reviews,
      [reviewId]: { ...existing, findings, updatedAt: new Date().toISOString() },
    }
    const activity = status === 'resolved'
      ? [event('finding-resolved', `Resolved a finding in ${reviewId}`), ...get().activity].slice(0, 200)
      : get().activity
    set({ reviews, activity, lastSaveError: persist({ reviews, queue: get().queue, activity }) })
  },

  setFindingNote: (reviewId, findingId, note) => {
    const existing = get().reviews[reviewId]
    if (!existing) return
    const findings = existing.findings.map((f) => (f.id === findingId ? { ...f, note } : f))
    const reviews = { ...get().reviews, [reviewId]: { ...existing, findings, updatedAt: new Date().toISOString() } }
    set({ reviews, lastSaveError: persist({ reviews, queue: get().queue, activity: get().activity }) })
  },

  toggleChecklistItem: (reviewId, itemId) => {
    const existing = get().reviews[reviewId]
    if (!existing) return
    const checklist = existing.checklist.map((c) => (c.id === itemId ? { ...c, done: !c.done } : c))
    const reviews = { ...get().reviews, [reviewId]: { ...existing, checklist, updatedAt: new Date().toISOString() } }
    set({ reviews, lastSaveError: persist({ reviews, queue: get().queue, activity: get().activity }) })
  },

  addChecklistItem: (reviewId, label) => {
    const existing = get().reviews[reviewId]
    if (!existing || !label.trim()) return
    const checklist = [...existing.checklist, { id: uid('chk'), label: label.trim(), custom: true, done: false }]
    const reviews = { ...get().reviews, [reviewId]: { ...existing, checklist, updatedAt: new Date().toISOString() } }
    set({ reviews, lastSaveError: persist({ reviews, queue: get().queue, activity: get().activity }) })
  },

  removeChecklistItem: (reviewId, itemId) => {
    const existing = get().reviews[reviewId]
    if (!existing) return
    const checklist = existing.checklist.filter((c) => c.id !== itemId)
    const reviews = { ...get().reviews, [reviewId]: { ...existing, checklist, updatedAt: new Date().toISOString() } }
    set({ reviews, lastSaveError: persist({ reviews, queue: get().queue, activity: get().activity }) })
  },

  addNote: (reviewId, body, findingId) => {
    const existing = get().reviews[reviewId]
    if (!existing || !body.trim()) return
    const notes = [{ id: uid('note'), body: body.trim(), createdAt: new Date().toISOString(), findingId }, ...existing.notes]
    const reviews = { ...get().reviews, [reviewId]: { ...existing, notes, updatedAt: new Date().toISOString() } }
    set({ reviews, lastSaveError: persist({ reviews, queue: get().queue, activity: get().activity }) })
  },

  removeNote: (reviewId, noteId) => {
    const existing = get().reviews[reviewId]
    if (!existing) return
    const notes = existing.notes.filter((n) => n.id !== noteId)
    const reviews = { ...get().reviews, [reviewId]: { ...existing, notes, updatedAt: new Date().toISOString() } }
    set({ reviews, lastSaveError: persist({ reviews, queue: get().queue, activity: get().activity }) })
  },

  toggleBookmark: (reviewId, key) => {
    const existing = get().reviews[reviewId]
    if (!existing) return
    const bookmarks = existing.bookmarks.includes(key)
      ? existing.bookmarks.filter((b) => b !== key)
      : [...existing.bookmarks, key]
    const reviews = { ...get().reviews, [reviewId]: { ...existing, bookmarks, updatedAt: new Date().toISOString() } }
    set({ reviews, lastSaveError: persist({ reviews, queue: get().queue, activity: get().activity }) })
  },

  enqueue: (pr, priority = 'normal') => {
    if (get().queue.some((q) => q.prId === pr.id && q.status !== 'done')) return
    const item: QueueItem = {
      id: uid('q'),
      prId: pr.id,
      title: pr.title,
      repo: `${pr.owner}/${pr.repo}`,
      number: pr.number,
      priority,
      addedAt: new Date().toISOString(),
      status: 'queued',
    }
    const queue = [item, ...get().queue]
    set({ queue, lastSaveError: persist({ reviews: get().reviews, queue, activity: get().activity }) })
  },

  updateQueue: (id, patch) => {
    const queue = get().queue.map((q) => (q.id === id ? { ...q, ...patch } : q))
    set({ queue, lastSaveError: persist({ reviews: get().reviews, queue, activity: get().activity }) })
  },

  removeFromQueue: (id) => {
    const queue = get().queue.filter((q) => q.id !== id)
    set({ queue, lastSaveError: persist({ reviews: get().reviews, queue, activity: get().activity }) })
  },

  removeReview: (reviewId) => {
    const reviews = { ...get().reviews }
    delete reviews[reviewId]
    set({ reviews, lastSaveError: persist({ reviews, queue: get().queue, activity: get().activity }) })
  },

  clearHistory: () => {
    set({ reviews: {}, queue: [], activity: [], lastSaveError: persist({ reviews: {}, queue: [], activity: [] }) })
  },

  replaceAll: (data) => {
    set({
      reviews: data.reviews,
      queue: data.queue,
      activity: data.activity,
      lastSaveError: persist({ reviews: data.reviews, queue: data.queue, activity: data.activity }),
    })
  },

  recordEvent: (kind, message) => {
    const activity = [event(kind, message), ...get().activity].slice(0, 200)
    set({ activity, lastSaveError: persist({ reviews: get().reviews, queue: get().queue, activity }) })
  },

  dismissSaveError: () => set({ lastSaveError: null }),

  loadFileContext: async (reviewId, filePath) => {
    const existing = get().reviews[reviewId]
    const pr = existing?.pullRequest
    if (!existing || !pr || pr.source !== 'github') return false
    const file = pr.files.find((f) => f.filename === filePath)
    if (!file) return false
    // Deleted files have no head content; their diff already shows every line.
    if (file.status === 'removed') return false
    const content = await fetchFileContent(pr.owner, pr.repo, file.filename, pr.headBranch)
    if (content === null) return false
    const current = get().reviews[reviewId]
    if (!current) return false
    const record: ReviewRecord = {
      ...current,
      fileContext: { ...(current.fileContext ?? {}), [filePath]: content },
    }
    const reviews = { ...get().reviews, [reviewId]: record }
    set({ reviews, lastSaveError: persist({ reviews, queue: get().queue, activity: get().activity }) })
    return true
  },

  refreshCommits: async (reviewId) => {
    const existing = get().reviews[reviewId]
    const pr = existing?.pullRequest
    if (!existing || !pr || pr.source !== 'github') {
      return { ok: false, error: 'Commit refresh is only available for GitHub imports.' }
    }
    try {
      const commits = await fetchPullRequestCommits(pr.owner, pr.repo, pr.number)
      const current = get().reviews[reviewId]
      if (!current) return { ok: false, error: 'This review no longer exists.' }
      const previous = current.pullRequest.commits?.length ?? 0
      const pullRequest = { ...current.pullRequest, commits, commitsFetchedAt: new Date().toISOString() }
      const record: ReviewRecord = { ...current, pullRequest, updatedAt: new Date().toISOString() }
      const reviews = { ...get().reviews, [reviewId]: record }
      const saveError = persist({ reviews, queue: get().queue, activity: get().activity })
      set({ reviews, lastSaveError: saveError })
      return { ok: true, added: commits.length - previous }
    } catch (err) {
      if (err instanceof GitHubError) {
        const reset = err.rateLimitReset ? ` Limit resets ${new Date(err.rateLimitReset).toLocaleTimeString()}.` : ''
        return {
          ok: false,
          error: err.kind === 'rate-limited'
            ? `GitHub API rate limit reached.${reset}`
            : err.kind === 'not-found'
              ? 'Pull request not found. It may have been deleted or made private.'
              : err.message,
        }
      }
      return { ok: false, error: 'Could not refresh commits. Check your connection and try again.' }
    }
  },

  loadAllFileContext: async (reviewId, maxFiles = 10) => {
    const existing = get().reviews[reviewId]
    const pr = existing?.pullRequest
    if (!existing || !pr || pr.source !== 'github') return 0
    let loaded = 0
    for (const file of pr.files.slice(0, maxFiles)) {
      if (existing.fileContext?.[file.filename]) {
        loaded += 1
        continue
      }
      const ok = await get().loadFileContext(reviewId, file.filename)
      if (ok) loaded += 1
    }
    return loaded
  },
}))
