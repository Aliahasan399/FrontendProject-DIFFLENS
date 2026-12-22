// Renders public/og-card.svg to public/og-card.png (1200x630) with headless Chrome.
//
//   node scripts/render-og.mjs
//
// Chrome is already present on this machine; no extra image tooling is needed.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = process.cwd()
const svgPath = join(root, 'public', 'og-card.svg')
const pngPath = join(root, 'public', 'og-card.png')
const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean)
const chrome = candidates.find((p) => existsSync(p))
if (!chrome) {
  console.error('No Chrome/Edge found. Set CHROME_PATH to a Chromium browser executable.')
  process.exit(1)
}

const dir = mkdtempSync(join(tmpdir(), 'difflens-og-'))
const html = join(dir, 'render.html')
const svg = readFileSync(svgPath, 'utf8')
writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:1200px;height:630px;overflow:hidden;background:#0d1117}svg{display:block;width:1200px;height:630px}</style></head><body>${svg}</body></html>`)

const result = spawnSync(chrome, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-sandbox',
  '--force-device-scale-factor=1', '--window-size=1200,630',
  '--screenshot=' + pngPath, 'file:///' + html.replace(/\\/g, '/'),
], { encoding: 'utf8', timeout: 90_000 })
rmSync(dir, { recursive: true, force: true })

if (result.status !== 0 || !existsSync(pngPath)) {
  console.error('Chrome failed:', result.stderr?.slice(0, 300))
  process.exit(1)
}
console.log(`wrote ${pngPath} (${Math.round(statSync(pngPath).size / 1024)} KB)`)
