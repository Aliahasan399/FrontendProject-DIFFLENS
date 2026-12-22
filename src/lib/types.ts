export type PrState = 'open' | 'closed' | 'merged'
export type FileStatus = 'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed'

export interface ChangedFile {
  filename: string
  previousFilename?: string
  status: FileStatus
  additions: number
  deletions: number
  changes: number
  /** Unified diff hunks as returned by the GitHub API, or synthesized for patch imports. */
  patch?: string
  blobUrl?: string
  htmlUrl?: string
}

export type ReviewSource = 'github' | 'demo' | 'patch'

export interface PrCommit {
  sha: string
  message: string
  author: string
  date: string
  htmlUrl?: string
}

export interface PullRequest {
  /** Stable identity, e.g. "owner/repo#42". Used for persistence keys. */
  id: string
  source: ReviewSource
  owner: string
  repo: string
  number: number
  title: string
  body?: string
  author: string
  authorAvatar?: string
  state: PrState
  baseBranch: string
  headBranch: string
  createdAt: string
  updatedAt: string
  additions: number
  deletions: number
  changedFiles: number
  htmlUrl: string
  files: ChangedFile[]
  commits?: PrCommit[]
  /** When the commit list was fetched (ISO). Used by the timeline refresh affordance. */
  commitsFetchedAt?: string
}

export type FindingCategory =
  | 'security'
  | 'performance'
  | 'reliability'
  | 'bug-risk'
  | 'maintainability'
  | 'style'

export type FindingSeverity = 'blocker' | 'high' | 'medium' | 'low' | 'info'
export type Confidence = 'high' | 'medium' | 'low'
export type FindingStatus = 'open' | 'addressed' | 'resolved' | 'false-positive' | 'saved'

export interface ReviewFinding {
  id: string
  reviewId: string
  filePath: string
  /** Line on the new (right-hand) side where the evidence was found. */
  line: number
  endLine?: number
  category: FindingCategory
  severity: FindingSeverity
  title: string
  description: string
  why: string
  evidence: string
  suggestion: string
  tradeoffs?: string
  ruleId: string
  ruleName: string
  confidence: Confidence
  docsUrl?: string
  status: FindingStatus
  note?: string
}

export type ReviewStatus = 'not-started' | 'in-progress' | 'needs-attention' | 'completed' | 'saved-for-later'

export interface ChecklistItem {
  id: string
  label: string
  custom: boolean
  done: boolean
}

export interface ReviewRecord {
  id: string
  source: ReviewSource
  addedAt: string
  updatedAt: string
  status: ReviewStatus
  pullRequest: PullRequest
  findings: ReviewFinding[]
  notes: ReviewNote[]
  bookmarks: string[] // finding ids / file paths
  checklist: ChecklistItem[]
  analysisMs: number | null
  analysisRanAt: string | null
  analysisFiles: number
  analysisRules: number
  /** Head-side full file contents fetched on demand for GitHub reviews, keyed by file path. */
  fileContext?: Record<string, string>
}

export interface ReviewNote {
  id: string
  body: string
  createdAt: string
  findingId?: string
}

export interface QueueItem {
  id: string
  prId: string
  title: string
  repo: string
  number: number
  priority: 'high' | 'normal' | 'low'
  addedAt: string
  status: 'queued' | 'in-progress' | 'done'
}

export interface ActivityEvent {
  id: string
  at: string
  kind:
    | 'review-created'
    | 'analysis-run'
    | 'finding-resolved'
    | 'review-completed'
    | 'queue-updated'
    | 'import'
    | 'report-exported'
  message: string
}
