export interface ParsedPrUrl {
  owner: string
  repo: string
  number: number
}

export type PrUrlParseResult =
  | { ok: true; value: ParsedPrUrl }
  | { ok: false; error: string }

const REPO_PART = '[A-Za-z0-9_.-]{1,100}'

/**
 * Parse a GitHub pull-request URL like:
 *   https://github.com/owner/repo/pull/123
 *   https://github.com/owner/repo/pull/123/files
 *   github.com/owner/repo/pull/123
 *   git@github.com:owner/repo.git + number entered separately? no — URL only here.
 */
export function parseGitHubPrUrl(input: string): PrUrlParseResult {
  const raw = input.trim()
  if (!raw) return { ok: false, error: 'Enter a GitHub pull request URL.' }

  let url: URL
  try {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    url = new URL(withScheme)
  } catch {
    return { ok: false, error: 'That does not look like a valid URL.' }
  }

  const host = url.hostname.toLowerCase()
  if (host !== 'github.com' && host !== 'www.github.com') {
    return { ok: false, error: `Expected github.com, got "${url.hostname}".` }
  }

  const segments = url.pathname.split('/').filter(Boolean)
  if (segments.length < 4) {
    return { ok: false, error: 'Expected a URL like github.com/owner/repo/pull/123.' }
  }
  const [owner, repo, kind, numberRaw] = segments
  const repoClean = repo.replace(/\.git$/i, '')
  if (!new RegExp(`^${REPO_PART}$`).test(owner) || !new RegExp(`^${REPO_PART}$`).test(repoClean)) {
    return { ok: false, error: 'The owner or repository name looks invalid.' }
  }
  if (kind !== 'pull' && kind !== 'pulls') {
    return { ok: false, error: `Expected "/pull/" in the URL, got "/${kind}/".` }
  }
  const num = Number(numberRaw)
  if (!Number.isInteger(num) || num <= 0) {
    return { ok: false, error: `"${numberRaw}" is not a valid pull request number.` }
  }
  return { ok: true, value: { owner, repo: repoClean, number: num } }
}

export interface ManualPrInput {
  owner: string
  repo: string
  number: number
}

export function validateManualInput(owner: string, repo: string, numberRaw: string): PrUrlParseResult {
  const o = owner.trim()
  const r = repo.trim().replace(/\.git$/i, '')
  if (!new RegExp(`^${REPO_PART}$`).test(o)) {
    return { ok: false, error: 'Owner may only contain letters, digits, hyphens, underscores and dots.' }
  }
  if (!new RegExp(`^${REPO_PART}$`).test(r)) {
    return { ok: false, error: 'Repository may only contain letters, digits, hyphens, underscores and dots.' }
  }
  const n = Number(numberRaw)
  if (!Number.isInteger(n) || n <= 0) {
    return { ok: false, error: 'Pull request number must be a positive integer.' }
  }
  return { ok: true, value: { owner: o, repo: r, number: n } }
}
