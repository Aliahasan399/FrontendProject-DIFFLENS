import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearGitHubCache,
  fetchFileContent,
  fetchPullRequest,
  fetchPullRequestCommits,
  fetchRateLimit,
  GitHubError,
} from './client'

const PR_JSON = {
  number: 42,
  title: 'Improve caching',
  body: 'Body text',
  state: 'closed',
  merged: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
  additions: 10,
  deletions: 2,
  changed_files: 1,
  html_url: 'https://github.com/o/r/pull/42',
  user: { login: 'alice', avatar_url: 'https://example.com/a.png' },
  base: { ref: 'main' },
  head: { ref: 'feature/caching' },
}

const FILES_JSON = [
  { filename: 'src/a.ts', status: 'modified', additions: 10, deletions: 2, changes: 12, patch: '@@ -1 +1 @@\n-a\n+b', blob_url: 'https://x/blob', html_url: 'https://x/html' },
]

const COMMITS_JSON = [
  {
    sha: 'abc1234567890',
    html_url: 'https://github.com/o/r/commit/abc1234',
    commit: {
      message: 'feat: improve things\n\nwith a long body',
      author: { name: 'Alice', date: '2026-01-01T00:00:00Z' },
      committer: { date: '2026-01-01T00:00:00Z' },
    },
  },
]

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}

/** Routes mock fetch calls by URL path. */
function mockFetchRouter(routes: Record<string, () => Response | Promise<Response>>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    for (const [needle, handler] of Object.entries(routes)) {
      if (url.includes(needle)) return handler()
    }
    throw new Error(`Unexpected URL in test: ${url}`)
  })
}

beforeEach(() => {
  clearGitHubCache()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchPullRequest', () => {
  it('normalizes PR metadata, files and commits', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({
      '/pulls/42/files': () => jsonResponse(FILES_JSON),
      '/pulls/42/commits': () => jsonResponse(COMMITS_JSON),
      '/pulls/42': () => jsonResponse(PR_JSON),
    }))
    const { pullRequest, filesTruncated } = await fetchPullRequest('o', 'r', 42)
    expect(filesTruncated).toBe(false)
    expect(pullRequest.id).toBe('o/r#42')
    expect(pullRequest.state).toBe('merged')
    expect(pullRequest.author).toBe('alice')
    expect(pullRequest.baseBranch).toBe('main')
    expect(pullRequest.headBranch).toBe('feature/caching')
    expect(pullRequest.files).toHaveLength(1)
    expect(pullRequest.files[0].patch).toContain('@@')
    expect(pullRequest.commits).toHaveLength(1)
    expect(pullRequest.commits?.[0].message).toBe('feat: improve things')
    expect(pullRequest.commits?.[0].author).toBe('Alice')
    expect(typeof pullRequest.commitsFetchedAt).toBe('string')
  })

  it('paginates the files endpoint until a short page arrives', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({
      filename: `src/f${i}.ts`, status: 'modified', additions: 1, deletions: 1, changes: 2,
    }))
    const page2 = [{ filename: 'src/last.ts', status: 'added', additions: 5, deletions: 0, changes: 5 }]
    const filesUrls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/pulls/42/files')) {
        filesUrls.push(url)
        return jsonResponse(url.includes('page=2') ? page2 : page1)
      }
      if (url.includes('/pulls/42/commits')) return jsonResponse([])
      return jsonResponse(PR_JSON)
    }))
    const { pullRequest } = await fetchPullRequest('o', 'r', 42)
    expect(pullRequest.files).toHaveLength(101)
    expect(filesUrls.some((u) => u.includes('page=1'))).toBe(true)
    expect(filesUrls.some((u) => u.includes('page=2'))).toBe(true)
  })

  it('still succeeds when the commits endpoint fails', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({
      '/pulls/42/files': () => jsonResponse(FILES_JSON),
      '/pulls/42/commits': () => jsonResponse({ message: 'boom' }, 500),
      '/pulls/42': () => jsonResponse(PR_JSON),
    }))
    const { pullRequest } = await fetchPullRequest('o', 'r', 42)
    expect(pullRequest.files).toHaveLength(1)
    expect(pullRequest.commits).toBeUndefined()
    expect(pullRequest.commitsFetchedAt).toBeUndefined()
  })

  it('throws a rate-limited error with the reset timestamp', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({
      '/pulls/42': () => jsonResponse({ message: 'API rate limit exceeded' }, 403, {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': '1900000000',
      }),
    }))
    const err = await fetchPullRequest('o', 'r', 42).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(GitHubError)
    expect((err as GitHubError).kind).toBe('rate-limited')
    expect((err as GitHubError).rateLimitReset).toBe(1900000000 * 1000)
  })

  it('maps 404 to not-found', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({ '/pulls/42': () => jsonResponse({ message: 'Not Found' }, 404) }))
    const err = await fetchPullRequest('o', 'r', 42).catch((e: unknown) => e)
    expect((err as GitHubError).kind).toBe('not-found')
  })

  it('serves repeat calls from the 60s cache', async () => {
    const fetchMock = mockFetchRouter({
      '/pulls/42/files': () => jsonResponse(FILES_JSON),
      '/pulls/42/commits': () => jsonResponse(COMMITS_JSON),
      '/pulls/42': () => jsonResponse(PR_JSON),
    })
    vi.stubGlobal('fetch', fetchMock)
    await fetchPullRequest('o', 'r', 42)
    const callsAfterFirst = fetchMock.mock.calls.length
    await fetchPullRequest('o', 'r', 42)
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst)
  })
})

