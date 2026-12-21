import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowUp, GitPullRequest, Plus } from 'lucide-react'
import { useReviewsStore } from '../state/reviews'
import { calculateReviewRisk } from '../lib/review/risk'
import { SeverityBadge, EmptyState } from '../components/ui/bits'
import { relativeTime } from '../lib/format'
import type { ReviewRecord } from '../lib/types'

type SortKey = 'updated' | 'findings' | 'risk' | 'name'

function riskOf(review: ReviewRecord) {
  return calculateReviewRisk(review.findings)
}

export function ReviewsPage() {
  const reviews = useReviewsStore((s) => s.reviews)
  const [sort, setSort] = useState<SortKey>('updated')
  const [direction, setDirection] = useState<1 | -1>(-1)
  const navigate = useNavigate()

  const list = useMemo(() => {
    const items = Object.values(reviews)
    const sorted = [...items].sort((a, b) => {
      switch (sort) {
        case 'findings':
          return (a.findings.length - b.findings.length) * direction
        case 'risk':
          return (riskOf(a).score - riskOf(b).score) * direction
        case 'name':
          return a.pullRequest.title.localeCompare(b.pullRequest.title) * direction
        default:
          return (Date.parse(a.updatedAt) - Date.parse(b.updatedAt)) * direction
      }
    })
    return sorted
  }, [reviews, sort, direction])

  const header = (key: SortKey, label: string, className?: string) => (
    <th key={key} className={className} aria-sort={sort === key ? (direction === 1 ? 'ascending' : 'descending') : 'none'}>
      <button
        onClick={() => {
          if (sort === key) setDirection((d) => (d === 1 ? -1 : 1))
          else {
            setSort(key)
            setDirection(-1)
          }
        }}
      >
        {label}
        {sort === key && (direction === 1 ? <ArrowUp size={11} aria-hidden /> : <ArrowDown size={11} aria-hidden />)}
      </button>
    </th>
  )

  return (
    <div className="page-wide">
      <div className="page-header">
        <div>
          <h1 className="page-title">Reviews</h1>
          <p className="page-subtitle">Every pull request you have imported or analyzed, stored locally in this browser.</p>
        </div>
        <div className="page-actions">
          <Link to="/reviews/new" className="btn btn-primary">
            <Plus size={14} aria-hidden /> Import pull request
          </Link>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<GitPullRequest size={20} aria-hidden />}
            title="No reviews yet"
            text="Import a public GitHub pull request, load a demo review, or paste a patch file to get started."
            action={<Link className="btn btn-primary" to="/reviews/new"><Plus size={14} aria-hidden /> Start your first review</Link>}
          />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Reviews sorted by {sort}</caption>
            <thead>
              <tr>
                {header('name', 'Pull request')}
                {header('findings', 'Findings', 'hide-sm')}
                {header('risk', 'Risk', 'hide-md')}
                <th className="hide-sm">Status</th>
                {header('updated', 'Updated', 'hide-sm')}
              </tr>
            </thead>
            <tbody>
              {list.map((review) => {
                const risk = riskOf(review)
                const pr = review.pullRequest
                return (
                  <tr key={review.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/reviews/${encodeURIComponent(review.id)}`)}>
                    <td>
                      <div className="row" style={{ gap: 'var(--space-3)', minWidth: 0 }}>
                        <span className={`badge ${pr.source === 'demo' ? 'badge-info' : ''}`} style={{ flexShrink: 0 }}>{pr.source}</span>
                        <div style={{ minWidth: 0 }}>
                          <div className="truncate" style={{ fontWeight: 500 }}>{pr.title}</div>
                          <div className="xs faint mono">{pr.owner}/{pr.repo} #{pr.number} · {pr.author}</div>
                        </div>
                      </div>
                    </td>
                    <td className="hide-sm">
                      <span className="mono">{review.findings.length}</span>
                      {review.findings.length > 0 && (
                        <span style={{ marginLeft: 6 }}><SeverityBadge severity={review.findings[0].severity} /></span>
                      )}
                    </td>
                    <td className="hide-md">
                      <span className={`badge badge-${risk.level.tone === 'ok' ? 'ok' : risk.level.tone === 'danger' ? 'danger' : risk.level.tone === 'warning' ? 'warn' : 'info'}`}>
                        {risk.level.label} · {risk.score}
                      </span>
                    </td>
                    <td className="hide-sm"><span className="badge">{review.status.replace(/-/g, ' ')}</span></td>
                    <td className="hide-sm xs faint nowrap">{relativeTime(review.updatedAt)}</td>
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
