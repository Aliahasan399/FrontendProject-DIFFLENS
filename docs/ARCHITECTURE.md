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
│  lib/review/engine.ts ──► rules.ts (22 rules)        api.github.com (public)     │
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
| `src/lib/github/url.ts` | Validates PR URLs and manual owner/repo/number fields. |
| `src/lib/github/client.ts` | GitHub REST client. Uses `pulls/{n}` and `pulls/{n}/files` with pagination, an in-memory 60s cache, 15s request timeout, AbortController support, and a typed `GitHubError` (`not-found`, `forbidden`, `rate-limited`, `network`, `validation`, `http`). Responses are validated with Zod before normalization. |
| `src/lib/review/rules.ts` | 22 deterministic rules with id, name, category, default severity, supported languages, description and limitation. |
| `src/lib/review/engine.ts` | Runs applicable rules over added lines per file, deduplicates by content hash, sorts by severity, and measures its own execution time with `performance.now()`. |
| `src/lib/review/provider.ts` | `ReviewProvider` interface with the `LocalRuleEngineProvider` implementation and a documented extension point for a future backend AI provider. |
| `src/lib/review/risk.ts` | Triage risk score: `min(100, Σ severity weight)` with blocker 40, high 15, medium 6, low 2, info 0. False positives are excluded. |
| `src/lib/report.ts` | Builds the Markdown and JSON review reports from a `ReviewRecord`. |
| `src/lib/storage.ts` | Versioned localStorage persistence (schema v2), migration from v1, validation on load, quota-aware save result, export/import payloads. |
| `src/state/reviews.ts` | Zustand store owning reviews, queue and activity; every mutation persists. |
| `src/state/settings.ts` | Zustand store for theme, code font size, default diff mode, motion and onboarding. |
| `src/components/diff/DiffViewer.tsx` | Custom side-by-side and unified renderer over parsed hunks, with collapsed unchanged regions, find-in-file, synchronized scrolling, finding markers and copy actions. |
| `src/components/diff/highlight.ts` | Lightweight per-line tokenizer for JS/TS/JSX/TSX/Python/JSON/CSS; falls back to plain text. |

## Data flow

1. **Import** (`ImportPage`): GitHub URL → `parseGitHubPrUrl` → `fetchPullRequest` → normalized `PullRequest`; or a demo PR; or a patch parsed with `parseUnifiedDiff`.
2. **Analyze**: `useReviewsStore.startReview(pr)` runs `analyzePullRequest`, which returns `{ findings, stats }`.
3. **Persist**: the `ReviewRecord` (PR, findings, checklist, notes, bookmarks, timings) is written to `localStorage` under `difflens.reviews.v2`.
4. **Workspace** (`WorkspacePage`): renders the record; all mutations (finding status, notes, bookmarks, checklist, review status) go through the store and are persisted.
5. **Report**: `buildMarkdownReport` / `buildJsonReport` generate summaries from the stored record only.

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
