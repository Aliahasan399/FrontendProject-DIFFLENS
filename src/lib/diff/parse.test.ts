import { describe, expect, it } from 'vitest'
import { parseUnifiedDiff, parsePatch, looksLikeDiff } from './parse'

const MULTI_FILE = `diff --git a/src/app.ts b/src/app.ts
index 1234567..89abcde 100644
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,4 +1,5 @@
 import { x } from './x'
-const a = 1
+const a = 2
+console.log(a)
 export default a
diff --git a/src/new.ts b/src/new.ts
new file mode 100644
--- /dev/null
+++ b/src/new.ts
@@ -0,0 +1,2 @@
+export const created = true
+export const answer = 42
`

describe('parseUnifiedDiff', () => {
  it('parses multiple files with correct line numbers', () => {
    const result = parseUnifiedDiff(MULTI_FILE)
    expect(result.empty).toBe(false)
    expect(result.files).toHaveLength(2)

    const app = result.files[0]
    expect(app.path).toBe('src/app.ts')
    expect(app.additions).toBe(2)
    expect(app.deletions).toBe(1)
    expect(app.hunks).toHaveLength(1)

    const lines = app.hunks[0].lines
    expect(lines[0]).toMatchObject({ type: 'unchanged', oldLine: 1, newLine: 1 })
    expect(lines[1]).toMatchObject({ type: 'removed', oldLine: 2, newLine: null, content: 'const a = 1' })
    expect(lines[2]).toMatchObject({ type: 'added', oldLine: null, newLine: 2, content: 'const a = 2' })
    expect(lines[3]).toMatchObject({ type: 'added', oldLine: null, newLine: 3 })
    expect(lines[4]).toMatchObject({ type: 'unchanged', oldLine: 3, newLine: 4 })
  })

  it('detects new files', () => {
    const result = parseUnifiedDiff(MULTI_FILE)
    expect(result.files[1].isNew).toBe(true)
    expect(result.files[1].path).toBe('src/new.ts')
  })

  it('handles multiple hunks with independent line counters', () => {
    const patch = `--- a/file.ts
+++ b/file.ts
@@ -1,2 +1,2 @@
 a
-b
+c
@@ -10,2 +10,3 @@ section title
 d
 e
+f
`
    const result = parseUnifiedDiff(patch)
    expect(result.files[0].hunks).toHaveLength(2)
    const [h1, h2] = result.files[0].hunks
    expect(h1.lines.map((l) => l.oldLine)).toEqual([1, 2, null])
    expect(h2.lines[0]).toMatchObject({ oldLine: 10, newLine: 10 })
    expect(h2.lines[2]).toMatchObject({ type: 'added', newLine: 12 })
  })

  it('handles the no-newline marker', () => {
    const patch = ['@@ -1,1 +1,1 @@', '-old', '+new', '\\ No newline at end of file', ''].join('\n')
    const parsed = parsePatch(patch, 'x.txt')
    expect(parsed.hunks[0].lines[1].noNewline).toBe(true)
  })

  it('handles deleted files', () => {
    const text = `diff --git a/gone.ts b/gone.ts
deleted file mode 100644
--- a/gone.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-a
-b
`
    const result = parseUnifiedDiff(text)
    expect(result.files[0].isDeleted).toBe(true)
    expect(result.files[0].path).toBe('gone.ts')
    expect(result.files[0].deletions).toBe(2)
  })

  it('handles renamed files', () => {
    const text = `diff --git a/old.ts b/new.ts
similarity index 90%
rename from old.ts
rename to new.ts
`
    const result = parseUnifiedDiff(text)
    expect(result.files[0].isRenamed).toBe(true)
    expect(result.files[0].path).toBe('new.ts')
    expect(result.files[0].oldPath).toBe('old.ts')
  })

  it('marks binary files', () => {
    const text = `diff --git a/img.png b/img.png
index 1..2 100644
Binary files a/img.png and b/img.png differ
`
    const result = parseUnifiedDiff(text)
    expect(result.files[0].isBinary).toBe(true)
    expect(result.files[0].hunks).toHaveLength(0)
  })

  it('never throws on malformed input and reports warnings', () => {
    const result = parseUnifiedDiff('@@ not a hunk @@\n+random\nhello world')
    expect(result.warnings.length).toBeGreaterThan(0)
  })

  it('tolerates blank lines inside hunks', () => {
    const patch = ['@@ -1,3 +1,3 @@', ' a', '', '+b', ''].join('\n')
    const parsed = parsePatch(patch, 'blank.txt')
    expect(parsed.hunks[0].lines.some((l) => l.type === 'unchanged' && l.content === '')).toBe(true)
  })

  it('parses a bare GitHub-style patch without headers', () => {
    const patch = `@@ -10,3 +10,4 @@
 context
-removed
+added
+added2
`
    const parsed = parsePatch(patch, 'src/bare.ts')
    expect(parsed.hunks).toHaveLength(1)
    expect(parsed.hunks[0].lines[1]).toMatchObject({ type: 'removed', oldLine: 11 })
    expect(parsed.hunks[0].lines[2]).toMatchObject({ type: 'added', newLine: 11 })
    expect(parsed.additions).toBe(2)
    expect(parsed.deletions).toBe(1)
  })

  it('recognizes diff-like text', () => {
    expect(looksLikeDiff(MULTI_FILE)).toBe(true)
    expect(looksLikeDiff('just some prose about a pull request')).toBe(false)
  })
})
