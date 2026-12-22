# DiffLens — Production Hardening Report

Scope: the existing, deployed DiffLens at https://aliahasan399.github.io/FrontendProject-DIFFLENS/. Nothing was redesigned; this phase verified the production baseline, widened browser and accessibility coverage, measured large-pull-request behaviour with deterministic fixtures, added a raster social card, fixed the issues found, and re-deployed.

## 1. Baseline (before changes, commit `7c80ef9`)

- `pnpm typecheck` ✅ · `pnpm lint` ✅ (0 warnings) · `pnpm test` ✅ 95/95 in 13 files · `pnpm audit` ✅ no known vulnerabilities.
- Deployed site HTTP 200; workflow operational.
- Defects and gaps found while auditing:
  1. **React key warnings** in `DiffViewer`: gap rows and gap-note rows returned from `renderGap` / `renderGapNote` had no `key`. Reproduced with a 250-file stress fixture in the browser ("Each child in a list should have a unique key prop", `DiffViewer`). Demo PRs can produce the same warning — the earlier E2E checks simply did not collect console warnings on those screens.
  2. **Accessibility, light theme contrast**: `--accent #059669` gave 3.76:1 for white text on primary buttons and for accent text on white; `--danger #dc2626` on its tinted chip 4.27:1; severity chips 3.07–4.36:1.
  3. **Accessibility, keyboard**: `.finding-evidence` is a horizontally scrollable `<pre>` that could not receive focus (axe `scrollable-region-focusable`, serious); the command palette options were not reachable by Tab; the app had no skip link; the Dialog's focus effect re-ran on every parent render because `onClose` was recreated inline, so focus could be pulled back to the first dialog control.
  4. **Accessibility, moderate**: heading level jumped `h1 → h3` inside the command palette and the finding detail.
  5. **Social preview**: `og:image` was SVG; some platforms do not render SVG.
  6. **Cross-browser coverage**: only Chromium had been exercised. Firefox and WebKit are not installed and could not be downloaded (see §2).
  7. **Large-PR performance** had never been measured.

## 2. Browser compatibility

Tooling: Playwright 1.56.1 is a devDependency of DiffLens (`scripts/cross-browser.mjs`). It drives the locally installed browsers; no browser binaries are committed.

| Browser / engine | Version | Status | Workflows |
| --- | --- | --- | --- |
| Google Chrome (Chromium) | 159.0.8154.108 | **Tested, all passed** | dashboard, demo import, split/unified, file switch, gap hint, bookmark + resolve, queue, timeline, Markdown download, palette (Ctrl+K), theme switch, analytics/history/saved/how-it-works/reviews routes, deep-link + reload, 390/768/1440 overflow, 0 console errors |
| Microsoft Edge (Chromium) | 159.0.4402.72 | **Tested, all passed** | same journey, same results |
| Firefox | — | **Not tested — unavailable.** Playwright's Firefox 142 build is not installed; the download was attempted and did not complete on this machine. | — |
| WebKit (Safari engine) | — | **Not tested — unavailable.** Playwright WebKit build is not installed and was not downloaded. Safari itself does not exist on Windows. | — |

No Chromium-specific CSS or JS workarounds were needed. `prefers-reduced-motion`, `backdrop-filter` (with a solid background fallback) and `aspect-ratio` are standard; they remain unverified in Firefox/WebKit.

Note on Edge: the first run reported a console failure for `api.github.com/rate_limit` (an ad-blocker or extension context in that profile); the page handled it with the documented fallback and every functional step passed. Chrome reported no failed requests. (Font requests aborted by navigation were observed and ignored.)

## 3. Accessibility

Automated: `scripts/a11y-audit.mjs` runs axe-core (WCAG 2.0/2.1/2.2 A+AA + best-practice tags) against the production build — 9 routes, all 5 workspace tabs, finding detail, command palette, and the light theme on dashboard/analytics/settings/workspace (19 audits).

