import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useReviewsStore } from './reviews'
import { clearGitHubCache } from '../lib/github/client'
import type { PullRequest, ReviewRecord } from '../lib/types'

const PR: PullRequest = {
  id: 'o/r#7',
  source: 'github',
  owner: 'o',
  repo: 'r',
  number: 7,
  title: 'Improve caching',
  author: 'alice',
  state: 'open',
  baseBranch: 'main',
  headBranch: 'feat/caching',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
  additions: 10,
  deletions: 2,
  changedFiles: 1,
  htmlUrl: 'https://github.com/o/r/pull/7',
  files: [],
  commits: [
    { sha: 'oldcommit1', message: 'initial commit', author: 'Alice', date: '2026-01-01T00:00:00Z' },
  ],
  commitsFetchedAt: '2026-01-02T00:00:00Z',
}

function seedReview(): ReviewRecord {
  const record: ReviewRecord = {
    id: PR.id,
    source: 'github',
    addedAt: '2026-01-02T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    status: 'in-progress',
    pullRequest: PR,
    findings: [],
    notes: [],
    bookmarks: [],
    checklist: [],
    analysisMs: 100,
    analysisRanAt: '2026-01-02T00:00:00Z',
    analysisFiles: 1,
    analysisRules: 22,
  }
  useReviewsStore.setState({ reviews: { [PR.id]: record }, queue: [], activity: [], lastSaveError: null })
  return record
}

function commitsResponse(shas: string[]) {
  return shas.map((sha) => ({
    sha,
    html_url: `https://github.com/o/r/commit/${sha}`,
    commit: {
      message: `commit ${sha}`,
      author: { name: 'Alice', date: '2026-01-03T00:00:00Z' },
      committer: { date: '2026-01-03T00:00:00Z' },
    },
  }))
}

beforeEach(() => {
  window.localStorage.clear()
  clearGitHubCache()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('refreshCommits', () => {
  it('replaces the commit list and bumps commitsFetchedAt', async () => {
    seedReview()
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify(commitsResponse(['oldcommit1', 'newcommit2', 'newcommit3'])), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ))
    const result = await useReviewsStore.getState().refreshCommits(PR.id)
    expect(result).toEqual({ ok: true, added: 2 })
    const updated = useReviewsStore.getState().reviews[PR.id]
    expect(updated.pullRequest.commits).toHaveLength(3)
    expect(updated.pullRequest.commitsFetchedAt).not.toBe('2026-01-02T00:00:00Z')
  })

  it('keeps existing commits and reports the error when the request fails', async () => {
    seedReview()
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ message: 'nope' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      }),
    ))
    const result = await useReviewsStore.getState().refreshCommits(PR.id)
    expect(result.ok).toBe(false)
    expect(result.error).toBeTruthy()
    const kept = useReviewsStore.getState().reviews[PR.id]
    expect(kept.pullRequest.commits).toHaveLength(1)
    expect(kept.pullRequest.commits?.[0].sha).toBe('oldcommit1')
  })

  it('refuses to refresh non-GitHub reviews', async () => {
    seedReview()
    useReviewsStore.setState((state) => ({
      reviews: { [PR.id]: { ...state.reviews[PR.id], source: 'demo', pullRequest: { ...PR, source: 'demo' } } },
    }))
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const result = await useReviewsStore.getState().refreshCommits(PR.id)
    expect(result.ok).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
