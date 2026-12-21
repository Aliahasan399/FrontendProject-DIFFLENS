import type {
  DiffHunk,
  DiffLine,
  ParsedDiff,
  ParsedDiffFile,
} from './types'

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/

function emptyFile(path: string): ParsedDiffFile {
  return {
    oldPath: path,
    newPath: path,
    path,
    isNew: false,
    isDeleted: false,
    isRenamed: false,
    isBinary: false,
    hunks: [],
    additions: 0,
    deletions: 0,
    warnings: [],
  }
}

function stripPrefix(p: string): string {
  let s = p.trim()
  // git quotes paths with spaces/unicode; unwrap the quotes.
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    s = s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
  }
  if (s.startsWith('a/') || s.startsWith('b/') || s.startsWith('i/') || s.startsWith('w/')) {
    return s.slice(2)
  }
  return s
}

/** Strip a trailing timestamp some tools append to --- / +++ paths. */
function stripTimestamp(p: string): string {
  // e.g. "a/file.ts\t2024-01-01 10:00:00" or "a/file.ts 2024-01-01"
  const idx = p.search(/\t|\s\d{4}-\d{2}-\d{2}/)
  return idx > 0 ? p.slice(0, idx) : p
}

interface MutableState {
  file: ParsedDiffFile | null
  currentHunk: DiffHunk | null
  oldLine: number
  newLine: number
  files: ParsedDiffFile[]
  warnings: string[]
}

function beginHunk(state: MutableState, line: string) {
  const m = HUNK_RE.exec(line)
  if (!m) {
    state.warnings.push(`Malformed hunk header: ${line.slice(0, 80)}`)
    state.currentHunk = null
    return
  }
  const file = state.file
  if (!file) return
  const [, oldStartRaw, oldCountRaw, newStartRaw, newCountRaw, section] = m
  const hunk: DiffHunk = {
    header: line,
    oldStart: Number(oldStartRaw),
    oldLines: oldCountRaw === undefined ? 1 : Number(oldCountRaw),
    newStart: Number(newStartRaw),
    newLines: newCountRaw === undefined ? 1 : Number(newCountRaw),
    section: (section ?? '').trim(),
    lines: [],
  }
  file.hunks.push(hunk)
  state.currentHunk = hunk
  state.oldLine = hunk.oldStart
  state.newLine = hunk.newStart
}

function pushDiffLine(state: MutableState, type: DiffLine['type'], content: string) {
  const file = state.file
  const hunk = state.currentHunk
  if (!file || !hunk) return
  const line: DiffLine = {
    type,
    content,
    oldLine: type === 'added' ? null : state.oldLine,
    newLine: type === 'removed' ? null : state.newLine,
  }
  hunk.lines.push(line)
  if (type !== 'added') state.oldLine += 1
  if (type !== 'removed') state.newLine += 1
  if (type === 'added') file.additions += 1
  if (type === 'removed') file.deletions += 1
}

function finaliseFile(state: MutableState) {
  const file = state.file
  if (!file) return
  if (file.isRenamed) {
    file.path = file.newPath || file.oldPath
  } else if (file.isDeleted) {
    file.path = file.oldPath
  } else if (file.newPath && file.newPath !== '/dev/null') {
    file.path = file.newPath
  } else if (file.oldPath) {
    file.path = file.oldPath
  }
  state.files.push(file)
  state.file = null
  state.currentHunk = null
}

function ensureFile(state: MutableState, fallbackPath: string): ParsedDiffFile {
  if (!state.file) {
    state.file = emptyFile(fallbackPath)
  }
  return state.file
}

const DEV_NULL = '/dev/null'

/**
 * Parse a full (possibly multi-file) unified diff, as produced by `git diff`
 * or `git format-patch`. Never throws; problems are reported via `warnings`.
 */