describe('fetchPullRequestCommits', () => {
  it('returns normalized commit entries', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({ '/pulls/42/commits': () => jsonResponse(COMMITS_JSON) }))
    const commits = await fetchPullRequestCommits('o', 'r', 42)
    expect(commits).toEqual([
      expect.objectContaining({ sha: 'abc1234567890', message: 'feat: improve things', author: 'Alice' }),
    ])
  })

  it('throws on HTTP failure so callers can decide how to degrade', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({ '/pulls/42/commits': () => jsonResponse({ message: 'nope' }, 500) }))
    await expect(fetchPullRequestCommits('o', 'r', 42)).rejects.toBeInstanceOf(GitHubError)
  })
})

describe('fetchFileContent', () => {
  it('decodes base64 file content', async () => {
    const content = 'const answer = 42\n'
    vi.stubGlobal('fetch', mockFetchRouter({
      '/contents/': () => jsonResponse({
        type: 'file',
        encoding: 'base64',
        size: content.length,
        content: Buffer.from(content, 'utf8').toString('base64'),
      }),
    }))
    expect(await fetchFileContent('o', 'r', 'src/x.ts', 'main')).toBe(content)
  })

  it('returns null for non-file payloads and HTTP errors', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({ '/contents/': () => jsonResponse({ type: 'dir' }) }))
    expect(await fetchFileContent('o', 'r', 'src', 'main')).toBeNull()
    vi.stubGlobal('fetch', mockFetchRouter({ '/contents/': () => jsonResponse({}, 404) }))
    clearGitHubCache()
    expect(await fetchFileContent('o', 'r', 'src/x.ts', 'main')).toBeNull()
  })

  it('rejects files larger than 1 MB', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({
      '/contents/': () => jsonResponse({ type: 'file', encoding: 'base64', size: 1024 * 1024 + 1, content: '' }),
    }))
    expect(await fetchFileContent('o', 'r', 'big.bin', 'main')).toBeNull()
  })
})

describe('fetchRateLimit', () => {
  it('parses the core quota', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({
      '/rate_limit': () => jsonResponse({ resources: { core: { limit: 60, remaining: 17, reset: 1900000000 } } }),
    }))
    const status = await fetchRateLimit()
    expect(status).toEqual({ limit: 60, remaining: 17, resetAt: 1900000000 * 1000 })
  })

  it('returns null when the endpoint fails', async () => {
    vi.stubGlobal('fetch', mockFetchRouter({ '/rate_limit': () => jsonResponse({}, 500) }))
    expect(await fetchRateLimit()).toBeNull()
  })
})
