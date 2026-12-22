import { z } from 'zod'
import type { ChangedFile, PrCommit, PullRequest, PrState } from '../types'

export type GitHubErrorKind =
  | 'not-found'
  | 'forbidden'
  | 'rate-limited'
  | 'network'
  | 'validation'
  | 'http'

export class GitHubError extends Error {
  readonly kind: GitHubErrorKind
  readonly status?: number
  readonly rateLimitReset?: number
  constructor(kind: GitHubErrorKind, message: string, status?: number, rateLimitReset?: number) {
    super(message)
    this.name = 'GitHubError'
    this.kind = kind
    this.status = status
    this.rateLimitReset = rateLimitReset
  }
}

const prSchema = z.object({
  number: z.number(),
  title: z.string().default('(untitled)'),
  body: z.string().nullable().optional(),
  state: z.enum(['open', 'closed']),
  merged: z.boolean().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  additions: z.number().optional(),
  deletions: z.number().optional(),
  changed_files: z.number().optional(),
  html_url: z.string(),
  user: z.object({ login: z.string(), avatar_url: z.string().optional() }).nullable(),
  base: z.object({ ref: z.string() }),
  head: z.object({ ref: z.string() }),
})

const fileSchema = z.object({
  filename: z.string(),
  previous_filename: z.string().optional(),
  status: z.string(),
  additions: z.number().default(0),
  deletions: z.number().default(0),
  changes: z.number().default(0),
  patch: z.string().optional(),
  blob_url: z.string().optional(),
  html_url: z.string().optional(),
})

const commitSchema = z.object({
  sha: z.string(),
  html_url: z.string().optional(),
  commit: z.object({
    message: z.string().default(''),
    author: z.object({ name: z.string().optional(), date: z.string().optional() }).nullable().optional(),
    committer: z.object({ date: z.string().optional() }).nullable().optional(),
  }),
})

const API = 'https://api.github.com'
const CACHE_TTL_MS = 60_000
const MAX_FILES = 300
const MAX_PAGES = 10 // 100 per page → cap at 1000, but cap files at MAX_FILES for UI sanity

interface CacheEntry {
  at: number
  value: unknown
}

const cache = new Map<string, CacheEntry>()

function cacheGet<T>(key: string): T | undefined {
  const hit = cache.get(key)
  if (!hit) return undefined
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key)
    return undefined
  }
  return hit.value as T
}

function cacheSet(key: string, value: unknown) {
  cache.set(key, { at: Date.now(), value })
}

export function clearGitHubCache() {
  cache.clear()
}

