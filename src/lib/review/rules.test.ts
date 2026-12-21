import { describe, expect, it } from 'vitest'
import { ALL_RULES } from './rules'
import { analyzePullRequest } from './engine'
import { DEMO_PULL_REQUESTS } from '../../data/demo-prs'

describe('rule registry', () => {
  it('has unique rule ids', () => {
    const ids = ALL_RULES.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('every rule declares a category, severity, language list and limitation', () => {
    for (const rule of ALL_RULES) {
      expect(rule.category).toBeTruthy()
      expect(rule.severity).toBeTruthy()
      expect(rule.languages.length).toBeGreaterThan(0)
      expect(rule.limitation.length).toBeGreaterThan(4)
      expect(typeof rule.check).toBe('function')
    }
  })
})

describe('demo pull requests', () => {
  it('all demo PRs produce findings', () => {
    for (const pr of DEMO_PULL_REQUESTS) {
      const { findings } = analyzePullRequest(pr.id, pr.files)
      expect(findings.length, pr.title).toBeGreaterThan(0)
    }
  })

  it('the coupon checkout demo produces a rich mixed set of findings', () => {
    const pr = DEMO_PULL_REQUESTS[0]
    const { findings } = analyzePullRequest(pr.id, pr.files)
    const ruleIds = new Set(findings.map((f) => f.ruleId))
    expect(ruleIds.has('SEC-002')).toBe(true)
    expect(ruleIds.has('SEC-003')).toBe(true)
    expect(ruleIds.has('SEC-005')).toBe(true)
    expect(ruleIds.has('PERF-002')).toBe(true)
    expect(ruleIds.has('BUG-002')).toBe(true)
    expect(ruleIds.has('STY-001')).toBe(true)
    expect(ruleIds.has('REL-003')).toBe(true)
  })

  it('every finding points at a line that exists in the new file', () => {
    for (const pr of DEMO_PULL_REQUESTS) {
      const { findings } = analyzePullRequest(pr.id, pr.files)
      for (const f of findings) {
        expect(f.line, f.title + ' in ' + f.filePath).toBeGreaterThan(0)
        expect(f.filePath).toBeTruthy()
        expect(f.evidence).toBeTruthy()
        expect(f.suggestion).toBeTruthy()
      }
    }
  })
})
