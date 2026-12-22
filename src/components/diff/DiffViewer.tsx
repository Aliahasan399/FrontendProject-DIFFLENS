import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, ClipboardCopy, Copy, ExternalLink, FileWarning, FoldVertical, Loader2, Search, UnfoldVertical } from 'lucide-react'
import type { ChangedFile, ReviewFinding } from '../../lib/types'
import { parsePatch } from '../../lib/diff/parse'
import type { DiffHunk, DiffLine } from '../../lib/diff/types'
import { computeHunkGaps, gapToLines, type HunkGaps, type UnchangedGap } from '../../lib/diff/context'
import { highlightLanguageFromPath, type HighlightLanguage } from '../../lib/review/language'
import { tokenizeLine } from './highlight'
import { useToast } from '../ui/toast-context'

const CONTEXT_LINES = 3

type Side = 'left' | 'right'

interface SplitRow {
  key: string
  kind: 'pair' | 'collapsed' | 'hunk' | 'gap' | 'gap-note'
  left?: DiffLine
  right?: DiffLine
  hunkHeader?: string
  hiddenCount?: number
  hiddenLines?: DiffLine[]
  gap?: UnchangedGap
  note?: string
}

interface UnifiedRow {
  key: string
  kind: 'line' | 'collapsed' | 'hunk' | 'gap' | 'gap-note'
  line?: DiffLine
  hunkHeader?: string
  hiddenCount?: number
  hiddenLines?: DiffLine[]
  gap?: UnchangedGap
  note?: string
}

const MAX_GAP_EXPAND = 400

function collapseRuns(lines: DiffLine[], minRun: number): (DiffLine | { collapsed: DiffLine[] })[] {
  const out: (DiffLine | { collapsed: DiffLine[] })[] = []
  let i = 0
  while (i < lines.length) {
    if (lines[i].type !== 'unchanged') {
      out.push(lines[i])
      i += 1
      continue
    }
    let j = i
    while (j < lines.length && lines[j].type === 'unchanged') j += 1
    const run = lines.slice(i, j)
    if (run.length > minRun) {
      out.push(...run.slice(0, CONTEXT_LINES))
      out.push({ collapsed: run.slice(CONTEXT_LINES, run.length - CONTEXT_LINES) })
      out.push(...run.slice(run.length - CONTEXT_LINES))
    } else {
      out.push(...run)
    }
    i = j
  }
  return out
}

function pushSplitGapRows(rows: SplitRow[], gap: UnchangedGap | null, expanded: Set<string>) {
  if (!gap) return
  if (expanded.has(gap.key) && gap.hasContent) {
    const lines = gapToLines(gap).slice(0, MAX_GAP_EXPAND)
    for (const [i, l] of lines.entries()) {
      rows.push({ key: `${gap.key}-${i}`, kind: 'pair', left: l, right: l })
    }
    if (gap.lines.length > lines.length) {
      rows.push({ key: `${gap.key}-more`, kind: 'gap-note', note: `${gap.lines.length - lines.length} more unchanged lines not shown` })
    }
    rows.push({ key: `${gap.key}-hide`, kind: 'gap', gap })
    return
  }
  rows.push({ key: gap.key, kind: 'gap', gap })
}

function pushUnifiedGapRows(rows: UnifiedRow[], gap: UnchangedGap | null, expanded: Set<string>) {
  if (!gap) return
  if (expanded.has(gap.key) && gap.hasContent) {
    const lines = gapToLines(gap).slice(0, MAX_GAP_EXPAND)
    for (const [i, l] of lines.entries()) {
      rows.push({ key: `${gap.key}-${i}`, kind: 'line', line: l })
    }
    if (gap.lines.length > lines.length) {
      rows.push({ key: `${gap.key}-more`, kind: 'gap-note', note: `${gap.lines.length - lines.length} more unchanged lines not shown` })
    }
    rows.push({ key: `${gap.key}-hide`, kind: 'gap', gap })
    return
  }
  rows.push({ key: gap.key, kind: 'gap', gap })
}

