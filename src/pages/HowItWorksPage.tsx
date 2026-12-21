import { AlertTriangle, CheckCircle2, CircleSlash, Cpu, Lock, ShieldCheck } from 'lucide-react'
import { ALL_RULES } from '../lib/review/rules'

const CAPABILITIES = [
  { ok: true, text: 'Import public  pull requests (metadata, changed files, patches)' },
  { ok: true, text: 'Parse unified diffs in the browser with exact old/new line mapping' },
  { ok: true, text: 'Run a deterministic local rule engine over added lines' },
  { ok: true, text: 'Compute a transparent triage risk score from findings' },
  { ok: true, text: 'Track review progress, notes, checklists and bookmarks locally' },
  { ok: true, text: 'Export Markdown / JSON review summaries' },
  { ok: false, text: 'Private repositories or authenticated  access' },
  { ok: false, text: 'Receiving  webhooks (needs a server)' },
  { ok: false, text: 'Real AI model analysis (needs a secure backend)' },
  { ok: false, text: 'Posting review comments back to ' },
]

export function HowItWorksPage() {
  return (
    <div className="page-narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">How it works</h1>
          <p className="page-subtitle">What DiffLens genuinely does, what it cannot do from the browser, and where each piece lives.</p>
        </div>
      </div>

      <div className="col" style={{ gap: 'var(--space-4)' }}>
        <section className="card" aria-labelledby="pipeline">
          <div className="card-header"><h2 className="card-title" id="pipeline">The review pipeline</h2></div>
          <div className="summary-list">
            {[
              ['Import', 'A PR is loaded from the public  REST API, from a curated demo library, or from a pasted unified diff.'],
              ['Parse', 'Every patch is parsed hunk by hunk, preserving old and new line numbers exactly as the diff states them. Files without patch data are shown as unavailable, never fabricated.'],
              ['Analyze', 'The local rule engine inspects only added lines, per language, and emits structured findings with evidence and suggestions.'],
              ['Triage', 'Findings are sorted by severity and scored with a documented weight formula. Everything is editable: resolve, mark false positive, bookmark, annotate.'],
              ['Report', 'A review summary is generated from the actual data and can be exported as Markdown, JSON or printed.'],
            ].map(([title, text], i) => (
              <div key={title} className="summary-row">
                <span className="summary-row-num">{i + 1}</span>
                <div>
                  <strong className="small">{title}</strong>
                  <p className="small muted">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card" aria-labelledby="capabilities">
          <div className="card-header"><h2 className="card-title" id="capabilities">Honest capability list</h2></div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {CAPABILITIES.map((c) => (
              <li key={c.text} className="row small" style={{ gap: 8, color: c.ok ? 'var(--text)' : 'var(--text-tertiary)' }}>
                {c.ok ? <CheckCircle2 size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} aria-hidden /> : <CircleSlash size={14} style={{ flexShrink: 0 }} aria-hidden />}
                <span>{c.text}{!c.ok && <span className="xs faint"> (future backend / documented limitation)</span>}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card" aria-labelledby="engine">
          <div className="card-header">
            <h2 className="card-title" id="engine"><Cpu size={14} aria-hidden /> The local review engine</h2>
            <span className="badge">{ALL_RULES.length} rules</span>
          </div>
          <p className="small muted" style={{ marginBottom: 'var(--space-3)' }}>
            Rules are small, testable heuristics per language. Each one declares its category, default severity,
            supported languages and its known limitation. Findings are labeled with a confidence level: a low-confidence
            hit is never presented as a confirmed security issue.
          </p>
          <div className="table-wrap">
            <table className="table">
              <caption className="sr-only">Rules implemented by the local engine</caption>
              <thead><tr><th>Rule</th><th>What it detects</th><th>Category</th><th>Limitation</th></tr></thead>
              <tbody>
                {ALL_RULES.map((r) => (
                  <tr key={r.id}>
                    <td className="mono xs nowrap">{r.id}</td>
                    <td>{r.name}</td>
                    <td><span className="badge">{r.category}</span></td>
                    <td className="xs faint">{r.limitation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card" aria-labelledby="boundaries">
          <div className="card-header"><h2 className="card-title" id="boundaries">Frontend boundaries and security</h2></div>
          <ul className="small muted" style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>Public  API only: private repos and webhooks need a backend with authentication.</li>
            <li><Lock size={12} aria-hidden /> No secrets in the browser: no tokens are requested, stored or bundled.</li>
            <li><ShieldCheck size={12} aria-hidden /> Imported code is rendered as text only. Nothing is executed, evaluated or injected as HTML.</li>
            <li><AlertTriangle size={12} aria-hidden /> Local analysis detects selected patterns. It is not a substitute for professional security review, tests, or specialized static-analysis tools.</li>
          </ul>
        </section>
      </div>
    </div>
  )
}



