import type { DiffLine, ParsedDiffFile } from './types'

export interface UnchangedGap {
  /** Stable key for React and expanded-state tracking. */
  key: string
  /** 1-based first line number on the old side. */
  oldStart: number
  /** 1-based first line number on the new side. */
  newStart: number
  count: number
  /** Lines read from the full file, when available. */
  lines: string[]
  /** True when full-file content was available to expand this gap. */
  hasContent: boolean
}

export interface HunkGaps {
  before: UnchangedGap | null
  between: UnchangedGap[]
  after: UnchangedGap | null
}

function splitContent(text: string | undefined): string[] | null {
  if (text === undefined) return null
  const lines = text.split(/\r?\n/)
  // A trailing newline produces a final empty element that is not a line.
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

function makeGap(
  key: string,
  oldStart: number,
  newStart: number,
  count: number,
  source: string[] | null,
): UnchangedGap | null {
  if (count <= 0) return null
  const available = source !== null && newStart - 1 + count <= source.length
  return {
    key,
    oldStart,
    newStart,
    count,
    lines: available ? source!.slice(newStart - 1, newStart - 1 + count) : [],
    hasContent: available,
  }
}

/**
 * Works out the unchanged line ranges around and between the hunks of a file.
 * Full-file content (head side) lets the viewer expand those ranges; without
 * it only the line counts are known. Deleted files are skipped: their entire
 * content is already present in the diff as removed lines.
 */
export function computeHunkGaps(file: ParsedDiffFile, headText?: string, isDeletedOverride?: boolean): HunkGaps {
  const hunks = file.hunks
  if (hunks.length === 0) return { before: null, between: [], after: null }
  // GitHub's patch payloads carry no file headers, so callers with authoritative
  // status (e.g. the diff viewer) should pass isDeletedOverride explicitly.
  if (isDeletedOverride ?? file.isDeleted) return { before: null, between: [], after: null }
  const source = splitContent(headText)

  const first = hunks[0]
  const before = makeGap('gap-before', 1, 1, Math.min(first.oldStart, first.newStart) - 1, source)

  const between: UnchangedGap[] = []
  for (let i = 0; i < hunks.length - 1; i += 1) {
    const a = hunks[i]
    const b = hunks[i + 1]
    const oldStart = a.oldStart + a.oldLines
    const newStart = a.newStart + a.newLines
    const gap = makeGap(`gap-${i}`, oldStart, newStart, b.newStart - newStart, source)
    if (gap) between.push(gap)
  }

  const last = hunks[hunks.length - 1]
  const newEnd = last.newStart + last.newLines
  const totalLines = source ? source.length : newEnd - 1
  const after = makeGap(
    'gap-after',
    last.oldStart + last.oldLines,
    newEnd,
    Math.max(0, totalLines - newEnd + 1),
    source,
  )

  return { before, between, after }
}

/** Expands a gap into unchanged DiffLines for rendering. */
export function gapToLines(gap: UnchangedGap): DiffLine[] {
  return gap.lines.map((content, index) => ({
    type: 'unchanged' as const,
    content,
    oldLine: gap.oldStart + index,
    newLine: gap.newStart + index,
  }))
}