export function parseUnifiedDiff(text: string, fallbackPath = 'unknown-file'): ParsedDiff {
  const warnings: string[] = []
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const rawLines = normalized.split('\n')

  const state: MutableState = {
    file: null,
    currentHunk: null,
    oldLine: 0,
    newLine: 0,
    files: [],
    warnings,
  }

  const gitHeader = /^diff --git a\/(.+) b\/(.+)$/

  for (const rawLine of rawLines) {
    const line = rawLine
    const gitMatch = gitHeader.exec(line)
    if (gitMatch) {
      finaliseFile(state)
      const f = emptyFile(stripPrefix(gitMatch[1] ?? fallbackPath))
      f.oldPath = stripPrefix(gitMatch[1] ?? fallbackPath)
      f.newPath = stripPrefix(gitMatch[2] ?? gitMatch[1] ?? fallbackPath)
      f.path = f.newPath
      state.file = f
      continue
    }

    if (line.startsWith('index ') || line.startsWith('old mode') || line.startsWith('new mode') || line.startsWith('similarity index')) {
      continue
    }
    if (line.startsWith('new file mode')) {
      ensureFile(state, fallbackPath).isNew = true
      continue
    }
    if (line.startsWith('deleted file mode')) {
      ensureFile(state, fallbackPath).isDeleted = true
      continue
    }
    if (line.startsWith('rename from ')) {
      const f = ensureFile(state, fallbackPath)
      f.isRenamed = true
      f.oldPath = stripPrefix(line.slice('rename from '.length))
      continue
    }
    if (line.startsWith('rename to ')) {
      const f = ensureFile(state, fallbackPath)
      f.isRenamed = true
      f.newPath = stripPrefix(line.slice('rename to '.length))
      f.path = f.newPath
      continue
    }
    if (line.startsWith('Binary files') || line.startsWith('GIT binary patch')) {
      ensureFile(state, fallbackPath).isBinary = true
      continue
    }
    if (line.startsWith('--- ')) {
      const target = stripTimestamp(line.slice(4)).trim()
      const f = ensureFile(state, fallbackPath)
      if (target === DEV_NULL) {
        f.isNew = true
        f.oldPath = f.oldPath || fallbackPath
      } else {
        f.oldPath = stripPrefix(target)
      }
      if (f.isDeleted || f.isNew) {
        // keep path consistent with headers
        f.path = f.isNew ? (f.newPath === fallbackPath ? f.oldPath : f.newPath) : f.oldPath
      }
      continue
    }
    if (line.startsWith('+++ ')) {
      const target = stripTimestamp(line.slice(4)).trim()
      const f = ensureFile(state, fallbackPath)
      if (target === DEV_NULL) {
        f.isDeleted = true
        f.newPath = f.oldPath
        f.path = f.oldPath
      } else {
        f.newPath = stripPrefix(target)
        if (!f.isDeleted) f.path = f.newPath
      }
      continue
    }
    if (line.startsWith('@@')) {
      if (!state.file) ensureFile(state, fallbackPath)
      beginHunk(state, line)
      continue
    }
    if (line.startsWith('\\')) {
      // "\ No newline at end of file" â€” attach to previous line if any
      const hunk = state.currentHunk
      const prev = hunk?.lines[hunk.lines.length - 1]
      if (prev) prev.noNewline = true
      continue
    }
    if (state.currentHunk) {
      const marker = line.charAt(0)
      const content = line.slice(1)
      if (marker === ' ') {
        pushDiffLine(state, 'unchanged', content)
        continue
      }
      if (marker === '+') {
        pushDiffLine(state, 'added', content)
        continue
      }
      if (marker === '-') {
        pushDiffLine(state, 'removed', content)
        continue
      }
      if (line.trim() === '') {
        // Tolerate blank lines inside hunks produced by sloppy tools.
        pushDiffLine(state, 'unchanged', '')
        continue
      }
      // Content line with no marker inside a hunk: treat as context.
      pushDiffLine(state, 'unchanged', line)
      continue
    }
    // Outside any hunk and not a known header: ignore but note.
    if (line.trim().length > 0 && !line.startsWith('diff --git')) {
      warnings.push(`Ignored unrecognized line: ${line.slice(0, 60)}`)
    }
  }

  finaliseFile(state)

  return {
    files: state.files,
    empty: state.files.length === 0,
    warnings,
  }
}

/**
 * Parse a single-file patch as returned by the GitHub `pulls/{n}/files` API.
 * The patch body has no `diff --git` header, so we synthesize the file.
 */
export function parsePatch(patch: string, path: string): ParsedDiffFile {
  const result = parseUnifiedDiff(patch, path)
  if (result.files.length === 0) {
    return emptyFile(path)
  }
  // GitHub's patch never contains file headers, so fold everything into one file.
  const merged = emptyFile(path)
  merged.hunks = result.files.flatMap((f) => f.hunks)
  merged.additions = result.files.reduce((sum, f) => sum + f.additions, 0)
  merged.deletions = result.files.reduce((sum, f) => sum + f.deletions, 0)
  merged.warnings = result.warnings
  merged.isNew = result.files.some((f) => f.isNew)
  merged.isDeleted = result.files.some((f) => f.isDeleted)
  merged.isRenamed = result.files.some((f) => f.isRenamed)
  return merged
}

/** Cheap heuristic: does this text look like a unified diff? */
export function looksLikeDiff(text: string): boolean {
  return /(^|\n)(diff --git |@@\s|--- |\+\+\+ )/.test(text) && /(^|\n)[+-][^+-]/.test(text)
}