| Audit set | Before | After |
| --- | --- | --- |
| 9 top-level routes + 5 workspace tabs (dark) | 0 | 0 |
| Finding detail (dark) | 1 serious (evidence scroll region) + 1 moderate (heading order) | 0 serious; 1 moderate (heading order) |
| Command palette | 1 moderate (heading order) | 1 moderate (heading order) |
| Light theme: dashboard, analytics, settings, workspace | 4 serious contrast findings (17 nodes) | 0 |
| Serious/critical total | **5** | **0** |

Fixes:
- Light-theme tokens: `--accent #047857` (hover `#065f46`), `--danger #b91c1c`, severity shades `#b91c1c / #9a3412 / #92400e / #1d4ed8 / #475569`. White on accent now ≥ 5.0:1; severity chips ≥ 4.5:1 on their tinted backgrounds.
- `.finding-evidence` is focusable (`tabIndex=0`, `aria-label="Finding evidence"`, visible focus ring).
- Skip link "Skip to main content" is the first tab stop; activating it focuses `#main-content`.
- Command palette: `Tab` moves focus from the input to the highlighted option, `Enter`/`Space` activates it, `Tab`/`Shift+Tab` stay inside the dialog, `Esc` closes, and focus returns to the element that opened the palette.
- `Dialog`: `onClose` is read through a ref and updated in an effect; the focus capture/restore effect runs only on open/close; if another modal is open on top, the underlying dialog does not steal focus back.
- Main region stays focusable (`tabIndex=0`) so it can be scrolled from the keyboard (required by `scrollable-region-focusable`).

Keyboard-only journey (`scripts/keyboard-journey.mjs`, real key presses, no mouse): **17/17 checks passed** — skip link first stop + visible on focus + moves focus to main; Ctrl+K focuses input; ArrowDown/ArrowUp change selection; Enter opens; Esc closes; Tab reaches Demo library tab, a demo card, imports it, reaches the Findings tab; evidence region is focusable; theme radio toggles with Enter; Export dialog takes focus, Esc closes it.

Manual screen-reader check: **not performed.** NVDA is not installed on this machine and installing/setting up a screen reader was out of scope. The accessibility work above is automated axe + keyboard-only verification; no WCAG certification is claimed.

Additional: 200% zoom corresponds to a 720px CSS viewport, covered by the 768px responsive check (no overflow); `prefers-reduced-motion` rules were present before and are unchanged; both themes were checked for contrast by axe.

## 4. Large pull-request performance

Method: `scripts/perf-probe.mjs` starts a Vite dev server, loads the app in headless Chrome, imports the real engine/risk/stress-fixture modules and measures with `performance.now()` in the browser. Environment: Windows 11, Node 26.5, Chrome 159 headless, Intel i5-12400 class machine (no GPU used). Fixtures are deterministic (seed 42) and local-only (`src/lib/review/stress-fixtures.ts`).

| Fixture | Files | Added lines | Findings | Rule runs | Engine time (median of 3) | Risk score |
| --- | --- | --- | --- | --- | --- | --- |
| small | 5 | 25 | 2 | 78 | 0.6–0.9 ms | < 0.1 ms |
| medium | 50 | 672 | 38 | 625 | 4.7–7.2 ms | < 0.1 ms |
| large | 100 | 2025 | 139 | 1250 | 9.2–13.6 ms | < 0.1 ms |
| stress | 250 | 6960 | 494 | 3088 | 36–50 ms | < 0.1 ms |
| huge single file | 1 | 4000 (+800 removed, 2 hunks) | 524 | — | 36–50 ms | — |

Rendering measurements (same run, dev server; wall clock around the real UI):

