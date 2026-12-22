import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight, FileUp, GitPullRequest, History, Play, ShieldAlert, Sparkles, Timer,
} from 'lucide-react'
import { useReviewsStore } from '../state/reviews'
import { useSettingsStore } from '../state/settings'
import { calculateReviewRisk } from '../lib/review/risk'
import { formatMs, relativeTime } from '../lib/format'
import { ActivityAreaChart, ResolutionDonut, SeverityBarChart } from '../components/charts/Charts'
import { EmptyState } from '../components/ui/bits'
import { DEMO_PULL_REQUESTS } from '../data/demo-prs'
import { SEVERITY_ORDER } from '../lib/review/engine'

export function DashboardPage() {
  const reviews = useReviewsStore((s) => s.reviews)
  const activity = useReviewsStore((s) => s.activity)
  const startReview = useReviewsStore((s) => s.startReview)
  const navigate = useNavigate()
  const onboardingDone = useSettingsStore((s) => s.settings.onboardingDone)
  const setOnboardingDone = useSettingsStore((s) => s.setOnboardingDone)

  const list = useMemo(() => Object.values(reviews).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)), [reviews])
  const hasData = list.length > 0

  const stats = useMemo(() => {
    const findings = list.flatMap((r) => r.findings)
    const highPriority = findings.filter((f) => f.severity === 'blocker' || f.severity === 'high').length
    const resolved = findings.filter((f) => f.status === 'resolved').length
    const durations = list.map((r) => r.analysisMs).filter((d): d is number => d !== null)
    return {
      total: list.length,
      open: list.filter((r) => r.status === 'in-progress' || r.status === 'needs-attention').length,
      findings: findings.length,
      highPriority,
      resolved,
      avgAnalysis: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    }
  }, [list])

  // Anchor "today" once per mount so render stays pure; the 14-day window
  // is relative to when the dashboard was opened.
  const [today] = useState(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  })

  const activitySeries = useMemo(() => {
    const days = 14
    const out: { day: string; reviews: number; findings: number }[] = []
    for (let i = days - 1; i >= 0; i -= 1) {
      const date = new Date(today)
      date.setDate(date.getDate() - i)
      const next = new Date(date)
      next.setDate(next.getDate() + 1)
      const inRange = (iso: string) => {
        const t = Date.parse(iso)
        return t >= date.getTime() && t < next.getTime()
      }
      out.push({
        day: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        reviews: list.filter((r) => inRange(r.addedAt)).length,
        findings: list.filter((r) => inRange(r.addedAt)).reduce((s, r) => s + r.findings.length, 0),
      })
    }
    return out
  }, [list, today])

  const severitySeries = useMemo(
    () => SEVERITY_ORDER.map((severity) => ({ severity, count: list.flatMap((r) => r.findings).filter((f) => f.severity === severity).length })),
    [list],
  )

  const resolvedCount = list.flatMap((r) => r.findings).filter((f) => f.status === 'resolved').length
  const unresolvedCount = list.flatMap((r) => r.findings).length - resolvedCount

  const openDemo = (id: string) => {
    const pr = DEMO_PULL_REQUESTS.find((p) => p.id === id)
    if (!pr) return
    const { reviewId } = startReview(pr)
    navigate(`/reviews/${encodeURIComponent(reviewId)}`)
  }

  return (
    <div className="page-wide">
      <div className="page-header">
        <div>
          <h1 className="page-title">Overview</h1>
          <p className="page-subtitle">Your review workspace at a glance. Everything is stored locally in this browser.</p>
        </div>
        <div className="page-actions">
          <Link to="/reviews/new" className="btn btn-primary"><GitPullRequest size={14} aria-hidden /> Import pull request</Link>
        </div>
      </div>

      {!onboardingDone && (
        <section className="card" style={{ marginBottom: 'var(--space-4)' }} aria-labelledby="onboarding-title">
          <div className="card-header">
            <h2 className="card-title" id="onboarding-title">Welcome to DiffLens</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => setOnboardingDone(true)}>Dismiss</button>
          </div>
          <div className="onboarding-grid">
            {[
              ['1', 'Import a pull request', 'Paste a public GitHub PR URL, open a demo, or upload a patch.'],
              ['2', 'Inspect changed files', 'Browse the file tree and read side-by-side or unified diffs.'],
              ['3', 'Run local analysis', 'Findings are computed in your browser by a deterministic rule engine.'],
              ['4', 'Explore findings', 'Each finding has evidence, why it matters, and a suggestion.'],
              ['5', 'Track progress', 'Use the checklist, statuses, notes and bookmarks to stay organized.'],
              ['6', 'Export a summary', 'Copy or download a Markdown or JSON review report.'],
            ].map(([num, title, text]) => (
              <div key={num} className="onboarding-step">
                <span className="onboarding-step-num">{num}</span>
                <strong className="small">{title}</strong>
                <span className="xs muted">{text}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="hero-strip">
        <div className="grow">
          <h2>See the risk behind every change.</h2>
          <p>
            Import a public pull request or a patch, inspect the diff, and let the local review engine surface
            security, performance, reliability and maintainability concerns with evidence for each one.
          </p>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn btn-primary" onClick={() => openDemo(DEMO_PULL_REQUESTS[0].id)}>
            <Play size={14} aria-hidden /> Open demo workspace
          </button>
          <Link className="btn" to="/reviews/new"><FileUp size={14} aria-hidden /> Import patch</Link>
        </div>
      </div>

      <div className="stat-grid four" style={{ marginBottom: 'var(--space-4)' }}>
        <div className="stat">
          <span className="stat-label"><GitPullRequest size={12} aria-hidden /> Reviews</span>
          <span className="stat-value">{stats.total}</span>
          <span className="stat-hint">{stats.open} in progress</span>
        </div>
        <div className="stat">
          <span className="stat-label"><ShieldAlert size={12} aria-hidden /> Findings</span>
          <span className="stat-value">{stats.findings}</span>
          <span className="stat-hint">{stats.resolved} resolved</span>
        </div>
        <div className="stat">
          <span className="stat-label">High priority</span>
          <span className={`stat-value ${stats.highPriority > 0 ? 'danger' : ''}`}>{stats.highPriority}</span>
          <span className="stat-hint">blocker + high severity</span>
        </div>
        <div className="stat">
          <span className="stat-label"><Timer size={12} aria-hidden /> Avg analysis</span>
          <span className="stat-value" style={{ fontSize: 'var(--text-xl)' }}>{formatMs(stats.avgAnalysis)}</span>
          <span className="stat-hint">local engine execution</span>
        </div>
      </div>

      {!hasData ? (
        <div className="card">
          <EmptyState
            icon={<Sparkles size={20} aria-hidden />}
            title="Nothing reviewed yet"
            text="The dashboard fills with real numbers as soon as you import your first pull request. Start with a demo to see the full workspace."
            action={
              <div className="row" style={{ gap: 6 }}>
                <button className="btn btn-primary" onClick={() => openDemo(DEMO_PULL_REQUESTS[0].id)}><Play size={14} aria-hidden /> Open demo</button>
                <Link className="btn" to="/reviews/new">Import a real PR</Link>
              </div>
            }
          />
        </div>
      ) : (
        <>
          <div className="overview-grid" style={{ marginBottom: 'var(--space-4)' }}>
            <section className="card" aria-labelledby="recent-heading">
              <div className="card-header">
                <h2 className="card-title" id="recent-heading">Recent pull requests</h2>
                <Link className="btn btn-ghost btn-sm" to="/reviews">All reviews <ArrowRight size={12} aria-hidden /></Link>
              </div>
              <div className="list">
                {list.slice(0, 5).map((review) => {
                  const risk = calculateReviewRisk(review.findings)
                  return (
                    <Link key={review.id} className="list-item" style={{ color: 'inherit' }} to={`/reviews/${encodeURIComponent(review.id)}`}>
                      <div className="list-item-main">
                        <div className="list-item-title">{review.pullRequest.title}</div>
                        <div className="list-item-meta">
                          <span className="mono">{review.pullRequest.owner}/{review.pullRequest.repo} #{review.pullRequest.number}</span>
                          <span className="sep">·</span>
                          <span>{review.pullRequest.author}</span>
                          <span className="sep">·</span>
                          <span>{review.pullRequest.changedFiles === 1 ? '1 file' : `${review.pullRequest.changedFiles} files`}</span>
                          <span className="sep">·</span>
                          <span>{relativeTime(review.updatedAt)}</span>
                        </div>
                      </div>
                      <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                        <span className="badge">{review.findings.length === 1 ? '1 finding' : `${review.findings.length} findings`}</span>
                        <span className={`badge badge-${risk.level.tone === 'ok' ? 'ok' : risk.level.tone === 'danger' ? 'danger' : risk.level.tone === 'warning' ? 'warn' : 'info'}`}>{risk.level.label}</span>
                      </div>
                    </Link>
                  )
                })}
              </div>
            </section>

            <section className="card" aria-labelledby="activity-heading">
              <div className="card-header"><h2 className="card-title" id="activity-heading">Review activity</h2><span className="badge">last 14 days</span></div>
              <ActivityAreaChart data={activitySeries} />
              <hr className="divider" />
              <ResolutionDonut resolved={resolvedCount} open={unresolvedCount} />
            </section>
          </div>

          <div className="overview-grid">
            <section className="card" aria-labelledby="sev-heading">
              <div className="card-header"><h2 className="card-title" id="sev-heading">Finding distribution</h2></div>
              <SeverityBarChart data={severitySeries} />
            </section>

            <section className="card" aria-labelledby="activity-feed">
              <div className="card-header">
                <h2 className="card-title" id="activity-feed">Recent activity</h2>
                <Link className="btn btn-ghost btn-sm" to="/history"><History size={12} aria-hidden /> History</Link>
              </div>
              {activity.length === 0 ? (
                <p className="small faint">No activity recorded yet.</p>
              ) : (
                <div className="timeline">
                  {activity.slice(0, 6).map((event) => (
                    <div key={event.id} className="timeline-item">
                      <span className="timeline-dot" />
                      <div className="timeline-body">
                        <div className="timeline-title">{event.message}</div>
                        <div className="timeline-time">{relativeTime(event.at)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
