import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle, CheckCircle2, FileUp, Code2, Layers, Loader2, RefreshCw, Sparkles, Upload, X,
} from 'lucide-react'
import type { ChangedFile, PullRequest } from '../lib/types'
import { fetchPullRequest, fetchRateLimit, GitHubError, GITHUB_UNAUTHENTICATED_LIMIT, type RateLimitStatus } from '../lib/github/client'
import { parseGitHubPrUrl, validateManualInput } from '../lib/github/url'
import { DEMO_PULL_REQUESTS } from '../data/demo-prs'
import { useReviewsStore } from '../state/reviews'
import { useToast } from '../components/ui/toast-context'
import { parseUnifiedDiff } from '../lib/diff/parse'
import { formatDate, relativeTime } from '../lib/format'

type ImportTab = 'github' | 'demo' | 'patch'
type ManualMode = 'url' | 'fields'

type ImportPhase =
  | { state: 'idle' }
  | { state: 'validating' }
  | { state: 'fetching-meta'; owner: string; repo: string; number: number }
  | { state: 'fetching-files'; owner: string; repo: string; number: number }
  | { state: 'processing' }
  | { state: 'error'; title: string; detail: string; kind?: string }

const PHASE_LABEL: Record<string, string> = {
  validating: 'Validating input…',
  'fetching-meta': 'Fetching pull request metadata…',
  'fetching-files': 'Fetching changed files…',
  processing: 'Parsing diffs and running local analysis…',
}

