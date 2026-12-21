import { Link, useNavigate } from 'react-router-dom'
import { History } from 'lucide-react'
import { useReviewsStore } from '../state/reviews'
import { EmptyState } from '../components/ui/bits'
import { formatDateTime, relativeTime } from '../lib/format'

export function HistoryPage() {
  const reviews = useReviewsStore((s) => s.reviews)
  const navigate = useNavigate()
  const list = Object.values(reviews).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))

  return (
    <div className="page-narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">Review history</h1>
          <p className="page-subtitle">Everything you have reviewed in this browser, newest first. Data never leaves this device.</p>
        </div>
      </div>
      {list.length === 0 ? (
        <div className="card">
          <EmptyState icon={<History size={20} aria-hidden />} title="No history yet" text="Reviews you import are listed here, with their findings, notes and checklist progress." action={<Link className="btn" to="/reviews/new">Import a pull request</Link>} />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Review history</caption>
            <thead>
              <tr><th>Pull request</th><th>Source</th><th>Findings</th><th>Status</th><th>Last updated</th></tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/reviews/${encodeURIComponent(r.id)}`)}>
                  <td>
                    <div style={{ fontWeight: 500 }} className="truncate">{r.pullRequest.title}</div>
                    <div className="xs faint mono">{r.pullRequest.owner}/{r.pullRequest.repo} #{r.pullRequest.number}</div>
                  </td>
                  <td><span className="badge">{r.source}</span></td>
                  <td className="num">{r.findings.length}</td>
                  <td><span className="badge">{r.status.replace(/-/g, ' ')}</span></td>
                  <td className="xs faint nowrap" title={formatDateTime(r.updatedAt)}>{relativeTime(r.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
