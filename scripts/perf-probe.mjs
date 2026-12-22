// Deterministic large-PR performance probe for DiffLens.
//
// Usage (run from the project root; the probe starts its own Vite dev server):
//   node scripts/perf-probe.mjs
//
// Phase A measures the pure review engine on synthetic fixtures. Phase B
// renders the real workspace with a large fixture (parsing + React rendering
// in split and unified modes). Nothing leaves the machine.
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { port: 0, strictPort: false } })
await server.listen()
const address = server.httpServer.address()
const port = typeof address === 'object' && address ? address.port : 4173
const base = `http://localhost:${port}/FrontendProject-DIFFLENS/`
console.log('vite dev server on', base)

async function launch() {
  const attempts = [
    ['chromium', () => chromium.launch({ channel: 'chrome', headless: true })],
    ['firefox', () => firefox.launch({ headless: true })],
    ['webkit', () => webkit.launch({ headless: true })],
  ]
  for (const [name, fn] of attempts) {
    try {
      const browser = await fn()
      return { name, browser }
    } catch {
      // try the next engine
    }
  }
  throw new Error('No usable Playwright browser found')
}

const { name, browser } = await launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const consoleErrors = []
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 160)) })
page.on('pageerror', (err) => consoleErrors.push('pageerror: ' + String(err.message).slice(0, 160)))

await page.goto(base, { waitUntil: 'networkidle' })
await page.waitForSelector('h1')

// ---- Phase A: pure engine timings ----
const results = await page.evaluate(async () => {
  const root = '/FrontendProject-DIFFLENS/src/lib/review/'
  const engine = await import(root + 'engine.ts')
  const risk = await import(root + 'risk.ts')
  const fixtures = await import(root + 'stress-fixtures.ts')
  const out = {}
  for (const size of ['small', 'medium', 'large', 'stress']) {
    const pr = fixtures.makeStressPullRequest(size)
    engine.analyzePullRequest(pr.id, pr.files.slice(0, Math.min(5, pr.files.length)))
    const samples = []
    let last
    for (let i = 0; i < 3; i += 1) {
      const t0 = performance.now()
      const result = engine.analyzePullRequest(pr.id, pr.files)
      const t1 = performance.now()
      risk.calculateReviewRisk(result.findings)
      const t2 = performance.now()
      samples.push({ analyzeMs: +(t1 - t0).toFixed(1), riskMs: +(t2 - t1).toFixed(1) })
      last = result
    }
    const added = pr.files.reduce((s, f) => s + f.additions, 0)
    out[size] = {
      files: pr.files.length,
      addedLines: added,
      findings: last.findings.length,
      rulesRun: last.stats.rulesRun,
      medianAnalyzeMs: samples.map((s) => s.analyzeMs).sort((a, b) => a - b)[1],
      medianRiskMs: samples.map((s) => s.riskMs).sort((a, b) => a - b)[1],
      samples,
    }
  }
  const huge = fixtures.makeHugeFile(4000)
  const t0 = performance.now()
  const r = engine.analyzePullRequest('local/huge#0', [huge])
  const t1 = performance.now()
  out.hugeFile = { addedLines: huge.additions, totalLines: huge.additions + huge.deletions, findings: r.findings.length, analyzeMs: +(t1 - t0).toFixed(1) }
  return out
})

console.log('browser:', name)
console.log('ENGINE:', JSON.stringify(results))

// ---- Phase B: render the real workspace with the stress fixture ----
const injected = await page.evaluate(async () => {
  const fixtures = await import('/FrontendProject-DIFFLENS/src/lib/review/stress-fixtures.ts')
  const store = await import('/FrontendProject-DIFFLENS/src/state/reviews.ts')
  const pr = fixtures.makeStressPullRequest('stress')
  const payload = {
    ...pr,
    source: 'patch',
    author: 'local',
    state: 'open',
    baseBranch: 'main',
    headBranch: 'stress',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    additions: pr.files.reduce((s, f) => s + f.additions, 0),
    deletions: pr.files.reduce((s, f) => s + f.deletions, 0),
    changedFiles: pr.files.length,
    htmlUrl: '',
  }
  const t0 = performance.now()
  store.useReviewsStore.getState().startReview(payload)
  const t1 = performance.now()
  return { id: payload.id, startReviewMs: +(t1 - t0).toFixed(1), files: pr.files.length }
})
console.log('STORE:', JSON.stringify(injected))

