# DiffLens

**See the risk behind every change.**

DiffLens is an interactive pull-request review workspace for frontend engineers. It imports a public GitHub pull request (or a patch file), shows the diff with expandable context, runs a local rule engine over the changed lines, and helps you triage findings, track a review, and export a summary — all in the browser.

It is a **frontend-only application**: there is no server. Reviews live in `localStorage`, and the only network calls go to the public GitHub REST API.

![DiffLens dashboard](docs/screenshots/01-dashboard.png)

## What problem it solves

Reviewing a pull request means answering a handful of questions quickly: what changed, which files deserve a closer look, what looks risky, where exactly, why, and what is still unresolved. DiffLens puts those answers in one workspace and makes the reasoning visible — every finding carries its rule, evidence, explanation and suggestion, and the risk score shows its arithmetic.

It is a triage aid for human review. It does not replace tests, human judgement, or dedicated static-analysis tools, and a clean run is not a guarantee that code is safe.

## Key features

- **PR importer** — public GitHub URL or owner/repo/number, with explicit loading and error states (invalid input, not found/private, rate limit, network, missing patch).
- **Demo library** — five fictional sample pull requests with real unified diffs, so the whole workflow can be explored offline.
- **Manual patch import** — upload a `.diff`/`.patch` or paste unified diff text, with a live preview.
- **Diff viewer** — side-by-side and unified modes, exact old/new line numbers, hunk headers, collapse/expand unchanged lines, expandable inter-hunk gaps (full file fetched on demand for GitHub imports), find-in-file, line markers for findings, copy path/diff.
- **Local review engine** — 23 deterministic rules across security, performance, reliability, bug risk, maintainability and style; each finding has evidence, explanation, suggestion, rule id and confidence.
- **Transparent risk score** — severity weights (blocker 40, high 15, medium 6, low 2, info 0), capped at 100, with a visible per-severity breakdown.
- **Review workspace** — finding statuses (addressed, resolved, false positive, save for later), notes, bookmarks, checklist, review status, focus mode, and a timeline that includes the PR's commits with manual refresh.
- **Analytics** — findings by severity, category and file, resolution ratio, change size, activity over time, and measured local analysis time.
- **Reports** — Markdown and JSON exports, copy-to-clipboard and print view.
- **Settings** — dark/light/system theme, code font size, default diff mode, reduced motion, line numbers, local data export/import/clear.

## Product screenshots

| | |
| --- | --- |
| ![Side-by-side diff](docs/screenshots/04-diff-split.png) Side-by-side diff with finding markers | ![Unified diff](docs/screenshots/06-diff-unified.png) Unified diff |
| ![Finding detail](docs/screenshots/05-finding-detail.png) Finding detail: evidence, why, suggestion | ![Analytics](docs/screenshots/09-analytics.png) Analytics from local review history |
| ![Review queue](docs/screenshots/13-review-queue.png) Review queue | ![Mobile workspace](docs/screenshots/14-mobile-workspace.png) Workspace at 390px |

More: [workspace overview](docs/screenshots/02-workspace-overview.png) · [reviews list](docs/screenshots/03-reviews.png) · [findings triage](docs/screenshots/07-findings-tab.png) · [review summary](docs/screenshots/08-review-summary.png) · [demo library](docs/screenshots/10-import-demo-library.png) · [settings](docs/screenshots/11-settings.png) · [how it works](docs/screenshots/12-how-it-works.png) · [mobile diff](docs/screenshots/15-mobile-diff.png) · [tablet dashboard](docs/screenshots/16-tablet-dashboard.png) · [light theme dashboard](docs/screenshots/17-light-theme-dashboard.png) · [light theme workspace](docs/screenshots/18-light-theme-workspace.png)

All screenshots are captures of the running production build with fictional demo data (`acme-labs/*` repositories). Demo findings are produced by the same local engine as real imports.

## Technology stack

