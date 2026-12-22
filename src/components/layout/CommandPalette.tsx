import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileCode, GitPullRequest, Lightbulb, Search, StickyNote } from 'lucide-react'
import { useReviewsStore } from '../../state/reviews'
import { Dialog } from '../ui/Dialog'

interface PaletteEntry {
  id: string
  kind: 'review' | 'finding' | 'file' | 'note' | 'page'
  title: string
  subtitle: string
  to: string
}

const PAGES: PaletteEntry[] = [
  { id: 'p1', kind: 'page', title: 'Overview', subtitle: 'Dashboard', to: '/' },
  { id: 'p2', kind: 'page', title: 'Import pull request', subtitle: 'New review', to: '/reviews/new' },
  { id: 'p3', kind: 'page', title: 'Review queue', subtitle: 'Queue', to: '/queue' },
  { id: 'p4', kind: 'page', title: 'Analytics', subtitle: 'Engineering insights', to: '/analytics' },
  { id: 'p5', kind: 'page', title: 'Saved findings', subtitle: 'Bookmarks', to: '/saved' },
  { id: 'p6', kind: 'page', title: 'Settings', subtitle: 'Preferences', to: '/settings' },
]

const KIND_ICON = {
  review: GitPullRequest,
  finding: Lightbulb,
  file: FileCode,
  note: StickyNote,
  page: Search,
} as const

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const reviews = useReviewsStore((s) => s.reviews)
  const inputRef = useRef<HTMLInputElement>(null)

  // Reset the search state whenever the palette is (re)opened and whenever the
  // query changes — adjust-during-render instead of effects.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setQuery('')
      setActive(0)
    }
  }

  useEffect(() => {
    if (!open) return undefined
    // Remember the element that opened the palette so focus can return to it.
    const trigger = document.activeElement
    const t = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => {
      window.clearTimeout(t)
      if (trigger instanceof HTMLElement && document.contains(trigger)) trigger.focus()
    }
  }, [open])

  const entries = useMemo<PaletteEntry[]>(() => {
    const items: PaletteEntry[] = [...PAGES]
    for (const review of Object.values(reviews)) {
      const pr = review.pullRequest
      items.push({
        id: `r-${review.id}`,
        kind: 'review',
        title: pr.title,
        subtitle: `${pr.owner}/${pr.repo} #${pr.number} - ${review.findings.length === 1 ? '1 finding' : `${review.findings.length} findings`}`,
        to: `/reviews/${encodeURIComponent(review.id)}`,
      })
      const seen = new Set<string>()
      for (const f of review.findings.slice(0, 60)) {
        if (seen.has(f.id)) continue
        seen.add(f.id)
        items.push({
          id: `f-${f.id}`,
          kind: 'finding',
          title: f.title,
          subtitle: `${f.filePath}:${f.line} - ${f.severity}`,
          to: `/reviews/${encodeURIComponent(review.id)}?finding=${encodeURIComponent(f.id)}`,
        })
      }
      for (const file of pr.files) {
        items.push({
          id: `file-${review.id}-${file.filename}`,
          kind: 'file',
          title: file.filename,
          subtitle: `File in ${pr.owner}/${pr.repo} #${pr.number}`,
          to: `/reviews/${encodeURIComponent(review.id)}?file=${encodeURIComponent(file.filename)}`,
        })
      }
      for (const note of review.notes) {
        items.push({
          id: `note-${note.id}`,
          kind: 'note',
          title: note.body.slice(0, 80),
          subtitle: `Note on ${pr.owner}/${pr.repo} #${pr.number}`,
          to: `/reviews/${encodeURIComponent(review.id)}`,
        })
      }
    }
    return items
  }, [reviews])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return entries.slice(0, 12)
    return entries
      .filter((e) => `${e.title} ${e.subtitle}`.toLowerCase().includes(q))
      .slice(0, 12)
  }, [entries, query])

  const [prevQuery, setPrevQuery] = useState(query)
  if (prevQuery !== query) {
    setPrevQuery(query)
    setActive(0)
  }

  const choose = (entry: PaletteEntry) => {
    onClose()
    navigate(entry.to)
  }

  return (
    <Dialog open={open} onClose={onClose} title="Search and commands">
      <div className="field" style={{ marginBottom: 'var(--space-3)' }}>
        <input
          ref={inputRef}
          className="input"
          placeholder="Search reviews, findings, files, notes..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(filtered.length - 1, a + 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
            if (e.key === 'Enter' && filtered[active]) { e.preventDefault(); choose(filtered[active]) }
            // Move real focus to the highlighted option so the listbox is
            // operable from the keyboard; focus returns to the input on blur
            // only when the next target is not another option.
            if (e.key === 'Tab') {
              const option = e.currentTarget.closest('.dialog, [role="dialog"]')?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')
              if (option) { e.preventDefault(); option.focus() }
            }
          }}
          aria-label="Search"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={filtered[active] ? `palette-${filtered[active].id}` : undefined}
        />
      </div>
      <ul id="palette-list" role="listbox" aria-label="Results" style={{ listStyle: 'none', margin: 0, padding: 0, outline: 'none' }}>
        {filtered.length === 0 && <li className="muted small" style={{ padding: 'var(--space-3)' }}>No matches.</li>}
        {filtered.map((entry, index) => {
          const Icon = KIND_ICON[entry.kind]
          return (
            <li
              key={entry.id}
              id={`palette-${entry.id}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === active}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(entry)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(entry) }
              }}
              style={{
                display: 'flex', gap: 'var(--space-3)', alignItems: 'center',
                padding: 'var(--space-2) var(--space-3)', borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                background: index === active ? 'var(--surface-2)' : 'transparent',
              }}
            >
              <Icon size={14} aria-hidden style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div className="small truncate">{entry.title}</div>
                <div className="xs faint truncate">{entry.subtitle}</div>
              </div>
              <span className="badge" style={{ marginLeft: 'auto' }}>{entry.kind}</span>
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
