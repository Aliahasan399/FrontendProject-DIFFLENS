import type { ChangedFile } from '../types'

/**
 * Deterministic synthetic pull requests used to measure DiffLens at scale.
 *
 * Everything here is generated from a fixed seed and a small set of shapes:
 * small (5 files), medium (50), large (100) and stress (250), plus a single
 * huge file. The data is local-only and is never sent to GitHub.
 */

export type StressSize = 'small' | 'medium' | 'large' | 'stress'

export const STRESS_FILE_COUNTS: Record<StressSize, number> = {
  small: 5,
  medium: 50,
  large: 100,
  stress: 250,
}

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const KINDS = [
  { ext: 'ts', dir: 'src/lib', name: 'service' },
  { ext: 'tsx', dir: 'src/components', name: 'panel' },
  { ext: 'ts', dir: 'src/pages', name: 'screen' },
  { ext: 'py', dir: 'scripts', name: 'worker' },
  { ext: 'css', dir: 'src/styles', name: 'theme' },
  { ext: 'json', dir: 'config', name: 'settings' },
  { ext: 'md', dir: 'docs', name: 'notes' },
] as const

/** Lines that deliberately trigger different rule categories, including no finding at all. */
const RISKY_LINES = [
  'const html = <div dangerouslySetInnerHTML={{ __html: message }} />',
  'const token = eval(userInput)',
  'const token = localStorage.getItem("auth")',
  'const clone = JSON.parse(JSON.stringify(state))',
  'for (const id of ids) { await load(id) }',
  'const ok = status == 200',
  'const value = parseInt(raw)',
  'if (maybe === NaN) { return null }',
  'console.log("debug", payload)',
  'const url = "http://example.com/endpoint"',
  'const badge = <a href={link} target="_blank">open</a>',
  'const bits = Math.random() * secret',
]

function contextLine(i: number): string {
  return `  // context ${i}: unchanged line kept for review context`
}

/**
 * Build a unified patch for one file. `added`/`removed` are the changed
 * counts; context is split into two hunks separated by a gap of `gap` lines.
 */
function makePatch(opts: { added: number; removed: number; context: number; gap: number; riskyOffset: number }): string {
  const { added, removed, context, gap, riskyOffset } = opts
  const lines: string[] = []
  let oldLine = 1
  let newLine = 1

  const pushHunk = (hunkAdded: number, hunkRemoved: number, hunkContext: number, first: boolean) => {
    const oldCount = hunkContext + hunkRemoved
    const newCount = hunkContext + hunkAdded
    const header = `@@ -${oldLine},${oldCount} +${newLine},${newCount} @@${first ? ' top' : ''}`
    lines.push(header)
    const rows: string[] = []
    // context before
    const before = Math.ceil(hunkContext / 2)
    for (let i = 0; i < before; i += 1) rows.push(' ' + contextLine(oldLine + i))
    oldLine += before
    newLine += before
    // removed then added
    for (let i = 0; i < hunkRemoved; i += 1) {
      rows.push(`-  const old_${oldLine + i} = compute(${oldLine + i})`)
    }
    oldLine += hunkRemoved
    for (let i = 0; i < hunkAdded; i += 1) {
      const risky = (riskyOffset + i) % 7 === 0
      const body = risky ? RISKY_LINES[(riskyOffset + i) % RISKY_LINES.length] : `  const next_${newLine + i} = compute(${newLine + i})`
      rows.push('+' + body)
    }
    newLine += hunkAdded
    // context after
    for (let i = 0; i < hunkContext - before; i += 1) rows.push(' ' + contextLine(oldLine + i))
    oldLine += hunkContext - before
    newLine += hunkContext - before
    lines.push(...rows)
  }

  // One hunk for small files, two hunks (with an unchanged gap between them)
  // for larger ones so gap rendering is exercised at every size.
  const split = added >= 4
  const h1Added = split ? Math.ceil(added / 2) : added
  const h1Removed = split ? Math.ceil(removed / 2) : removed
  pushHunk(h1Added, h1Removed, context, true)
  if (split) {
    oldLine += gap
    newLine += gap
    pushHunk(added - h1Added, removed - h1Removed, context, false)
  }
  return lines.join('\n')
}

/** Build one changed file with realistic mix of content. */
function makeFile(index: number, seed: number, scale: number): ChangedFile {
  const kind = KINDS[index % KINDS.length]
  const rand = rng(seed + index * 977)
  const number = String(index + 1).padStart(3, '0')
  const filename = `${kind.dir}/${kind.name}-${number}.${kind.ext}`
  // Scale grows the number of changed lines per file. Keep at least one
  // addition so every file has content the parser can report.
  const added = Math.max(1, Math.round((3 + Math.floor(rand() * 9)) * scale))
  const removed = Math.floor(rand() * 4) * scale
  const context = 6
  const gap = 8 + Math.floor(rand() * 40)
  const patch = makePatch({ added, removed, context, gap, riskyOffset: index })
  const status: ChangedFile['status'] = index % 17 === 0 ? 'added' : index % 29 === 0 ? 'removed' : 'modified'
  return {
    filename,
    status,
    additions: added,
    deletions: removed,
    changes: added + removed,
    patch,
    htmlUrl: `https://example.invalid/${filename}`,
  }
}

/** A single very large file: many lines, several hunks and long lines. */
export function makeHugeFile(lines = 4000): ChangedFile {
  const patch = makePatch({ added: lines, removed: Math.round(lines / 5), context: 6, gap: 30, riskyOffset: 3 })
  return {
    filename: 'src/generated/huge-module.ts',
    status: 'modified',
    additions: lines,
    deletions: Math.round(lines / 5),
    changes: lines + Math.round(lines / 5),
    patch,
  }
}

export interface StressPullRequest {
  id: string
  title: string
  owner: string
  repo: string
  number: number
  files: ChangedFile[]
}

export function makeStressPullRequest(size: StressSize): StressPullRequest {
  const count = STRESS_FILE_COUNTS[size]
  const scale = size === 'small' ? 1 : size === 'medium' ? 2 : size === 'large' ? 3 : 4
  const files = Array.from({ length: count }, (_, i) => makeFile(i, 42, scale))
  return {
    id: `local/stress-${size}#0`,
    title: `Stress fixture: ${size} (${count} files)`,
    owner: 'local',
    repo: `stress-${size}`,
    number: 0,
    files,
  }
}
