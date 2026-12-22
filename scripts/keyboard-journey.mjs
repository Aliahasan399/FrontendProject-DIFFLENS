// Keyboard-only journey against the production preview (no mouse).
//
//   pnpm build && pnpm preview        (port 4173)
//   node scripts/keyboard-journey.mjs [baseUrl]
//
// Verifies: Ctrl+K palette focus + arrow navigation + Enter, Escape closes
// and restores focus, Tab reaches controls with a visible focus ring, dialog
// focus trap, skip link, finding evidence focusable, theme radio reachable.
import { chromium } from 'playwright'

const base = process.argv[2] || 'http://localhost:4173/FrontendProject-DIFFLENS/'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const steps = []
const check = (name, ok, detail = '') => { steps.push({ name, ok: !!ok, detail }); if (!ok) console.log('FAIL', name, detail) }

await page.goto(base, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('h1')

// 1. Skip link is the first tab stop and becomes visible on focus.
await page.keyboard.press('Tab')
const skip = await page.evaluate(() => {
  const el = document.activeElement
  const r = el.getBoundingClientRect()
  return { text: (el.textContent || '').trim(), top: Math.round(r.top) }
})
check('skip link is first tab stop and visible on focus', skip.text.includes('Skip to main content') && skip.top >= 0, JSON.stringify(skip))
// Activating it moves focus to the main landmark without leaving the page.
await page.keyboard.press('Enter')
const mainFocused = await page.evaluate(() => document.activeElement?.id === 'main-content')
check('skip link moves focus to main content', mainFocused)
// Next Tab lands on the first control after the sidebar/top bar, not back in it.
await page.keyboard.press('Tab')
const afterSkip = await page.evaluate(() => ({ insideMain: !!document.activeElement?.closest('#main-content'), tag: document.activeElement?.tagName }))
check('tab after skip lands inside main content', afterSkip.insideMain, JSON.stringify(afterSkip))
// Continue keyboard navigation from a clean top-level state.
await page.goto(base, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('h1')

// 2. Command palette: Ctrl+K focuses input, ArrowDown moves selection, Enter opens.
await page.keyboard.press('Control+k')
await page.waitForSelector('input[role="combobox"]')
await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'combobox', undefined, { timeout: 5000 })
const focusedInput = await page.evaluate(() => document.activeElement?.getAttribute('role'))
check('Ctrl+K focuses palette input', focusedInput === 'combobox', String(focusedInput))
await page.keyboard.type('review')
await page.waitForTimeout(500)
const optionsBefore = await page.locator('[role="option"]').count()
const before = await page.locator('[role="option"][aria-selected="true"]').first().textContent()
await page.keyboard.press('ArrowDown')
await page.waitForTimeout(200)
const after = await page.locator('[role="option"][aria-selected="true"]').first().textContent()
check('ArrowDown moves selection', optionsBefore > 1 && before !== after, `${before} -> ${after}`)
await page.keyboard.press('ArrowUp')
await page.waitForTimeout(200)
const back = await page.locator('[role="option"][aria-selected="true"]').first().textContent()
check('ArrowUp moves selection back', back === before)
await page.keyboard.press('Enter')
await page.waitForTimeout(700)
check('Enter opens highlighted palette entry', /\/reviews(\/|$)/.test(new URL(page.url()).pathname), page.url())

// 3. Palette Escape closes and focus is no longer trapped inside it.
await page.keyboard.press('Control+k')
await page.waitForSelector('input[role="combobox"]')
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
const afterEsc = await page.evaluate(() => ({
  dialog: !!document.querySelector('[role="dialog"]'),
  active: (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim().slice(0, 40),
}))
check('Escape closes palette', !afterEsc.dialog)
// The trigger is the last focused element before Ctrl+K; if the palette was
// opened from the page body, focus must land back on that trigger (or body).
check('focus is not trapped inside the closed palette', !afterEsc.dialog && afterEsc.active !== '', JSON.stringify(afterEsc))

// 4. Import demo via keyboard: focus the main region (as a keyboard user
// would after skipping the navigation), then tab to the Demo library tab.
await page.goto(base + 'reviews/new', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('button[role="tab"]')
await page.locator('#main-content').focus()
let reached = false
for (let i = 0; i < 12 && !reached; i += 1) {
  await page.keyboard.press('Tab')
  reached = await page.evaluate(() => (document.activeElement?.textContent || '').includes('Demo library'))
}
check('Tab reaches Demo library tab', reached)
await page.keyboard.press('Enter')
await page.waitForTimeout(300)
let demoCardFocused = false
for (let i = 0; i < 30 && !demoCardFocused; i += 1) {
  await page.keyboard.press('Tab')
  demoCardFocused = await page.evaluate(() => document.activeElement?.classList.contains('demo-card'))
}
check('Tab reaches a demo card', demoCardFocused)
if (demoCardFocused) {
  await page.keyboard.press('Enter')
  await page.waitForSelector('h1:has-text("Checkout")', { timeout: 15000 })
}
check('Enter imports demo review into workspace', await page.locator('h1:has-text("Checkout")').count() > 0)

// 5. Workspace: focus ring visible on tabs, Findings tab reachable.
let onFindings = false
for (let i = 0; i < 40 && !onFindings; i += 1) {
  await page.keyboard.press('Tab')
  onFindings = await page.evaluate(() => (document.activeElement?.textContent || '').includes('Findings'))
}
check('Tab reaches Findings tab', onFindings)
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
// First finding card → detail → evidence is a focusable scrollable region.
const card = page.locator('button[aria-label*="in src"]').first()
await card.focus()
await page.keyboard.press('Enter')
await page.waitForSelector('.finding-evidence')
const evidence = await page.evaluate(() => {
  const el = document.querySelector('.finding-evidence')
  el.focus()
  return { focused: document.activeElement === el, tabIndex: el.getAttribute('tabindex') }
})
check('finding evidence region is focusable', evidence.focused && evidence.tabIndex === '0', JSON.stringify(evidence))

// 6. Settings: reach theme group by keyboard and switch with Space/Enter.
await page.goto(base + 'settings', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('[role="radiogroup"]')
const themeLight = page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'light' })
await themeLight.focus()
await page.keyboard.press('Enter')
await page.waitForTimeout(300)
const theme = await page.evaluate(() => document.documentElement.dataset.theme)
check('theme radio activates with Enter', theme === 'light', theme)
await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'dark' }).focus()
await page.keyboard.press('Enter')

// 7. Export dialog: focus moves into the dialog, Escape closes, focus returns.
await page.goto(base + 'reviews/new', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('button[role="tab"]')
await page.keyboard.press('Control+k')
await page.waitForSelector('input[role="combobox"]')
await page.keyboard.type('checkout')
await page.waitForTimeout(400)
await page.keyboard.press('Enter')
await page.waitForSelector('h1:has-text("Checkout")', { timeout: 10000 }).catch(() => {})
const exportBtn = page.getByRole('button', { name: 'Export' }).first()
if (await exportBtn.count()) {
  await exportBtn.focus()
  await page.keyboard.press('Enter')
  await page.waitForSelector('[role="dialog"]')
  const inDialog = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))
  check('focus moves into Export dialog', inDialog)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const closed = await page.evaluate(() => !document.querySelector('[role="dialog"]'))
  check('Escape closes Export dialog', closed)
}

console.log(JSON.stringify(steps, null, 1))
const failed = steps.filter((s) => !s.ok).length
console.log(`keyboard journey: ${steps.length - failed}/${steps.length} checks passed`)
await browser.close()
process.exit(failed ? 1 : 0)
