import type { ReactNode } from 'react'
import type { FindingSeverity } from '../../lib/types'

const LABELS: Record<FindingSeverity, string> = {
  blocker: 'Blocker',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
}

/** Severity is always conveyed with a shape + text, never color alone. */
export function SeverityBadge({ severity }: { severity: FindingSeverity }) {
  return (
    <span className={`sev sev-${severity}`}>
      <span className={`sev-shape sev-${severity}`} aria-hidden />
      {LABELS[severity]}
    </span>
  )
}

export function SeverityDot({ severity }: { severity: FindingSeverity }) {
  return <span className={`sev-shape sev-${severity}`} aria-hidden />
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode
  title: string
  text: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <div className="empty-title">{title}</div>
      <p className="empty-text">{text}</p>
      {action}
    </div>
  )
}
