import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  Bookmark,
  GitPullRequest,
  LayoutDashboard,
  ListTodo,
  Menu,
  Plus,
  Search,
  Settings,
  History,
  HelpCircle,
  ShieldCheck,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useReviewsStore } from '../../state/reviews'
import { useShortcuts } from '../../hooks/useShortcuts'
import { CommandPalette } from './CommandPalette'
import { ShortcutHelp } from './ShortcutHelp'

const NAV = [
  { group: 'Workspace', items: [
    { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/reviews', label: 'Reviews', icon: GitPullRequest },
    { to: '/queue', label: 'Review queue', icon: ListTodo },
    { to: '/history', label: 'History', icon: History },
  ]},
  { group: 'Insights', items: [
    { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/saved', label: 'Saved findings', icon: Bookmark },
  ]},
  { group: 'Product', items: [
    { to: '/how-it-works', label: 'How it works', icon: HelpCircle },
    { to: '/settings', label: 'Settings', icon: Settings },
  ]},
]

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const reviews = useReviewsStore((s) => s.reviews)
  const queue = useReviewsStore((s) => s.queue)

  const reviewCount = Object.keys(reviews).length
  const queueCount = queue.filter((q) => q.status !== 'done').length

  const shortcuts = useMemo(
    () => [
      { keys: 'mod+k', label: 'Search / command palette', run: () => setPaletteOpen((v) => !v) },
      { keys: '?', label: 'Keyboard shortcuts', run: () => setHelpOpen(true) },
      { keys: 'mod+n', label: 'Import a pull request', run: () => navigate('/reviews/new') },
      { keys: 'mod+b', label: 'Toggle sidebar', run: () => setCollapsed((v) => !v) },
      { keys: 'escape', label: 'Close overlays', run: () => { setPaletteOpen(false); setHelpOpen(false) } },
    ],
    [navigate],
  )
  useShortcuts(shortcuts)

  const crumb = useMemo(() => {
    const seg = location.pathname.split('/').filter(Boolean)
    if (seg.length === 0) return 'Overview'
    if (seg[0] === 'reviews' && seg[1] === 'new') return 'Import pull request'
    if (seg[0] === 'reviews' && seg[1]) return 'Review workspace'
    return seg[0].replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
  }, [location.pathname])

  return (
    <div className="shell">
      {/* Keyboard users can jump past the sidebar and top bar. */}
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
      >
        Skip to main content
      </a>
      <aside className={`sidebar${collapsed ? ' collapsed' : ''}`} aria-label="Main navigation">
        <div className="sidebar-brand">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="7" fill="var(--surface-2)" />
            <path d="M8 23V9h4v10.5h5V23H8z" fill="var(--accent)" />
            <path d="M17 13h7M17 17h7" stroke="var(--text)" strokeWidth="2" strokeLinecap="round" />
            <circle cx="24.5" cy="13" r="1.6" fill="var(--accent)" />
            <circle cx="24.5" cy="19" r="1.6" fill="var(--warning)" />
          </svg>
          {!collapsed && (
            <span className="brand-name">
              Diff<em>Lens</em>
            </span>
          )}
        </div>
        <nav className="nav">
          {NAV.map((section) => (
            <div key={section.group}>
              <div className="nav-section-label">{section.group}</div>
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={section.items.find((i) => i.to === item.to)?.end}
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  title={collapsed ? item.label : undefined}
                >
                  <item.icon size={16} aria-hidden />
                  <span>{item.label}</span>
                  {item.to === '/reviews' && reviewCount > 0 && <span className="nav-count">{reviewCount}</span>}
                  {item.to === '/queue' && queueCount > 0 && <span className="nav-count">{queueCount}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            title="Toggle sidebar (Ctrl+B)"
          >
            <Menu size={15} aria-hidden />
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-breadcrumb">
            <ShieldCheck size={14} aria-hidden style={{ color: 'var(--accent)' }} />
            <span>DiffLens</span>
            <span aria-hidden>/</span>
            <span className="crumb-current">{crumb}</span>
          </div>
          <button className="topbar-search" onClick={() => setPaletteOpen(true)} aria-label="Search reviews, findings... Ctrl K">
            <Search size={14} aria-hidden />
            <span>Search reviews, findings...</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/reviews/new')}>
            <Plus size={14} aria-hidden />
            Import PR
          </button>
        </header>
        <main className="page" id="main-content" tabIndex={0}>
          <Outlet />
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} shortcuts={shortcuts} />
    </div>
  )
}
