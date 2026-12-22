import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, BarChart3, BookOpen, Check, CheckCircle2, Columns2, Download, ExternalLink,
  FileText, Focus, GitCommitHorizontal, Layers, ListChecks, ListTodo, Loader2, MessageSquare, PanelLeft, PanelRight,
  Play, Printer, RefreshCw, Rows3, ShieldAlert, Timer, X,
} from 'lucide-react'
import { useReviewsStore } from '../state/reviews'
import { useSettingsStore } from '../state/settings'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { calculateReviewRisk } from '../lib/review/risk'
import { CATEGORY_ORDER, SEVERITY_ORDER } from '../lib/review/engine'
import { buildJsonReport, buildMarkdownReport, downloadText } from '../lib/report'
import { relativeTime, formatDateTime, formatMs } from '../lib/format'
import { FileExplorer } from '../components/diff/FileExplorer'
import { DiffViewer } from '../components/diff/DiffViewer'
import { FindingCard, FindingDetail, FindingStatusNote } from '../components/findings/FindingViews'
import { EmptyState, SeverityBadge } from '../components/ui/bits'
import { useToast } from '../components/ui/toast-context'
import { Dialog } from '../components/ui/Dialog'
import type { FindingCategory, FindingSeverity, ReviewFinding } from '../lib/types'

type WorkspaceTab = 'overview' | 'files' | 'findings' | 'timeline' | 'summary'

const TABS: { key: WorkspaceTab; label: string; icon: typeof BarChart3 }[] = [
  { key: 'overview', label: 'Overview', icon: BarChart3 },
  { key: 'files', label: 'Files changed', icon: FileText },
  { key: 'findings', label: 'Findings', icon: ShieldAlert },
  { key: 'timeline', label: 'Timeline', icon: Timer },
  { key: 'summary', label: 'Review summary', icon: BookOpen },
]