- **React 19 + TypeScript 7** (strict) + **Vite 8**
- **React Router 7** (client-side routing; configure an SPA fallback when hosting)
- **Zustand** for state, **Zod** for validating GitHub API responses
- **Recharts** for charts (lazy-loaded), **Lucide** for icons
- **Vitest + React Testing Library** for unit, component and integration tests; **axe-core** for automated accessibility checks; **oxlint** for linting
- Custom CSS with design tokens (`src/styles/tokens.css`, `src/styles/app.css`) — no UI framework

## Architecture overview

```
src/
  lib/
    types.ts              domain model: PullRequest, ChangedFile, ReviewFinding, ReviewRecord, ...
    diff/parse.ts         unified-diff parser -> files -> hunks -> lines (old/new numbers)
    diff/context.ts       unchanged gaps around/between hunks; slices full-file content
    github/url.ts         PR URL + owner/repo/number validation
    github/client.ts      GitHub REST client: Zod validation, pagination, cache, abort, typed errors
    review/rules.ts       23 deterministic rules
    review/engine.ts      runs applicable rules over added lines, produces findings + timing
    review/risk.ts        transparent triage score
    review/provider.ts    ReviewProvider interface (local engine now; remote AI is an extension point)
    review/language.ts    extension -> language map
    report.ts             Markdown / JSON report builders, download helper
    storage.ts            versioned localStorage persistence, migrations, export/import
  state/                  Zustand stores (reviews, settings)
  components/             layout (shell, command palette, shortcut help), ui (dialog, toast),
                          diff (viewer, file explorer, tokenizer), findings, charts
  pages/                  one component per route, all lazy-loaded
  data/demo-prs.ts        fictional demo pull requests with real patches
docs/                     architecture, limitations, engineering walkthrough, screenshots, media
```

Data flow: `ImportPage` obtains a `PullRequest` (GitHub API, demo library or patch parser) → `useReviewsStore.startReview` runs `analyzePullRequest` and stores a `ReviewRecord` (findings, checklist, notes, bookmarks, timings) in `localStorage` → `WorkspacePage` renders the record and writes every mutation back through the store → `buildMarkdownReport` / `buildJsonReport` generate summaries from the stored record only.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the module table and design decisions.

## How the GitHub integration works

- **Endpoints:** `GET /repos/{owner}/{repo}/pulls/{number}`, `GET .../pulls/{number}/files?per_page=100&page=N` (paginated; capped at 10 pages / 300 files with a truncation notice), `GET .../pulls/{number}/commits?per_page=100`, `GET .../contents/{path}?ref={head}` (on-demand full file for gap expansion, ≤1 MB), and `GET /rate_limit` (free; does not consume quota).
- **Public repositories only, unauthenticated.** No token is requested, stored or bundled. Anonymous GitHub access is limited to 60 requests/hour per IP; the import screen shows the live quota and reset time, and the importer surfaces a dedicated rate-limit error with the reset time.
- **Validation:** every response is parsed with Zod before it becomes an internal type; malformed payloads raise a typed `GitHubError` (`not-found`, `forbidden`, `rate-limited`, `network`, `validation`, `http`).
- **Request hygiene:** 15 s timeout, `AbortController` support (cancel import; stale requests abandoned on unmount), and a 60 s in-memory cache so repeat views don't spend quota.
- **Degradation:** files without patch data (binary/large) are shown as unavailable with a link to GitHub, never fabricated; a failed commit fetch does not fail the import; a failed full-file fetch leaves the gap collapsed with an inline error.
- **Commits:** captured at import and listed in the workspace Timeline with a manual Refresh action (GitHub imports only). Failures keep the previously stored list.

## How the diff parser works

