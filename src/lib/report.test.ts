import { describe, expect, it } from 'vitest'
import { buildJsonReport, buildMarkdownReport } from './report'
import { analyzePullRequest } from './review/engine'
import { DEMO_PULL_REQUESTS } from '../data/demo-prs'
import type { ReviewRecord } from './types'

function makeReview(): ReviewRecord {
  const pr = DEMO_PULL_REQUESTS[0]
  const { findings, stats } = analyzePullRequest(pr.id, pr.files)
  return {
    id: pr.id,
    source: 'demo',
    addedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'in-progress',
    pullRequest: pr,
    findings,
    notes: [{ id: 'n1', body: 'Check the coupon input validation', createdAt: new Date().toISOString() }],
    bookmarks: [],
    checklist: [{ id: 'c1', label: 'Understand PR', custom: false, done: true }],
    analysisMs: stats.durationMs,
    analysisRanAt: new Date().toISOString(),
    analysisFiles: stats.filesInspected,
    analysisRules: stats.rulesRun,
  }
}

describe('review report generation', () => {
  it('markdown report contains PR identity, risk formula and findings', () => {
    const md = buildMarkdownReport(makeReview())
    expect(md).toContain('# Review summary: Checkout: apply coupon discounts')
    expect(md).toContain('acme-labs/storefront-web')
    expect(md).toContain('## Triage risk')
    expect(md).toContain('score = min(100')
    expect(md).toContain('## Findings')
    expect(md).toContain('Check the coupon input validation')
    expect(md).toContain('## File-by-file breakdown')
  })

  it('never claims everything is resolved while findings remain open', () => {
    const md = buildMarkdownReport(makeReview())
    expect(md).toMatch(/Unresolved: \*\*[1-9]/)
    expect(md).not.toMatch(/all issues are resolved/i)
  })

  it('json report is valid and structured', () => {
    const json = JSON.parse(buildJsonReport(makeReview()))
    expect(json.app).toBe('difflens')
    expect(json.pullRequest.owner).toBe('acme-labs')
    expect(json.risk.score).toBeGreaterThanOrEqual(0)
    expect(Array.isArray(json.findings)).toBe(true)
    expect(json.findings.length).toBeGreaterThan(0)
  })

  it('handles a review with no findings honestly', () => {
    const review = makeReview()
    review.findings = []
    const md = buildMarkdownReport(review)
    expect(md).toContain('No findings were produced by the local engine')
    expect(md).toContain('does not guarantee')
  })
})
