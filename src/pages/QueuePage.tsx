import { Link } from 'react-router-dom'
import { ArrowUpRight, Check, ListTodo, Trash2, X } from 'lucide-react'
import { useReviewsStore } from '../state/reviews'
import { EmptyState } from '../components/ui/bits'
import { relativeTime } from '../lib/format'
import type { QueueItem } from '../lib/types'

const PRIORITY_ORDER: Record<QueueItem['priority'], number> = { high: 0, normal: 1, low: 2 }

export function QueuePage() {
  const queue = useReviewsStore((s) => s.queue)
  const reviews = useReviewsStore((s) => s.reviews)
  const updateQueue = useReviewsStore((s) => s.updateQueue)
  const removeFromQueue = useReviewsStore((s) => s.removeFromQueue)

  const active = [...queue]
    .filter((q) => q.status !== 'done')
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || Date.parse(b.addedAt) - Date.parse(a.addedAt))
  const done = queue.filter((q) => q.status === 'done')

  return (
    <div className="page-narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">Review queue</h1>
          <p className="page-subtitle">Prioritize what to review next. Add pull requests from any review's workspace or the import page.</p>
        </div>
        <Link to="/reviews/new" className="btn btn-primary">Import pull request</Link>
      </div>

      {queue.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<ListTodo size={20} aria-hidden />}
            title="The queue is empty"
            text="Import a pull request and enqueue it to plan your review session."
            action={<Link className="btn" to="/reviews/new">Import a PR</Link>}
          />
        </div>
      ) : (
        <>
          <section className="card" aria-labelledby="queue-active">
            <div className="card-header">
              <h2 className="card-title" id="queue-active">Up next</h2>
              <span className="badge">{active.length} item(s)</span>
            </div>
            <div className="list">
              {active.map((item) => {
                const hasReview = Boolean(reviews[item.prId])
                return (
                  <div key={item.id} className="list-item">
                    <div className="list-item-main">
                      <div className="list-item-title">
                        {hasReview ? (
                          <Link to={`/reviews/${encodeURIComponent(item.prId)}`} style={{ color: 'inherit' }}>{item.title}</Link>
                        ) : item.title}
                      </div>
                      <div className="list-item-meta">
                        <span className="mono">{item.repo} #{item.number}</span>
                        <span className="sep">·</span>
                        <span>added {relativeTime(item.addedAt)}</span>
                        <span className="sep">·</span>
                        <span className={`badge ${item.status === 'in-progress' ? 'badge-warn' : ''}`}>{item.status}</span>
                      </div>
                    </div>
                    <select
                      className="select"
                      style={{ width: 110, padding: '4px 8px', fontSize: 'var(--text-xs)' }}
                      value={item.priority}
                      onChange={(e) => updateQueue(item.id, { priority: e.target.value as QueueItem['priority'] })}
                      aria-label={`Priority for ${item.title}`}
                    >
                      <option value="high">High</option>
                      <option value="normal">Normal</option>
                      <option value="low">Low</option>
                    </select>
                    <button className="btn btn-sm" onClick={() => updateQueue(item.id, { status: item.status === 'in-progress' ? 'queued' : 'in-progress' })}>
                      {item.status === 'in-progress' ? <X size={12} aria-hidden /> : <ArrowUpRight size={12} aria-hidden />}
                      {item.status === 'in-progress' ? 'Pause' : 'Start'}
                    </button>
                    <button className="btn btn-sm" onClick={() => updateQueue(item.id, { status: 'done' })} aria-label="Mark done">
                      <Check size={12} aria-hidden />
                    </button>
                    <button className="btn btn-sm btn-danger" onClick={() => removeFromQueue(item.id)} aria-label="Remove from queue">
                      <Trash2 size={12} aria-hidden />
                    </button>
                  </div>
                )
              })}
              {active.length === 0 && <p className="small faint" style={{ padding: 'var(--space-3)' }}>Nothing active. Add a PR to get started.</p>}
            </div>
          </section>

          {done.length > 0 && (
            <section className="card" style={{ marginTop: 'var(--space-4)' }} aria-labelledby="queue-done">
              <div className="card-header"><h2 className="card-title" id="queue-done">Completed</h2><span className="badge">{done.length}</span></div>
              <div className="list">
                {done.map((item) => (
                  <div key={item.id} className="list-item" style={{ opacity: 0.7 }}>
                    <div className="list-item-main">
                      <div className="list-item-title" style={{ textDecoration: 'line-through' }}>{item.title}</div>
                      <div className="list-item-meta"><span className="mono">{item.repo} #{item.number}</span></div>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={() => updateQueue(item.id, { status: 'queued' })}>Reopen</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => removeFromQueue(item.id)} aria-label="Remove"><Trash2 size={12} aria-hidden /></button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