const enc = encodeURIComponent(injected.id)
const navStart = Date.now()
await page.goto(`${base}reviews/${enc}`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('h1', { timeout: 60000 })
const workspaceReadyMs = Date.now() - navStart
await page.click('button[role="tab"]:has-text("Files changed")')
await page.waitForSelector('.diff-split, .diff-unified', { timeout: 60000 })
const filesTabMs = Date.now() - navStart
const firstSplit = await page.evaluate(() => ({
  rows: document.querySelectorAll('.diff-pane tbody tr').length,
  cells: document.querySelectorAll('.diff-cell').length,
}))
console.log('WORKSPACE:', JSON.stringify({ workspaceReadyMs, filesTabMs, firstSplit }))

// File switching: click through 5 files and time each (two animation frames).
const switchTimes = await page.evaluate(async () => {
  const buttons = [...document.querySelectorAll('.workspace-col button')].filter((b) => /\+\d+\s*-\d+/.test(b.textContent || ''))
  const times = []
  for (let i = 0; i < Math.min(5, buttons.length); i += 1) {
    const t0 = performance.now()
    buttons[i].click()
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    times.push(+(performance.now() - t0).toFixed(1))
  }
  return times
})
console.log('FILE SWITCH ms:', JSON.stringify(switchTimes))

// Toggle unified + time
const tUni0 = Date.now()
await page.click('button:has-text("Unified")')
await page.waitForSelector('.diff-unified', { timeout: 60000 })
const unifiedMs = Date.now() - tUni0
const unifiedRows = await page.evaluate(() => document.querySelectorAll('.diff-unified tbody tr').length)
console.log('UNIFIED:', JSON.stringify({ unifiedMs, unifiedRows }))

// Huge single file: switch to the file explorer's last entry (huge-module.ts is
// the only file in this review) via a fresh review record.
await page.goto(`${base}reviews/new`)
await page.waitForTimeout(600)
const hugeId = await page.evaluate(async () => {
  const fixtures = await import('/FrontendProject-DIFFLENS/src/lib/review/stress-fixtures.ts')
  const store = await import('/FrontendProject-DIFFLENS/src/state/reviews.ts')
  const huge = fixtures.makeHugeFile(4000)
  const pr = {
    id: 'local/huge#0', source: 'patch', owner: 'local', repo: 'huge', number: 0,
    title: 'Huge single file fixture', author: 'local', state: 'open', baseBranch: 'main', headBranch: 'huge',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    additions: huge.additions, deletions: huge.deletions, changedFiles: 1, htmlUrl: '', files: [huge],
  }
  store.useReviewsStore.getState().startReview(pr)
  return pr.id
})
const hugeStart = Date.now()
await page.goto(`${base}reviews/${encodeURIComponent(hugeId)}`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('h1', { timeout: 60000 })
await page.click('button[role="tab"]:has-text("Files changed")')
await page.waitForSelector('.diff-split, .diff-unified', { timeout: 120000 })
const hugeMs = Date.now() - hugeStart
const hugeSplitRows = await page.evaluate(() => document.querySelectorAll('.diff-pane tbody tr').length)
const hugeSplitCells = await page.evaluate(() => document.querySelectorAll('.diff-cell').length)
const hugeUnified0 = Date.now()
await page.click('button:has-text("Unified")')
await page.waitForSelector('.diff-unified', { timeout: 120000 })
const hugeUnifiedMs = Date.now() - hugeUnified0
const hugeUnifiedRows = await page.evaluate(() => document.querySelectorAll('.diff-unified tbody tr').length)
// Scroll the huge unified table to the bottom and measure one frame.
const scrollMs = await page.evaluate(async () => {
  const pane = document.querySelector('.diff-unified')
  const t0 = performance.now()
  pane.scrollTop = pane.scrollHeight
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  return +(performance.now() - t0).toFixed(1)
})
console.log('HUGE FILE (4000 added / 800 removed lines):', JSON.stringify({ hugeMs, hugeSplitRows, hugeSplitCells, hugeUnifiedMs, hugeUnifiedRows, scrollMs }))
console.log('console errors:', JSON.stringify(consoleErrors))
await browser.close()
await server.close()
