# DiffLens — Known Limitations and Boundaries

DiffLens is a **frontend-only** application. This document lists what it genuinely does and
what it deliberately does not do.

## What it cannot do (and why)

| Limitation | Reason |
| --- | --- |
| Private GitHub repositories | Requires authenticated access (OAuth app or token stored server-side). DiffLens never asks for a token. |
| GitHub webhooks / live PR events | Webhook delivery requires a server endpoint. |
| Real AI analysis | An AI provider API key cannot be kept secret in browser-delivered code. The `ReviewProvider` interface (`src/lib/review/provider.ts`) is the extension point for a future secure backend. |
| Posting review comments back to GitHub | Requires write access with authenticated credentials. |
| Exact runtime benchmarks of the reviewed app | A source diff alone cannot measure runtime performance. Local analysis time measures DiffLens' own rule engine in this browser, via the Performance API. |

## GitHub API

- Public, unauthenticated access is limited to **60 requests per hour per IP**.
  DiffLens shows a dedicated rate-limit state with the reset time when hit, and the import
  screen displays the live anonymous quota (remaining / limit, reset time) via the
  `/rate_limit` endpoint, which does not itself count against the quota.
- The PR files endpoint is paginated (100 per page); DiffLens caps at 300 files / 10 pages and
  tells the user when results were truncated.
- Files without `patch` data (binary, very large, generated) are shown as "No patch
  available" with a link to GitHub; code is never fabricated.
- The unchanged regions between hunks can be expanded for GitHub imports. DiffLens fetches
  the full file (head revision) on demand via the contents API; if the file is too large or
  the request fails, the gap stays collapsed with an error hint. Fetched file contents are
  kept in memory only and are never persisted to localStorage.
- The timeline tab lists the PR's commits (author, date, message, short SHA). A manual
  refresh action re-fetches the list for GitHub imports (cached for 60s); the stored list is kept if the refresh fails.

## The local rule engine

- Rules are deterministic heuristics over **added lines only**. Expanding unchanged regions
  in the viewer is for human review only; the engine does not analyze them.
  Expect false positives; each finding carries a confidence level.
- Rules are language-gated by file extension. Unknown extensions fall back to plain text
  and only "any-language" rules run (e.g. hardcoded credentials, TODO markers).
- Absence of findings does **not** mean the code is secure.
  *Local analysis detects selected code patterns and is not a substitute for professional
  security review, tests, or specialized static-analysis tools.*
- The risk score is a triage indicator, not a probability of failure or a certification.

## Persistence and privacy

- Reviews, findings, notes, checklist state, queue and settings live in `localStorage` in
  this browser profile. Clearing browser storage deletes them.
- Nothing is uploaded. The only network requests are to `api.github.com` (when importing a
  GitHub PR) and Google Fonts (if reachable; the app falls back to system fonts).
- Imported code is rendered as text; nothing is executed or injected as HTML.

## Diff viewer scaling

- The diff viewer renders every row of the parsed hunks; there is no row virtualization yet.
  Imports are capped at 300 files and gaps at 400 expanded lines, so the worst case is bounded
  but very large files will still render slowly. Row windowing is the first planned improvement.
- Syntax highlighting is a per-line tokenizer for JS/TS/JSX/TSX, Python, JSON and CSS; other
  languages fall back to plain text.
- Long lines wrap inside their cell (soft wrap) rather than scrolling horizontally.

## Accessibility and scale notes (hardening phase)

- axe-core runs clean for serious/critical issues on all routes, workspace tabs,
  the command palette and both themes. One moderate rule remains: the dialog heading
  is an h2 while content starts at h3 (heading-order) in the command palette and
  finding detail.
- Keyboard and screen-reader: keyboard operation is verified with a scripted
  journey; screen-reader output has not been tested with NVDA or similar.
- Very large single files render every diff row: a ~4800-line file takes 3-5 s to
  open in split/unified view. Pull requests up to 250 files / ~7000 added lines
  open in about a second. See docs/PRODUCTION-HARDENING.md for measurements.
- Firefox and WebKit/Safari were not part of the recorded browser verification.
