import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import type { FindingCategory, FindingSeverity } from '../../lib/types'

const SEVERITY_COLORS: Record<FindingSeverity, string> = {
  blocker: 'var(--sev-blocker)',
  high: 'var(--sev-high)',
  medium: 'var(--sev-medium)',
  low: 'var(--sev-low)',
  info: 'var(--sev-info)',
}

const CATEGORY_COLORS: Record<FindingCategory, string> = {
  security: '#f87171',
  performance: '#fbbf24',
  reliability: '#60a5fa',
  'bug-risk': '#fb923c',
  maintainability: '#a78bfa',
  style: '#94a3b8',
}

const tooltipStyle = {
  background: 'var(--bg-elevated)',
  border: '1px solid var(--border-strong)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--text)',
}

function ChartFrame({ title, summary, children, height = 180, showTitle = true }: {
  title: string
  summary: string
  children: React.ReactNode
  height?: number
  /** Hide the visible caption when a surrounding card already carries the title. */
  showTitle?: boolean
}) {
  return (
    <div style={{ minWidth: 0 }}>
      {showTitle && (
        <div className="row-between" style={{ marginBottom: 4 }}>
          <span className="small" style={{ fontWeight: 550 }}>{title}</span>
        </div>
      )}
      <div role="img" aria-label={summary} style={{ height }}>
        {children}
      </div>
      <p className="xs faint">{summary}</p>
    </div>
  )
}

export function SeverityBarChart({ data }: { data: { severity: FindingSeverity; count: number }[] }) {
  const total = data.reduce((s, d) => s + d.count, 0)
  const summary = total === 0
    ? 'No findings yet.'
    : `Findings by severity: ${data.map((d) => `${d.severity} ${d.count}`).join(', ')}.`
  return (
    <ChartFrame title="Findings by severity" summary={summary}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="severity" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={tooltipStyle} />
          <Bar dataKey="count" name="Findings" radius={[4, 4, 0, 0]} maxBarSize={44}>
            {data.map((d) => (
              <Cell key={d.severity} fill={SEVERITY_COLORS[d.severity]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

export function CategoryBarChart({ data }: { data: { category: FindingCategory; count: number }[] }) {
  const total = data.reduce((s, d) => s + d.count, 0)
  const summary = total === 0
    ? 'No findings yet.'
    : `Findings by category: ${data.map((d) => `${d.category} ${d.count}`).join(', ')}.`
  return (
    <ChartFrame title="Findings by category" summary={summary} height={Math.max(160, data.length * 30)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="category" width={104} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={tooltipStyle} />
          <Bar dataKey="count" name="Findings" radius={[0, 4, 4, 0]} maxBarSize={16}>
            {data.map((d) => (
              <Cell key={d.category} fill={CATEGORY_COLORS[d.category]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

export function ActivityAreaChart({ data }: { data: { day: string; reviews: number; findings: number }[] }) {
  const summary = `Activity over the last ${data.length} days: ${data.reduce((s, d) => s + d.reviews, 0)} reviews, ${data.reduce((s, d) => s + d.findings, 0)} findings recorded.`
  return (
    <ChartFrame title="Review activity" summary={summary} showTitle={false}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="gradReviews" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="gradFindings" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--warning)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="var(--warning)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Area type="monotone" dataKey="reviews" name="Reviews" stroke="var(--accent)" fill="url(#gradReviews)" strokeWidth={2} />
          <Area type="monotone" dataKey="findings" name="Findings" stroke="var(--warning)" fill="url(#gradFindings)" strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

export function ResolutionDonut({ resolved, open }: { resolved: number; open: number }) {
  const total = resolved + open
  const summary = total === 0
    ? 'No findings yet.'
    : `${resolved} of ${total} findings resolved (${Math.round((resolved / total) * 100)}%).`
  const data = [
    { name: 'Resolved', value: resolved, color: 'var(--accent)' },
    { name: 'Unresolved', value: open, color: 'var(--surface-3)' },
  ]
  return (
    <ChartFrame title="Resolved vs unresolved" summary={summary}>
      {total === 0 ? (
        <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
          <span className="small faint">No findings to resolve yet</span>
        </div>
      ) : (
        <div style={{ position: 'relative', height: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Tooltip contentStyle={tooltipStyle} />
              <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={2} stroke="none">
                {data.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div aria-hidden style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 'var(--text-lg)', fontWeight: 600 }}>{Math.round((resolved / total) * 100)}%</div>
              <div className="xs faint">resolved</div>
            </div>
          </div>
        </div>
      )}
    </ChartFrame>
  )
}

export function FileDensityChart({ data }: { data: { file: string; findings: number }[] }) {
  const top = data.slice(0, 8)
  const summary = top.length === 0
    ? 'No findings yet.'
    : `Files with most findings: ${top.map((d) => `${d.file} ${d.findings}`).join(', ')}.`
  return (
    <ChartFrame title="Finding density by file" summary={summary} height={Math.max(160, top.length * 28)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={top} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="file" width={150} tick={{ fontSize: 10.5, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={tooltipStyle} />
          <Bar dataKey="findings" name="Findings" fill="var(--accent)" radius={[0, 4, 4, 0]} maxBarSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}
