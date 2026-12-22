import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { DiffViewer } from '../components/diff/DiffViewer'
import { ToastProvider } from '../components/ui/Toast'
import type { ChangedFile } from '../lib/types'

// A patch with two hunks far apart: produces gap rows (no content available)
// and collapsed context inside each hunk. Rendering must not emit React key
// warnings for any of those row types.
const PATCH = [
  '@@ -1,16 +1,16 @@',
  ' one', ' two', ' three', ' four', ' five', ' six',
  '-old line',
  '+new line',
  ' seven', ' eight', ' nine', ' ten', ' eleven', ' twelve', ' thirteen', ' fourteen',
  '@@ -40,6 +40,6 @@',
  ' forty', ' fortyone', ' fortytwo',
  '-fortythree',
  '+fortythree changed',
  ' fortyfour', ' fortyfive',
].join('\n')

const FILE: ChangedFile = {
  filename: 'src/gap-keys.ts',
  status: 'modified',
  additions: 2,
  deletions: 2,
  changes: 4,
  patch: PATCH,
}

function renderViewer(mode: 'split' | 'unified') {
  return render(
    <ToastProvider>
      <DiffViewer
        file={FILE}
        findings={[]}
        mode={mode}
        fontSize={13}
        showLineNumbers
        selectedFindingId={null}
        onFindingSelect={() => {}}
        onOpenFindingPanel={() => {}}
        onLoadFileContext={() => Promise.resolve(false)}
      />
    </ToastProvider>,
  )
}

describe('DiffViewer gap and collapsed rows', () => {
  it('renders gap rows without React key warnings (split)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = renderViewer('split')
    const gapRows = container.querySelectorAll('.diff-gap-row')
    expect(gapRows.length).toBeGreaterThan(0)
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('renders gap rows without React key warnings (unified)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = renderViewer('unified')
    expect(container.querySelectorAll('.diff-gap-row').length).toBeGreaterThan(0)
    expect(container.querySelectorAll('.diff-hunk-row').length).toBeGreaterThanOrEqual(2)
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})
