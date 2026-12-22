// Accessibility audit of the production preview with axe-core.
//
//   pnpm build && pnpm preview        (port 4173)
//   node scripts/a11y-audit.mjs [baseUrl]
//
// Runs axe-core (WCAG 2.0/2.1/2.2 A+AA rules) on every main route, in both
// themes, plus the command palette and an open finding detail. Reports
// violations by impact; exits non-zero when serious/critical issues exist.
import { chromium } from 'playwright'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const base = process.argv[2] || 'http://localhost:4173/FrontendProject-DIFFLENS/'

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()

async function audit(label) {
  await page.evaluate(axeSource)
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } })
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }))
  })
  const serious = res.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  console.log(`\n== ${label}: ${res.length} violation(s)${serious.length ? ' — SERIOUS/CRITICAL: ' + serious.length : ''}`)
  for (const v of res) console.log(`  [${v.impact}] ${v.id} (${v.nodes}) — ${v.help} :: ${v.targets.join(' ; ')}`)
  return serious.length
}

let seriousTotal = 0

// 1. Import the demo review so the workspace routes have data.
await page.goto(base + 'reviews/new', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('button[role="tab"]')
await page.click('button[role="tab"]:has-text("Demo library")')
await page.click('.demo-card:has-text("Checkout")')
await page.waitForSelector('h1:has-text("Checkout")', { timeout: 20000 })

const routes = ['', 'reviews', 'reviews/new', 'queue', 'history', 'analytics', 'saved', 'settings', 'how-it-works']
for (const r of routes) {
  await page.goto(base + r, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('h1, .page-title', { timeout: 15000 })
  await page.waitForTimeout(900)
  seriousTotal += await audit('/' + r)
}

// 2. Workspace: overview, files (split), findings tab, timeline, summary
const ws = base + 'reviews/acme-labs%2Fstorefront-web%23482'
for (const tab of ['Overview', 'Files changed', 'Findings', 'Timeline', 'Review summary']) {
  await page.goto(ws, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('h1:has-text("Checkout")', { timeout: 20000 })
  await page.click(`button[role="tab"]:has-text("${tab}")`)
  await page.waitForTimeout(900)
  seriousTotal += await audit('/reviews/:id → ' + tab)
}

// 3. Finding detail open in the Files tab
await page.goto(ws, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('h1:has-text("Checkout")')
await page.click('button[role="tab"]:has-text("Files changed")')
await page.waitForSelector('.diff-split')
await page.locator('.finding-card button').first().click().catch(() => {})
await page.waitForTimeout(700)
seriousTotal += await audit('/reviews/:id → finding detail')

// 4. Command palette dialog
await page.keyboard.press('Control+k')
await page.waitForSelector('input[role="combobox"]')
await page.keyboard.type('review')
await page.waitForTimeout(400)
seriousTotal += await audit('command palette (open)')
await page.keyboard.press('Escape')

// 5. Light theme on dashboard and workspace
await page.goto(base + 'settings', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('[role="radiogroup"]')
await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'light' }).click()
await page.waitForTimeout(400)
for (const r of ['', 'analytics', 'settings', 'reviews/acme-labs%2Fstorefront-web%23482']) {
  await page.goto(base + r, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('h1, .page-title', { timeout: 15000 })
  await page.waitForTimeout(900)
  seriousTotal += await audit('light theme /' + r)
}
await page.goto(base + 'settings', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('[role="radiogroup"]')
await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'dark' }).click()

console.log('\nserious/critical total:', seriousTotal)
await browser.close()
process.exit(seriousTotal > 0 ? 1 : 0)