function buildSplitRows(hunks: DiffHunk[], gaps: HunkGaps | null, expanded: Set<string>): SplitRow[] {
  const rows: SplitRow[] = []
  pushSplitGapRows(rows, gaps?.before ?? null, expanded)
  hunks.forEach((hunk, hunkIndex) => {
    rows.push({ key: `h-${hunkIndex}`, kind: 'hunk', hunkHeader: hunk.header })
    const items = collapseRuns(hunk.lines, CONTEXT_LINES * 2 + 2)
    let pairIndex = 0
    let i = 0
    while (i < items.length) {
      const item = items[i]
      if ('collapsed' in item) {
        rows.push({ key: `c-${hunkIndex}-${i}`, kind: 'collapsed', hiddenCount: item.collapsed.length, hiddenLines: item.collapsed })
        i += 1
        continue
      }
      if (item.type === 'unchanged') {
        rows.push({ key: `p-${hunkIndex}-${pairIndex++}`, kind: 'pair', left: item, right: item })
        i += 1
        continue
      }
      // Collect the consecutive changed lines, then zip removed against added.
      const removed: DiffLine[] = []
      const added: DiffLine[] = []
      while (i < items.length && !('collapsed' in items[i]) && (items[i] as DiffLine).type !== 'unchanged') {
        const line = items[i] as DiffLine
        if (line.type === 'removed') removed.push(line)
        else if (line.type === 'added') added.push(line)
        i += 1
      }
      const max = Math.max(removed.length, added.length)
      for (let k = 0; k < max; k += 1) {
        rows.push({
          key: `p-${hunkIndex}-${pairIndex++}`,
          kind: 'pair',
          left: removed[k],
          right: added[k],
        })
      }
    }
    pushSplitGapRows(rows, gaps?.between[hunkIndex] ?? null, expanded)
  })
  pushSplitGapRows(rows, gaps?.after ?? null, expanded)
  return rows
}

function buildUnifiedRows(hunks: DiffHunk[], gaps: HunkGaps | null, expanded: Set<string>): UnifiedRow[] {
  const rows: UnifiedRow[] = []
  pushUnifiedGapRows(rows, gaps?.before ?? null, expanded)
  hunks.forEach((hunk, hunkIndex) => {
    rows.push({ key: `h-${hunkIndex}`, kind: 'hunk', hunkHeader: hunk.header })
    const items = collapseRuns(hunk.lines, CONTEXT_LINES * 2 + 2)
    items.forEach((item, index) => {
      if ('collapsed' in item) {
        rows.push({ key: `c-${hunkIndex}-${index}`, kind: 'collapsed', hiddenCount: item.collapsed.length, hiddenLines: item.collapsed })
      } else {
        rows.push({ key: `l-${hunkIndex}-${index}`, kind: 'line', line: item })
      }
    })
    pushUnifiedGapRows(rows, gaps?.between[hunkIndex] ?? null, expanded)
  })
  pushUnifiedGapRows(rows, gaps?.after ?? null, expanded)
  return rows
}

function parsedHunksText(parsed: { hunks: DiffHunk[] }): string {
  return parsed.hunks
    .map((h) => [h.header, ...h.lines.map((l) => (l.type === 'added' ? '+' : l.type === 'removed' ? '-' : ' ') + l.content)].join('\n'))
    .join('\n')
}

function CodeLineContent({ content, language }: { content: string; language: HighlightLanguage }) {
  const tokens = useMemo(() => tokenizeLine(content, language), [content, language])
  return (
    <>
      {tokens.map((t, i) => (
        <span key={i} className={`tok-${t.kind}`}>{t.text}</span>
      ))}
    </>
  )
}

interface DiffViewerProps {
  file: ChangedFile
  findings: ReviewFinding[]
  mode: 'split' | 'unified'
  fontSize: number
  showLineNumbers: boolean
  selectedFindingId: string | null
  onFindingSelect: (finding: ReviewFinding) => void
  onOpenFindingPanel: (finding: ReviewFinding) => void
  /** Full head-side file content, when already fetched (GitHub reviews only). */
  fileContext?: string
  /** When set, gap rows offer to fetch the full file so unchanged regions can be expanded. */
  onLoadFileContext?: () => Promise<boolean>
}

