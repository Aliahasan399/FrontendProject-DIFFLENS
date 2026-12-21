import { describe, expect, it } from 'vitest'
import { analyzePullRequest } from './engine'
import type { ChangedFile } from '../types'

function file(filename: string, patch: string): ChangedFile {
  return { filename, status: 'modified', additions: 0, deletions: 0, changes: 0, patch }
}

function run(files: ChangedFile[]) {
  return analyzePullRequest('test/review#1', files)
}

describe('local review engine', () => {
  it('flags dangerous HTML sinks and eval', () => {
    const { findings } = run([
      file('src/a.tsx', ['@@ -1,2 +1,3 @@', '+const html = <div dangerouslySetInnerHTML={{ __html: x }} />', '+eval(userInput)'].join('\n')),
    ])
    expect(findings.map((f) => f.ruleId)).toEqual(expect.arrayContaining(['SEC-002', 'SEC-001']))
  })

  it('does not flag removed lines', () => {
    const { findings } = run([
      file('src/a.ts', ['@@ -1,2 +1,1 @@', '-eval(dangerous)', '+const safe = 1'].join('\n')),
    ])
    expect(findings.filter((f) => f.ruleId === 'SEC-001')).toHaveLength(0)
  })

  it('flags assignment in condition but not equality', () => {
    const { findings } = run([
      file('src/b.ts', ['@@ -1,3 +1,4 @@', '+if (x = 1) {}', '+if (y === 2) {}'].join('\n')),
    ])
    const bug = findings.filter((f) => f.ruleId === 'BUG-001')
    expect(bug).toHaveLength(1)
    expect(bug[0].line).toBe(1)
  })

  it('flags sequential await in a loop', () => {
    const { findings } = run([
      file('src/c.ts', ['@@ -1,3 +1,5 @@', '+for (const id of ids) {', '+  await load(id)', '+}'].join('\n')),
    ])
    expect(findings.some((f) => f.ruleId === 'PERF-002')).toBe(true)
  })

  it('maps findings to the correct new-side line numbers', () => {
    const { findings } = run([
      file('src/d.ts', ['@@ -10,3 +10,4 @@', ' context', '-old', "+console.log('x')", '+debugger'].join('\n')),
    ])
    const consoleFinding = findings.find((f) => f.ruleId === 'STY-001')
    expect(consoleFinding?.line).toBe(11)
    const debuggerFinding = findings.find((f) => f.ruleId === 'STY-002')
    expect(debuggerFinding?.line).toBe(12)
  })

  it('skips non-code languages for JS rules', () => {
    const { findings } = run([file('README.md', ['@@ -1,1 +1,2 @@', '+debugger;'].join('\n'))])
    expect(findings.filter((f) => f.ruleId === 'STY-002')).toHaveLength(0)
  })

  it('keeps findings on different lines but unique ids', () => {
    const { findings } = run([file('src/e.ts', ['@@ -1,1 +1,2 @@', "+console.log('dup')", "+console.log('dup')"].join('\n'))])
    const sty = findings.filter((f) => f.ruleId === 'STY-001')
    expect(sty).toHaveLength(2)
    expect(new Set(findings.map((f) => f.id)).size).toBe(findings.length)
  })

  it('produces stable finding ids across runs', () => {
    const files = [file('src/f.ts', ['@@ -1,1 +1,2 @@', '+if (a = 1) {}'].join('\n'))]
    const a = run(files).findings.map((f) => f.id)
    const b = run(files).findings.map((f) => f.id)
    expect(a).toEqual(b)
  })

  it('measures real execution time and file counts', () => {
    const { stats } = run([file('src/g.ts', ['@@ -1,1 +1,2 @@', '+const x = 1'].join('\n'))])
    expect(stats.durationMs).toBeGreaterThanOrEqual(0)
    expect(stats.filesInspected).toBe(1)
    expect(stats.rulesRun).toBeGreaterThan(0)
  })

  it('handles files with no patch gracefully', () => {
    const { findings, stats } = run([{ filename: 'binary.png', status: 'modified', additions: 0, deletions: 0, changes: 0 }])
    expect(findings).toHaveLength(0)
    expect(stats.filesInspected).toBe(1)
  })

  it('finds hardcoded credentials across languages', () => {
    const { findings } = run([file('deploy/config.yaml', ['@@ -1,1 +1,2 @@', '+api_key: "sk_live_1234567890"'].join('\n'))])
    expect(findings.some((f) => f.ruleId === 'SEC-003')).toBe(true)
  })
})
