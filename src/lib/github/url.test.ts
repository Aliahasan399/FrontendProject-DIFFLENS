import { describe, expect, it } from 'vitest'
import { parseGitHubPrUrl, validateManualInput } from './url'

describe('parseGitHubPrUrl', () => {
  it('parses a canonical PR URL', () => {
    expect(parseGitHubPrUrl('https://github.com/facebook/react/pull/12345')).toEqual({
      ok: true,
      value: { owner: 'facebook', repo: 'react', number: 12345 },
    })
  })

  it('accepts trailing sub-paths and query strings', () => {
    const r = parseGitHubPrUrl('https://github.com/owner/repo/pull/7/files?diff=split')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.value.number).toBe(7)
  })

  it('accepts URLs without scheme', () => {
    const r = parseGitHubPrUrl('github.com/owner/repo/pull/9')
    expect(r.ok).toBe(true)
  })

  it('rejects non-github hosts', () => {
    const r = parseGitHubPrUrl('https://gitlab.com/owner/repo/pull/1')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('github.com')
  })

  it('rejects issue URLs and non-numeric numbers', () => {
    expect(parseGitHubPrUrl('https://github.com/owner/repo/issues/4').ok).toBe(false)
    expect(parseGitHubPrUrl('https://github.com/owner/repo/pull/abc').ok).toBe(false)
  })

  it('rejects empty input', () => {
    expect(parseGitHubPrUrl('   ').ok).toBe(false)
  })
})

describe('validateManualInput', () => {
  it('accepts valid fields', () => {
    const r = validateManualInput('owner', 'repo', '42')
    expect(r).toEqual({ ok: true, value: { owner: 'owner', repo: 'repo', number: 42 } })
  })

  it('rejects invalid owner characters', () => {
    expect(validateManualInput('own er', 'repo', '1').ok).toBe(false)
  })

  it('rejects non-positive numbers', () => {
    expect(validateManualInput('owner', 'repo', '0').ok).toBe(false)
    expect(validateManualInput('owner', 'repo', '-3').ok).toBe(false)
  })
})
