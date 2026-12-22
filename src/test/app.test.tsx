import { describe, expect, it, beforeAll, beforeEach } from 'vitest'
import { configure, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { App } from '../App'
import { useReviewsStore } from '../state/reviews'
import { useSettingsStore } from '../state/settings'
import { DEFAULT_SETTINGS } from '../lib/storage'

configure({ asyncUtilTimeout: 15000 })

function renderApp(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  )
}

beforeAll(async () => {
  // Warm the lazy-loaded route chunks up front. On a busy machine the first
  // test otherwise pays the full on-demand transform cost inside its timeout.
  // The transform of ten route modules can take longer than the 10s default.
  await Promise.all([
    import('../pages/DashboardPage'),
    import('../pages/ReviewsPage'),
    import('../pages/ImportPage'),
    import('../pages/WorkspacePage'),
    import('../pages/QueuePage'),
    import('../pages/HistoryPage'),
    import('../pages/AnalyticsPage'),
    import('../pages/SavedPage'),
    import('../pages/SettingsPage'),
    import('../pages/HowItWorksPage'),
  ])
}, 30_000)

beforeEach(() => {
  window.localStorage.clear()
  useReviewsStore.setState({ reviews: {}, queue: [], activity: [], lastSaveError: null })
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, onboardingDone: true } })
})

describe('DiffLens app integration', () => {
  it('shows the empty dashboard with a demo action', { timeout: 20000 }, async () => {
    renderApp('/')
    expect(await screen.findByText('See the risk behind every change.', undefined, { timeout: 15000 })).toBeInTheDocument()
    expect(await screen.findByText('Nothing reviewed yet', undefined, { timeout: 15000 })).toBeInTheDocument()
  })

  it('opens the command palette with Ctrl+K, filters and activates an entry with the keyboard', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByText('See the risk behind every change.')
    await user.keyboard('{Control>}k{/Control}')
    const input = await screen.findByRole('combobox', { name: /search/i })
    await user.type(input, 'settings')
    const option = await screen.findByRole('option', { name: /Settings/i })
    expect(option).toHaveAttribute('aria-selected', 'true')
    // Tab moves focus from the input to the highlighted option, Enter opens it.
    await user.keyboard('{Tab}')
    expect(option).toHaveFocus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument())
  })

  it('renders the finding evidence region as a focusable scrollable element', async () => {
    const user = userEvent.setup()
    renderApp('/reviews/new')
    await user.click(await screen.findByRole('tab', { name: /Demo library/i }))
    await user.click(screen.getAllByRole('button', { name: /files/i })[0])
    await screen.findByRole('heading', { name: /Checkout: apply coupon discounts/i })
    await user.click(screen.getByRole('tab', { name: /Findings/i }))
    const cards = await screen.findAllByRole('button', { name: /, (blocker|high|medium|low|info), in /i })
    await user.click(cards[0])
    const evidence = await screen.findByLabelText(/finding evidence/i)
    expect(evidence).toHaveAttribute('tabindex', '0')
    expect(evidence.tagName).toBe('PRE')
  })

  it('opens a demo PR from the demo library and lands in the workspace', async () => {
    const user = userEvent.setup()
    renderApp('/reviews/new')
    await user.click(await screen.findByRole('tab', { name: /Demo library/i }))
    const cards = screen.getAllByRole('button', { name: /files/i })
    await user.click(cards[0])
    expect(await screen.findByRole('heading', { name: /Checkout: apply coupon discounts/i })).toBeInTheDocument()
    expect(useReviewsStore.getState().reviews['acme-labs/storefront-web#482']).toBeDefined()
  })

  it('shows findings in the workspace and lets the user switch to the diff view', async () => {
    const user = userEvent.setup()
    renderApp('/reviews/new')
    await user.click(await screen.findByRole('tab', { name: /Demo library/i }))
    const cards = screen.getAllByRole('button', { name: /files/i })
    await user.click(cards[0])
    await screen.findByRole('heading', { name: /Checkout: apply coupon discounts/i })
    // Overview shows the findings stat
    expect(screen.getAllByText(/Findings/).length).toBeGreaterThan(0)
    // Open the Files changed tab
    await user.click(screen.getByRole('tab', { name: /Files changed/i }))
    expect(await screen.findByRole('tab', { name: /Files changed/i })).toHaveAttribute('aria-selected', 'true')
    // Switch to unified
    await user.click(screen.getByRole('button', { name: /Unified/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Unified/i })).toHaveAttribute('aria-pressed', 'true'))
  })

  it('resolves a finding and persists the status to localStorage', async () => {
    const user = userEvent.setup()
    renderApp('/reviews/new')
    await user.click(await screen.findByRole('tab', { name: /Demo library/i }))
    const cards = screen.getAllByRole('button', { name: /files/i })
    await user.click(cards[0])
    await screen.findByRole('heading', { name: /Checkout: apply coupon discounts/i })
    await user.click(screen.getByRole('tab', { name: /Findings/i }))
    const findingCards = await screen.findAllByRole('button', { name: /, (blocker|high|medium|low|info), in /i })
    await user.click(findingCards[0])
    const resolveBtn = await screen.findByRole('button', { name: /^Resolved/i }, { timeout: 5000 })
    await user.click(resolveBtn)
    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem('difflens.reviews.v2') || '{}')
      const review = stored.reviews['acme-labs/storefront-web#482']
      expect(review.findings.some((f: { status: string }) => f.status === 'resolved')).toBe(true)
    })
  })

  it('rejects an invalid GitHub PR URL with a clear message', async () => {
    const user = userEvent.setup()
    renderApp('/reviews/new')
    const input = await screen.findByLabelText(/GitHub pull request URL/i)
    await user.type(input, 'https://github.com/owner/repo/issues/4')
    const alerts = await screen.findAllByText(/Expected "\/pull\/"/); expect(alerts.length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: /Import pull request/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Check your input/i)
  })

  it('imports a pasted patch and finds a console.log', async () => {
    const user = userEvent.setup()
    renderApp('/reviews/new')
    await user.click(await screen.findByRole('tab', { name: /Patch file/i }))
    const textarea = screen.getByLabelText(/or paste the diff/i)
    const { fireEvent } = await import('@testing-library/react')
    fireEvent.change(textarea, { target: { value: 'diff --git a/src/x.ts b/src/x.ts\n--- a/src/x.ts\n+++ b/src/x.ts\n@@ -1,1 +1,2 @@\n const a = 1\n+console.log(a)\n' } })
    const start = await screen.findByRole('button', { name: /Start review from patch/i })
    await waitFor(() => expect(start).not.toBeDisabled())
    await user.click(start)
    expect(await screen.findByRole('heading', { name: /Imported patch/i })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Findings/i })).toHaveTextContent('1')
  })

  it('shows a not-found state for an unknown review', async () => {
    renderApp('/reviews/unknown%2Frepo%231')
    expect(await screen.findByText('Review not found')).toBeInTheDocument()
  })

  it('switches the theme in settings and persists it', async () => {
    const user = userEvent.setup()
    renderApp('/settings')
    const lightBtn = await screen.findByRole('radio', { name: 'light' })
    await user.click(lightBtn)
    await waitFor(() => expect(useSettingsStore.getState().settings.theme).toBe('light'))
    const raw = JSON.parse(window.localStorage.getItem('difflens.settings.v2') || '{}')
    expect(raw.theme).toBe('light')
  })

  it('renders a 404 page for unknown routes', async () => {
    renderApp('/does-not-exist')
    expect(await screen.findByText('Page not found')).toBeInTheDocument()
  })
})
