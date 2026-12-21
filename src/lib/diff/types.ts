export type DiffChangeType = 'added' | 'removed' | 'unchanged'

export interface DiffLine {
  type: DiffChangeType
  content: string
  /** 1-based line number on the old side, or null for added lines. */
  oldLine: number | null
  /** 1-based line number on the new side, or null for removed lines. */
  newLine: number | null
  /** True when the diff flagged "No newline at end of file" after this line. */
  noNewline?: boolean
}

export interface DiffHunk {
  /** Raw hunk header, e.g. "@@ -10,6 +10,8 @@ optional section" */
  header: string
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  section: string
  lines: DiffLine[]
}

export interface ParsedDiffFile {
  oldPath: string
  newPath: string
  /** Path used for display; prefers the new path, falls back to old. */
  path: string
  isNew: boolean
  isDeleted: boolean
  isRenamed: boolean
  isBinary: boolean
  hunks: DiffHunk[]
  /** Sum of added/removed lines across hunks. */
  additions: number
  deletions: number
  /** Human-readable parse problems encountered (never thrown). */
  warnings: string[]
}

export interface ParsedDiff {
  files: ParsedDiffFile[]
  /** True when the input contained no recognizable diff content. */
  empty: boolean
  warnings: string[]
}