`parseUnifiedDiff` (and `parsePatch` for a single GitHub patch payload) reads standard unified diffs into files → hunks → lines. Each line carries its old-side and new-side line numbers from the hunk header, so a finding produced by the engine on an added line maps to the same `newLine` the viewer renders on the right-hand side. The parser tolerates renames, new/deleted files, binary markers, `\ No newline at end of file`, and malformed input (reported as warnings, never thrown). `computeHunkGaps` derives the unchanged ranges before, between and after hunks so the viewer can show their count and — when the full file is available — expand them inline (capped at 400 lines per gap). Deleted files are skipped because their whole content is already in the diff as removals.

## How the review engine works

The engine is deterministic and runs entirely in the browser. For each changed file it parses the patch, keeps only **added** lines with their new-side line numbers, picks the rules applicable to the file's language, and runs them. Findings get a stable id from a content hash, are deduplicated, and sorted by severity. `rulesRun` counts rule executions across files; `durationMs` is measured with `performance.now()`.

23 rules in six categories:

| Category | Rules |
| --- | --- |
| Security | `eval`/`new Function`/`exec`, dangerous HTML sinks, hardcoded credentials, insecure `http://`, token in web storage, `target="_blank"` without `noopener`, `Math.random` near security values |
| Performance | JSON deep clone, sequential `await` in a loop, namespace import, heavy legacy dependency, synchronous XHR |
| Reliability | unguarded `JSON.parse`, empty `catch`, `parseInt` without radix |
| Bug risk | assignment inside a condition, loose equality, comparison with `NaN` |
| Maintainability | TODO/FIXME markers, deep nesting |
| Style | `console` statements, `debugger`, `alert`/`confirm` |

Languages: JavaScript/TypeScript/JSX/TSX (`js-like`), Python, Java, markup, plus language-agnostic rules. The rule list, descriptions and limitations are also shown on the in-app **How it works** page.

**Limits:** these are pattern-based heuristics over added lines only. Expect false positives and false negatives. Each finding carries a confidence level, and the UI states that absence of findings does not mean code is secure.

## Risk scoring

`score = min(100, Σ severity weight)`, with blocker 40, high 15, medium 6, low 2, info 0; false-positive findings are excluded. Levels: Minimal (<10), Low (10–24), Moderate (25–44), High (45–69), Critical (≥70). The workspace shows the full per-severity breakdown and the formula, so the number can be audited rather than trusted. It is an attention indicator, not a probability of failure or a security rating.

## Security and privacy

- Imported source code and finding text are rendered as React text nodes; nothing is executed, and no `dangerouslySetInnerHTML`, `eval` or `innerHTML` is used in app code.
- No credentials, tokens or analytics. Only public unauthenticated GitHub endpoints are called.
- Full-file context fetched for gap expansion is held in memory only and stripped before anything is written to `localStorage`.
- External links open with `rel="noopener noreferrer"`.
- **Known gaps:** no Content-Security-Policy header is configured; there is no sandboxed rendering of third-party SVG (none is used); GitHub responses are trusted only after Zod validation but are not sanitized beyond rendering as text.

## Performance considerations

- **Route-level code splitting:** every page is a lazy chunk; Recharts loads only when Analytics/Dashboard charts render.
- **No editor dependency:** the diff viewer is a small custom renderer over parsed hunks, with a per-line tokenizer rather than a syntax-highlighting engine.
- **Caching:** GitHub GETs are cached in memory for 60 s; repeat commits refresh within that window does not spend quota.
- **Large diffs:** gaps are capped at 400 expanded lines, patches are capped at 300 files at import, and long lines wrap rather than clip. The viewer does **not** virtualize rows, so extremely large files will render all rows — a known limitation.
- Measured on the author's machine (production preview, cache disabled): dashboard FCP ≈ 0.7–0.9 s, ~270 KB transferred; workspace ≈ 156 KB; Analytics ≈ 262 KB (Charts chunk 130 KB gzipped). Build output: app entry ~127 KB gz, WorkspacePage ~18.5 KB gz, Charts ~130 KB gz, CSS ~8 KB gz. Lighthouse was not run locally (no local install; the CDN ESM build is not usable in a browser).

## Testing strategy

