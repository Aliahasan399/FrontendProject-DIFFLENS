import type { FindingSeverity, ReviewFinding } from '../types'

/** Weight per finding severity, used by the triage risk score. */
export const SEVERITY_WEIGHT: Record<FindingSeverity, number> = {
  blocker: 40,
  high: 15,
  medium: 6,
  low: 2,
  info: 0,
}

export interface RiskLevel {
  label: 'Minimal' | 'Low' | 'Moderate' | 'High' | 'Critical'
  tone: 'ok' | 'info' | 'warning' | 'danger'
}

export interface RiskBreakdownEntry {
  severity: FindingSeverity
  count: number
  weight: number
  subtotal: number
}

export interface RiskAssessment {
  /** 0-100 triage indicator; higher means more attention needed. */
  score: number
  level: RiskLevel
  entries: RiskBreakdownEntry[]
  formula: string
}

export function riskLevelFor(score: number): RiskLevel {
  if (score >= 70) return { label: 'Critical', tone: 'danger' }
  if (score >= 45) return { label: 'High', tone: 'danger' }
  if (score >= 25) return { label: 'Moderate', tone: 'warning' }
  if (score >= 10) return { label: 'Low', tone: 'info' }
  return { label: 'Minimal', tone: 'ok' }
}

/**
 * Transparent triage score:
 *   score = min(100, sum over findings of severity weight)
 * It is an attention indicator, not a probability of failure.
 */
export function calculateReviewRisk(findings: ReviewFinding[]): RiskAssessment {
  const counts: Record<FindingSeverity, number> = { blocker: 0, high: 0, medium: 0, low: 0, info: 0 }
  for (const f of findings) {
    if (f.status === 'false-positive') continue
    counts[f.severity] += 1
  }
  const entries: RiskBreakdownEntry[] = (Object.keys(counts) as FindingSeverity[]).map((severity) => ({
    severity,
    count: counts[severity],
    weight: SEVERITY_WEIGHT[severity],
    subtotal: counts[severity] * SEVERITY_WEIGHT[severity],
  }))
  const raw = entries.reduce((sum, e) => sum + e.subtotal, 0)
  const score = Math.min(100, raw)
  return {
    score,
    level: riskLevelFor(score),
    entries,
    formula:
      'score = min(100, sum of severity weights) with weights blocker 40, high 15, medium 6, low 2, info 0. False positives are excluded.',
  }
}
