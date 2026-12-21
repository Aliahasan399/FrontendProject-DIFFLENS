import { describe, expect, it } from 'vitest'
import { calculateReviewRisk, riskLevelFor, SEVERITY_WEIGHT } from './risk'
import type { ReviewFinding } from '../types'

function finding(severity: ReviewFinding['severity'], status: ReviewFinding['status'] = 'open'): ReviewFinding {
  return {
    id: `f-${severity}-${status}`,
    reviewId: 'r',
    filePath: 'a.ts',
    line: 1,
    category: 'security',
    severity,
    title: 't',
    description: 'd',
    why: 'w',
    evidence: 'e',
    suggestion: 's',
    ruleId: 'X',
    ruleName: 'x',
    confidence: 'high',
    status,
  }
}

describe('risk scoring', () => {
  it('uses documented weights', () => {
    expect(SEVERITY_WEIGHT.blocker).toBe(40)
    expect(SEVERITY_WEIGHT.high).toBe(15)
  })

  it('sums weights and caps at 100', () => {
    expect(calculateReviewRisk([finding('high')]).score).toBe(15)
    expect(calculateReviewRisk([finding('blocker'), finding('blocker'), finding('blocker')]).score).toBe(100)
  })

  it('excludes false positives', () => {
    expect(calculateReviewRisk([finding('high', 'false-positive')]).score).toBe(0)
  })

  it('maps scores to levels', () => {
    expect(riskLevelFor(0).label).toBe('Minimal')
    expect(riskLevelFor(12).label).toBe('Low')
    expect(riskLevelFor(30).label).toBe('Moderate')
    expect(riskLevelFor(50).label).toBe('High')
    expect(riskLevelFor(90).label).toBe('Critical')
  })

  it('reports a breakdown per severity', () => {
    const risk = calculateReviewRisk([finding('medium'), finding('medium'), finding('low')])
    const medium = risk.entries.find((e) => e.severity === 'medium')
    expect(medium).toMatchObject({ count: 2, weight: 6, subtotal: 12 })
  })
})

