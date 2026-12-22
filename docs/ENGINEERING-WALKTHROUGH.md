# DiffLens — Engineering Walkthrough

This document prepares you to explain DiffLens in a technical interview. Everything here describes the code as it exists in this repository; file paths are given so you can point to the real thing.

---

## A. Project overview

**What it does.** DiffLens imports a public GitHub pull request (or a patch file, or one of five demo PRs), renders the diff in split or unified mode, runs a local rule engine over the added lines, and turns the results into a triage workspace: findings with evidence, explanations and suggestions; a transparent risk score; notes, bookmarks, a checklist, a queue and a timeline; analytics; and Markdown/JSON reports.

**Why I built it.** A code review starts with a pile of questions: what changed, which file matters, what looks risky, where exactly, why, and what is still open. Existing tools answer one of those well; I wanted one workspace that answers all of them and is honest about how confident it is. Building it frontend-only also forced interesting engineering: a diff parser with exact line mapping, a deterministic analysis engine, API resilience without a backend, and accessibility for a dense developer UI.

**Scope statement to use in interviews.** "DiffLens is a frontend-only review workspace with a deterministic heuristic engine — 23 pattern-based rules over added lines. It is a triage aid, not an AI security product; a clean run is not a guarantee."

---

## B. Architecture

- **Stack:** React 19 + TypeScript 7 (strict) + Vite 8, React Router 7, Zustand, Zod, Recharts, Lucide, custom CSS tokens. Tests: Vitest + React Testing Library + axe-core. Lint: oxlint.
- **Layers:**
  - `src/lib/` — pure domain logic, no React: diff parsing (`diff/parse.ts`, `diff/context.ts`), GitHub client (`github/client.ts`, `github/url.ts`), review engine (`review/rules.ts`, `review/engine.ts`, `review/risk.ts`, `review/provider.ts`), reports (`report.ts`), storage (`storage.ts`), types (`types.ts`).
  - `src/state/` — two Zustand stores: `reviews.ts` (reviews, queue, activity, mutations) and `settings.ts` (theme, font size, diff mode, motion).
  - `src/components/` — layout (shell, command palette, shortcut help), ui (dialog, toast, bits), diff (viewer, file explorer, tokenizer), findings, charts.
  - `src/pages/` — one component per route, all lazy-loaded through `React.lazy` in `App.tsx`.
- **Service boundary:** pages never call `fetch` directly. GitHub access is isolated in `src/lib/github/client.ts`; everything else works on the normalized `PullRequest` type. That is what makes the demo library and patch import first-class: they produce the same `PullRequest` shape.
- **Extension point:** `ReviewProvider` (`src/lib/review/provider.ts`) abstracts the analysis engine; `LocalRuleEngineProvider` is the working implementation. A remote AI provider would implement the same interface behind a server.

## C. Diff parser