| Step | Result |
| --- | --- |
| `startReview` on the 250-file stress PR (parse + analyze + persist) | ~33–60 ms |
| Workspace route ready (`h1` visible) | ~600–700 ms |
| Files tab ready, first file split view | ~1.1–1.3 s |
| Switching files in the explorer (5 clicks) | first ~0.27–0.37 s, then ~67–120 ms each |
| Toggle to unified on the stress PR | ~130–230 ms |
| Huge file (4812 lines): workspace → Files tab → split render | ~3.2–4.8 s |
| Huge file: switch to unified (4815 rows) | ~1.2–2.0 s |
| Huge file: jump scroll to bottom, two animation frames | 28–37 ms |

Bottleneck: the review engine is not the limit (≈ 40 ms for 250 files / 7000 added lines). The cost is React rendering every row of a very large diff: ~4800 rows in two panes take ~3–4 s to mount. Normal pull requests (up to 100 files in this fixture) open in about a second.

Optimisation made: the verified render defect was the React key warning on gap rows (which also indicates list reconciliation work on every render of a gap-heavy diff); gap and gap-note rows now carry their `gap.key`, and a component test asserts that split and unified views render gap rows without console errors. No virtualization, worker or cache was added — measurements do not justify the complexity for PRs up to 250 files, and the huge-file case is documented as a known limit.

Correctness: fixtures are tested for deterministic output, patch round-trip through the parser, stable file ordering and finding line validity (`src/test/stress-fixtures.test.ts`). No engine rule or risk formula was changed; finding counts and scores for the demo PRs are unchanged (existing engine/risk tests still pass).

## 5. Social card

- `public/og-card.png` — 1200 × 630 PNG, ~198 KB, rendered from the existing `public/og-card.svg` with headless Chrome (`scripts/render-og.mjs` style command; the SVG was first adjusted so the URL line no longer collides with the feature pills and the mark is cleaner).
- Visual inspection: PNG reviewed via Muse Ember 1.1 against the rendered image; reported crisp text, no overlap/clipping after the fix, ready as a social preview. The SVG is kept for vector use.
- Metadata in `index.html`: `og:type`, `og:url`, `og:title`, `og:description`, `og:image` (absolute PNG URL), `og:image:width 1200`, `og:image:height 630`, `og:image:type image/png`, `twitter:card summary_large_image`, `twitter:title/description/image`, `canonical`, favicon (`%BASE_URL%favicon.svg`), title. Verified in `dist/index.html` and on the live site after deployment.
- Not tested: how individual social platforms (LinkedIn, X, Slack) render the card — no preview was posted anywhere.

## 6. Reproduction

```powershell
pnpm install
pnpm typecheck; pnpm lint; pnpm test; pnpm build; pnpm audit
pnpm preview                       # http://localhost:4173/FrontendProject-DIFFLENS/
node scripts/a11y-audit.mjs        # axe over routes, tabs, palette, light theme
node scripts/keyboard-journey.mjs  # keyboard-only checks (Chrome)
node scripts/cross-browser.mjs     # Chrome + Edge (+ Firefox/WebKit when installed)
node scripts/perf-probe.mjs        # starts its own dev server; stress fixtures
node scripts/responsive-shots.mjs <outDir>   # 360–1920px screenshots + overflow report
```

The scripts need Playwright's installed browsers. `playwright` is a devDependency; run `pnpm exec playwright install firefox webkit` on a machine with a stable connection to enable those two engines.

## 7. Remaining limitations

- Firefox and WebKit were not tested (browser builds unavailable on this machine).
- Screen-reader output was not tested with NVDA or any assistive technology.
- Heading-order (moderate) remains in the command palette and finding detail because the dialog heading is `h2` and content starts at `h3`; changing the visual hierarchy was judged out of scope.
- Very large single files (~4800 lines) take 3–5 s to render; no virtualization yet.
- Social platforms were not asked to fetch the card; only the served PNG and metadata were verified.
- GitHub API quota was not consumed for this phase; the live import path is unchanged and covered by the previous deployment verification and mocked tests.
