import { Link } from 'react-router-dom'
import { Bookmark } from 'lucide-react'
import { useReviewsStore } from '../state/reviews'
import { EmptyState, SeverityBadge } from '../components/ui/bits'

export function SavedPage() {
  const reviews = useReviewsStore((s) => s.reviews)
  const toggleBookmark = useReviewsStore((s) => s.toggleBookmark)
  const saved = Object.values(reviews).flatMap((r) =>
    r.findings.filter((f) => r.bookmarks.includes(f.id) || f.status === 'saved').map((f) => ({ reviewId: r.id, title: r.pullRequest.title, finding: f })),
  )

  return (
    <div className="page-wide">
      <div className="page-header">
        <div>
          <h1 className="page-title">Saved findings</h1>
          <p className="page-subtitle">Findings you bookmarked or marked "save for later", across all reviews.</p>
        </div>
      </div>
      {saved.length === 0 ? (
        <div className="card">
          <EmptyState icon={<Bookmark size={20} aria-hidden />} title="Nothing saved yet" text="Bookmark findings in the review workspace and they will be collected here." action={<Link className="btn" to="/reviews">Browse reviews</Link>} />
        </div>
      ) : (
        <div className="col" style={{ gap: 'var(--space-2)' }}>
          {saved.map(({ reviewId, title, finding }) => (
            <div key={finding.id} className="card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
              <div className="row" style={{ gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                <SeverityBadge severity={finding.severity} />
                <strong className="small">{finding.title}</strong>
                <span className="badge">{finding.category}</span>
                <span className="xs faint mono">{finding.filePath}:{finding.line}</span>
                <div className="row" style={{ marginLeft: 'auto', gap: 6 }}>
                  <Link className="btn btn-sm" to={`/reviews/${encodeURIComponent(reviewId)}?finding=${encodeURIComponent(finding.id)}`}>Open in review</Link>
                  <button className="btn btn-ghost btn-sm" onClick={() => toggleBookmark(reviewId, finding.id)}>Unsave</button>
                </div>
              </div>
              <p className="xs faint" style={{ marginTop: 4 }}>{title} · {finding.description}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
