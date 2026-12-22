# DiffLens

**See the risk behind every change.**

DiffLens is an interactive pull-request review workspace for frontend engineers. Import a public GitHub pull request (or a patch file), inspect the diff, review structured findings produced by a local deterministic rule engine, track your review progress, and export a structured review report.

This project is a **frontend-only application**: everything runs in the browser, and all review data stays in the browser's localStorage.

## Why DiffLens exists

Reviewing pull requests means answering a lot of questions quickly: what changed, which files deserve attention, what looks risky, why, where exactly, and what is still unresolved. DiffLens brings those answers into one workspace.

## Features

- **PR importer** — public GitHub PR URL or owner/repo/number, with complete loading and error states (not found, private, rate limit, network, no patch).
- **Demo library** — five fictional sample pull requests with real patches so the full workflow can be explored without a GitHub connection.
- **Manual patch import** — upload `.diff` / `.patch` or paste unified diff text, with a live preview.
- **Diff visualizer** — side-by-side and unified views, exact old/new line numbers from the diff, hunk headers, collapse/expand unchanged lines, expand/collapse the gaps between hunks (full file fetched on demand from GitHub for GitHub imports), find-in-file, line markers for findings, copy file path and diff content.
- **File explorer** — filter by status or "with findings", per-file finding counts and +/− stats.
- **Local review engine** — 23 deterministic rules across security, performance, reliability, bug risk, maintainability and style. Every finding includes evidence, why it matters, a suggestion, a rule id, and a confidence level.
- **Transparent risk score** — documented severity weights (blocker 40, high 15, medium 6, low 2, info 0), capped at 100, with a visible breakdown. It is a triage indicator, not a failure probability.
- **Inline findings** — markers on the changed lines, a findings panel, and a detail view with statuses (addressed, resolved, false positive, save for later), notes and bookmarks.
- **Review workflow** — review status, customizable checklist, notes, queue, history, focus mode.
- **Analytics** — charts for findings by severity/category/file, resolved vs unresolved, activity over time, and real local analysis duration.
- **Review summary** — generated Markdown / JSON report, copyable, downloadable and printable.
- **Settings** — dark/light/system themes, code font size, default diff mode, reduced motion, line numbers, local data export/import/clear.
- **Accessibility** — semantic landmarks, keyboard shortcuts with help overlay, visible focus, severity conveyed by shape + text, reduced-motion support, accessible dialogs.

## Screenshots

| | |
| --- | --- |
| ![Dashboard](docs/screenshots/01-dashboard.png) Overview dashboard | ![Workspace overview](docs/screenshots/02-workspace-overview.png) Workspace overview |
| ![Reviews](docs/screenshots/03-reviews.png) Reviews list | ![Side-by-side diff](docs/screenshots/04-diff-split.png) Side-by-side diff with finding markers |
| ![Finding detail](docs/screenshots/05-finding-detail.png) Finding detail | ![Unified diff](docs/screenshots/06-diff-unified.png) Unified diff mode |
| ![Findings tab](docs/screenshots/07-findings-tab.png) Findings triage | ![Review summary](docs/screenshots/08-review-summary.png) Generated review summary |
| ![Analytics](docs/screenshots/09-analytics.png) Analytics | ![Demo library](docs/screenshots/10-import-demo-library.png) Demo library |
| ![Settings](docs/screenshots/11-settings.png) Settings | ![How it works](docs/screenshots/12-how-it-works.png) How it works |

## Tech stack

- React 19 + TypeScript 7 (strict) + Vite 8
- React Router 7 (hash-free SPA; configure SPA fallback when deploying)
- Zustand for state, Zod for GitHub API validation
- Recharts for charts, Lucide for icons
- Vitest + React Testing Library for tests

## Getting started

Requires Node 22+ and pnpm.

```bash
pnpm install
pnpm dev        # start the dev server
pnpm test       # run the unit + integration tests
pnpm typecheck  # tsc -b
pnpm build      # production build into dist/
pnpm preview    # preview the production build
```

### Deploying

