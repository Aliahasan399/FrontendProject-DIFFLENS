# DiffLens — Production Deployment (GitHub Pages)

**Production URL:** https://aliahasan399.github.io/FrontendProject-DIFFLENS/
**Repository:** https://github.com/Aliahasan399/FrontendProject-DIFFLENS
**Branch:** `main` · **Hosting:** GitHub Pages via GitHub Actions

DiffLens is a static, frontend-only Vite build. GitHub Pages serves it from the repository sub-path, so the app, the router and the 404 fallback are all configured for `/FrontendProject-DIFFLENS/`.

## How it is configured

| Piece | What it does |
| --- | --- |
| `vite.config.ts` | `base: '/FrontendProject-DIFFLENS/'` (override with `BASE_PATH`). Rewrites `/assets/*`, the favicon and module preloads; the same base is used in dev, preview and build. |
| `src/main.tsx` | `BrowserRouter basename={import.meta.env.BASE_URL}` so routes live under the base. Before mounting, it restores a `?p=` deep link written by `404.html` (stripping the base) and replaces the URL with the real path. |
| `public/404.html` | GitHub Pages fallback. Unknown paths receive this file; it redirects to `/FrontendProject-DIFFLENS/?p=<original path + query + hash>`. |
| `index.html` | Title, description, canonical, Open Graph/Twitter tags and an absolute OG image on the production URL. Favicon via `%BASE_URL%`. |
| `src/App.tsx` | The not-found page's "Back to overview" link uses `import.meta.env.BASE_URL` instead of `/`. |
| `.github/workflows/deploy-pages.yml` | Build + deploy workflow (details below). |
| `public/_redirects`, `vercel.json` | Equivalent SPA rewrites if the same `dist/` is ever hosted on Netlify or Vercel. |

There are no root-relative asset references left in the source (`/favicon.svg`, `/assets`, `/docs`); exports use `URL.createObjectURL` blobs, so downloads work under any base.

## GitHub Actions workflow

File: `.github/workflows/deploy-pages.yml`

- **Triggers:** `push` to `main` and `workflow_dispatch`.
- **Permissions:** `contents: read`, `pages: write`, `id-token: write`; concurrency group `pages`.
- **`build` job:** `actions/checkout@v4` → `pnpm/action-setup@v4` (pnpm 11) → `actions/setup-node@v4` (Node 22, pnpm cache) → `pnpm install --frozen-lockfile` → `pnpm typecheck` → `pnpm lint` → `pnpm test` → `pnpm build` → `actions/configure-pages@v5` → `actions/upload-pages-artifact@v3` with `path: dist`.
- **`deploy` job:** `needs: build`, environment `github-pages`, `actions/deploy-pages@v4`.

A failing typecheck, lint or test stops the pipeline; nothing is skipped or hidden.

## GitHub Pages settings (one-time)

Repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**. That is the only setting needed; do not pick "Deploy from a branch". The `github-pages` environment is created automatically the first time the workflow runs.

## Build commands

```powershell
pnpm install
pnpm typecheck    # tsc -b
pnpm lint         # oxlint src
pnpm test         # vitest run — 95 tests in 13 files
pnpm build        # tsc -b && vite build  → dist/
pnpm audit
```

`dist/` contains `index.html`, `assets/` (23 files, no source maps), `favicon.svg`, `404.html` and `_redirects`. Nothing else is uploaded.

## Deploying and verifying

1. Push to `main` (or run the workflow manually from **Actions → Deploy DiffLens to GitHub Pages → Run workflow**).
2. Wait for both `build` and `deploy` jobs to succeed.
3. Open https://aliahasan399.github.io/FrontendProject-DIFFLENS/ and check:
   - Dashboard renders with the demo library available; no console errors; no 404s for `/FrontendProject-DIFFLENS/assets/*` or `favicon.svg`.
   - Import a demo PR → workspace → **Files changed** (split/unified), finding markers, resolve a finding, **Review summary → Markdown** downloads a report.
   - Open a review URL directly (e.g. `/FrontendProject-DIFFLENS/reviews/acme-labs%2Fstorefront-web%23482`) and press **reload** — the workspace must render (404.html → `?p=` → restore).
   - `…/FrontendProject-DIFFLENS/reviews/new` shows the GitHub import form, live quota line (via `/rate_limit`) and the rate-limit error state if the anonymous quota is exhausted.
   - Resize to 390px / 768px / 1440px: no horizontal overflow.

## Routing and base-path behaviour

- App routes: `/`, `/reviews`, `/reviews/new`, `/reviews/:reviewId`, `/queue`, `/history`, `/analytics`, `/saved`, `/settings`, `/how-it-works` — all under `/FrontendProject-DIFFLENS/`.
- Client-side navigation uses the router basename; links never point at the domain root.
- Direct access / refresh on any nested route is handled by `public/404.html` + the `?p=` restore in `src/main.tsx` (runs before the router mounts, so the first render matches the route).

## Known deployment limitations

- Deep-link restore relies on JavaScript in `404.html`; without JS the fallback link opens the dashboard.
- The anonymous GitHub REST API allows 60 requests/hour per IP; the import screen shows the live quota and a clear rate-limit error. An exhausted quota is not a deployment failure.
- DiffLens remains a frontend-only app with a 23-rule heuristic engine: no private repositories, webhooks, comment posting or remote AI.
- Google Fonts are loaded from fonts.googleapis.com; the app falls back to system fonts if blocked.
- No custom domain is configured; canonical and OG URLs point at the GitHub Pages URL.

## Rollback

- **Workflow / config rollback:** revert the deploy commit on `main` (`git revert <sha>`) and push — the workflow redeploys the previous state. Or run the workflow on an earlier commit via **Actions → Run workflow** on a branch created from that commit.
- **Disable the site:** Settings → Pages → change Source away from GitHub Actions (or remove the `github-pages` environment deployment). The repository content is unaffected.
- **Assets:** the previous build is replaced atomically by `deploy-pages`; there is no separate asset store to clean up.
