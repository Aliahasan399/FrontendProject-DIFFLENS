import { useRef, useState } from 'react'
import { Download, RotateCcw, ShieldCheck, Trash2, Upload } from 'lucide-react'
import { useSettingsStore } from '../state/settings'
import { useReviewsStore } from '../state/reviews'
import { useToast } from '../components/ui/toast-context'
import { Dialog } from '../components/ui/Dialog'
import {
  buildExport, clearAllStorage, loadReviews, parseImport, storageFootprintBytes,
} from '../lib/storage'
import { formatBytes } from '../lib/format'

export function SettingsPage() {
  const settings = useSettingsStore((s) => s.settings)
  const setTheme = useSettingsStore((s) => s.setTheme)
  const setCodeFontSize = useSettingsStore((s) => s.setCodeFontSize)
  const setDiffMode = useSettingsStore((s) => s.setDiffMode)
  const setMotion = useSettingsStore((s) => s.setMotion)
  const setShowLineNumbers = useSettingsStore((s) => s.setShowLineNumbers)
  const replaceSettings = useSettingsStore((s) => s.replaceSettings)
  const resetSettings = useSettingsStore((s) => s.resetSettings)
  const reviews = useReviewsStore((s) => s.reviews)
  const queue = useReviewsStore((s) => s.queue)
  const activity = useReviewsStore((s) => s.activity)
  const replaceAll = useReviewsStore((s) => s.replaceAll)
  const clearHistory = useReviewsStore((s) => s.clearHistory)
  const { toast } = useToast()
  const [confirmClear, setConfirmClear] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const exportData = () => {
    const data = buildExport(loadReviews(), settings)
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'difflens-data-export.json'
    a.click()
    URL.revokeObjectURL(a.href)
    toast('Data exported', 'success')
  }

  const importData = async (file: File) => {
    const text = await file.text()
    const parsed = parseImport(text)
    if (!parsed.ok) {
      toast(parsed.error, 'error')
      return
    }
    replaceAll(parsed.data.reviews)
    replaceSettings(parsed.data.settings)
    toast(`Imported ${Object.keys(parsed.data.reviews.reviews).length} review(s)`, 'success')
  }

  return (
    <div className="page-narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Preferences and local data. Settings persist in this browser only.</p>
        </div>
      </div>

      <div className="col" style={{ gap: 'var(--space-4)' }}>
        <section className="card" aria-labelledby="appearance">
          <div className="card-header"><h2 className="card-title" id="appearance">Appearance</h2></div>
          <div className="col" style={{ gap: 'var(--space-4)' }}>
            <div className="field">
              <span className="field-label">Theme</span>
              <div className="btn-group" role="radiogroup" aria-label="Theme">
                {(['dark', 'light', 'system'] as const).map((t) => (
                  <button key={t} role="radio" aria-checked={settings.theme === t} className={`btn btn-sm${settings.theme === t ? ' active' : ''}`} onClick={() => setTheme(t)}>{t}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="field-label">Motion</span>
              <div className="btn-group" role="radiogroup" aria-label="Motion">
                {(['full', 'reduced', 'system'] as const).map((m) => (
                  <button key={m} role="radio" aria-checked={settings.motion === m} className={`btn btn-sm${settings.motion === m ? ' active' : ''}`} onClick={() => setMotion(m)}>{m}</button>
                ))}
              </div>
              <span className="field-hint">"System" follows your OS reduced-motion preference.</span>
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="code-prefs">
          <div className="card-header"><h2 className="card-title" id="code-prefs">Code viewer</h2></div>
          <div className="col" style={{ gap: 'var(--space-4)' }}>
            <div className="field">
              <label className="field-label" htmlFor="font-size">Code font size: {settings.codeFontSize}px</label>
              <input id="font-size" type="range" min={11} max={20} value={settings.codeFontSize} onChange={(e) => setCodeFontSize(Number(e.target.value))} aria-valuemin={11} aria-valuemax={20} aria-valuenow={settings.codeFontSize} />
            </div>
            <div className="field">
              <span className="field-label">Default diff view</span>
              <div className="btn-group" role="radiogroup" aria-label="Default diff view">
                <button role="radio" aria-checked={settings.defaultDiffMode === 'split'} className={`btn btn-sm${settings.defaultDiffMode === 'split' ? ' active' : ''}`} onClick={() => setDiffMode('split')}>Side-by-side</button>
                <button role="radio" aria-checked={settings.defaultDiffMode === 'unified'} className={`btn btn-sm${settings.defaultDiffMode === 'unified' ? ' active' : ''}`} onClick={() => setDiffMode('unified')}>Unified</button>
              </div>
            </div>
            <div className="row-between">
              <span className="field-label" id="linenums-label">Show line numbers</span>
              <button
                className="switch"
                role="switch"
                aria-checked={settings.showLineNumbers}
                aria-labelledby="linenums-label"
                onClick={() => setShowLineNumbers(!settings.showLineNumbers)}
              />
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="privacy">
          <div className="card-header"><h2 className="card-title" id="privacy"><ShieldCheck size={14} aria-hidden /> Privacy and data</h2></div>
          <p className="small muted" style={{ marginBottom: 'var(--space-3)' }}>
            Reviews, findings, notes and settings are stored in this browser's localStorage ({formatBytes(storageFootprintBytes())} used).
            Imported code is never uploaded. The only network requests are to the public GitHub API when you import a PR.
            No credentials are stored.
          </p>
          <div className="row wrap" style={{ gap: 'var(--space-2)' }}>
            <button className="btn btn-sm" onClick={exportData}><Download size={12} aria-hidden /> Export all data</button>
            <button className="btn btn-sm" onClick={() => fileRef.current?.click()}><Upload size={12} aria-hidden /> Import data</button>
            <button className="btn btn-sm btn-danger" onClick={() => setConfirmClear(true)}><Trash2 size={12} aria-hidden /> Clear local data</button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void importData(f); e.target.value = '' }}
            />
          </div>
          <p className="xs faint" style={{ marginTop: 'var(--space-2)' }}>
            {Object.keys(reviews).length} review(s), {queue.length} queue item(s), {activity.length} activity event(s).
          </p>
        </section>

        <section className="card" aria-labelledby="reset">
          <div className="card-header"><h2 className="card-title" id="reset">Reset</h2></div>
          <button className="btn btn-sm" onClick={() => { resetSettings(); toast('Settings reset to defaults', 'success') }}><RotateCcw size={12} aria-hidden /> Reset settings to defaults</button>
        </section>
      </div>

      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Clear all local data?"
        footer={
          <>
            <button className="btn" onClick={() => setConfirmClear(false)}>Cancel</button>
            <button
              className="btn btn-danger"
              onClick={() => {
                clearAllStorage()
                clearHistory()
                setConfirmClear(false)
                toast('Local data cleared', 'success')
              }}
            >
              Delete everything
            </button>
          </>
        }
      >
        <p className="small">
          This removes all reviews, findings, notes, the queue and settings from this browser.
          It cannot be undone. Export your data first if you want a backup.
        </p>
      </Dialog>
    </div>
  )
}