The build is a static site. Because it uses client-side routing, configure your host to rewrite all paths to `index.html` (SPA fallback). For example, on Vercel add a rewrite to `/index.html`; on GitHub Pages use a 404 fallback or hash routing.

## Architecture

```
src/
  lib/
    types.ts              domain model (PullRequest, ChangedFile, ReviewFinding, ReviewRecord, ...)
    diff/parse.ts         unified-diff parser -> files -> hunks -> lines with old/new line numbers
    github/url.ts         PR URL + manual field validation
    github/client.ts      GitHub REST client: pagination, rate-limit detection, zod validation, cache
    review/rules.ts       the 23 deterministic rules
    review/engine.ts      runs rules over added lines, produces findings + real stats
    review/risk.ts        transparent triage score
    review/provider.ts    ReviewProvider interface (local engine now, remote AI later)
    review/language.ts    extension -> language map
    report.ts              Markdown / JSON report generation
    storage.ts             versioned localStorage persistence + migrations
  state/                   Zustand stores (reviews, settings)
  components/            layout, ui, diff viewer, findings, charts
  pages/                   one component per route
  data/demo-prs.ts        fictional demo pull requests with real patches
```

### Data flow

1. `ImportPage` obtains a `PullRequest` (GitHub API, demo library, or patch parser).
2. `useReviewsStore.startReview` runs `analyzePullRequest` over the changed files and stores a `ReviewRecord` (findings, checklist, notes, bookmarks) in localStorage.
3. `WorkspacePage` renders the record; every status change is written back through the store and persisted.
4. `buildMarkdownReport` / `buildJsonReport` generate the review summary from actual stored data.

## GitHub integration

- Endpoints used: `GET /repos/{owner}/{repo}/pulls/{number}` and `GET /repos/{owner}/{repo}/pulls/{number}/files?per_page=100&page=N`.
- Public repositories only, unauthenticated: GitHub allows 60 requests/hour per IP; the UI explains this when the limit is reached.
- Responses are validated with Zod and normalized into internal types.
- Files without patch data are shown as unavailable (with a link to GitHub), never fabricated.
- No token is ever requested or stored.

## The review engine

The engine only inspects **added** lines of changed files, per language. Rules and limitations are listed on the in-app **How it works** page.

> Local analysis detects selected code patterns and is not a substitute for professional security review, tests, or specialized static-analysis tools.

## Engineering decisions and trade-offs

- **Frontend-only by design.** GitHub webhooks and secret-holding AI providers need a server. `ReviewProvider` is the extension point for a future backend-backed AI provider; the local engine is the working default.
- **No code editor dependency.** A custom diff renderer based on the parsed hunks keeps exact line mapping possible even when GitHub only returns partial patches, and keeps the bundle small. Syntax highlighting is a lightweight per-line tokenizer.
- **Public GitHub API only.** Private repositories would require OAuth/token storage and are documented as out of scope for release 1.
- **Local persistence over a backend.** localStorage with schema versioning; exports are plain JSON.

## Privacy and security

- Imported code is rendered as text; nothing is evaluated or injected as HTML.
- No analytics, no external upload of code, no credential storage.
- Network requests happen only when you import a GitHub PR (api.github.com) or load web fonts.
- `dangerouslySetInnerHTML` is never used.

## Known limitations

- Private repositories, webhooks, posting comments back to GitHub and real AI analysis are not implemented (they need a backend).
- GitHub's unauthenticated rate limit is small; the import screen shows the live anonymous quota and reset time.
- The rule engine is heuristic: expect false positives; every finding is marked with a confidence level.
- Analysis only looks at added lines, not unchanged context.

## Future roadmap

Secure GitHub OAuth, private repos, server-side AI review providers, team collaboration, CI integration, review-comment publishing, repository-level analytics.

## Promo video

An AI-generated promo clip for DiffLens was produced with the Arena.ai video arena (two candidates):

- `docs/media/difflens-promo-assistant-a.mp4` (1280x720, ~6s)
- `docs/media/difflens-promo-assistant-b.mp4` (1344x768, ~10s)

The clip is illustrative motion graphics generated from a text prompt; the product screenshots above are real captures of the running app.
