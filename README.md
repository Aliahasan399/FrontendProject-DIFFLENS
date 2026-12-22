# DiffLens

**See the risk behind every change.**

[Live app](https://aliahasan399.github.io/FrontendProject-DIFFLENS/) · [Source](https://github.com/Aliahasan399/FrontendProject-DIFFLENS)

DiffLens is a pull-request review workspace that runs in the browser. It imports a public GitHub pull request or a patch file, renders the diff in split or unified view, runs a local rule engine over the added lines, and turns the results into findings you can triage, a risk score with visible arithmetic, and a review report you can export.

Everything runs client-side. Reviews are stored in `localStorage`; the only network calls go to the public GitHub REST API.

![DiffLens dashboard](docs/screenshots/01-dashboard.png)

## Why it exists

A pull request review usually starts with a pile of small questions: what changed, which file needs attention, what looks risky, where exactly, why, and what is still open. DiffLens puts those answers in one place and shows its reasoning. Every finding names the rule that produced it, quotes the evidence, explains why it matters and suggests a change. The risk score lists the weights it used, so you can check the number yourself.

It is a triage aid for a human review. It does not replace tests or a security review, and a run with no findings does not mean the code is safe.

## What it does

- **Import** a public GitHub PR by URL or owner/repo/number, pick one of five fictional demo pull requests, or paste/upload a `.diff`/`.patch` file with a live preview. Each source has explicit loading and error states.
- **Read the diff** side by side or unified, with old and new line numbers, hunk headers, wrapped long lines, find-in-file, copy path/diff, and markers on lines that have findings.
- **Expand unchanged regions.** Gaps between hunks show their line count. For GitHub imports, a button fetches the head revision of the file on demand and expands the lines inline (up to 400 per gap).
- **Run the review engine.** 23 deterministic rules cover security, performance, reliability, bug risk, maintainability and style. Each finding has evidence, an explanation, a suggestion, a rule id and a confidence level.
- **See a risk score** built from severity weights (blocker 40, high 15, medium 6, low 2, info 0), capped at 100, with a per-severity breakdown on screen.
- **Track the review** with finding statuses (addressed, resolved, false positive, save for later), notes, bookmarks, a checklist, a review queue, focus mode, and a timeline that includes the PR's commits with a manual refresh.
- **Look at analytics** computed from your stored reviews: findings by severity, category and file, resolution ratio, change size, activity over time, and the time the local engine took.
- **Export** the summary as Markdown or JSON, copy it, or print it.
- **Adjust settings**: dark, light or system theme, code font size, default diff mode, reduced motion, line numbers, and local data export/import/clear.

## Screenshots

| | |
| --- | --- |
| ![Side-by-side diff](docs/screenshots/04-diff-split.png) Side-by-side diff with finding markers | ![Unified diff](docs/screenshots/06-diff-unified.png) Unified diff with a combined line-number gutter |
| ![Finding detail](docs/screenshots/05-finding-detail.png) Finding detail: evidence, why, suggestion | ![Analytics](docs/screenshots/09-analytics.png) Analytics from stored reviews |
| ![Review queue](docs/screenshots/13-review-queue.png) Review queue | ![Mobile workspace](docs/screenshots/14-mobile-workspace.png) Workspace at 390px |

More: [workspace overview](docs/screenshots/02-workspace-overview.png) · [reviews list](docs/screenshots/03-reviews.png) · [findings triage](docs/screenshots/07-findings-tab.png) · [review summary](docs/screenshots/08-review-summary.png) · [demo library](docs/screenshots/10-import-demo-library.png) · [settings](docs/screenshots/11-settings.png) · [how it works](docs/screenshots/12-how-it-works.png) · [mobile diff](docs/screenshots/15-mobile-diff.png) · [tablet dashboard](docs/screenshots/16-tablet-dashboard.png) · [light dashboard](docs/screenshots/17-light-theme-dashboard.png) · [light workspace](docs/screenshots/18-light-theme-workspace.png)

All screenshots show the running production build with the fictional `acme-labs/*` demo data. The demo findings come from the same local engine as real imports.

## Tech stack

| Area | Choice |
| --- | --- |
| UI | React 19, TypeScript 7 (strict), Vite 8 |
| Routing | React Router 7, one lazy chunk per page |
| State | Zustand for the reviews and settings stores |
| API validation | Zod schemas for GitHub responses |
| Charts and icons | Recharts (lazy chart chunk), Lucide |
| Styling | Hand-written CSS with design tokens in `src/styles/tokens.css` and `src/styles/app.css`; no UI framework |
| Tests | Vitest, React Testing Library, axe-core; oxlint for linting |
| Browser checks | Playwright scripts for cross-browser, keyboard, responsive and performance probes |

## How it is put together

```
src/
  lib/
    types.ts              domain model: PullRequest, ChangedFile, ReviewFinding, ReviewRecord, ...
    diff/parse.ts         unified-diff parser -> files -> hunks -> lines with old/new numbers
    diff/context.ts       unchanged gaps around hunks; slices full-file content for expansion
    github/url.ts         PR URL and owner/repo/number validation
    github/client.ts      GitHub REST client: Zod validation, pagination, cache, abort, typed errors
    review/rules.ts       23 deterministic rules
    review/engine.ts      runs applicable rules over added lines; findings and timing
    review/risk.ts        transparent triage score
    review/provider.ts    ReviewProvider interface (local engine now; a backend provider could implement it)
    review/language.ts    extension -> language map
    review/stress-fixtures.ts  deterministic large-PR fixtures for the performance probe
    report.ts             Markdown / JSON report builders and download helper
    storage.ts            versioned localStorage persistence, migrations, export/import
  state/                  Zustand stores: reviews (reviews, queue, activity) and settings
  components/             layout, ui, diff, findings, charts
  pages/                  one component per route, all lazy-loaded
  data/demo-prs.ts        five fictional demo pull requests with real unified diffs
docs/                     architecture, limitations, deployment, hardening report, walkthrough, screenshots, media
scripts/                  Playwright audit scripts and the social-card renderer
```

A review moves through the app like this:

1. `ImportPage` gets a `PullRequest` from the GitHub client, the demo library or the patch parser.
2. `useReviewsStore.startReview` runs `analyzePullRequest` over the changed files and stores a `ReviewRecord` in `localStorage`.
3. `WorkspacePage` renders the record. Finding status, notes, bookmarks, checklist and review status all go back through the store and are persisted.
4. `buildMarkdownReport` and `buildJsonReport` build the summary from the stored record.

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## How PR import works

DiffLens calls these public endpoints:

- `GET /repos/{owner}/{repo}/pulls/{number}` for the pull request metadata.
- `GET .../pulls/{number}/files?per_page=100&page=N`, paginated and capped at 10 pages or 300 files. When the cap is hit, the importer tells you the file list was truncated.
- `GET .../pulls/{number}/commits?per_page=100` for the timeline.
- `GET .../contents/{path}?ref={head}` only when you expand an unchanged gap; files over 1 MB are skipped.
- `GET /rate_limit` for the quota line on the import screen. This endpoint does not count against the quota.

Public repositories only, no token. Anonymous GitHub access allows 60 requests per hour per IP, so the import screen shows the live quota and reset time, and a rate-limited import shows the same reset time in its error.

Every response is parsed with Zod before it becomes an internal type. Failures become a typed `GitHubError` (`not-found`, `forbidden`, `rate-limited`, `network`, `validation`, `http`). Each request has a 15 s timeout and forwards an `AbortController`, so Cancel stops work in flight. Responses are cached in memory for 60 s to avoid spending quota on repeat views.

When something is missing, DiffLens says so. Files without patch data appear as unavailable with a link to GitHub. A failed commit fetch still lets the import finish. A failed full-file fetch leaves the gap collapsed with an inline error.

## How the diff parser works

`parseUnifiedDiff` reads a unified diff into files, hunks and lines. Each line gets its old-side and new-side line number from the hunk header: context lines advance both counters, removed lines advance only the old one, added lines advance only the new one. `parsePatch` wraps it for GitHub's header-less patch payloads.

The engine only reports findings on added lines, using their new-side number. The viewer renders the same number as the `data-line` attribute on the right-hand cell, so a finding marker and its source line match without a separate mapping step.

The parser handles renames, new and deleted files, binary markers, missing-newline markers and malformed input (reported as warnings, never thrown). `computeHunkGaps` works out the unchanged ranges before, between and after hunks; deleted files are skipped because their content is already in the diff as removals.

## How the review engine works

For each changed file, the engine parses the patch, keeps the added lines with their new-side numbers, picks the rules that apply to the file's language and runs them. Findings get a stable id from a hash of the review, rule, file, line and evidence, so re-running analysis keeps the statuses and notes you already set. `rulesRun` counts rule executions and `durationMs` comes from `performance.now()`.

| Category | Rules |
| --- | --- |
| Security | `eval`/`new Function`/`exec`, dangerous HTML sinks, hardcoded credentials, insecure `http://`, token in web storage, `target="_blank"` without `noopener`, `Math.random` near security values |
| Performance | JSON deep clone, sequential `await` in a loop, namespace import, heavy legacy dependency, synchronous XHR |
| Reliability | unguarded `JSON.parse`, empty `catch`, `parseInt` without a radix |
| Bug risk | assignment inside a condition, loose equality, comparison with `NaN` |
| Maintainability | TODO/FIXME markers, deep nesting |
| Style | `console` statements, `debugger`, `alert`/`confirm` |

Languages: JavaScript/TypeScript/JSX/TSX, Python, Java and markup, plus rules that run on any text file. The rule list, descriptions and limits are also on the in-app **How it works** page.

These are pattern heuristics over added lines. There is no data-flow analysis and no cross-file reasoning, so expect false positives and false negatives. Each finding shows a confidence level, and the UI says plainly that zero findings is not a clean bill of health.

## How the risk score is shown

`score = min(100, Σ severity weight)`, with blocker 40, high 15, medium 6, low 2 and info 0. False positives are left out. Levels: Minimal below 10, Low 10–24, Moderate 25–44, High 45–69, Critical 70 or more.

The workspace shows the count, weight and subtotal for each severity next to the formula, so the score can be checked. It is an attention indicator, not a probability of failure.

## Getting started

Requires Node 22+ and pnpm.

```bash
pnpm install
pnpm dev        # http://localhost:5173/FrontendProject-DIFFLENS/
pnpm build      # typecheck + production build into dist/
pnpm preview    # serve dist/ at http://localhost:4173/FrontendProject-DIFFLENS/
```

`pnpm build` only runs `tsc -b` and `vite build`. `scripts/render-og.mjs` re-renders the social card from `public/og-card.svg` with headless Chrome or Edge and is run by hand.

## Testing and quality checks

```bash
pnpm test       # Vitest — 103 tests in 15 files
pnpm typecheck  # tsc -b
pnpm lint       # oxlint src — zero warnings
pnpm build      # tsc -b && vite build
pnpm audit      # dependency audit
```

- Unit tests cover the diff parser, gap computation, GitHub URL validation, rules, risk scoring, reports, storage migrations and the stress fixtures.
- Mocked-fetch tests cover the GitHub client: payload normalization, pagination, cache, error mapping, commit refresh, file decoding and rate-limit parsing.
- Store tests cover `refreshCommits` (success, failure keeps stored data, non-GitHub rejection).
- Component tests cover gap expansion and the diff viewer's row keys.
- Integration tests cover the app shell: demo import, workspace tabs, split/unified switch, resolving a finding with persistence, command palette keyboard handling, invalid URL rejection, patch import, theme persistence and the 404 page.
- axe-core runs in tests on three pages. In a real browser, `scripts/a11y-audit.mjs` runs it over the routes, workspace tabs, command palette and light theme. The last run reported no serious or critical issues; two moderate heading-order notes remain.

With `pnpm preview` running you can also use the browser scripts:

```bash
node scripts/a11y-audit.mjs
node scripts/keyboard-journey.mjs
node scripts/cross-browser.mjs
node scripts/perf-probe.mjs
node scripts/responsive-shots.mjs <output-dir>
```

The cross-browser script drives installed Chrome and Edge. Firefox and WebKit were not available on the development machine, so those two are untested. Screen-reader output has not been tested with NVDA or similar.

## Performance notes

Every page is a lazy chunk, and Recharts loads only when a chart renders. The diff viewer is a small custom renderer with a per-line tokenizer, so there is no editor dependency. GitHub responses are cached for 60 s.

Measured with `scripts/perf-probe.mjs` on the development machine (Windows, Chrome headless, deterministic fixtures):

| Fixture | Files | Added lines | Findings | Engine time |
| --- | --- | --- | --- | --- |
| small | 5 | 25 | 2 | under 1 ms |
| medium | 50 | 672 | 38 | about 5–7 ms |
| large | 100 | 2025 | 139 | about 9–14 ms |
| stress | 250 | 6960 | 494 | about 36–50 ms |
| one huge file | 1 | 4000 | 524 | about 36–50 ms |

The engine is quick. Rendering is the limit: the viewer draws every row, so a single file with about 4,800 lines takes roughly 3 to 5 seconds to open. Pull requests up to 250 files open in about a second. Row virtualization is the first planned improvement.

Build output: entry chunk about 93 KB gzipped, the workspace chunk about 18.5 KB gzipped, the charts chunk about 130 KB gzipped, CSS about 8 KB gzipped.

## Security and privacy

- Imported code and finding text are rendered as React text nodes. There is no `dangerouslySetInnerHTML`, `eval` or `innerHTML` in app code.
- No tokens, credentials or analytics. Only public GitHub endpoints are called.
- Full-file content fetched for gap expansion stays in memory and is stripped before anything is written to `localStorage`.
- External links use `rel="noopener noreferrer"`; GitHub URLs are validated to `github.com`.
- Known gap: no Content-Security-Policy header is configured at the hosting layer.

## Deployment

DiffLens is live at **https://aliahasan399.github.io/FrontendProject-DIFFLENS/**.

The build uses the `/FrontendProject-DIFFLENS/` base path: Vite `base`, the router `basename`, and a base-aware `public/404.html` that sends deep links back to the app as `?p=…`, restored in `src/main.tsx` before the router mounts. Pushes to `main` run the **Deploy DiffLens to GitHub Pages** workflow: pnpm install, typecheck, lint, test, build, upload `dist/`, deploy with the official Pages actions.

Steps, a verification checklist, rollback and custom-domain notes are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). `vercel.json` and `public/_redirects` provide the same rewrites for other static hosts.

