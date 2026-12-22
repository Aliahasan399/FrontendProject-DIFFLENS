import { describe, expect, it } from 'vitest'
import { makeHugeFile, makeStressPullRequest, STRESS_FILE_COUNTS } from '../lib/review/stress-fixtures'
import { analyzePullRequest } from '../lib/review/engine'
import { parsePatch } from '../lib/diff/parse'
import { calculateReviewRisk } from '../lib/review/risk'

describe('deterministic stress fixtures', () => {
  it('builds the expected file counts for every size', () => {
    expect(STRESS_FILE_COUNTS).toEqual({ small: 5, medium: 50, large: 100, stress: 250 })
    for (const size of ['small', 'medium', 'large', 'stress'] as const) {
      const pr = makeStressPullRequest(size)
      expect(pr.files).toHaveLength(STRESS_FILE_COUNTS[size])
      // stable ordering and unique filenames
      const names = pr.files.map((f) => f.filename)
      expect(new Set(names).size).toBe(names.length)
    }
  })

  it('is byte-for-byte deterministic across calls', () => {
    const a = makeStressPullRequest('medium')
    const b = makeStressPullRequest('medium')
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('produces patches the parser and engine accept, with findings on both sides of zero', () => {
    const pr = makeStressPullRequest('small')
    for (const file of pr.files) {
      const parsed = parsePatch(file.patch!, file.filename)
      expect(parsed.hunks.length).toBeGreaterThan(0)
      const added = parsed.hunks.flatMap((h) => h.lines).filter((l) => l.type === 'added')
      expect(added).toHaveLength(file.additions)
    }
    const { findings } = analyzePullRequest(pr.id, pr.files)
    expect(findings.length).toBeGreaterThan(0)
    for (const f of findings) {
      expect(f.line).toBeGreaterThan(0)
      expect(pr.files.some((file) => file.filename === f.filePath)).toBe(true)
    }
    const risk = calculateReviewRisk(findings)
    expect(risk.score).toBeGreaterThanOrEqual(0)
    expect(risk.score).toBeLessThanOrEqual(100)
  })

  it('builds a huge single file with many lines and long risky content', () => {
    const file = makeHugeFile(4000)
    const parsed = parsePatch(file.patch!, file.filename)
    expect(parsed.hunks.length).toBeGreaterThanOrEqual(2)
    const total = parsed.hunks.reduce((s, h) => s + h.lines.length, 0)
    // 4000 added + 800 removed lines, plus a little context around two hunks.
    expect(total).toBeGreaterThan(4800)
  })
})