- **Input:** standard unified diff text. `parseUnifiedDiff` (multi-file) and `parsePatch` (one file, as returned by GitHub's `pulls/{n}/files` API) produce `ParsedDiffFile` objects: `hunks[]`, each with `oldStart/oldLines/newStart/newLines` and `lines[]`.
- **Line numbers:** every `DiffLine` carries `oldLine` and `newLine` (1-based, `null` where the line does not exist on that side). They are assigned incrementally from the hunk header while reading markers (`+`, `-`, space).
- **Why it matters:** the review engine only reports findings on **added** lines with their `newLine`. The viewer renders the same `newLine` on the right pane, so a finding's marker and `data-line` match the source line by construction. There is no separate "map the finding" step that could drift.
- **Robustness:** renames (`rename from/to`), new/deleted files, binary markers, `\ No newline at end of file`, and malformed lines are handled; malformed input produces warnings instead of throwing.
- **Gaps:** `computeHunkGaps` derives the unchanged ranges before, between and after hunks. With no file content only the count is shown; when the head file is available the gap slices its lines for expansion (capped at 400 lines). Deleted files are skipped — their whole content is already in the diff as removals.

## D. GitHub API

- **Endpoints:** `GET /repos/{o}/{r}/pulls/{n}` (metadata), `.../files?per_page=100&page=N` (paginated, up to 10 pages / 300 files, truncation flagged), `.../commits?per_page=100`, `.../contents/{path}?ref={head}` (full file for gap expansion, ≤1 MB, base64-decoded as UTF-8), `GET /rate_limit` (free quota check).
- **Validation:** every JSON payload goes through a Zod schema (`prSchema`, `fileSchema`, `commitSchema`); a shape mismatch throws `GitHubError('validation')` rather than letting `undefined` propagate.
- **Errors:** `GitHubError` has a `kind` (`not-found`, `forbidden`, `rate-limited`, `network`, `validation`, `http`), an optional HTTP status and a `rateLimitReset` timestamp parsed from `x-ratelimit-reset`. The importer maps each kind to a specific message; 403 with `remaining=0` or a "rate limit" message is classified as `rate-limited`.
- **Pagination:** loop until a page has fewer than 100 items or the caps are hit; `filesTruncated` drives a user-facing notice.
- **Caching:** a module-level `Map` with a 60 s TTL keyed per resource (`pr:`, `commits:`, `file:`); `clearGitHubCache()` exists for tests.
- **Abort and timeouts:** each request wraps `fetch` in an `AbortController` with a 15 s timeout and forwards the caller's signal. The importer owns a controller so Cancel aborts in-flight work; components abort on unmount.
- **Rate limit:** the import screen polls `/rate_limit` and shows remaining/limit plus reset time with a manual refresh; the importer shows the dedicated error with reset time when a request is limited.
- **Degradation:** commits are supplementary (a failure keeps the PR without commits); full-file fetch failures leave the gap collapsed with an inline error; files without patches are shown as unavailable with a GitHub link.

## E. Review engine

- **Flow:** `analyzePullRequest(reviewId, files)` parses each file's patch, keeps added lines with new-side numbers, picks rules whose `languages` match the file's language (from `languageFromPath`), runs each rule's `check(ctx)`, and turns drafts into findings.
- **23 rules in six categories:** security (eval/new Function/exec, dangerous HTML sinks, hardcoded credentials, insecure http, token in web storage, target=_blank without noopener, Math.random near security values), performance (JSON deep clone, sequential await in a loop, namespace import, heavy legacy dependency, sync XHR), reliability (unguarded JSON.parse, empty catch, parseInt without radix), bug risk (assignment in condition, loose equality, NaN comparison), maintainability (TODO/FIXME, deep nesting), style (console, debugger, alert/confirm).
- **Finding shape:** id (`f_` + FNV-1a hash of `reviewId|ruleId|file|line|evidence` — stable across re-runs), rule id/name, category, severity, confidence, title, description, why, evidence, suggestion, tradeoffs, docs URL, status.
- **Deduplication and ordering:** findings are deduplicated and sorted by severity; `stats` reports files inspected, rule executions and measured duration (`performance.now()`).
- **Risk score:** `min(100, Σ weight)` with blocker 40, high 15, medium 6, low 2, info 0; false positives excluded. Levels: Minimal <10, Low 10–24, Moderate 25–44, High 45–69, Critical ≥70. The UI shows the per-severity table and the formula so the score can be audited.
- **Honest limits:** pattern heuristics over added lines only, no data-flow or taint analysis, no cross-file reasoning, no type checking. Expect false positives/negatives; every finding carries confidence; the UI says absence of findings is not a clean bill of health.

## F. State management

- **Zustand over Context** for the reviews store: many components read different slices; selectors avoid re-rendering the whole tree on every keystroke in a note.
- **Mutations:** `startReview`, `reanalyze` (keeps manual statuses for findings that still match by `ruleId|file|line|evidence`), `setFindingStatus`, `setFindingNote`, `toggleChecklistItem`, `addNote`, `toggleBookmark`, `enqueue`, `refreshCommits`, `loadFileContext`. Every mutation goes through a single `persist()` helper that writes `difflens.reviews.v2` and records a `lastSaveError` on quota failure.
- **Persistence:** `storage.ts` owns versioned keys (`SCHEMA_VERSION = 2`), `migrateReviews` (drops malformed records, rejects newer versions), quota-aware save results, and export/import payloads. `localStorage` only — no IndexedDB.
- **Full-file context:** `loadFileContext` stores fetched head content in the in-memory store entry, and `withoutFileContext` strips it from the persisted snapshot so `localStorage` cannot blow its quota. After a reload gaps fall back to counts until re-fetched.
- **Settings:** separate store; theme applied to `<html data-theme>`, reduced motion to `data-motion`; export/import/reset all go through it.
- **UI state** (tabs, filters, selected finding, focus mode) stays local to `WorkspacePage`; deep links (`?file=`, `?finding=`) are applied during render and then stripped from the URL.

## G. Performance

- **Route-level code splitting:** every page is `React.lazy`; the entry chunk is ~127 KB gzipped, `WorkspacePage` ~18.5 KB gz, the Recharts `Charts` chunk ~130 KB gz loads only when a chart renders.
- **Chart lazy loading:** charts are isolated in `components/charts/Charts.tsx`, so Analytics and Dashboard pay for Recharts and nothing else does.
- **No editor dependency:** the diff viewer renders parsed hunks directly; a per-line tokenizer replaces a full syntax-highlighting engine.
- **Request hygiene:** 60 s cache prevents duplicate GitHub GETs; one controller per import; gap expansion fetches a file at most once per review (in memory).
- **Large diffs:** gaps capped at 400 expanded lines, 300 files per import, long lines wrap. **Not virtualized:** every visible row is rendered; a multi-thousand-line file will be slow. That is the known scaling limit and the first thing I would add next (windowing the row list).

## H. Accessibility

- **Semantics:** `aside` with `aria-label`, `nav`, `main#main-content`, `header`, `section` with `aria-labelledby`, real `button`/`a`/`input` elements, `role="tablist"`/`tab` on the workspace and import tabs, `role="dialog"` with `aria-modal` and labelled title, `role="status"` toasts, `role="alert"` for errors.
- **Keyboard:** Ctrl/Cmd+K opens the command palette (arrow keys move, Enter navigates, Esc closes, focus returns to the trigger); `?` opens the shortcut sheet; Ctrl/Cmd+B toggles the sidebar; `j`/`k` jump between findings; `f` toggles focus mode; `/` opens find-in-file, `n`/`N` cycle matches.
- **Focus:** visible `:focus-visible` outline on every interactive element; the main region is focusable (`tabIndex={0}`) so route changes can be reached; the palette restores focus on close.
- **Severity is never colour alone:** each severity has a shape (square, diamond, circle, triangle, dash) plus a text label.
- **Motion:** `prefers-reduced-motion` and the in-app `data-motion="reduced"` setting collapse animations and transitions to ~0 ms.
- **Charts:** each chart is wrapped in `role="img"` with an `aria-label` that spells out the data as a sentence, and the same summary is visible text below.
- **Testing:** `src/test/a11y.test.tsx` runs axe-core against the dashboard, import and settings pages; serious/critical violations fail the test. Colour contrast is disabled under jsdom (no layout engine) and was checked in the browser pass. Screen-reader output has not been tested with a real assistive technology.

## I. Security decisions

- **Imported code is data, never code.** Diffs, file contents and finding text are rendered through React text nodes (`<code>`, spans from the tokenizer). There is no `dangerouslySetInnerHTML`, `eval`, `new Function`, or `innerHTML` anywhere in app code — the only occurrences in the repository are rule patterns and strings inside the fictional demo PRs.
- **No credentials.** No tokens, no auth headers, no `.env` secrets; the app only calls public unauthenticated GitHub endpoints. Private repositories are explicitly out of scope rather than half-supported.
- **Full-file context is memory-only.** Fetched head content can be large; persisting it would blow the `localStorage` quota and leave source code on disk longer than needed. It is stripped from every persisted snapshot.
- **External links:** every `target="_blank"` carries `rel="noopener noreferrer"`; GitHub URLs are validated to `github.com` with a strict owner/repo charset before any request.
- **Known gaps:** no CSP header is configured, and GitHub payloads are trusted after Zod shape validation but not sanitized beyond text rendering. A production deployment should add a CSP.

## J. Engineering trade-offs

| Decision | Why | What it costs |
| --- | --- | --- |
| **Custom React diff renderer instead of Monaco** | GitHub returns partial patches, not files; rendering parsed hunks keeps old/new line mapping exact, avoids shipping an editor and its workers, and keeps the bundle small. | No built-in code folding, search highlighting or virtual scrolling; I wrote the tokenizer and find-in-file myself. |
| **Frontend-only** | Zero infra, no secrets to protect, works offline with demos and patches, and a reviewer can try it instantly. | No private repos, webhooks, comment posting, or server-side AI; the `ReviewProvider` interface marks where a backend would plug in. |
| **Heuristic engine instead of an LLM** | An API key cannot be kept secret in browser-delivered code, and a deterministic engine is explainable, testable and free. | Limited detection quality; pattern rules over added lines only. |
| **Full-file context in memory** | Keeps `localStorage` under quota and avoids persisting fetched source code. | After a reload, gaps show counts until the file is re-fetched (one request). |
| **No row virtualization yet** | Simplicity for the common case and exact line mapping are easy to reason about with a plain table. | Very large diffs render many rows; the caps (300 files, 400 gap lines) keep the worst case bounded but not free. |
| **Single combined line-number gutter in unified view** | A unified diff is read as one column; two gutters wasted half the width. | Unified tables use auto layout and wrap long lines instead of clipping. |

## K. Interview questions (with model answers)

**1. Walk me through what happens when a user imports a GitHub PR.**
`ImportPage` validates the URL (`parseGitHubPrUrl`), creates an `AbortController`, and calls `fetchPullRequest(owner, repo, number, signal)`. The client fetches the PR metadata, paginates `/files` in pages of 100 up to 300 files, then fetches `/commits` (failure here is tolerated). Each response is Zod-parsed and normalized into a `PullRequest`. `useReviewsStore.startReview` runs `analyzePullRequest` over the files and persists a `ReviewRecord` to `localStorage`; the page navigates to `/reviews/{id}`.

**2. How do you guarantee a finding points at the right line?**
Findings are created only from added lines, using the `newLine` assigned by the parser from the hunk header. The viewer renders the same `newLine` as `data-line` on the right-side cell. There is no separate mapping table, so the two cannot disagree. Unit tests assert the parser's numbering, and the workspace jumps with `[data-line="N"]`.

**3. How does the diff parser handle a hunk header like `@@ -10,6 +12,8 @@`?**
It stores `oldStart=10, oldLines=6, newStart=12, newLines=8`. Lines are then numbered incrementally: context lines advance both counters, `-` lines advance the old counter only, `+` lines advance the new counter only. The header is kept verbatim for display and for re-synthesizing copied diff text.

**4. What happens to a file GitHub returns without a patch?**
The client keeps the file with `patch: undefined`. The viewer shows a "No patch available" state with a link to GitHub and the engine skips it. The importer also shows a toast counting files without patch data. Nothing is fabricated.

**5. How does pagination work and where does it stop?**
`/files` is requested with `per_page=100&page=N` until a page returns fewer than 100 items, or 10 pages (1000 items) are read, or 300 files have been collected. If a cap stops the loop early, `filesTruncated` is true and the importer tells the user the list was capped.

**6. How do you handle GitHub rate limits?**
403 responses with `x-ratelimit-remaining: 0` or a "rate limit" message, and all 429s, become `GitHubError('rate-limited')` with the reset timestamp. The importer renders a dedicated error with the reset time. Separately, the import screen calls `/rate_limit` (which does not consume quota) to show live remaining/limit and a refresh button.

**7. Why Zod, and what happens on an unexpected payload?**
GitHub's JSON is external input; Zod validates the exact fields I rely on and fills defaults (e.g. `additions: 0`). A schema mismatch throws `GitHubError('validation')` so the UI shows an error instead of crashing on `undefined`.

**8. How does AbortController flow through the importer?**
One controller per import is stored in a ref. Cancel calls `abort()`, which the client forwards to `fetch` (and to the 15 s timeout controller). The catch block recognizes `AbortError` and returns to idle without showing an error. Abandoned component work also aborts on unmount.

**9. Why is the commit list "supplementary"?**
The PR is still reviewable without commits; the timeline would just be empty. So the commit fetch is wrapped in try/catch, and the record gets `commits: undefined` plus no `commitsFetchedAt`. The Timeline shows "No commit data" and a Refresh button that calls `refreshCommits` and surfaces any error inline.

**10. How does the manual commit refresh avoid wasting quota?**
`fetchPullRequestCommits` goes through `apiGet` with a 60 s cache keyed by `commits:owner/repo#n`, so repeated refreshes inside a minute reuse the cached list. The button disables while in flight, and the store action keeps the old list if the request fails.

**11. How does full-file gap expansion work, and why is the content not persisted?**
`computeHunkGaps` derives before/between/after gaps from hunk ranges. When the head file isn't loaded, the gap shows a "Load N unchanged lines" button that calls `loadFileContext`, which fetches `/contents/{path}?ref={head}` (≤1 MB, base64 → UTF-8), stores the text in memory, and re-renders the gap with real lines (capped at 400). `withoutFileContext` strips it from every persisted snapshot so `localStorage` quota is safe and fetched source doesn't linger on disk.

**12. Why skip gap expansion for deleted files?**
A deleted file's diff already contains every removed line; there is nothing unchanged to expand, and its head revision doesn't exist. `loadFileContext` returns false for `status === 'removed'` and `computeHunkGaps` returns empty gaps.

**13. What does the review engine actually analyze?**
Only added lines of each changed file, with their new-side line numbers, and only rules whose `languages` include the file's language. `rulesRun` counts rule executions across files; `durationMs` is `performance.now()` around the run.

**14. How is the risk score computed and why is it defensible?**
`min(100, Σ weight)` with blocker 40, high 15, medium 6, low 2, info 0; false positives excluded. Levels are thresholds on that number. The workspace shows the per-severity count, weight and subtotal plus the formula string, so anyone can recompute it. It is labelled a triage indicator, not a probability.

**15. What is the finding id and why does it matter?**
`f_` + FNV-1a hash of `reviewId|ruleId|filePath|line|evidence`. Re-running analysis produces the same id for the same finding, so `reanalyze` can preserve the user's status and note by matching the same key. Without it, every re-run would reset triage state.

**16. How does re-analysis keep manual work?**
`reanalyze` builds a map from `ruleId|filePath|line|evidence` to the previous finding, then copies `status` and `note` onto the newly produced findings that match. Findings that no longer exist disappear; new ones start as `open`.

**17. What is in localStorage and how is schema versioning handled?**
`difflens.reviews.v2` holds `{schemaVersion, savedAt, reviews, queue, activity}` and `difflens.settings.v2` holds preferences. `migrateReviews` accepts older versions, drops entries without a `pullRequest`, and rejects versions newer than 2. Saves return `{ok}` or `{ok:false, error}`; a quota error surfaces as `lastSaveError`.

**18. Why Zustand instead of Context or Redux?**
The reviews store has many independent readers; Zustand selectors let each component subscribe to just its slice, and actions live next to state without boilerplate. Context would re-render every consumer on any change; Redux would add ceremony for a single-user local app.

**19. How did you make the workspace usable at 390px?**
Below 980px the layout collapses to one column with an icon-only sidebar; below 640px the top bar collapses search to an icon, the workspace toolbar wraps, tabs scroll horizontally, the diff falls back to unified with wrapping lines, and stat cards become 2×2. Long code lines wrap instead of clipping.

**20. What accessibility work did you do, and what is not verified?**
Semantic landmarks and native controls, tab semantics, labelled dialogs with focus return, keyboard shortcuts and a command palette, visible focus rings, severity by shape and text, reduced-motion support, chart summaries as `role="img"` labels. axe-core runs in tests on three pages; contrast was checked in the browser. Not verified: real screen-reader output and non-Chromium browsers.

**21. Why not Monaco or CodeMirror for the diff view?**
They ship an editor (hundreds of KB plus workers) and are built for editing files, not rendering partial patches with review annotations. The viewer only needs to display lines with numbers and markers, so a ~10 KB custom renderer over parsed hunks was enough and kept line mapping explicit.

**22. How do you keep the bundle small?**
Route-level `React.lazy` for every page, charts isolated in one lazy chunk, no editor dependency, Lucide icons tree-shaken per import, and a per-line tokenizer instead of a highlighting engine. Entry is ~127 KB gzipped; the workspace chunk ~18.5 KB gzipped.

**23. What breaks first at scale?**
Very large diffs: the viewer renders every row (no virtualization), so a multi-thousand-line file will be slow. The 300-file import cap and 400-line gap cap bound the worst case but don't make rendering free. Next step would be windowing the row list.

**24. How is untrusted content kept safe?**
Imported code, file contents and finding text are rendered as React text nodes — no `dangerouslySetInnerHTML`, no `eval`, no `innerHTML` in app code. URLs are validated to github.com; external links use `rel="noopener noreferrer"`. The remaining gap is a missing CSP header.

**25. If you had one more week, what would you build?**
Row virtualization for large diffs, a CSP header and deployment hardening, and a server-side `ReviewProvider` implementing the existing interface for an AI pass — keeping the local engine as the default so the app still works offline.

**26. How do you know the code still works after changes?**
`pnpm typecheck`, `pnpm lint` (zero warnings), `pnpm test` (95 tests in 13 files: parser, gaps, rules, risk, reports, storage, GitHub client with mocked fetch, store actions, component tests, integration, axe), `pnpm build`, `pnpm audit`, plus a browser pass over routes, exports, themes and breakpoints on the production preview.

---

## Quick reference

| File | What to point at |
| --- | --- |
| `src/lib/diff/parse.ts` | unified diff → hunks → numbered lines |
| `src/lib/diff/context.ts` | unchanged gaps + slicing full-file content |
| `src/lib/github/client.ts` | Zod schemas, pagination, cache, abort, errors |
| `src/lib/review/rules.ts` | 23 rules, `ALL_RULES`, `rulesForLanguage` |
| `src/lib/review/engine.ts` | added-lines extraction, finding ids, dedupe, stats |
| `src/lib/review/risk.ts` | weights, levels, formula |
| `src/state/reviews.ts` | mutations, persistence, `refreshCommits`, `loadFileContext` |
| `src/components/diff/DiffViewer.tsx` | split/unified rows, gaps, markers, find |
| `src/test/github/client.test.ts`, `src/state/reviews.test.ts` | mocked API and store tests |
| `src/test/a11y.test.tsx` | axe-core pages |
