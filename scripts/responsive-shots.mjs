// Responsive + theme screenshots for the hardening report.
//   pnpm preview (port 4173)  →  node scripts/responsive-shots.mjs <outDir>
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = 'http://localhost:4173/FrontendProject-DIFFLENS/'
const out = process.argv[2]
if (!out) { console.error('usage: node scripts/responsive-shots.mjs <outDir>'); process.exit(1) }
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage()

const sizes = [360, 390, 768, 1024, 1440, 1920]
const report = {}
for (const w of sizes) {
  const h = w <= 390 ? 844 : w <= 768 ? 1024 : 900
  await page.setViewportSize({ width: w, height: h })
  await page.goto(base + 'reviews/new', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('button[role="tab"]')
  await page.click('button[role="tab"]:has-text("Demo library")')
  await page.click('.demo-card:has-text("Checkout")')
  await page.waitForSelector('h1:has-text("Checkout")', { timeout: 15000 })
  const entry = {}
  for (const [name, path] of [['dashboard', ''], ['workspace', 'reviews/acme-labs%2Fstorefront-web%23482'], ['analytics', 'analytics'], ['settings', 'settings']]) {
    await page.goto(base + path, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('h1, .page-title', { timeout: 15000 })
    await page.waitForTimeout(700)
    if (name === 'workspace') {
      await page.click('button[role="tab"]:has-text("Files changed")').catch(() => {})
      await page.waitForTimeout(600)
    }
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
    entry[name] = m.sw > m.cw + 1 ? `OVERFLOW ${m.sw}>${m.cw}` : 'ok'
    if (name === 'workspace' || name === 'dashboard') {
      await page.screenshot({ path: `${out}/w${w}-${name}.png` })
    }
  }
  report[w] = entry
}
// Light theme workspace at 1440 and 390
await page.setViewportSize({ width: 1440, height: 900 })
await page.goto(base + 'settings', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('[role="radiogroup"]')
await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'light' }).click()
await page.waitForTimeout(300)
await page.goto(base + 'reviews/acme-labs%2Fstorefront-web%23482', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('h1:has-text("Checkout")', { timeout: 15000 })
await page.click('button[role="tab"]:has-text("Files changed")')
await page.waitForTimeout(600)
await page.screenshot({ path: `${out}/w1440-light-workspace.png` })
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/w390-light-workspace.png` })
console.log(JSON.stringify(report, null, 1))
await browser.close()