async function apiFetch(path: string, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), 15_000)
  const onAbort = () => controller.abort(signal?.reason)
  if (signal) {
    if (signal.aborted) clearTimeout(timer)
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  try {
    return await fetch(`${API}${path}`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new GitHubError('network', 'Network request to GitHub failed. Check your connection and try again.')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

async function handleErrorResponse(res: Response): Promise<never> {
  const resetHeader = res.headers.get('x-ratelimit-reset')
  const reset = resetHeader ? Number(resetHeader) * 1000 : undefined
  const remaining = res.headers.get('x-ratelimit-remaining')
  let message = `GitHub responded with HTTP ${res.status}.`
  try {
    const body = (await res.json()) as { message?: string }
    if (body?.message) message = body.message
  } catch {
    // body wasn't JSON; keep generic message
  }
  if (res.status === 404) {
    throw new GitHubError('not-found', 'Pull request not found. It may be private, renamed, or deleted.', 404, reset)
  }
  if (res.status === 403) {
    if (remaining === '0' || /rate limit/i.test(message)) {
      throw new GitHubError('rate-limited', 'GitHub API rate limit reached for anonymous access. Try again later.', 403, reset)
    }
    throw new GitHubError('forbidden', message, 403, reset)
  }
  if (res.status === 429) {
    throw new GitHubError('rate-limited', 'GitHub API rate limit reached. Try again later.', 429, reset)
  }
  throw new GitHubError('http', message, res.status, reset)
}

async function apiGet<T>(path: string, signal: AbortSignal | undefined, parse: (data: unknown) => T, cacheKey?: string): Promise<T> {
  if (cacheKey) {
    const cached = cacheGet<T>(cacheKey)
    if (cached !== undefined) return cached
  }
  const res = await apiFetch(path, signal)
  if (!res.ok) await handleErrorResponse(res)
  let json: unknown
  try {
    json = await res.json()
  } catch {
    throw new GitHubError('validation', 'GitHub returned an unreadable response.')
  }
  const parsed = parse(json)
  if (cacheKey) cacheSet(cacheKey, parsed)
  return parsed
}

function mapState(state: 'open' | 'closed', merged?: boolean): PrState {
  if (state === 'open') return 'open'
  return merged ? 'merged' : 'closed'
}

export interface PullRequestResult {
  pullRequest: PullRequest
  /** True when the diff file list was truncated to stay responsive. */
  filesTruncated: boolean
}

export async function fetchPullRequest(
  owner: string,
  repo: string,
  number: number,
  signal?: AbortSignal,
): Promise<PullRequestResult> {
  const key = `pr:${owner}/${repo}#${number}`
  const cached = cacheGet<PullRequestResult>(key)
  if (cached) return cached

  const prJson = await apiGet(`/repos/${owner}/${repo}/pulls/${number}`, signal, (data) => {
    const parsed = prSchema.safeParse(data)
    if (!parsed.success) {
      throw new GitHubError('validation', 'GitHub returned an unexpected pull request payload.')
    }
    return parsed.data
  })

  const files: ChangedFile[] = []
  let page = 1
  let truncated = false
  for (; page <= MAX_PAGES; page += 1) {
    const pageFiles = await apiGet(
      `/repos/${owner}/${repo}/pulls/${number}/files?per_page=100&page=${page}`,
      signal,
      (data) => {
        const parsed = z.array(fileSchema).safeParse(data)
        if (!parsed.success) {
          throw new GitHubError('validation', 'GitHub returned an unexpected file list payload.')
        }
        return parsed.data
      },
    )
    for (const f of pageFiles) {
      files.push({
        filename: f.filename,
        previousFilename: f.previous_filename,
        status: normalizeStatus(f.status),
        additions: f.additions,
        deletions: f.deletions,
        changes: f.changes,
        patch: f.patch,
        blobUrl: f.blob_url ?? f.html_url,
        htmlUrl: f.html_url,
      })
    }
    if (pageFiles.length < 100) break
    if (files.length >= MAX_FILES) {
      truncated = true
      break
    }
  }
  if (page > MAX_PAGES) truncated = true

  // Commits are supplementary: a failure here must not fail the import.
  let commits: PullRequest['commits']
  try {
    commits = await fetchPullRequestCommits(owner, repo, number, signal)
  } catch {
    commits = undefined
  }

  const pullRequest: PullRequest = {
    id: `${owner}/${repo}#${number}`,
    source: 'github',
    owner,
    repo,
    number,
    title: prJson.title,
    body: prJson.body ?? undefined,
    author: prJson.user?.login ?? 'unknown',
    authorAvatar: prJson.user?.avatar_url,
    state: mapState(prJson.state, prJson.merged),
    baseBranch: prJson.base.ref,
    headBranch: prJson.head.ref,
    createdAt: prJson.created_at,
    updatedAt: prJson.updated_at,
    additions: prJson.additions ?? files.reduce((a, f) => a + f.additions, 0),
    deletions: prJson.deletions ?? files.reduce((a, f) => a + f.deletions, 0),
    changedFiles: prJson.changed_files ?? files.length,
    htmlUrl: prJson.html_url,
    files,
    commits,
    commitsFetchedAt: commits ? new Date().toISOString() : undefined,
  }

  const result: PullRequestResult = { pullRequest, filesTruncated: truncated }
  cacheSet(key, result)
  return result
}

/**
 * Fetches the commit list for a pull request (most recent last, per the API).
 * Cached for 60s like other GETs; throws GitHubError on failure so callers can
 * decide how to degrade (import keeps the PR without commits; manual refresh
 * surfaces the error).
 */
export async function fetchPullRequestCommits(
  owner: string,
  repo: string,
  number: number,
  signal?: AbortSignal,
): Promise<PrCommit[]> {
  const rawCommits = await apiGet(`/repos/${owner}/${repo}/pulls/${number}/commits?per_page=100`, signal, (data) => {
    const parsed = z.array(commitSchema).safeParse(data)
    return parsed.success ? parsed.data : []
  }, `commits:${owner}/${repo}#${number}`)
  return rawCommits.map((c) => ({
    sha: c.sha,
    message: (c.commit.message ?? '').split('\n')[0] ?? '',
    author: c.commit.author?.name ?? 'unknown',
    date: c.commit.author?.date ?? c.commit.committer?.date ?? '',
    htmlUrl: c.html_url,
  }))
}

function normalizeStatus(status: string): ChangedFile['status'] {
  switch (status) {
    case 'added':
    case 'removed':
    case 'renamed':
    case 'copied':
    case 'changed':
    case 'modified':
      return status
    default:
      return 'modified'
  }
}

/** Rough public-API budget note shown in the import UI. */
export const GITHUB_UNAUTHENTICATED_LIMIT = 60

/**
 * Fetches a single file's text from a public repository at a ref.
 * Used for expanded unchanged context in the diff viewer. Returns null on
 * any failure (missing file, binary, too large, rate limited).
 */
export async function fetchFileContent(
  owner: string,
  repo: string,
  path: string,
  ref: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const key = `file:${owner}/${repo}@${ref}:${path}`
  const cached = cacheGet<string | null>(key)
  if (cached !== undefined) return cached
  try {
    const url = `/repos/${owner}/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`
    const res = await apiFetch(url, signal)
    if (!res.ok) return null
    const json = (await res.json()) as { type?: string; encoding?: string; content?: string; size?: number }
    if (json.type !== 'file' || json.encoding !== 'base64' || typeof json.content !== 'string') return null
    if (typeof json.size === 'number' && json.size > 1024 * 1024) return null
    const binary = atob(json.content.replace(/\n/g, ''))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    const text = new TextDecoder('utf-8').decode(bytes)
    cacheSet(key, text)
    return text
  } catch {
    return null
  }
}

export interface RateLimitStatus {
  limit: number
  remaining: number
  /** Epoch milliseconds when the window resets. */
  resetAt: number
}

/**
 * Reads the current anonymous rate limit. GitHub's /rate_limit endpoint
 * does not count against the quota.
 */
export async function fetchRateLimit(signal?: AbortSignal): Promise<RateLimitStatus | null> {
  try {
    const res = await apiFetch('/rate_limit', signal)
    if (!res.ok) return null
    const json = (await res.json()) as { resources?: { core?: { limit?: number; remaining?: number; reset?: number } } }
    const core = json.resources?.core
    if (!core || typeof core.limit !== 'number' || typeof core.remaining !== 'number' || typeof core.reset !== 'number') {
      return null
    }
    return { limit: core.limit, remaining: core.remaining, resetAt: core.reset * 1000 }
  } catch {
    return null
  }
}