export function ImportPage() {
  const [tab, setTab] = useState<ImportTab>('github')
  const [manualMode, setManualMode] = useState<ManualMode>('url')
  const [url, setUrl] = useState('')
  const [owner, setOwner] = useState('')
  const [repo, setRepo] = useState('')
  const [number, setNumber] = useState('')
  const [phase, setPhase] = useState<ImportPhase>({ state: 'idle' })
  const [rateLimit, setRateLimit] = useState<RateLimitStatus | null>(null)
  const [rateState, setRateState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [rateRefreshKey, setRateRefreshKey] = useState(0)
  const [patchText, setPatchText] = useState('')
  const [patchName, setPatchName] = useState<string | null>(null)
  const [patchError, setPatchError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const { toast } = useToast()
  const startReview = useReviewsStore((s) => s.startReview)

  const fieldError = useMemo(() => {
    if (manualMode === 'url') {
      if (!url.trim()) return null
      const parsed = parseGitHubPrUrl(url)
      return parsed.ok ? null : parsed.error
    }
    if (!owner.trim() && !repo.trim() && !number.trim()) return null
    const parsed = validateManualInput(owner, repo, number)
    return parsed.ok ? null : parsed.error
  }, [manualMode, url, owner, repo, number])

  const busy = ['validating', 'fetching-meta', 'fetching-files', 'processing'].includes(phase.state)

  useEffect(() => {
    const controller = new AbortController()
    fetchRateLimit(controller.signal)
      .then((result) => {
        setRateLimit(result)
        setRateState(result ? 'ready' : 'error')
      })
      .catch(() => setRateState('error'))
    return () => controller.abort()
  }, [rateRefreshKey])

  const refreshRateLimit = () => {
    setRateState('loading')
    setRateRefreshKey((k) => k + 1)
  }

  const openReview = useCallback(
    (pr: PullRequest) => {
      const { reviewId, findings, stats } = startReview(pr)
      toast(`Imported ${pr.owner}/${pr.repo} #${pr.number}: ${findings === 1 ? '1 finding' : `${findings} findings`} in ${stats.durationMs} ms`, 'success')
      navigate(`/reviews/${encodeURIComponent(reviewId)}`)
    },
    [navigate, startReview, toast],
  )

  const importGitHub = async () => {
    const parsed = manualMode === 'url' ? parseGitHubPrUrl(url) : validateManualInput(owner, repo, number)
    if (!parsed.ok) {
      setPhase({ state: 'error', title: 'Check your input', detail: parsed.error, kind: 'invalid-input' })
      return
    }
    const { owner: o, repo: r, number: n } = parsed.value
    const controller = new AbortController()
    abortRef.current = controller
    try {
      setPhase({ state: 'validating' })
      await new Promise((resolve) => setTimeout(resolve, 150))
      setPhase({ state: 'fetching-meta', owner: o, repo: r, number: n })
      const { pullRequest, filesTruncated } = await fetchPullRequest(o, r, n, controller.signal)
      setPhase({ state: 'fetching-files', owner: o, repo: r, number: n })
      setPhase({ state: 'processing' })
      if (filesTruncated) toast('Large pull request: the file list was capped to keep the app responsive.', 'info')
      const withoutPatch = pullRequest.files.filter((f) => !f.patch).length
      if (withoutPatch > 0) toast(`${withoutPatch} file(s) have no patch data from GitHub; they are shown as unavailable.`, 'info')
      openReview(pullRequest)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setPhase({ state: 'idle' })
        return
      }
      if (err instanceof GitHubError) {
        const reset = err.rateLimitReset ? ` Limit resets ${new Date(err.rateLimitReset).toLocaleTimeString()}.` : ''
        const detail =
          err.kind === 'not-found' ? 'The pull request does not exist or the repository is private.'
            : err.kind === 'rate-limited' ? `Anonymous GitHub API requests are limited to ${GITHUB_UNAUTHENTICATED_LIMIT}/hour.${reset}`
              : err.kind === 'forbidden' ? `${err.message}${reset}`
                : err.message
        setPhase({ state: 'error', title: err.kind === 'rate-limited' ? 'API rate limit reached' : 'Could not import pull request', detail, kind: err.kind })
      } else {
        setPhase({ state: 'error', title: 'Could not import pull request', detail: 'An unexpected error occurred. Try again.' })
      }
    } finally {
      abortRef.current = null
    }
  }

  const cancelImport = () => {
    abortRef.current?.abort()
    setPhase({ state: 'idle' })
  }

  const loadDemo = (id: string) => {
    const pr = DEMO_PULL_REQUESTS.find((p) => p.id === id)
    if (pr) openReview(pr)
  }

  const readPatchFile = async (file: File) => {
    setPatchError(null)
    const okName = /\.(diff|patch|txt)$/i.test(file.name)
    if (!okName) {
      setPatchError('Use a .diff, .patch or .txt file.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setPatchError('File is larger than 2 MB. Paste a smaller diff instead.')
      return
    }
    const text = await file.text()
    setPatchText(text)
    setPatchName(file.name)
  }

  const patchPreview = useMemo(() => {
    if (!patchText.trim()) return null
    return parseUnifiedDiff(patchText)
  }, [patchText])

  const importPatch = () => {
    if (!patchPreview || patchPreview.empty) {
      setPatchError('No recognizable diff content. Paste a unified diff (lines starting with @@, + or -).')
      return
    }
    const files: ChangedFile[] = patchPreview.files.map((f) => ({
      filename: f.path,
      status: f.isNew ? 'added' : f.isDeleted ? 'removed' : f.isRenamed ? 'renamed' : 'modified',
      additions: f.additions,
      deletions: f.deletions,
      changes: f.additions + f.deletions,
      patch: f.hunks.map((h) => [h.header, ...h.lines.map((l) => (l.type === 'added' ? '+' : l.type === 'removed' ? '-' : ' ') + l.content)].join('\n')).join('\n'),
    }))
    const pr: PullRequest = {
      id: `patch/${patchName ?? 'pasted'}#0`,
      source: 'patch',
      owner: 'local',
      repo: patchName ?? 'patch-import',
      number: 0,
      title: `Imported patch: ${patchName ?? 'pasted diff'}`,
      body: 'Locally imported unified diff. Not associated with a GitHub pull request.',
      author: 'you',
      state: 'open',
      baseBranch: '(unknown)',
      headBranch: '(patch)',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      additions: files.reduce((s, f) => s + f.additions, 0),
      deletions: files.reduce((s, f) => s + f.deletions, 0),
      changedFiles: files.length,
      htmlUrl: '',
      files,
    }
    openReview(pr)
  }

  return (
    <div className="page-narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">Import a pull request</h1>
          <p className="page-subtitle">
            Load a public GitHub PR, explore a demo review, or paste a patch file. Analysis runs locally in your browser.
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Import source">
        {([
          ['github', 'GitHub pull request', Code2],
          ['demo', 'Demo library', Sparkles],
          ['patch', 'Patch file', FileUp],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            className={`tab${tab === key ? ' active' : ''}`}
            onClick={() => setTab(key)}
            role="tab"
            aria-selected={tab === key}
            id={`import-tab-${key}`}
            aria-controls={`import-panel-${key}`}
          >
            <Icon size={13} aria-hidden /> {label}
          </button>
        ))}
      </div>

      <div style={{ paddingTop: 'var(--space-5)' }}>
        {tab === 'github' && (
          <section id="import-panel-github" role="tabpanel" aria-labelledby="import-tab-github" className="card">
            <div className="card-header">
              <div className="card-title">Public GitHub pull request</div>
              <span className="badge badge-info">Public repos only</span>
            </div>
            <div className="field" style={{ marginBottom: 'var(--space-4)' }}>
              <div className="row-between">
                <span className="field-label">How do you want to identify it?</span>
                <div className="btn-group">
                  <button className={`btn btn-sm${manualMode === 'url' ? ' active' : ''}`} onClick={() => setManualMode('url')}>URL</button>
                  <button className={`btn btn-sm${manualMode === 'fields' ? ' active' : ''}`} onClick={() => setManualMode('fields')}>Owner / repo / number</button>
                </div>
              </div>

              {manualMode === 'url' ? (
                <>
                  <input
                    className="input mono"
                    placeholder="https://GitHub.com/owner/repository/pull/123"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    aria-label="GitHub pull request URL"
                    aria-invalid={fieldError ? 'true' : undefined}
                    aria-describedby="pr-url-hint"
                    onKeyDown={(e) => { if (e.key === 'Enter' && !busy) void importGitHub() }}
                    disabled={busy}
                    spellCheck={false}
                  />
                  <div id="pr-url-hint">
                    {fieldError
                      ? <span className="field-error"><AlertTriangle size={11} aria-hidden /> {fieldError}</span>
                      : <span className="field-hint">Accepts GitHub.com/owner/repo/pull/123, with or without https://.</span>}
                  </div>
                </>
              ) : (
                <div className="input-row">
                  <input className="input mono" placeholder="owner" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Repository owner" disabled={busy} />
                  <input className="input mono" placeholder="repository" value={repo} onChange={(e) => setRepo(e.target.value)} aria-label="Repository name" disabled={busy} />
                  <input className="input mono" style={{ maxWidth: 110 }} placeholder="PR #" value={number} onChange={(e) => setNumber(e.target.value)} aria-label="Pull request number" inputMode="numeric" disabled={busy} />
                </div>
              )}
              {manualMode === 'fields' && fieldError && (
                <span className="field-error"><AlertTriangle size={11} aria-hidden /> {fieldError}</span>
              )}
            </div>

            <div className="row">
              <button className="btn btn-primary" onClick={() => void importGitHub()} disabled={busy}>
                {busy ? <Loader2 size={14} className="spinner" aria-hidden /> : <Code2 size={14} aria-hidden />}
                {busy ? 'Importing…' : 'Import pull request'}
              </button>
              {busy && <button className="btn btn-ghost" onClick={cancelImport}>Cancel</button>}
            </div>

            {busy && (
              <div className="col" style={{ marginTop: 'var(--space-4)', gap: 6 }} aria-live="polite">
                {(['validating', 'fetching-meta', 'fetching-files', 'processing'] as const).map((step) => {
                  const order = ['validating', 'fetching-meta', 'fetching-files', 'processing']
                  const current = order.indexOf(phase.state)
                  const index = order.indexOf(step)
                  const done = index < current
                  const active = index === current
                  return (
                    <div key={step} className="row small" style={{ color: active ? 'var(--text)' : done ? 'var(--accent)' : 'var(--text-tertiary)' }}>
                      {done ? <CheckCircle2 size={13} aria-hidden /> : active ? <Loader2 size={13} className="spinner" aria-hidden /> : <span style={{ width: 13, height: 13, borderRadius: '50%', border: '1.5px solid var(--border-strong)', display: 'inline-block' }} aria-hidden />}
                      {PHASE_LABEL[step]}
                    </div>
                  )
                })}
              </div>
            )}

            {phase.state === 'error' && (
              <div className="card" role="alert" style={{ marginTop: 'var(--space-4)', borderColor: 'var(--danger-border)', background: 'var(--danger-soft)' }}>
                <div className="row" style={{ color: 'var(--danger)' }}>
                  <AlertTriangle size={15} aria-hidden />
                  <strong className="small">{phase.title}</strong>
                </div>
                <p className="small muted" style={{ marginTop: 4 }}>{phase.detail}</p>
              </div>
            )}

            <hr className="divider" />
            <div className="row-between" style={{ gap: 'var(--space-2)', flexWrap: 'wrap', alignItems: 'center' }}>
              <p className="xs faint" style={{ margin: 0, maxWidth: 560 }}>
                Uses the public GitHub REST API without a token.{' '}
                {rateState === 'loading' && 'Checking API quota…'}
                {rateState === 'ready' && rateLimit && (
                  <>
                    Anonymous quota:{' '}
                    <strong style={{ color: rateLimit.remaining <= 10 ? 'var(--warning)' : 'inherit' }}>
                      {rateLimit.remaining}/{rateLimit.limit}
                    </strong>{' '}
                    requests left · resets {new Date(rateLimit.resetAt).toLocaleTimeString()}.
                  </>
                )}
                {rateState === 'error' && `Anonymous requests are limited to ${GITHUB_UNAUTHENTICATED_LIMIT} per hour.`}{' '}
                Only public repositories can be read. Nothing you import is uploaded anywhere; analysis happens in this browser.
              </p>
              <button
                className="btn btn-ghost btn-icon btn-sm"
                onClick={refreshRateLimit}
                disabled={rateState === 'loading'}
                aria-label="Refresh API quota"
                title="Refresh API quota"
              >
                <RefreshCw size={12} className={rateState === 'loading' ? 'spinner' : undefined} aria-hidden />
              </button>
            </div>
          </section>
        )}

        {tab === 'demo' && (
          <section id="import-panel-demo" role="tabpanel" aria-labelledby="import-tab-demo">
            <div className="card" style={{ marginBottom: 'var(--space-4)' }}>
              <div className="row" style={{ gap: 'var(--space-2)' }}>
                <Sparkles size={15} style={{ color: 'var(--accent)' }} aria-hidden />
                <strong className="small">Fictional sample repositories</strong>
                <span className="badge badge-info">Demo data</span>
              </div>
              <p className="small muted" style={{ marginTop: 6 }}>
                These pull requests are curated examples with real patches, so you can experience the full
                review workflow without a GitHub connection. Analysis findings are produced by the same local
                engine used for real imports.
              </p>
            </div>
            <div className="demo-grid">
              {DEMO_PULL_REQUESTS.map((pr) => (
                <button key={pr.id} className="demo-card" onClick={() => loadDemo(pr.id)}>
                  <div className="row-between">
                    <span className="xs mono faint">{pr.owner}/{pr.repo} #{pr.number}</span>
                    <span className="badge">{pr.files.length === 1 ? '1 file' : `${pr.files.length} files`}</span>
                  </div>
                  <div className="demo-card-title">{pr.title}</div>
                  <p className="xs muted" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {pr.body}
                  </p>
                  <div className="row xs faint" style={{ gap: 'var(--space-3)' }}>
                    <span>{pr.author}</span>
                    <span className="mono" style={{ color: 'var(--accent)' }}>+{pr.additions}</span>
                    <span className="mono" style={{ color: 'var(--danger)' }}>-{pr.deletions}</span>
                    <span style={{ marginLeft: 'auto' }}>{relativeTime(pr.createdAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {tab === 'patch' && (
          <section id="import-panel-patch" role="tabpanel" aria-labelledby="import-tab-patch" className="card">
            <div className="card-header">
              <div className="card-title">Import a unified diff</div>
              {patchName && (
                <span className="row xs faint">
                  {patchName}
                  <button className="btn btn-ghost btn-icon btn-sm" onClick={() => { setPatchText(''); setPatchName(null); setPatchError(null) }} aria-label="Remove patch file">
                    <X size={12} aria-hidden />
                  </button>
                </span>
              )}
            </div>

            <div
              className={`dropzone${dragging ? ' dragging' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click() } }}
              onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                const file = e.dataTransfer.files?.[0]
                if (file) void readPatchFile(file)
              }}
              role="button"
              tabIndex={0}
            >
              <Upload size={18} aria-hidden />
              <span className="small"><strong>Choose a file</strong> or drag and drop a .diff / .patch here</span>
              <span className="xs faint">Max 2 MB. The file is read locally, never uploaded.</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".diff,.patch,.txt"
                hidden
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void readPatchFile(f); e.target.value = '' }}
              />
            </div>

            <div className="field" style={{ marginTop: 'var(--space-4)' }}>
              <label className="field-label" htmlFor="patch-text">…or paste the diff</label>
              <textarea
                id="patch-text"
                className="textarea"
                style={{ minHeight: 180 }}
                placeholder={'diff --git a/src/app.ts b/src/app.ts\n@@ -1,3 +1,4 @@\n const x = 1\n+console.log(x)'}
                value={patchText}
                onChange={(e) => { setPatchText(e.target.value); setPatchName(null); setPatchError(null) }}
                spellCheck={false}
              />
            </div>

            {patchError && <span className="field-error"><AlertTriangle size={11} aria-hidden /> {patchError}</span>}

            {patchPreview && !patchError && (
              <div className="card" style={{ marginTop: 'var(--space-3)', background: 'var(--surface-2)' }}>
                <div className="section-title" style={{ marginBottom: 'var(--space-2)' }}>Preview</div>
                {patchPreview.empty ? (
                  <p className="small muted">No files detected in this input.</p>
                ) : (
                  <>
                    <div className="row wrap" style={{ gap: 'var(--space-3)' }}>
                      <span className="badge">{patchPreview.files.length} file(s)</span>
                      <span className="badge badge-ok">+{patchPreview.files.reduce((s, f) => s + f.additions, 0)}</span>
                      <span className="badge badge-danger">-{patchPreview.files.reduce((s, f) => s + f.deletions, 0)}</span>
                      {patchPreview.warnings.length > 0 && <span className="badge badge-warn">{patchPreview.warnings.length} warning(s)</span>}
                    </div>
                    <ul className="small mono" style={{ margin: 'var(--space-2) 0 0', paddingLeft: 18, maxHeight: 140, overflowY: 'auto' }}>
                      {patchPreview.files.slice(0, 20).map((f) => (
                        <li key={f.path} className="truncate">{f.path} <span className="faint">(+{f.additions} -{f.deletions})</span></li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            <div className="row" style={{ marginTop: 'var(--space-4)' }}>
              <button className="btn btn-primary" onClick={importPatch} disabled={!patchPreview || patchPreview.empty}>
                <Layers size={14} aria-hidden /> Start review from patch
              </button>
            </div>
          </section>
        )}
      </div>

      <div className="card" style={{ marginTop: 'var(--space-5)' }}>
        <div className="section-title" style={{ marginBottom: 'var(--space-2)' }}>Recently imported</div>
        <RecentImports />
      </div>
    </div>
  )
}

function RecentImports() {
  const reviews = useReviewsStore((s) => s.reviews)
  const recent = Object.values(reviews).sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt)).slice(0, 3)
  if (recent.length === 0) return <p className="small faint">Nothing imported yet. Your imports appear here.</p>
  return (
    <div className="list">
      {recent.map((r) => (
        <Link key={r.id} className="list-item" style={{ color: 'inherit' }} to={`/reviews/${encodeURIComponent(r.id)}`}>
          <div className="list-item-main">
            <div className="list-item-title">{r.pullRequest.title}</div>
            <div className="list-item-meta">
              <span>{r.pullRequest.owner}/{r.pullRequest.repo} #{r.pullRequest.number}</span>
              <span className="sep">·</span>
              <span>{r.findings.length === 1 ? '1 finding' : `${r.findings.length} findings`}</span>
              <span className="sep">·</span>
              <span>{formatDate(r.addedAt)}</span>
            </div>
          </div>
          <span className="badge">{r.source}</span>
        </Link>
      ))}
    </div>
  )
}









