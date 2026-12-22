import { describe, expect, it, beforeAll, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { run } from 'axe-core'
import { App } from '../App'
import { useReviewsStore } from '../state/reviews'
import { useSettingsStore } from '../state/settings'
import { DEFAULT_SETTINGS } from '../lib/storage'

// jsdom has no layout engine, so color-contrast cannot be evaluated and its
// results are meaningless there; it is covered manually in the browser pass.
const AXE_OPTIONS = {
  rules: {
    'color-contrast': { enabled: false },
  },
}

function renderApp(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  )
}

beforeAll(async () => {
  await Promise.all([
    import('../pages/DashboardPage'),
    import('../pages/ImportPage'),
    import('../pages/SettingsPage'),
  ])
})

beforeEach(() => {
  window.localStorage.clear()
  useReviewsStore.setState({ reviews: {}, queue: [], activity: [], lastSaveError: null })
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, onboardingDone: true } })
})

async function expectNoSeriousViolations(container: HTMLElement) {
  // Let the route chunk and effects settle before auditing.
  await waitFor(() => {
    expect(container.querySelector('.skeleton')).toBeNull()
  })
  const results = await run(container, AXE_OPTIONS)
  const serious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
  const summary = serious.map((v) => `${v.id}: ${v.nodes.length} node(s) — ${v.help}`).join('\n')
  expect(serious, summary).toEqual([])
}

describe('accessibility (axe, serious/critical)', () => {
  it('dashboard has no serious or critical violations', async () => {
    const { container } = renderApp('/')
    await expectNoSeriousViolations(container)
  })

  it('import page has no serious or critical violations', async () => {
    const { container } = renderApp('/reviews/new')
    await expectNoSeriousViolations(container)
  })

  it('settings page has no serious or critical violations', async () => {
    const { container } = renderApp('/settings')
    await expectNoSeriousViolations(container)
  })
})
