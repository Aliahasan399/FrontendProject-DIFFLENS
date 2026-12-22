# DiffLens Architecture

## Overview

DiffLens is a browser-only React application. There is no server component; the only
network requests are to the public GitHub REST API when a user imports a pull request.

```
┌──────────────────────────── Browser (single-page app) ────────────────────────────┐
│                                                                                     │
│  pages/ (routes, lazy-loaded)                                                     │
│    DashboardPage  ReviewsPage  ImportPage  WorkspacePage  QueuePage  HistoryPage │
│    AnalyticsPage  SavedPage  SettingsPage  HowItWorksPage                        │
│            │                │                       │                             │
│            ▼                ▼                       ▼                             │
│  state/ (Zustand + localStorage)          lib/github/ (fetch + zod validation)   │
│    reviews.ts  settings.ts                  url.ts  client.ts                     │
│            │                                                  │                   │
│            ▼                                                  ▼                   │
│  lib/review/engine.ts ──► rules.ts (23 rules)        api.github.com (public)     │
│            │                                                                      │
│            ▼                                                                      │
│  lib/review/risk.ts   lib/report.ts   lib/storage.ts   lib/diff/parse.ts           │
│                                                                                     │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

## Core modules

| Module | Responsibility |
| --- | --- |
| `src/lib/diff/parse.ts` | Unified-diff parser. Produces files → hunks → lines with exact old/new line numbers. Handles renames, new/deleted files, binary markers, no-newline markers and malformed input (reported as warnings, never thrown). |
| `src/lib/diff/context.ts` | Computes the unchanged gaps around and between hunks (before/between/after) from hunk line ranges, and slices full-file content into those gaps for expansion. Gaps for deleted files are omitted (the diff already shows the whole file). |
| `src/lib/github/url.ts` | Validates PR URLs and manual owner/repo/number fields. |
| `src/lib/github/client.ts` | GitHub REST client. Uses `pulls/{n}`, `pulls/{n}/files` (paginated) and `pulls/{n}/commits`, an in-memory 60s cache, 15s request timeout, AbortController support, and a typed `GitHubError` (`not-found`, `forbidden`, `rate-limited`, `network`, `validation`, `http`). Responses are validated with Zod before normalization. Also exposes `fetchRateLimit` (live anonymous quota for the import screen) and `fetchFileContent` (full file text via the contents API, used to expand unchanged regions; kept in memory only). |
| `src/lib/review/rules.ts` | 23 deterministic rules with id, name, category, default severity, supported languages, description and limitation. |
| `src/lib/review/engine.ts` | Runs applicable rules over added lines per file, deduplicates by content hash, sorts by severity, and measures its own execution time with `performance.now()`. |
| `src/lib/review/provider.ts` | `ReviewProvider` interface with the `LocalRuleEngineProvider` implementation and a documented extension point for a future backend AI provider. |
| `src/lib/review/risk.ts` | Triage risk score: `min(100, Σ severity weight)` with blocker 40, high 15, medium 6, low 2, info 0. False positives are excluded. |
| `src/lib/report.ts` | Builds the Markdown and JSON review reports from a `ReviewRecord`. |
| `src/lib/storage.ts` | Versioned localStorage persistence (schema v2), migration from v1, validation on load, quota-aware save result, export/import payloads. |
| `src/state/reviews.ts` | Zustand store owning reviews, queue and activity; every mutation persists. `loadFileContext` fetches a file's full text on demand and keeps it in memory only (it is stripped from the localStorage snapshot to stay within quota). |
| `src/state/settings.ts` | Zustand store for theme, code font size, default diff mode, motion and onboarding. |
| `src/components/diff/DiffViewer.tsx` | Custom side-by-side and unified renderer over parsed hunks, with collapsed unchanged regions, expandable inter-hunk gaps (counts without a file fetch; full expansion once the head file is loaded), long lines wrapped inside the cell, a single combined old/new line-number gutter in unified mode, find-in-file, synchronized scrolling, finding markers and copy actions. |
| `src/components/diff/highlight.ts` | Lightweight per-line tokenizer for JS/TS/JSX/TSX/Python/JSON/CSS; falls back to plain text. |

## Data flow

1. **Import** (`ImportPage`): GitHub URL → `parseGitHubPrUrl` → `fetchPullRequest` → normalized `PullRequest` (metadata, files, and the PR's commit list for the workspace timeline); or a demo PR; or a patch parsed with `parseUnifiedDiff`. The import screen also polls `/rate_limit` to show the live anonymous quota.
2. **Analyze**: `useReviewsStore.startReview(pr)` runs `analyzePullRequest`, which returns `{ findings, stats }`.
3. **Persist**: the `ReviewRecord` (PR, findings, checklist, notes, bookmarks, timings) is written to `localStorage` under `difflens.reviews.v2`.
4. **Workspace** (`WorkspacePage`): renders the record; all mutations (finding status, notes, bookmarks, checklist, review status) go through the store and are persisted. Expanding an unchanged region in the diff calls `loadFileContext`, which fetches the head file once per review and keeps it in memory for the session; the timeline tab lists the PR commits captured at import time, with a manual refresh action (GitHub imports only) that re-fetches the commit list; failures keep the stored list and surface an inline error.
5. **Report**: `buildMarkdownReport` / `buildJsonReport` generate summaries from the stored record only.

## Performance tooling

- `src/lib/review/stress-fixtures.ts` builds deterministic synthetic pull requests (5 / 50 / 100 / 250 files and one 4000-line file) used by `scripts/perf-probe.mjs`; nothing leaves the browser.
- `scripts/cross-browser.mjs`, `scripts/a11y-audit.mjs`, `scripts/keyboard-journey.mjs` and `scripts/responsive-shots.mjs` drive the production preview with Playwright.

## Key decisions

- **Custom diff renderer over a code editor**: GitHub returns patch hunks, not full files.
  Rendering directly from parsed hunks keeps line numbers exact even for partial patches and
  avoids shipping a full editor.
- **Line mapping**: findings are always positioned on the new side (right column) of the diff.
- **Frontend-only**: private repos, webhooks and remote AI would need a server to hold
  credentials; those are documented as future work and represented by the `ReviewProvider`
  interface.
- **Local persistence over a backend**: localStorage with a schema version and an explicit
  migration function.
- **No row virtualization (known limit)**: the viewer renders every row of the parsed hunks; import
  caps (300 files) and gap caps (400 expanded lines) bound the worst case. Row windowing is the
  first planned scaling improvement.