## Known limitations

- **Frontend-only.** Private repositories, GitHub webhooks, posting review comments and remote AI review are not implemented; each needs a server.
- **Public API quota.** 60 requests per hour per IP without a token. Pull requests with more than 300 files are truncated with a notice.
- **Heuristic engine.** Pattern rules over added lines only. It is not a static-analysis or security product.
- **Diff viewer.** No row virtualization; very large single files are slow to render. Syntax highlighting covers JS/TS/JSX/TSX, Python, JSON and CSS, and falls back to plain text elsewhere.
- **Persistence.** `localStorage` only, per browser profile. Clearing storage deletes reviews. Full-file context is intentionally not persisted.
- **Commit timeline.** Manual refresh, GitHub imports only.
- **Verification gaps.** Chrome and Edge were tested in a real browser; Firefox and WebKit were not. Screen-reader output is untested. A live GitHub import succeeded in the deployment check; the shared anonymous quota can still run out.

The full list is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Planned improvements

These are ideas, not features in this version:

- Row virtualization for large diffs.
- A server-side review provider implementing the existing `ReviewProvider` interface, with the local engine kept as the default.
- GitHub OAuth or a GitHub App for private repositories and posting comments.
- A Content-Security-Policy header at deployment.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): modules, data flow and design decisions.
- [docs/LIMITATIONS.md](docs/LIMITATIONS.md): what DiffLens does not do.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): GitHub Pages workflow, verification and rollback.
- [docs/PRODUCTION-HARDENING.md](docs/PRODUCTION-HARDENING.md): browser, accessibility and performance evidence from the hardening pass.
- [docs/ENGINEERING-WALKTHROUGH.md](docs/ENGINEERING-WALKTHROUGH.md): implementation decisions and interview-style questions.

## Promo clips

Two illustrative AI-generated motion clips live in `docs/media/`: `difflens-promo-assistant-a.mp4` (1280×720, 6 s) and `difflens-promo-assistant-b.mp4` (1344×768, 10 s). They were produced with the Arena.ai video arena and are generated visuals, not captures of the app. They are not embedded here because neither opens on a clean branded frame; the screenshots above are real captures of the running build.

## License

MIT. See [LICENSE](LICENSE).
