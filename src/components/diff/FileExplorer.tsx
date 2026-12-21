import { useMemo, useState } from 'react'
import { FileCode2, FileMinus2, FilePlus2, FileSymlink, Filter } from 'lucide-react'
import type { ChangedFile, ReviewFinding } from '../../lib/types'
import { basename, dirname } from '../../lib/format'

type FileFilter = 'all' | 'added' | 'modified' | 'removed' | 'renamed' | 'with-findings'

const FILTERS: { key: FileFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'added', label: 'Added' },
  { key: 'modified', label: 'Modified' },
  { key: 'removed', label: 'Deleted' },
  { key: 'renamed', label: 'Renamed' },
  { key: 'with-findings', label: 'With findings' },
]

function StatusIcon({ status }: { status: ChangedFile['status'] }) {
  if (status === 'added') return <FilePlus2 size={13} style={{ color: 'var(--accent)' }} aria-hidden />
  if (status === 'removed') return <FileMinus2 size={13} style={{ color: 'var(--danger)' }} aria-hidden />
  if (status === 'renamed') return <FileSymlink size={13} style={{ color: 'var(--info)' }} aria-hidden />
  return <FileCode2 size={13} style={{ color: 'var(--text-tertiary)' }} aria-hidden />
}

interface FileExplorerProps {
  files: ChangedFile[]
  findings: ReviewFinding[]
  activeFile: string | null
  onSelect: (path: string) => void
}

export function FileExplorer({ files, findings, activeFile, onSelect }: FileExplorerProps) {
  const [filter, setFilter] = useState<FileFilter>('all')
  const findingsByFile = useMemo(() => {
    const map = new Map<string, number>()
    for (const f of findings) map.set(f.filePath, (map.get(f.filePath) ?? 0) + 1)
    return map
  }, [findings])

  const filtered = useMemo(() => {
    return files.filter((f) => {
      switch (filter) {
        case 'added': return f.status === 'added'
        case 'modified': return f.status === 'modified' || f.status === 'changed'
        case 'removed': return f.status === 'removed'
        case 'renamed': return f.status === 'renamed'
        case 'with-findings': return (findingsByFile.get(f.filename) ?? 0) > 0
        default: return true
      }
    })
  }, [files, filter, findingsByFile])

  const counts = useMemo(() => {
    const c: Record<FileFilter, number> = { all: files.length, added: 0, modified: 0, removed: 0, renamed: 0, 'with-findings': 0 }
    for (const f of files) {
      if (f.status === 'added') c.added += 1
      if (f.status === 'modified' || f.status === 'changed') c.modified += 1
      if (f.status === 'removed') c.removed += 1
      if (f.status === 'renamed') c.renamed += 1
      if ((findingsByFile.get(f.filename) ?? 0) > 0) c['with-findings'] += 1
    }
    return c
  }, [files, findingsByFile])

  return (
    <div className="file-explorer">
      <div className="workspace-col-head">
        <span>Files ({filtered.length})</span>
        <Filter size={12} aria-hidden />
      </div>
      <div style={{ padding: '6px var(--space-2)', borderBottom: '1px solid var(--border)' }}>
        <select className="select" style={{ fontSize: 'var(--text-xs)', padding: '4px 24px 4px 8px' }} value={filter} onChange={(e) => setFilter(e.target.value as FileFilter)} aria-label="Filter files">
          {FILTERS.map((f) => (
            <option key={f.key} value={f.key}>{f.label} ({counts[f.key]})</option>
          ))}
        </select>
      </div>
      <div className="file-explorer-list" role="listbox" aria-label="Changed files">
        {filtered.length === 0 && <p className="small faint" style={{ padding: 'var(--space-3)' }}>No files match this filter.</p>}
        {filtered.map((file) => {
          const count = findingsByFile.get(file.filename) ?? 0
          return (
            <button
              key={file.filename}
              role="option"
              aria-selected={activeFile === file.filename}
              className={`file-row${activeFile === file.filename ? ' active' : ''}`}
              onClick={() => onSelect(file.filename)}
              title={file.filename}
            >
              <StatusIcon status={file.status} />
              <span className="file-row-name" dir="ltr">{basename(file.filename)}</span>
              {dirname(file.filename) && <span className="xs faint" style={{ maxWidth: 70, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', direction: 'rtl', flexShrink: 0 }}>{dirname(file.filename).split('/').pop()}</span>}
              {count > 0 && <span className="badge" style={{ padding: '0 5px', fontSize: 10 }} aria-label={`${count} findings`}>{count}</span>}
              <span className="file-row-stats" aria-hidden>
                <span style={{ color: 'var(--accent)' }}>+{file.additions}</span>
                <span style={{ color: 'var(--danger)' }}>-{file.deletions}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
