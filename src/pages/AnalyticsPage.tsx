import { useMemo } from 'react'
import { BarChart3 } from 'lucide-react'
import { useReviewsStore } from '../state/reviews'
import { CATEGORY_ORDER, SEVERITY_ORDER } from '../lib/review/engine'
import { formatMs } from '../lib/format'
import { CategoryBarChart, FileDensityChart, ResolutionDonut, SeverityBarChart } from '../components/charts/Charts'
import { EmptyState } from '../components/ui/bits'

export function AnalyticsPage() {
  const reviews = useReviewsStore((s) => s.reviews)
  const list = useMemo(() => Object.values(reviews), [reviews])
  const findings = useMemo(() => list.flatMap((r) => r.findings), [list])

  const severityData = SEVERITY_ORDER.map((severity) => ({ severity, count: findings.filter((f) => f.severity === severity).length }))
  const categoryData = CATEGORY_ORDER.map((category) => ({ category, count: findings.filter((f) => f.category === category).length }))
  const fileData = useMemo(() => {
    const map = new Map<string, number>()
    for (const f of findings) map.set(f.filePath, (map.get(f.filePath) ?? 0) + 1)
    return [...map.entries()].map(([file, count]) => ({ file: file.split('/').pop() ?? file, findings: count })).sort((a, b) => b.findings - a.findings)
  }, [findings])
  const resolved = findings.filter((f) => f.status === 'resolved').length
  const durations = list.map((r) => r.analysisMs).filter((d): d is number => d !== null)
  const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null

  const changeData = useMemo(() => {
    const additions = list.reduce((s, r) => s + r.pullRequest.additions, 0)
    const deletions = list.reduce((s, r) => s + r.pullRequest.deletions, 0)
    return { additions, deletions }
  }, [list])

  if (list.length === 0) {
    return (
      <div className="page-wide">
        <div className="page-header"><div><h1 className="page-title">Analytics</h1><p className="page-subtitle">Engineering insights from your local review history.</p></div></div>
        <div className="card">
          <EmptyState icon={<BarChart3 size={20} aria-hidden />} title="No data to chart yet" text="Analytics are computed from real review records stored in this browser. Import a pull request to see them." />
        </div>
      </div>
    )
  }

  return (
    <div className="page-wide">
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics</h1>
          <p className="page-subtitle">Computed from {list.length} locally stored review(s). Local analysis time is measured with the browser Performance API.</p>
        </div>
      </div>

      <div className="stat-grid four" style={{ marginBottom: 'var(--space-4)' }}>
        <div className="stat"><span className="stat-label">Findings total</span><span className="stat-value">{findings.length}</span><span className="stat-hint">{resolved} resolved</span></div>
        <div className="stat"><span className="stat-label">Average analysis time</span><span className="stat-value" style={{ fontSize: 'var(--text-xl)' }}>{formatMs(avg)}</span><span className="stat-hint">local engine only</span></div>
        <div className="stat"><span className="stat-label">Lines added</span><span className="stat-value accent" style={{ fontSize: 'var(--text-xl)' }}>+{changeData.additions}</span></div>
        <div className="stat"><span className="stat-label">Lines removed</span><span className="stat-value danger" style={{ fontSize: 'var(--text-xl)' }}>-{changeData.deletions}</span></div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 'var(--space-4)' }}>
        <section className="card"><SeverityBarChart data={severityData} /></section>
        <section className="card"><CategoryBarChart data={categoryData} /></section>
        <section className="card"><FileDensityChart data={fileData} /></section>
        <section className="card">
          <ResolutionDonut resolved={resolved} open={findings.length - resolved} />
          <hr className="divider" />
          <div className="section-title" style={{ marginBottom: 8 }}>About these numbers</div>
          <p className="xs faint">
            These charts only reflect what you imported and how you triaged it. Local analysis time measures this
            browser's rule engine, not the runtime performance of the reviewed code.
          </p>
        </section>
      </div>
    </div>
  )
}
