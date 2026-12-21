import { describe, expect, it } from 'vitest'
import { computeHunkGaps, gapToLines } from '../lib/diff/context'
import { parsePatch } from '../lib/diff/parse'

const PATCH = [
  '@@ -1,4 +1,5 @@',
  ' alpha',
  ' beta',
  '-gamma',
  '+gamma changed',
  ' delta',
  '@@ -20,3 +21,3 @@',
  ' twenty',
  '-twenty-one',
  '+twenty-one changed',
  ' twenty-two',
  '',
].join('\n')

const DELETED_PATCH = [
  'diff --git a/gone.ts b/gone.ts',
  'deleted file mode 100644',
  '--- a/gone.ts',
  '+++ /dev/null',
  '@@ -1,3 +0,0 @@',
  '-only line',
  '-second line',
  '-third line',
  '',
].join('\n')

describe('computeHunkGaps', () => {
  const parsed = parsePatch(PATCH, 'sample.ts')

  it('reports correct gap counts without file content', () => {
    const gaps = computeHunkGaps(parsed)
    expect(gaps.before).toBeNull()
    expect(gaps.between).toHaveLength(1)
    expect(gaps.between[0].count).toBe(15) // old lines 5..19, new lines 6..20
    expect(gaps.between[0].oldStart).toBe(5)
    expect(gaps.between[0].newStart).toBe(6)
    expect(gaps.between[0].hasContent).toBe(false)
    expect(gaps.between[0].lines).toEqual([])
    // Without a line count source the trailing gap cannot be sized.
    expect(gaps.after).toBeNull()
  })

  it('fills gap lines from head content when provided', () => {
    const head = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`)
    const gaps = computeHunkGaps(parsed, head.join('\n'))
    expect(gaps.between[0].hasContent).toBe(true)
    expect(gaps.between[0].lines).toHaveLength(15)
    expect(gaps.between[0].lines[0]).toBe('line 6') // new line 6 == head line 6
    expect(gaps.between[0].lines[14]).toBe('line 20')
    expect(gaps.after?.hasContent).toBe(true)
    expect(gaps.after?.count).toBe(17) // new lines 24..40
    expect(gaps.after?.lines[0]).toBe('line 24')
  })

  it('reports no expandable gaps for deleted files (full content already shown as removals)', () => {
    const deleted = parsePatch(DELETED_PATCH, 'gone.ts')
    expect(deleted.hunks.length).toBeGreaterThan(0)
    const head = ['only line', 'second line', 'third line'].join('\n')
    const gaps = computeHunkGaps(deleted, head)
    expect(gaps.before).toBeNull()
    expect(gaps.between).toEqual([])
    expect(gaps.after).toBeNull()
  })

  it('honours the isDeleted override for header-less GitHub patches', () => {
    const bare = parsePatch('@@ -1,2 +0,0 @@\n-only line\n-second line\n', 'gone.ts')
    expect(bare.isDeleted).toBe(false) // no headers in GitHub patch payloads
    const gaps = computeHunkGaps(bare, 'only line\nsecond line', true)
    expect(gaps.before).toBeNull()
    expect(gaps.between).toEqual([])
    expect(gaps.after).toBeNull()
  })

  it('gapToLines produces correctly numbered unchanged lines', () => {
    const head = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`)
    const gaps = computeHunkGaps(parsed, head.join('\n'))
    const lines = gapToLines(gaps.between[0])
    expect(lines[0]).toMatchObject({ type: 'unchanged', oldLine: 5, newLine: 6, content: 'line 6' })
    expect(lines[lines.length - 1]).toMatchObject({ oldLine: 19, newLine: 20, content: 'line 20' })
  })
})
