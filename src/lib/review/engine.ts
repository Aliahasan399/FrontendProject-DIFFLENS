import type { ChangedFile, Confidence, FindingCategory, FindingSeverity, ReviewFinding } from '../types'
import { parsePatch } from '../diff/parse'
import { languageFromPath } from './language'
import { rulesForLanguage, type CodeLine, type ReviewRule } from './rules'

export interface AnalysisStats {
  filesInspected: number
  rulesRun: number
  durationMs: number
}

export interface AnalysisResult {
  findings: ReviewFinding[]
  stats: AnalysisStats
}

export interface AnalyzeOptions {
  /** Called between files so the UI can show real progress. */
  onProgress?: (done: number, total: number, file: string) => void
  /** Allows the caller to cancel between files. */
  signal?: { aborted: boolean }
}

/** Deterministic short hash so finding ids are stable across runs. */
function hashString(input: string): string {
  let h = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

function addedLinesOf(file: ChangedFile): CodeLine[] {
  if (!file.patch) return []
  const parsed = parsePatch(file.patch, file.filename)
  const lines: CodeLine[] = []
  for (const hunk of parsed.hunks) {
    for (const line of hunk.lines) {
      if (line.type === 'added' && line.newLine !== null) {
        lines.push({ line: line.newLine, content: line.content })
      }
    }
  }
  return lines
}

function draftToFinding(
  reviewId: string,
  filePath: string,
  rule: ReviewRule,
  raw: ReturnType<ReviewRule['check']>[number],
): ReviewFinding {
  const id = `f_${hashString(`${reviewId}|${rule.id}|${filePath}|${raw.line}|${raw.evidence}`)}`
  return {
    id,
    reviewId,
    filePath,
    line: raw.line,
    endLine: raw.endLine,
    category: rule.category,
    severity: raw.severity ?? rule.severity,
    title: raw.title,
    description: raw.description,
    why: raw.why,
    evidence: raw.evidence,
    suggestion: raw.suggestion,
    tradeoffs: raw.tradeoffs,
    ruleId: rule.id,
    ruleName: rule.name,
    confidence: raw.confidence,
    docsUrl: raw.docsUrl,
    status: 'open',
  }
}

/**
 * Run the deterministic local review engine over a pull request's changed files.
 * Measures its own browser-side execution time (not the reviewed app's runtime).
 */
export function analyzePullRequest(
  reviewId: string,
  files: ChangedFile[],
  options: AnalyzeOptions = {},
): AnalysisResult {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const findings: ReviewFinding[] = []
  const seen = new Set<string>()
  let filesInspected = 0
  let rulesRun = 0

  files.forEach((file, index) => {
    if (options.signal?.aborted) return
    options.onProgress?.(index, files.length, file.filename)
    const added = addedLinesOf(file)
    filesInspected += 1
    if (added.length === 0) return

    const language = languageFromPath(file.filename)
    const rules = rulesForLanguage(language)
    rulesRun += rules.length
    for (const rule of rules) {
      let drafts: ReturnType<ReviewRule['check']>
      try {
        drafts = rule.check({ filePath: file.filename, language, lines: added })
      } catch {
        // A broken rule must never take down the analysis.
        continue
      }
      for (const draft of drafts) {
        const finding = draftToFinding(reviewId, file.filename, rule, draft)
        // Deduplicate identical findings (same rule, line, evidence).
        if (seen.has(finding.id)) continue
        seen.add(finding.id)
        findings.push(finding)
      }
    }
  })

  // Stable order: severity first, then file, then line.
  const severityRank: Record<FindingSeverity, number> = {
    blocker: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  }
  findings.sort(
    (a, b) =>
      severityRank[a.severity] - severityRank[b.severity] ||
      a.filePath.localeCompare(b.filePath) ||
      a.line - b.line,
  )

  const ended = typeof performance !== 'undefined' ? performance.now() : Date.now()

  return {
    findings,
    stats: {
      filesInspected,
      rulesRun,
      durationMs: Math.max(0, Math.round(ended - started)),
    },
  }
}

export const SEVERITY_ORDER: FindingSeverity[] = ['blocker', 'high', 'medium', 'low', 'info']

export const CATEGORY_ORDER: FindingCategory[] = [
  'security',
  'performance',
  'reliability',
  'bug-risk',
  'maintainability',
  'style',
]

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Low confidence',
}
