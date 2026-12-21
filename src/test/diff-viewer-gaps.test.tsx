import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { DiffViewer } from '../components/diff/DiffViewer'
import { ToastProvider } from '../components/ui/Toast'
import type { ChangedFile } from '../lib/types'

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
].join('\n')

const FILE: ChangedFile = {
  filename: 'src/sample.ts',
  status: 'modified',
  additions: 2,
  deletions: 2,
  changes: 4,
  patch: PATCH,
}

function renderViewer(fileContext?: string, onLoad?: () => Promise<boolean>) {
  return render(
    <ToastProvider>
      <DiffViewer
        file={FILE}
        findings={[]}
        mode="split"
        fontSize={13}
        showLineNumbers
        selectedFindingId={null}
        onFindingSelect={() => {}}
        onOpenFindingPanel={() => {}}
        fileContext={fileContext}
        onLoadFileContext={onLoad}
      />
    </ToastProvider>,
  )
}

/** Mimics the parent (WorkspacePage + store) fetching file content on demand. */
function GitHubLikeViewer() {
  const [ctx, setCtx] = useState<string | undefined>(undefined)
  const head = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join('\n')
  return (
    <ToastProvider>
      <DiffViewer
        file={FILE}
        findings={[]}
        mode="split"
        fontSize={13}
        showLineNumbers
        selectedFindingId={null}
        onFindingSelect={() => {}}
        onOpenFindingPanel={() => {}}
        fileContext={ctx}
        onLoadFileContext={async () => {
          setCtx(head)
          return true
        }}
      />
    </ToastProvider>
  )
}

describe('DiffViewer unchanged-gap expansion', () => {
  it('offers to load the full file when no content is available', async () => {
    const onLoad = vi.fn().mockResolvedValue(false)
    renderViewer(undefined, onLoad)
    const buttons = await screen.findAllByRole('button', { name: /Load \d+ unchanged lines/i })
    expect(buttons.length).toBeGreaterThan(0)
    fireEvent.click(buttons[0])
    expect(onLoad).toHaveBeenCalledTimes(1)
    // onLoad resolved false -> error message shown, lines not expanded
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load the full file/i)
  })

  it('shows a static hint and no button when loading is unsupported', () => {
    renderViewer(undefined, undefined)
    expect(screen.queryByRole('button', { name: /unchanged lines/i })).not.toBeInTheDocument()
    expect(screen.getAllByText(/full file view available for GitHub imports/i).length).toBeGreaterThan(0)
  })

  it('expands gap lines in place after the file is loaded', async () => {
    const { container } = render(<GitHubLikeViewer />)
    const loadButtons = await screen.findAllByRole('button', { name: /Load \d+ unchanged lines/i })
    fireEvent.click(loadButtons[0])
    // After loading, the expanded gap renders real file lines and a collapse toggle
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /collapse .* unchanged lines/i }).length).toBeGreaterThan(0)
    })
    // Expanded gap renders the head-file contents with real line numbers on both panes
    expect(container.querySelectorAll('[data-line="6"]').length).toBeGreaterThan(0)
    expect(container.querySelectorAll('[data-line="20"]').length).toBeGreaterThan(0)
  })

  it('renders gap lines immediately when content is already present', () => {
    const head = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join('\n')
    renderViewer(head)
    expect(screen.getAllByRole('button', { name: /Show \d+ unchanged lines/i }).length).toBeGreaterThan(0)
  })
})