```bash
pnpm test       # vitest run — 95 tests in 13 files
pnpm typecheck  # tsc -b
pnpm lint       # oxlint src — zero warnings
pnpm build      # tsc -b && vite build
pnpm audit      # dependency audit
```

- **Unit tests** for the diff parser, gap computation, GitHub URL validation, review rules, risk scoring, report builders and storage/migrations.
- **Mocked-fetch tests** for the GitHub client: payload normalization, pagination, cache, error mapping, commit refresh, file-content decoding, rate-limit parsing.
- **Store tests** for `refreshCommits` (success, failure keeps stored data, non-GitHub rejection).
- **Component tests** for the diff viewer's gap expansion states.
- **Integration tests** for the app shell: demo import, workspace tabs, diff mode switch, resolving a finding with persistence, invalid URL rejection, patch import, theme persistence, 404.
- **Accessibility:** axe-core runs against the dashboard, import and settings pages (serious/critical violations fail); color contrast is excluded under jsdom and checked in the browser pass.
- **Manual browser pass** (EgoLite, production preview): all routes with zero console errors, keyboard palette/shortcuts, exports, light/dark themes, 360–1600px layouts without horizontal overflow.

## Getting started

Requires Node 22+ and pnpm.

```bash
pnpm install
pnpm dev        # dev server
pnpm build      # production build into dist/
pnpm preview    # serve the production build
```

## Live demo

DiffLens is deployed to GitHub Pages: **https://aliahasan399.github.io/FrontendProject-DIFFLENS/**

The build is configured for the `/FrontendProject-DIFFLENS/` base path (Vite `base`, router basename and a base-aware `404.html` deep-link fallback). Pushes to `main` run the **Deploy DiffLens to GitHub Pages** workflow (typecheck → lint → test → build → deploy). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the workflow, verification checklist, limitations and rollback steps. `vercel.json` and `public/_redirects` provide equivalent rewrites for other static hosts.

## Known limitations

- **Frontend-only:** private repositories, GitHub webhooks, posting review comments back to GitHub, and any remote AI review are not implemented — each needs a server to hold credentials or receive events.
- **Public API quota:** 60 requests/hour per IP unauthenticated; large PRs (more than 300 files) are truncated with a notice.
- **Heuristic engine:** pattern-based over added lines only; not a static-analysis or security product.
- **Diff viewer:** no row virtualization; syntax highlighting covers JS/TS/JSX/TSX, Python, JSON and CSS, falling back to plain text elsewhere.
- **Persistence:** `localStorage` only (per browser profile); clearing storage deletes reviews. Full-file context is intentionally not persisted.
- **Commit timeline:** manual refresh only, GitHub imports only.
- **Verification limits:** live GitHub happy-path import could not be re-verified in the last session because the shared anonymous quota was exhausted; it is covered by mocked tests. Cross-browser (Firefox/Safari) and screen-reader behaviour are not verified.

See [docs/LIMITATIONS.md](docs/LIMITATIONS.md) for details.

## Future possibilities

Secure GitHub OAuth for private repos, a server-side AI review provider behind the existing `ReviewProvider` interface, CI integration, publishing review comments, team collaboration, and row virtualization for very large diffs.

## Engineering walkthrough

[docs/ENGINEERING-WALKTHROUGH.md](docs/ENGINEERING-WALKTHROUGH.md) explains the implementation decisions and prepares answers to 26 interview questions about the actual code.

## Promo clips

Two illustrative AI-generated motion clips (Arena.ai video arena) are kept in `docs/media/` as presentation extras: `difflens-promo-assistant-a.mp4` (1280×720, 6 s) and `difflens-promo-assistant-b.mp4` (1344×768, 10 s). Both are H.264 MP4 and were verified to decode cleanly. They contain generated visuals, not captures of the running app; the screenshots above are the real product. They are intentionally not embedded in this README because neither clip opens on a clean branded title frame.

## License

MIT — see [LICENSE](LICENSE).