export function WorkspacePage() {
  const { reviewId } = useParams<{ reviewId: string }>()
  const decodedId = reviewId ? decodeURIComponent(reviewId) : ''
  const navigate = useNavigate()
  const review = useReviewsStore((s) => s.reviews[decodedId])
  const setReviewStatus = useReviewsStore((s) => s.setReviewStatus)
  const setFindingStatus = useReviewsStore((s) => s.setFindingStatus)
  const setFindingNote = useReviewsStore((s) => s.setFindingNote)
  const toggleChecklistItem = useReviewsStore((s) => s.toggleChecklistItem)
  const addChecklistItem = useReviewsStore((s) => s.addChecklistItem)
  const removeChecklistItem = useReviewsStore((s) => s.removeChecklistItem)
  const addNote = useReviewsStore((s) => s.addNote)
  const removeNote = useReviewsStore((s) => s.removeNote)
  const toggleBookmark = useReviewsStore((s) => s.toggleBookmark)
  const reanalyze = useReviewsStore((s) => s.reanalyze)
  const enqueue = useReviewsStore((s) => s.enqueue)
  const loadFileContext = useReviewsStore((s) => s.loadFileContext)
  const refreshCommits = useReviewsStore((s) => s.refreshCommits)
  const activity = useReviewsStore((s) => s.activity)
  const settings = useSettingsStore((s) => s.settings)
  const setDiffMode = useSettingsStore((s) => s.setDiffMode)
  const { toast } = useToast()

  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState<WorkspaceTab>('overview')
  const [activeFile, setActiveFile] = useState<string | null>(null)
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null)
  const [showLeft, setShowLeft] = useState(true)
  const [showRight, setShowRight] = useState(true)
  const [focusMode, setFocusMode] = useState(false)
  const [severityFilter, setSeverityFilter] = useState<FindingSeverity | 'all'>('all')
  const [categoryFilter, setCategoryFilter] = useState<FindingCategory | 'all'>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'unresolved' | 'resolved'>('all')
  const [query, setQuery] = useState('')
  const [reanalyzing, setReanalyzing] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [checkDraft, setCheckDraft] = useState('')
  const [exportOpen, setExportOpen] = useState(false)
  const [commitsRefreshing, setCommitsRefreshing] = useState(false)
  const [commitsError, setCommitsError] = useState<string | null>(null)
  const isNarrow = useMediaQuery('(max-width: 640px)')

  // Reset the view when the review changes. Done during render (the
  // adjust-state-on-prop-change pattern) rather than in an effect.
  const [prevReviewId, setPrevReviewId] = useState(decodedId)
  if (prevReviewId !== decodedId) {
    setPrevReviewId(decodedId)
    setTab('overview')
    setActiveFile(null)
    setSelectedFindingId(null)
    setSeverityFilter('all')
    setCategoryFilter('all')
    setStatusFilter('all')
    setQuery('')
    setFocusMode(false)
    setShowLeft(true)
    setShowRight(true)
  }

  // Deep links (?file= / ?finding=): apply during render, then strip the params.
  const fileParam = searchParams.get('file')
  const findingParam = searchParams.get('finding')
  const paramKey = `${fileParam ?? ''}|${findingParam ?? ''}`
  const [appliedParamKey, setAppliedParamKey] = useState('')
  if (paramKey !== appliedParamKey) {
    setAppliedParamKey(paramKey)
    if (fileParam) {
      setActiveFile(fileParam)
      setTab('files')
    }
    if (findingParam) {
      setSelectedFindingId(findingParam)
      setTab('files')
    }
  }

  useEffect(() => {
    if (searchParams.get('file') || searchParams.get('finding')) {
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const EMPTY_FINDINGS: ReviewFinding[] = []
  const findings = review?.findings ?? EMPTY_FINDINGS

  const filteredFindings = useMemo(() => {
    const q = query.trim().toLowerCase()
    return findings.filter((f) => {
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false
      if (statusFilter === 'unresolved' && (f.status === 'resolved' || f.status === 'false-positive')) return false
      if (statusFilter === 'resolved' && f.status !== 'resolved') return false
      if (q && !`${f.title} ${f.description} ${f.filePath} ${f.ruleId} ${f.evidence}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [findings, severityFilter, categoryFilter, statusFilter, query])

  const selectedFinding = useMemo(
    () => findings.find((f) => f.id === selectedFindingId) ?? null,
    [findings, selectedFindingId],
  )

  const currentFile = useMemo(() => {
    if (!review) return null
    if (activeFile) return review.pullRequest.files.find((f) => f.filename === activeFile) ?? null
    return review.pullRequest.files[0] ?? null
  }, [review, activeFile])

  const currentFileName = currentFile?.filename ?? null

  const fileFindings = useMemo(
    () => (currentFileName ? findings.filter((f) => f.filePath === currentFileName) : []),
    [findings, currentFileName],
  )

  const openFile = useCallback((path: string) => {
    setActiveFile(path)
    setTab('files')
  }, [])

  const selectFinding = useCallback((finding: ReviewFinding, alsoOpenFile = true) => {
    setSelectedFindingId(finding.id)
    setShowRight(true)
    if (alsoOpenFile) openFile(finding.filePath)
  }, [openFile])

  const jumpToFinding = useCallback((finding: ReviewFinding) => {
    selectFinding(finding)
    window.setTimeout(() => {
      const pane = document.querySelector<HTMLElement>('.diff-pane, .diff-unified')
      const target = pane?.querySelector<HTMLElement>(`[data-line="${finding.line}"]`)
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 80)
  }, [selectFinding])

  const nextFinding = useCallback((direction: 1 | -1) => {
    if (filteredFindings.length === 0) return
    const index = selectedFindingId ? filteredFindings.findIndex((f) => f.id === selectedFindingId) : -1
    const next = filteredFindings[(index + direction + filteredFindings.length) % filteredFindings.length]
    jumpToFinding(next)
  }, [filteredFindings, selectedFindingId, jumpToFinding])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      if (event.key === 'j') nextFinding(1)
      if (event.key === 'k') nextFinding(-1)
      if (event.key === 'f') setFocusMode((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nextFinding])

  if (!review) {
    return (
      <EmptyState
        icon={<Layers size={20} aria-hidden />}
        title="Review not found"
        text="It may have been removed from local history. Import the pull request again to recreate it."
        action={<Link className="btn btn-primary" to="/reviews/new">Import a pull request</Link>}
      />
    )
  }

  const pr = review.pullRequest
  const risk = calculateReviewRisk(findings)
  const openCount = findings.filter((f) => f.status === 'open' || f.status === 'addressed').length
  const resolvedCount = findings.filter((f) => f.status === 'resolved').length
  const checklistDone = review.checklist.filter((c) => c.done).length
  const progress = Math.round(
    ((checklistDone / Math.max(1, review.checklist.length)) * 0.6 +
      (resolvedCount / Math.max(1, findings.length)) * 0.4) * 100,
  )
  const severityCounts = SEVERITY_ORDER.map((s) => ({ severity: s, count: findings.filter((f) => f.severity === s).length }))
  const reviewActivity = activity.filter((a) => a.message.includes(decodedId)).slice(0, 12)

  const doReanalyze = async () => {
    setReanalyzing(true)
    await new Promise((resolve) => setTimeout(resolve, 250))
    const stats = reanalyze(decodedId)
    setReanalyzing(false)
    toast(
      stats
        ? `Analysis complete in ${formatMs(stats.durationMs)}: ${stats.filesInspected === 1 ? '1 file' : `${stats.filesInspected} files`}, ${stats.rulesRun} rule executions`
        : 'Could not re-run analysis',
      stats ? 'success' : 'error',
    )
  }

  const doRefreshCommits = async () => {
    setCommitsRefreshing(true)
    setCommitsError(null)
    const result = await refreshCommits(decodedId)
    setCommitsRefreshing(false)
    if (result.ok) {
      toast(result.added && result.added > 0 ? `Commit list refreshed: ${result.added} new commit${result.added === 1 ? '' : 's'}` : 'Commit list is up to date', 'success')
    } else {
      setCommitsError(result.error ?? 'Could not refresh commits.')
    }
  }

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdownReport(review))
      toast('Markdown summary copied', 'success')
    } catch {
      toast('Clipboard unavailable', 'error')
    }
  }

  const exportMarkdown = () => {
    downloadText(`difflens-review-${pr.number || 'patch'}.md`, buildMarkdownReport(review), 'text/markdown')
    toast('Markdown report downloaded', 'success')
  }
  const exportJson = () => {
    downloadText(`difflens-review-${pr.number || 'patch'}.json`, buildJsonReport(review), 'application/json')
    toast('JSON report downloaded', 'success')
  }

  const diffMode = isNarrow ? 'unified' : settings.defaultDiffMode

  return (
    <div className="workspace">
      <header className="workspace-header">
        <div className="row" style={{ gap: 'var(--space-2)', marginBottom: 6 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/reviews')} aria-label="Back to reviews">
            <ArrowLeft size={13} aria-hidden /> Reviews
          </button>
          <span className="badge">{pr.source}</span>
          <span className="badge badge-ok"><span className="badge-dot" aria-hidden /> {review.status.replace(/-/g, ' ')}</span>
          {pr.htmlUrl && (
            <a className="btn btn-ghost btn-sm" href={pr.htmlUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={12} aria-hidden /> GitHub
            </a>
          )}
          <div className="row" style={{ marginLeft: 'auto', gap: 6 }}>
            <button className="btn btn-sm" onClick={() => setFocusMode((v) => !v)} aria-pressed={focusMode} title="Focus mode (F)">
              <Focus size={13} aria-hidden /> {focusMode ? 'Exit focus' : 'Focus'}
            </button>
            <button className="btn btn-sm" onClick={() => setShowLeft((v) => !v)} aria-pressed={showLeft} aria-label="Toggle file list">
              <PanelLeft size={13} aria-hidden />
            </button>
            <button className="btn btn-sm" onClick={() => setShowRight((v) => !v)} aria-pressed={showRight} aria-label="Toggle findings panel">
              <PanelRight size={13} aria-hidden />
            </button>
            <button className="btn btn-sm" onClick={() => void doReanalyze()} disabled={reanalyzing}>
              {reanalyzing ? <Loader2 size={13} className="spinner" aria-hidden /> : <RefreshCw size={13} aria-hidden />} Re-run
            </button>
            <button className="btn btn-sm" onClick={() => setExportOpen(true)}>
              <Download size={13} aria-hidden /> Export
            </button>
            <button className="btn btn-sm" onClick={() => { enqueue({ id: pr.id, title: pr.title, repo: pr.repo, number: pr.number, owner: pr.owner }); toast('Added to review queue', 'success') }}>
              <ListTodo size={13} aria-hidden /> Queue
            </button>
          </div>
        </div>
        <div className="row" style={{ gap: 'var(--space-3)', minWidth: 0 }}>
          <h1 className="page-title truncate" style={{ fontSize: 'var(--text-lg)' }}>{pr.title}</h1>
          <span className="badge mono nowrap">{pr.owner}/{pr.repo} #{pr.number}</span>
        </div>
        <div className="review-meta" style={{ marginTop: 6 }}>
          <span className="meta-item">by <strong style={{ color: 'var(--text-secondary)' }}>{pr.author}</strong></span>
          <span className="meta-item"><span className="branch-pill">{pr.headBranch}</span> → <span className="branch-pill">{pr.baseBranch}</span></span>
          <span className="meta-item">updated {relativeTime(pr.updatedAt)}</span>
          <span className="meta-item">{pr.changedFiles === 1 ? '1 file' : `${pr.changedFiles} files`}</span>
          <span className="meta-item" style={{ color: 'var(--accent)' }}>+{pr.additions}</span>
          <span className="meta-item" style={{ color: 'var(--danger)' }}>-{pr.deletions}</span>
        </div>
      </header>

      <div style={{ padding: '0 var(--space-5)', borderBottom: '1px solid var(--border)', background: 'var(--bg-elevated)' }}>
        <div className="tabs" role="tablist" aria-label="Review sections">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={`tab${tab === t.key ? ' active' : ''}`}
              onClick={() => setTab(t.key)}
            >
              <t.icon size={12} aria-hidden /> {t.label}
              {t.key === 'findings' && <span className="tab-count">{findings.length}</span>}
              {t.key === 'files' && <span className="tab-count">{pr.files.length}</span>}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && (
        <div className="page-wide" style={{ padding: 'var(--space-5)', overflowY: 'auto', flex: 1 }}>
          <div className="stat-grid" style={{ marginBottom: 'var(--space-4)' }}>
            <div className="stat">
              <span className="stat-label"><ShieldAlert size={12} aria-hidden /> Findings</span>
              <span className="stat-value">{findings.length}</span>
              <span className="stat-hint">{openCount} unresolved · {resolvedCount} resolved</span>
            </div>
            <div className="stat">
              <span className="stat-label">Triage risk</span>
              <span className={`stat-value ${risk.level.tone === 'danger' ? 'danger' : risk.level.tone === 'ok' ? 'accent' : ''}`}>{risk.score}</span>
              <span className="stat-hint">{risk.level.label} · 0-100 indicator</span>
            </div>
            <div className="stat">
              <span className="stat-label"><Timer size={12} aria-hidden /> Local analysis</span>
              <span className="stat-value" style={{ fontSize: 'var(--text-xl)' }}>{formatMs(review.analysisMs)}</span>
              <span className="stat-hint">browser-side engine time</span>
            </div>
            <div className="stat">
              <span className="stat-label"><ListChecks size={12} aria-hidden /> Progress</span>
              <span className="stat-value">{progress}%</span>
              <span className="stat-hint">checklist {checklistDone}/{review.checklist.length}</span>
            </div>
          </div>

          <div className="overview-grid">
            <div className="col" style={{ gap: 'var(--space-4)' }}>
              <section className="card" aria-labelledby="risk-heading">
                <div className="card-header">
                  <h2 className="card-title" id="risk-heading">Review risk indicator</h2>
                  <span className="badge">{risk.level.label}</span>
                </div>
                <div className="risk-meter">
                  <span className="risk-score" style={{ color: risk.level.tone === 'danger' ? 'var(--danger)' : risk.level.tone === 'ok' ? 'var(--accent)' : 'var(--warning)' }}>{risk.score}</span>
                  <div className="grow">
                    <div className="risk-bar"><div className="risk-bar-fill" style={{ width: `${risk.score}%` }} /></div>
                    <p className="xs faint" style={{ marginTop: 6 }}>{risk.formula}</p>
                  </div>
                </div>
                <div className="table-wrap" style={{ marginTop: 'var(--space-4)' }}>
                  <table className="table">
                    <caption className="sr-only">How the risk score is calculated</caption>
                    <thead><tr><th>Severity</th><th>Count</th><th>Weight</th><th>Subtotal</th></tr></thead>
                    <tbody>
                      {risk.entries.map((e) => (
                        <tr key={e.severity}>
                          <td><SeverityBadge severity={e.severity} /></td>
                          <td className="num">{e.count}</td>
                          <td className="num">{e.weight}</td>
                          <td className="num">{e.subtotal}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="xs faint" style={{ marginTop: 8 }}>
                  This is a triage indicator computed from local heuristic findings, not a probability of failure and not a security certification.
                </p>
              </section>

              <section className="card" aria-labelledby="files-attention">
                <div className="card-header">
                  <h2 className="card-title" id="files-attention">Files needing attention</h2>
                  <button className="btn btn-ghost btn-sm" onClick={() => setTab('files')}>Open diff</button>
                </div>
                {findings.length === 0 ? (
                  <p className="small faint">No findings were produced. Inspect the files manually before approving.</p>
                ) : (
                  <div className="list">
                    {[...pr.files]
                      .map((f) => ({ file: f, count: findings.filter((x) => x.filePath === f.filename).length, worst: findings.find((x) => x.filePath === f.filename)?.severity }))
                      .filter((x) => x.count > 0)
                      .sort((a, b) => b.count - a.count)
                      .slice(0, 6)
                      .map(({ file, count, worst }) => (
                        <button
                          key={file.filename}
                          className="list-item"
                          style={{ background: 'none', border: 'none', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', cursor: 'pointer', width: '100%' }}
                          onClick={() => openFile(file.filename)}
                        >
                          <div className="list-item-main">
                            <div className="list-item-title mono" style={{ fontSize: 'var(--text-sm)' }}>{file.filename}</div>
                            <div className="list-item-meta">
                              <span>+{file.additions} -{file.deletions}</span>
                              <span className="sep">·</span>
                              <span>{count} finding(s)</span>
                            </div>
                          </div>
                          {worst && <SeverityBadge severity={worst} />}
                        </button>
                      ))}
                  </div>
                )}
              </section>

              <section className="card" aria-labelledby="pr-desc">
                <div className="card-header"><h2 className="card-title" id="pr-desc">Description</h2></div>
                <p className="small muted" style={{ whiteSpace: 'pre-wrap' }}>{pr.body || 'No description provided.'}</p>
                <div className="row xs faint" style={{ marginTop: 'var(--space-3)', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                  <span>Created {formatDateTime(pr.createdAt)}</span>
                  <span>Updated {formatDateTime(pr.updatedAt)}</span>
                  <span>State: {pr.state}</span>
                </div>
              </section>
            </div>

            <div className="col" style={{ gap: 'var(--space-4)' }}>
              <section className="card" aria-labelledby="checklist-heading">
                <div className="card-header">
                  <h2 className="card-title" id="checklist-heading">Review checklist</h2>
                  <span className="badge">{checklistDone}/{review.checklist.length}</span>
                </div>
                <div className="progress-track" style={{ marginBottom: 'var(--space-3)' }}>
                  <div className="progress-fill" style={{ width: `${(checklistDone / Math.max(1, review.checklist.length)) * 100}%` }} />
                </div>
                <div>
                  {review.checklist.map((item) => (
                    <div key={item.id} className={`checklist-item${item.done ? ' done' : ''}`}>
                      <input
                        type="checkbox"
                        id={`chk-${item.id}`}
                        checked={item.done}
                        onChange={() => toggleChecklistItem(decodedId, item.id)}
                        style={{ marginTop: 4, accentColor: 'var(--accent)' }}
                      />
                      <label htmlFor={`chk-${item.id}`} className="checklist-label">{item.label}</label>
                      {item.custom && (
                        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => removeChecklistItem(decodedId, item.id)} aria-label={`Remove "${item.label}"`}>
                          <X size={11} aria-hidden />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="input-row" style={{ marginTop: 'var(--space-3)' }}>
                  <input
                    className="input"
                    placeholder="Add checklist item..."
                    value={checkDraft}
                    onChange={(e) => setCheckDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && checkDraft.trim()) {
                        addChecklistItem(decodedId, checkDraft)
                        setCheckDraft('')
                      }
                    }}
                    aria-label="New checklist item"
                  />
                  <button
                    className="btn"
                    disabled={!checkDraft.trim()}
                    onClick={() => { addChecklistItem(decodedId, checkDraft); setCheckDraft('') }}
                  >
                    Add
                  </button>
                </div>
              </section>

              <section className="card" aria-labelledby="review-status-heading">
                <div className="card-header"><h2 className="card-title" id="review-status-heading">Review status</h2></div>
                <div className="col" style={{ gap: 6 }}>
                  {(['not-started', 'in-progress', 'needs-attention', 'completed', 'saved-for-later'] as const).map((status) => (
                    <label key={status} className="checkbox">
                      <input
                        type="radio"
                        name="review-status"
                        checked={review.status === status}
                        onChange={() => {
                          setReviewStatus(decodedId, status)
                          if (status === 'completed') toast('Review marked complete', 'success')
                        }}
                      />
                      <span style={{ textTransform: 'capitalize' }}>{status.replace(/-/g, ' ')}</span>
                    </label>
                  ))}
                </div>
              </section>

              <section className="card" aria-labelledby="notes-heading">
                <div className="card-header"><h2 className="card-title" id="notes-heading">Notes</h2></div>
                <div className="col" style={{ gap: 6, marginBottom: 'var(--space-3)' }}>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 64, fontFamily: 'var(--font-sans)', fontSize: 'var(--text-sm)' }}
                    placeholder="Personal notes about this review..."
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    aria-label="New note"
                  />
                  <button className="btn btn-sm" disabled={!noteDraft.trim()} onClick={() => { addNote(decodedId, noteDraft); setNoteDraft(''); toast('Note added', 'success') }}>
                    <MessageSquare size={12} aria-hidden /> Add note
                  </button>
                </div>
                {review.notes.length === 0 && <p className="xs faint">No notes yet.</p>}
                {review.notes.slice(0, 8).map((n) => (
                  <div key={n.id} className="row" style={{ alignItems: 'flex-start', gap: 6, padding: '4px 0' }}>
                    <p className="small grow" style={{ whiteSpace: 'pre-wrap' }}>{n.body}</p>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => removeNote(decodedId, n.id)} aria-label="Delete note">
                      <X size={11} aria-hidden />
                    </button>
                  </div>
                ))}
              </section>
            </div>
          </div>
        </div>
      )}

      {tab === 'files' && (
        <div className={`workspace-body${!showLeft || focusMode ? ' no-left' : ''}${!showRight || focusMode ? ' no-right' : ''}`}>
          {showLeft && !focusMode && (
            <div className="workspace-col">
              <FileExplorer files={pr.files} findings={findings} activeFile={activeFile ?? pr.files[0]?.filename ?? null} onSelect={openFile} />
            </div>
          )}
          <div className="workspace-col diff-col">
            <div className="workspace-col-head">
              <div className="row" style={{ gap: 6 }}>
                <span>Diff</span>
                {currentFile && <span className="badge" style={{ textTransform: 'none', letterSpacing: 0 }}>{currentFile.filename.split('/').pop()}</span>}
              </div>
              <div className="row" style={{ gap: 4 }}>
                <div className="btn-group">
                  <button className={`btn btn-sm${diffMode === 'split' ? ' active' : ''}`} onClick={() => setDiffMode('split')} aria-pressed={diffMode === 'split'} title="Side-by-side">
                    <Columns2 size={12} aria-hidden /> Split
                  </button>
                  <button className={`btn btn-sm${diffMode === 'unified' ? ' active' : ''}`} onClick={() => setDiffMode('unified')} aria-pressed={diffMode === 'unified'} title="Unified">
                    <Rows3 size={12} aria-hidden /> Unified
                  </button>
                </div>
                <button className="btn btn-ghost btn-icon btn-sm" onClick={() => nextFinding(-1)} aria-label="Previous finding (K)" title="Previous finding (K)"><ArrowLeft size={13} aria-hidden /></button>
                <button className="btn btn-ghost btn-icon btn-sm" onClick={() => nextFinding(1)} aria-label="Next finding (J)" title="Next finding (J)"><ArrowLeft size={13} style={{ transform: 'rotate(180deg)' }} aria-hidden /></button>
              </div>
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>
              {currentFile ? (
                <DiffViewer
                  key={currentFile.filename}
                  file={currentFile}
                  findings={fileFindings}
                  mode={diffMode}
                  fontSize={settings.codeFontSize}
                  showLineNumbers={settings.showLineNumbers}
                  selectedFindingId={selectedFindingId}
                  onFindingSelect={(f) => setSelectedFindingId(f.id)}
                  onOpenFindingPanel={(f) => { setSelectedFindingId(f.id); setShowRight(true) }}
                  fileContext={review.fileContext?.[currentFile.filename]}
                  onLoadFileContext={pr.source === 'github' ? () => loadFileContext(decodedId, currentFile.filename) : undefined}
                />
              ) : (
                <EmptyState icon={<FileText size={20} aria-hidden />} title="No file selected" text="Pick a changed file from the explorer to inspect its diff." />
              )}
            </div>
          </div>
          {showRight && !focusMode && (
            <div className="workspace-col">
              {selectedFinding ? (
                <>
                  <div className="workspace-col-head">
                    <span>Finding detail</span>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setSelectedFindingId(null)} aria-label="Back to findings list"><X size={12} aria-hidden /></button>
                  </div>
                  <div className="workspace-col-scroll" style={{ padding: 'var(--space-3)' }}>
                    <FindingDetail
                      finding={selectedFinding}
                      onStatus={(status) => { setFindingStatus(decodedId, selectedFinding.id, status); toast(`Finding marked ${status.replace(/-/g, ' ')}`, 'success') }}
                      onNote={(note) => setFindingNote(decodedId, selectedFinding.id, note)}
                      onClose={() => setSelectedFindingId(null)}
                      onJump={() => jumpToFinding(selectedFinding)}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="workspace-col-head">
                    <span>Findings in file ({fileFindings.length})</span>
                  </div>
                  <div className="workspace-col-scroll" style={{ padding: 'var(--space-2)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {fileFindings.length === 0 && <p className="xs faint" style={{ padding: 'var(--space-2)' }}>No findings in this file.</p>}
                    {fileFindings.map((f) => (
                      <FindingCard
                        key={f.id}
                        finding={f}
                        selected={f.id === selectedFindingId}
                        onSelect={() => selectFinding(f, false)}
                        bookmark={review.bookmarks.includes(f.id)}
                        onBookmark={() => toggleBookmark(decodedId, f.id)}
                      />
                    ))}
                    <FindingStatusNote />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'findings' && (
        <div className="page-wide" style={{ padding: 'var(--space-5)', overflowY: 'auto', flex: 1 }}>
          <div className="row wrap" style={{ marginBottom: 'var(--space-4)', gap: 'var(--space-2)' }}>
            <input className="input" style={{ maxWidth: 260 }} placeholder="Filter findings..." value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter findings" />
            <select className="select" style={{ maxWidth: 150 }} value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value as FindingSeverity | 'all')} aria-label="Filter by severity">
              <option value="all">All severities</option>
              {SEVERITY_ORDER.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select className="select" style={{ maxWidth: 170 }} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value as FindingCategory | 'all')} aria-label="Filter by category">
              <option value="all">All categories</option>
              {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select className="select" style={{ maxWidth: 150 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} aria-label="Filter by status">
              <option value="all">All statuses</option>
              <option value="unresolved">Unresolved</option>
              <option value="resolved">Resolved</option>
            </select>
            <span className="badge">{filteredFindings.length} shown</span>
          </div>

          <div className="stat-grid" style={{ marginBottom: 'var(--space-4)' }}>
            {severityCounts.map(({ severity, count }) => (
              <div key={severity} className="stat" style={{ padding: 'var(--space-3)' }}>
                <span className="stat-label"><SeverityBadge severity={severity} /></span>
                <span className="stat-value" style={{ fontSize: 'var(--text-xl)' }}>{count}</span>
              </div>
            ))}
          </div>

          {filteredFindings.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<CheckCircle2 size={20} aria-hidden />}
                title={findings.length === 0 ? 'No findings' : 'No findings match the filters'}
                text={findings.length === 0
                  ? 'The local engine found nothing in the added lines. Absence of findings does not mean the code is secure: inspect the diff manually.'
                  : 'Try clearing the filters or the search query.'}
              />
            </div>
          ) : (
            <div className="col" style={{ gap: 'var(--space-2)' }}>
              {filteredFindings.map((f) => (
                <div key={f.id}>
                  <FindingCard
                    finding={f}
                    selected={f.id === selectedFindingId}
                    onSelect={() => selectFinding(f)}
                    bookmark={review.bookmarks.includes(f.id)}
                    onBookmark={() => toggleBookmark(decodedId, f.id)}
                  />
                  {f.id === selectedFindingId && (
                    <div className="card" style={{ marginTop: 6 }}>
                      <FindingDetail
                        finding={f}
                        onStatus={(status) => { setFindingStatus(decodedId, f.id, status); toast(`Finding marked ${status.replace(/-/g, ' ')}`, 'success') }}
                        onNote={(note) => setFindingNote(decodedId, f.id, note)}
                        onClose={() => setSelectedFindingId(null)}
                        onJump={() => jumpToFinding(f)}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'timeline' && (
        <div className="page-narrow" style={{ padding: 'var(--space-5)', overflowY: 'auto', flex: 1 }}>
          <h2 className="section-title">Timeline</h2>
          {reviewActivity.length === 0 && (
            <p className="small faint">No recorded events for this review yet. Events are recorded as you work.</p>
          )}
          <div className="timeline">
            <div className="timeline-item accent">
              <span className="timeline-dot"><Check size={9} aria-hidden /></span>
              <div className="timeline-body">
                <div className="timeline-title">Review imported from {review.source}</div>
                <div className="timeline-time">{formatDateTime(review.addedAt)}</div>
              </div>
            </div>
            {review.analysisRanAt && (
              <div className="timeline-item">
                <span className="timeline-dot"><Play size={9} aria-hidden /></span>
                <div className="timeline-body">
                  <div className="timeline-title">Local analysis ran: {findings.length === 1 ? '1 finding' : `${findings.length} findings`}, {formatMs(review.analysisMs)}</div>
                  <div className="timeline-time">{formatDateTime(review.analysisRanAt)}</div>
                </div>
              </div>
            )}
            {reviewActivity.map((event) => (
              <div key={event.id} className="timeline-item">
                <span className="timeline-dot" />
                <div className="timeline-body">
                  <div className="timeline-title">{event.message}</div>
                  <div className="timeline-time">{formatDateTime(event.at)}</div>
                </div>
              </div>
            ))}
          </div>
          {(pr.source === 'github' || (pr.commits && pr.commits.length > 0)) && (
            <div style={{ marginTop: 'var(--space-5)' }}>
              <div className="row-between" style={{ marginBottom: 'var(--space-2)', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                <h3 className="section-title" style={{ marginBottom: 0 }}>Commits in this pull request{pr.commits ? ` (${pr.commits.length})` : ''}</h3>
                {pr.source === 'github' && (
                  <div className="row" style={{ gap: 'var(--space-2)', alignItems: 'center' }}>
                    {pr.commitsFetchedAt && (
                      <span className="xs faint">Fetched {relativeTime(pr.commitsFetchedAt)}</span>
                    )}
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => void doRefreshCommits()}
                      disabled={commitsRefreshing}
                      aria-label="Refresh commit list"
                    >
                      {commitsRefreshing
                        ? <><Loader2 size={12} className="spinner" aria-hidden /> Refreshing…</>
                        : <><RefreshCw size={12} aria-hidden /> Refresh</>}
                    </button>
                  </div>
                )}
              </div>
              {commitsError && <p className="field-error" role="alert" style={{ marginBottom: 'var(--space-2)' }}>{commitsError}</p>}
              {pr.commits && pr.commits.length > 0 ? (
                <>
                  <div className="timeline">
                    {pr.commits.slice(-10).reverse().map((commit) => (
                      <div key={commit.sha} className="timeline-item">
                        <span className="timeline-dot"><GitCommitHorizontal size={9} aria-hidden /></span>
                        <div className="timeline-body">
                          <div className="timeline-title">
                            {commit.htmlUrl ? (
                              <a href={commit.htmlUrl} target="_blank" rel="noopener noreferrer">{commit.message}</a>
                            ) : (
                              commit.message
                            )}
                          </div>
                          <div className="timeline-time">
                            {commit.author}{commit.date ? ` · ${formatDateTime(commit.date)}` : ''} · <span className="mono">{commit.sha.slice(0, 7)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {pr.commits.length > 10 && (
                    <p className="xs faint" style={{ marginTop: 6 }}>Showing the 10 most recent of {pr.commits.length} commits.</p>
                  )}
                </>
              ) : (
                <p className="small faint">No commit data. Use Refresh to fetch the list from GitHub.</p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'summary' && (
        <div className="page-narrow" style={{ padding: 'var(--space-5)', overflowY: 'auto', flex: 1 }}>
          <div className="row-between" style={{ marginBottom: 'var(--space-4)', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
            <h2 style={{ fontSize: 'var(--text-lg)' }}>Review summary</h2>
            <div className="row wrap" style={{ gap: 6 }}>
              <button className="btn btn-sm" onClick={() => void copyMarkdown()}><FileText size={12} aria-hidden /> Copy Markdown</button>
              <button className="btn btn-sm" onClick={exportMarkdown}><Download size={12} aria-hidden /> Markdown</button>
              <button className="btn btn-sm" onClick={exportJson}><Download size={12} aria-hidden /> JSON</button>
              <button className="btn btn-sm" onClick={() => window.print()}><Printer size={12} aria-hidden /> Print</button>
            </div>
          </div>
          <div className="card">
            <div className="row-between" style={{ marginBottom: 'var(--space-2)' }}>
              <span className="section-title" style={{ marginBottom: 0 }}>Markdown source</span>
              <span className="xs faint">Copy or download for a formatted render</span>
            </div>
            <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', lineHeight: 1.7 }}>
              {buildMarkdownReport(review)}
            </pre>
          </div>
        </div>
      )}

      <Dialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export review"
        footer={<button className="btn" onClick={() => setExportOpen(false)}>Close</button>}
      >
        <div className="col" style={{ gap: 'var(--space-2)' }}>
          <button className="btn" onClick={() => { void copyMarkdown(); setExportOpen(false) }}>Copy Markdown summary</button>
          <button className="btn" onClick={() => { exportMarkdown(); setExportOpen(false) }}>Download Markdown (.md)</button>
          <button className="btn" onClick={() => { exportJson(); setExportOpen(false) }}>Download JSON (.json)</button>
          <button className="btn" onClick={() => { window.print(); setExportOpen(false) }}>Print-friendly report</button>
        </div>
      </Dialog>
    </div>
  )
}