export function DiffViewer({
  file, findings, mode, fontSize, showLineNumbers, selectedFindingId, onFindingSelect, onOpenFindingPanel,
  fileContext, onLoadFileContext,
}: DiffViewerProps) {
  const { toast } = useToast()
  const parsed = useMemo(() => (file.patch ? parsePatch(file.patch, file.filename) : null), [file])
  const language = useMemo(() => highlightLanguageFromPath(file.filename), [file.filename])
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const gaps = useMemo(
    () => (parsed ? computeHunkGaps(parsed, fileContext, file.status === 'removed') : null),
    [parsed, fileContext, file.status],
  )
  const splitRows = useMemo(() => (parsed ? buildSplitRows(parsed.hunks, gaps, expanded) : []), [parsed, gaps, expanded])
  const unifiedRows = useMemo(() => (parsed ? buildUnifiedRows(parsed.hunks, gaps, expanded) : []), [parsed, gaps, expanded])
  const [contextLoading, setContextLoading] = useState(false)
  const [contextError, setContextError] = useState<string | null>(null)
  const [findQuery, setFindQuery] = useState('')
  const [findOpen, setFindOpen] = useState(false)
  const [activeMatch, setActiveMatch] = useState(0)
  const leftPane = useRef<HTMLDivElement>(null)
  const rightPane = useRef<HTMLDivElement>(null)
  const unifiedPane = useRef<HTMLDivElement>(null)
  const syncing = useRef(false)
  const findInput = useRef<HTMLInputElement>(null)

  const findingByLine = useMemo(() => {
    const map = new Map<number, ReviewFinding[]>()
    for (const f of findings) {
      const list = map.get(f.line) ?? []
      list.push(f)
      map.set(f.line, list)
    }
    return map
  }, [findings])

  const matches = useMemo(() => {
    const q = findQuery.trim().toLowerCase()
    if (!q) return [] as number[]
    const result: number[] = []
    for (const row of mode === 'split' ? splitRows : unifiedRows) {
      if (row.kind === 'pair') {
        const text = `${row.left?.content ?? ''} ${row.right?.content ?? ''}`.toLowerCase()
        if (text.includes(q)) result.push(row.right?.newLine ?? row.left?.oldLine ?? -1)
      } else if (row.kind === 'line' && row.line) {
        if (row.line.content.toLowerCase().includes(q)) result.push(row.line.newLine ?? row.line.oldLine ?? -1)
      }
    }
    return result
  }, [findQuery, mode, splitRows, unifiedRows])

  const scrollToLine = useCallback((side: Side, lineNumber: number) => {
    const pane = side === 'left' ? leftPane.current : rightPane.current
    if (!pane) return
    const target = pane.querySelector<HTMLElement>(`[data-line="${lineNumber}"]`)
    if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [])

  const scrollToUnifiedLine = useCallback((lineNumber: number) => {
    const pane = unifiedPane.current
    if (!pane) return
    pane.querySelector<HTMLElement>(`[data-line="${lineNumber}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [])

  const onScroll = (from: Side) => {
    if (syncing.current || mode !== 'split') return
    const src = from === 'left' ? leftPane.current : rightPane.current
    const dst = from === 'left' ? rightPane.current : leftPane.current
    if (!src || !dst) return
    syncing.current = true
    dst.scrollTop = src.scrollTop
    dst.scrollLeft = src.scrollLeft
    requestAnimationFrame(() => { syncing.current = false })
  }

  const copyText = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(`${what} copied to clipboard`, 'success')
    } catch {
      toast('Clipboard is not available in this browser context', 'error')
    }
  }

  const jumpMatch = (direction: 1 | -1) => {
    if (matches.length === 0) return
    const next = (activeMatch + direction + matches.length) % matches.length
    setActiveMatch(next)
    const line = matches[next]
    if (mode === 'split') scrollToLine('right', line)
    else scrollToUnifiedLine(line)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (typing) return
      if (event.key === '/') {
        event.preventDefault()
        setFindOpen(true)
        window.setTimeout(() => findInput.current?.focus(), 0)
      } else if (event.key === 'n' && matches.length) {
        jumpMatch(1)
      } else if (event.key === 'N' && matches.length) {
        jumpMatch(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const renderMarker = (line: DiffLine | undefined, side: Side) => {
    if (!line) return null
    const number = side === 'left' ? line.oldLine : line.newLine
    if (number === null) return null
    const lineFindings = findingByLine.get(number)
    if (!lineFindings || lineFindings.length === 0) return null
    const worst = lineFindings[0]
    return (
      <button
        className={`diff-marker sev-${worst.severity}${selectedFindingId && lineFindings.some((f) => f.id === selectedFindingId) ? ' active' : ''}`}
        onClick={() => {
          onFindingSelect(worst)
          onOpenFindingPanel(worst)
        }}
        aria-label={`${lineFindings.length} finding${lineFindings.length > 1 ? 's' : ''} on line ${number}: open`}
        title={`${lineFindings.length} finding(s) at line ${number}`}
      >
        <span className={`sev-shape sev-${worst.severity}`} aria-hidden />
      </button>
    )
  }

  const renderSplitCell = (line: DiffLine | undefined, side: Side) => {
    if (!line) return <td className="diff-cell empty-cell" aria-hidden>{'\u00a0'}</td>
    const number = side === 'left' ? line.oldLine : line.newLine
    const highlightMatch =
      findQuery.trim() !== '' && line.content.toLowerCase().includes(findQuery.trim().toLowerCase())
    return (
      <td
        className={`diff-cell ${line.type === 'added' ? 'line-add' : line.type === 'removed' ? 'line-del' : ''}${highlightMatch ? ' find-hit' : ''}`}
        data-line={number ?? undefined}
      >
        {showLineNumbers && <span className="diff-lineno">{number ?? ''}</span>}
        <span className="diff-marker-slot">{side === 'right' ? renderMarker(line, 'right') : null}</span>
        <code className="diff-code">
          <CodeLineContent content={line.content} language={language} />
          {line.content === '' ? '\u00a0' : null}
        </code>
        {line.noNewline && <span className="diff-no-newline" title="No newline at end of file">\ No newline at end of file</span>}
      </td>
    )
  }

  const expandCollapse = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleGapAction = async (gap: UnchangedGap) => {
    if (gap.hasContent) {
      expandCollapse(gap.key)
      return
    }
    if (!onLoadFileContext) return
    setContextLoading(true)
    setContextError(null)
    try {
      const ok = await onLoadFileContext()
      if (ok) {
        setExpanded((prev) => new Set(prev).add(gap.key))
      } else {
        setContextError('Could not load the full file. It may be too large, binary, or the API rate limit was reached.')
      }
    } catch {
      setContextError('Could not load the full file. Check your connection and try again.')
    } finally {
      setContextLoading(false)
    }
  }

  const renderGap = (gap: UnchangedGap, colSpan: number) => {
    const isExpanded = expanded.has(gap.key) && gap.hasContent
    const count = gap.count
    const label = `${count} unchanged line${count === 1 ? '' : 's'}`
    if (!gap.hasContent && !onLoadFileContext) {
      return (
        <tr key={gap.key} className="diff-gap-row">
          <td colSpan={colSpan} className="diff-gap-cell">
            <span className="diff-gap-static">
              <UnfoldVertical size={11} aria-hidden style={{ verticalAlign: '-1px', marginRight: 5 }} />
              {label} · full file view available for GitHub imports
            </span>
          </td>
        </tr>
      )
    }
    return (
      <tr key={gap.key} className="diff-gap-row">
        <td colSpan={colSpan} className="diff-gap-cell">
          <button
            className="diff-gap-btn"
            onClick={() => void handleGapAction(gap)}
            disabled={contextLoading}
            aria-expanded={isExpanded}
            title={gap.hasContent ? (isExpanded ? 'Collapse unchanged lines' : 'Expand unchanged lines') : 'Fetch the full file from GitHub to expand these unchanged lines'}
          >
            {contextLoading
              ? <><Loader2 size={12} className="spinner" aria-hidden /> Loading full file…</>
              : isExpanded
                ? <><FoldVertical size={12} aria-hidden /> Collapse {label}</>
                : gap.hasContent
                  ? <><UnfoldVertical size={12} aria-hidden /> Show {label}</>
                  : <><UnfoldVertical size={12} aria-hidden /> Load {label}</>}
          </button>
          {contextError && <span className="diff-gap-error" role="alert">{contextError}</span>}
        </td>
      </tr>
    )
  }

  const renderGapNote = (note: string, colSpan: number) => (
    <tr key={`gap-note-${note}`} className="diff-gap-row">
      <td colSpan={colSpan} className="diff-gap-cell"><span className="diff-gap-note">{note}</span></td>
    </tr>
  )

  const renderCollapsed = (row: SplitRow | UnifiedRow) => {
    const isExpanded = expanded.has(row.key)
    const hidden = row.hiddenLines ?? []
    return (
      <tr key={row.key} className="diff-collapsed-row">
        <td colSpan={mode === 'split' ? 1 : 2} className="diff-collapsed-cell">
          <button className="diff-expand" onClick={() => expandCollapse(row.key)} aria-expanded={isExpanded}>
            {isExpanded ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />}
            {isExpanded ? 'Collapse' : `${row.hiddenCount} unchanged lines`}
          </button>
          {isExpanded && (
            <div className="diff-expanded-lines">
              {hidden.map((line, index) => (
                <div key={index} className="diff-expanded-line">
                  <span className="diff-lineno">Old {line.oldLine ?? ''}</span>
                  <span className="diff-lineno">New {line.newLine ?? ''}</span>
                  <code className="diff-code"><CodeLineContent content={line.content} language={language} /></code>
                </div>
              ))}
            </div>
          )}
        </td>
      </tr>
    )
  }

  const header = (
    <div className="diff-toolbar">
      <div className="diff-toolbar-path" title={file.filename}>
        <span className="truncate">{file.filename}</span>
        <span className={`badge badge-${file.status === 'added' ? 'ok' : file.status === 'removed' ? 'danger' : 'info'}`}>{file.status}</span>
      </div>
      <div className="row" style={{ gap: 4 }}>
        <span className="xs mono" style={{ color: 'var(--accent)' }}>+{file.additions}</span>
        <span className="xs mono" style={{ color: 'var(--danger)' }}>-{file.deletions}</span>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setFindOpen((v) => !v)} aria-label="Find in file" title="Find in file (/)">
          <Search size={13} aria-hidden />
        </button>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => void copyText(file.filename, 'File path')} aria-label="Copy file path" title="Copy file path">
          <Copy size={13} aria-hidden />
        </button>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => void copyText(parsed ? parsedHunksText(parsed) : '', 'Diff content')} aria-label="Copy diff content" title="Copy diff content">
          <ClipboardCopy size={13} aria-hidden />
        </button>
        {file.htmlUrl && (
          <a className="btn btn-ghost btn-icon btn-sm" href={file.htmlUrl} target="_blank" rel="noopener noreferrer" aria-label="Open file on GitHub" title="Open on GitHub">
            <ExternalLink size={13} aria-hidden />
          </a>
        )}
      </div>
    </div>
  )

  const findBar = findOpen && (
    <div className="diff-findbar" role="search">
      <input
        ref={findInput}
        className="input"
        style={{ height: 28 }}
        placeholder="Find in this file..."
        value={findQuery}
        onChange={(e) => { setFindQuery(e.target.value); setActiveMatch(0) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); jumpMatch(e.shiftKey ? -1 : 1) }
          if (e.key === 'Escape') { setFindOpen(false); setFindQuery('') }
        }}
        aria-label="Find in file"
      />
      <span className="xs faint nowrap">{matches.length ? `${activeMatch + 1} / ${matches.length}` : 'No matches'}</span>
      <button className="btn btn-ghost btn-sm" onClick={() => jumpMatch(-1)} disabled={matches.length === 0} aria-label="Previous match">Prev</button>
      <button className="btn btn-ghost btn-sm" onClick={() => jumpMatch(1)} disabled={matches.length === 0} aria-label="Next match">Next</button>
    </div>
  )

  if (!file.patch) {
    return (
      <div className="diff-panel">
        {header}
        <div className="empty">
          <div className="empty-icon"><FileWarning size={20} aria-hidden /></div>
          <div className="empty-title">No patch available for this file</div>
          <p className="empty-text">
            GitHub did not include diff content (often for very large, binary, or generated files).
            Open it on GitHub, or import the patch manually.
          </p>
          {file.htmlUrl && (
            <a className="btn" href={file.htmlUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={13} aria-hidden /> Open on GitHub
            </a>
          )}
        </div>
      </div>
    )
  }

  if (!parsed || parsed.hunks.length === 0) {
    return (
      <div className="diff-panel">
        {header}
        <div className="empty">
          <div className="empty-icon"><FileWarning size={20} aria-hidden /></div>
          <div className="empty-title">Could not parse this patch</div>
          <p className="empty-text">The diff content is missing hunk headers. Import a valid unified diff for this file.</p>
          {parsed?.warnings.length ? <p className="xs faint">{parsed.warnings[0]}</p> : null}
        </div>
      </div>
    )
  }

  return (
    <div className="diff-panel">
      {header}
      {findBar}
      {mode === 'split' ? (
        <div className="diff-split" style={{ fontSize }}>
          <div className="diff-pane" ref={leftPane} onScroll={() => onScroll('left')} tabIndex={0} aria-label="Original code">
            <table className="diff-table">
              <caption className="sr-only">Original code for {file.filename}</caption>
              <tbody>
                {splitRows.map((row) => {
                  if (row.kind === 'hunk') {
                    return (
                      <tr key={row.key} className="diff-hunk-row">
                        <td colSpan={1} className="diff-hunk-cell">{row.hunkHeader}</td>
                      </tr>
                    )
                  }
                  if (row.kind === 'collapsed') return renderCollapsed(row)
                  if (row.kind === 'gap') return row.gap ? renderGap(row.gap, 1) : null
                  if (row.kind === 'gap-note') return renderGapNote(row.note ?? '', 1)
                  return (
                    <tr key={row.key}>
                      {renderSplitCell(row.left, 'left')}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="diff-pane" ref={rightPane} onScroll={() => onScroll('right')} tabIndex={0} aria-label="Modified code">
            <table className="diff-table">
              <caption className="sr-only">Modified code for {file.filename}</caption>
              <tbody>
                {splitRows.map((row) => {
                  if (row.kind === 'hunk') {
                    return (
                      <tr key={row.key} className="diff-hunk-row">
                        <td className="diff-hunk-cell" />
                      </tr>
                    )
                  }
                  if (row.kind === 'collapsed') {
                    return (
                      <tr key={row.key} className="diff-collapsed-row">
                        <td className="diff-collapsed-cell" />
                      </tr>
                    )
                  }
                  if (row.kind === 'gap' || row.kind === 'gap-note') {
                    return (
                      <tr key={row.key} className="diff-gap-row">
                        <td className="diff-gap-cell" />
                      </tr>
                    )
                  }
                  return (
                    <tr key={row.key}>
                      {renderSplitCell(row.right, 'right')}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="diff-unified" ref={unifiedPane} style={{ fontSize }} tabIndex={0} aria-label="Unified diff">
          <table className="diff-table unified-table">
            <caption className="sr-only">Unified diff for {file.filename}</caption>
            <tbody>
              {unifiedRows.map((row) => {
                if (row.kind === 'hunk') {
                  return (
                    <tr key={row.key} className="diff-hunk-row">
                      <td colSpan={2} className="diff-hunk-cell">{row.hunkHeader}</td>
                    </tr>
                  )
                }
                if (row.kind === 'collapsed') return renderCollapsed(row)
                if (row.kind === 'gap') return row.gap ? renderGap(row.gap, 2) : null
                if (row.kind === 'gap-note') return renderGapNote(row.note ?? '', 2)
                const line = row.line!
                const number = line.newLine ?? line.oldLine
                const highlightMatch = findQuery.trim() !== '' && line.content.toLowerCase().includes(findQuery.trim().toLowerCase())
                return (
                  <tr key={row.key} className={line.type === 'added' ? 'line-add' : line.type === 'removed' ? 'line-del' : ''}>
                    <td className="diff-lineno-cell dual">
                      <span className="diff-lineno" aria-label="old line">{line.oldLine ?? ''}</span>
                      <span className="diff-lineno" aria-label="new line">{line.newLine ?? ''}</span>
                    </td>
                    <td className={`diff-cell${highlightMatch ? ' find-hit' : ''}`} data-line={number ?? undefined}>
                      <span className="diff-marker-slot">{renderMarker(line, 'right')}</span>
                      <code className="diff-code">
                        <span className="diff-sign" aria-hidden>{line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}</span>
                        <CodeLineContent content={line.content} language={language} />
                        {line.content === '' ? '\u00a0' : null}
                      </code>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}




