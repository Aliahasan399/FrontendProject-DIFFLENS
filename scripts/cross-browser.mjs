// Cross-browser smoke test for DiffLens against the production preview.
//
//   pnpm build && pnpm preview   (in another terminal, port 4173)
//   node scripts/cross-browser.mjs [baseUrl]
//
// Runs the same core journey in every engine Playwright can launch on this
// machine: installed Chrome/Edge (Chromium), and Playwright Firefox/WebKit when
// their browser builds are available. Reports exactly which engines ran.
import { chromium, firefox, webkit } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.argv[2] || 'http://localhost:4173/FrontendProject-DIFFLENS/'
const shots = process.argv[3] || ''

const engines = [
  ['chromium (Chrome channel)', () => chromium.launch({ channel: 'chrome', headless: true })],
  ['chromium (Edge channel)', () => chromium.launch({ channel: 'msedge', headless: true })],
  ['firefox (Playwright build)', () => firefox.launch({ headless: true })],
  ['webkit (Playwright build)', () => webkit.launch({ headless: true })],
]

async function run(page) {
  const errors = []
  const failedRequests = []
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 140)) })
  page.on('pageerror', (err) => errors.push('pageerror: ' + String(err.message).slice(0, 140)))
  page.on('requestfailed', (req) => failedRequests.push(req.url().slice(-70)))
  const result = {}

  // 1. Dashboard
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('h1', { timeout: 20000 })
  result.home = (await page.locator('h1').first().textContent())?.trim()

  // 2. Demo import
  await page.goto(base + 'reviews/new', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('button[role="tab"]')
  await page.click('button[role="tab"]:has-text("Demo library")')
  await page.click('.demo-card:has-text("Checkout")')
  await page.waitForSelector('h1:has-text("Checkout")', { timeout: 20000 })
  result.imported = true

  // 3. Workspace → Files changed → split → unified → another file
  await page.click('button[role="tab"]:has-text("Files changed")')
  await page.waitForSelector('.diff-split', { timeout: 10000 })
  result.splitRows = await page.locator('.diff-split tbody tr').count()
  await page.click('button:has-text("Unified")')
  await page.waitForSelector('.diff-unified', { timeout: 10000 })
  result.unifiedRows = await page.locator('.diff-unified tbody tr').count()
  await page.click('.workspace-col button:has-text("pricing.ts")')
  await page.waitForTimeout(300)
  result.switchedFile = await page.locator('.diff-toolbar-path').first().textContent()
  await page.click('button:has-text("Split")')
  await page.waitForSelector('.diff-split', { timeout: 10000 })

  // 4. Gap row on checkout.css (demo hint) + finding detail
  await page.click('.workspace-col button:has-text("checkout.css")')
  await page.waitForTimeout(300)
  result.gapHint = await page.locator('.diff-gap-static').first().textContent().catch(() => null)

  // 5. Findings tab: bookmark one finding, open the first, resolve it
  await page.click('button[role="tab"]:has-text("Findings")')
  await page.waitForSelector('button[aria-label*="in src"]')
  await page.locator('button[aria-label="Bookmark finding"]').first().click()
  await page.waitForTimeout(200)
  await page.locator('button[aria-label*="in src"]').first().click()
  await page.waitForSelector('button:has-text("Resolved")', { timeout: 10000 })
  await page.locator('button:has-text("Resolved")').first().click()
  await page.waitForTimeout(300)
  result.stored = await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('difflens.reviews.v2') || '{}').reviews || {}
    const rec = r['acme-labs/storefront-web#482']
    return rec ? { resolved: rec.findings.filter((f) => f.status === 'resolved').length, bookmarks: rec.bookmarks.length } : null
  })

  // 6. Queue
  await page.click('button[role="tab"]:has-text("Overview")')
  await page.click('button:has-text("Queue")')
  await page.waitForTimeout(300)
  await page.goto(base + 'queue')
  await page.waitForTimeout(500)
  result.queueHasItem = await page.locator('.queue-item, .list-item, tr').filter({ hasText: 'Checkout' }).count() > 0

  // 7. Timeline commits section absent for demo, present for the workspace later (demo has none)
  await page.goto(base + 'reviews/acme-labs%2Fstorefront-web%23482')
  await page.waitForSelector('h1')
  await page.click('button[role="tab"]:has-text("Timeline")')
  await page.waitForTimeout(300)
  result.timelineVisible = await page.locator('.timeline').count() > 0

  // 8. Markdown export: the summary tab renders a report with long content;
  // trigger the real download from the workspace header's Export dialog.
  await page.click('button[role="tab"]:has-text("Review summary")')
  await page.waitForSelector('button:has-text("Markdown")', { timeout: 10000 })
  await page.waitForTimeout(600)
  const downloadPromise = page.waitForEvent('download', { timeout: 15000 })
  // Click via the DOM: the toolbar button is styled through a wrapper that
  // Playwright's actionability checks treat as covered.
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === 'Markdown')
    if (b) b.click()
  })
  const dl = await downloadPromise
  result.download = dl.suggestedFilename()

  // 9. Command palette keyboard shortcut (Ctrl+K opens it; typing filters;
  // ArrowDown/Enter activates the highlighted entry)
  await page.keyboard.press('Control+k')
  await page.waitForSelector('input[role="combobox"]')
  await page.keyboard.type('settings')
  await page.waitForSelector('[role="option"]:has-text("Settings")', { timeout: 8000 })
  await page.waitForTimeout(500)
  await page.locator('input[role="combobox"]').press('Enter')
  await page.waitForSelector('[role="radiogroup"]', { timeout: 15000 })
  result.paletteNav = new URL(page.url()).pathname

  // 10. Theme switch (settings page renders the choices as role="radio" buttons)
  const themeGroup = page.getByRole('radiogroup', { name: 'Theme' })
  await themeGroup.getByRole('radio', { name: 'light' }).click({ timeout: 15000 })
  await page.waitForTimeout(400)
  result.theme = await page.evaluate(() => document.documentElement.dataset.theme)
  await themeGroup.getByRole('radio', { name: 'dark' }).click({ timeout: 15000 })
  await page.waitForTimeout(300)

  // 11. Routes: analytics, history, saved, how-it-works
  for (const r of ['analytics', 'history', 'saved', 'how-it-works', 'reviews']) {
    await page.goto(base + r)
    await page.waitForSelector('h1, .page-title', { timeout: 15000 })
  }
  result.routes = true

  // 12. Direct deep link + reload
  await page.goto(base + 'reviews/acme-labs%2Fstorefront-web%23482', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('h1:has-text("Checkout")', { timeout: 20000 })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('h1:has-text("Checkout")', { timeout: 20000 })
  result.deepLinkReload = true

  // 13. Responsive: 390 + 768 + 1440 overflow checks
  const sizes = {}
  for (const [w, h] of [[390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h })
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('h1')
    sizes[w] = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  }
  result.overflow = Object.fromEntries(Object.entries(sizes).map(([w, s]) => [w, s.sw > s.cw + 1 ? `OVERFLOW ${s.sw}>${s.cw}` : 'ok']))
  result.consoleErrors = errors
  result.failedRequests = failedRequests
  return result
}

const report = {}
for (const [label, launch] of engines) {
  let browser
  try {
    browser = await launch()
  } catch (err) {
    report[label] = { available: false, reason: String(err.message).split('\n')[0].slice(0, 120) }
    continue
  }
  const version = browser.version()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  try {
    const r = await run(page)
    report[label] = { available: true, version, ...r }
    if (shots) {
      mkdirSync(shots, { recursive: true })
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(base + 'reviews/acme-labs%2Fstorefront-web%23482', { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('h1')
      await page.click('button[role="tab"]:has-text("Files changed")')
      await page.waitForSelector('.diff-split, .diff-unified')
      await page.screenshot({ path: `${shots}/${label.split(' ')[0]}.png` })
    }
  } catch (err) {
    report[label] = { available: true, version, error: String(err.message).split('\n')[0].slice(0, 200), stack: String(err.stack || '').split('\n').slice(1, 3).join(' | ') }
  }
  await browser.close()
}
console.log(JSON.stringify(report, null, 2))
