import { AlertCircle, Bookmark, CheckCircle2, ChevronDown, ChevronUp, Copy, EyeOff, Info, RotateCcw, Save, XCircle } from 'lucide-react'
import { useState } from 'react'
import type { FindingStatus, ReviewFinding } from '../../lib/types'
import { SeverityBadge } from '../ui/bits'
import { useToast } from '../ui/Toast'

export function FindingCard({
  finding,
  selected,
  onSelect,
  bookmark,
  onBookmark,
}: {
  finding: ReviewFinding
  selected: boolean
  onSelect: () => void
  bookmark: boolean
  onBookmark: () => void
}) {
  return (
    <div
      className={`finding-card${selected ? ' selected' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect() } }}
      aria-label={`${finding.title}, ${finding.severity}, in ${finding.filePath} line ${finding.line}`}
      aria-current={selected ? 'true' : undefined}
    >
      <div className="finding-card-head">
        <SeverityBadge severity={finding.severity} />
        <span className="finding-card-title">{finding.title}</span>
        <button
          className="btn btn-ghost btn-icon btn-sm"
          style={{ marginLeft: 'auto', flexShrink: 0 }}
          onClick={(e) => { e.stopPropagation(); onBookmark() }}
          aria-label={bookmark ? 'Remove bookmark' : 'Bookmark finding'}
          aria-pressed={bookmark}
        >
          <Bookmark size={12} fill={bookmark ? 'currentColor' : 'none'} aria-hidden />
        </button>
      </div>
      <div className="finding-card-meta">
        <span className="mono truncate">{finding.filePath}:{finding.line}</span>
        <span className="badge" style={{ fontSize: 10 }}>{finding.category}</span>
        <span className="badge" style={{ fontSize: 10 }}>{finding.status}</span>
      </div>
    </div>
  )
}

const STATUS_ACTIONS: { status: FindingStatus; label: string; icon: typeof CheckCircle2 }[] = [
  { status: 'addressed', label: 'Addressed', icon: CheckCircle2 },
  { status: 'resolved', label: 'Resolved', icon: CheckCircle2 },
  { status: 'false-positive', label: 'False positive', icon: EyeOff },
  { status: 'saved', label: 'Save for later', icon: Save },
  { status: 'open', label: 'Reopen', icon: RotateCcw },
]

export function FindingDetail({
  finding,
  onStatus,
  onNote,
  onClose,
  onJump,
}: {
  finding: ReviewFinding
  onStatus: (status: FindingStatus) => void
  onNote: (note: string) => void
  onClose: () => void
  onJump: () => void
}) {
  const [note, setNote] = useState(finding.note ?? '')
  const [showNote, setShowNote] = useState(false)
  const { toast } = useToast()

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(`${what} copied`, 'success')
    } catch {
      toast('Clipboard unavailable', 'error')
    }
  }

  return (
    <div className="finding-detail">
      <div className="row-between">
        <div className="row" style={{ gap: 6, minWidth: 0 }}>
          <SeverityBadge severity={finding.severity} />
          <span className="badge">{finding.confidence} confidence</span>
        </div>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close finding detail">
          <XCircle size={14} aria-hidden />
        </button>
      </div>

      <div>
        <h3 style={{ fontSize: 'var(--text-md)' }}>{finding.title}</h3>
        <div className="row xs faint" style={{ gap: 'var(--space-2)', marginTop: 2, flexWrap: 'wrap' }}>
          <button className="mono" onClick={onJump} style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', padding: 0 }}>
            {finding.filePath}:{finding.line}{finding.endLine && finding.endLine !== finding.line ? `-${finding.endLine}` : ''}
          </button>
          <span>·</span>
          <span>{finding.category}</span>
          <span>·</span>
          <span>{finding.ruleId}</span>
        </div>
      </div>

      <div>
        <div className="finding-section-label">What was detected</div>
        <p className="small">{finding.description}</p>
      </div>

      <div>
        <div className="finding-section-label">Why it matters</div>
        <p className="small muted">{finding.why}</p>
      </div>

      <div>
        <div className="finding-section-label">Evidence</div>
        <pre className="finding-evidence">{finding.evidence}</pre>
      </div>

      <div>
        <div className="finding-section-label">Suggested improvement</div>
        <pre className="finding-suggestion">{finding.suggestion}</pre>
        {finding.tradeoffs && <p className="xs faint" style={{ marginTop: 4 }}>Trade-off: {finding.tradeoffs}</p>}
        <button className="btn btn-sm" style={{ marginTop: 6 }} onClick={() => void copy(finding.suggestion, 'Suggestion')}>
          <Copy size={12} aria-hidden /> Copy suggestion
        </button>
      </div>

      <div>
        <div className="finding-section-label">What to verify as a human reviewer</div>
        <ul className="xs muted" style={{ margin: 0, paddingLeft: 16 }}>
          <li>Open {finding.filePath} at line {finding.line} and read the surrounding function.</li>
          <li>Check whether the flagged value can come from untrusted input or user data.</li>
          <li>Decide whether the suggested improvement applies, and if not, note why.</li>
        </ul>
      </div>

      <div>
        <div className="finding-section-label">Rule transparency</div>
        <p className="xs faint">
          Generated by rule <strong>{finding.ruleId}</strong> ({finding.ruleName}). This is a local heuristic, not a
          confirmed vulnerability. A human reviewer should verify it in context.
        </p>
        {finding.docsUrl && (
          <a className="xs" href={finding.docsUrl} target="_blank" rel="noopener noreferrer">Reference documentation</a>
        )}
      </div>

      <div className="row wrap" style={{ gap: 6 }}>
        {STATUS_ACTIONS.filter((a) => a.status !== finding.status && !(a.status === 'open' && finding.status === 'open')).map((action) => (
          <button key={action.status} className="btn btn-sm" onClick={() => onStatus(action.status)}>
            <action.icon size={12} aria-hidden /> {action.label}
          </button>
        ))}
      </div>

      <div>
        <button className="btn btn-ghost btn-sm" onClick={() => setShowNote((v) => !v)} aria-expanded={showNote}>
          {showNote ? <ChevronUp size={12} aria-hidden /> : <ChevronDown size={12} aria-hidden />}
          {finding.note ? 'Edit note' : 'Add a note'}
        </button>
        {showNote && (
          <div className="col" style={{ marginTop: 6 }}>
            <textarea
              className="textarea"
              style={{ minHeight: 64, fontFamily: 'var(--font-sans)', fontSize: 'var(--text-sm)' }}
              placeholder="Your note about this finding..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-label="Note about this finding"
            />
            <button
              className="btn btn-sm"
              disabled={!note.trim() || note.trim() === finding.note}
              onClick={() => { onNote(note.trim()); toast('Note saved', 'success') }}
            >
              Save note
            </button>
          </div>
        )}
        {finding.note && !showNote && <p className="xs muted" style={{ marginTop: 4 }}>Note: {finding.note}</p>}
      </div>
    </div>
  )
}

export function FindingStatusNote() {
  return (
    <div className="row xs faint" style={{ gap: 6, alignItems: 'flex-start' }}>
      <Info size={12} aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
      <span>Findings come from a deterministic local rule engine. Absence of findings does not mean the code is secure.</span>
    </div>
  )
}

export function AnalysisErrorNote({ message }: { message: string }) {
  return (
    <div className="row xs" style={{ gap: 6, color: 'var(--danger)' }}>
      <AlertCircle size={12} aria-hidden /> {message}
    </div>
  )
}
