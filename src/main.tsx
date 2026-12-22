import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import './styles/app.css'

// GitHub Pages serves unknown paths as 404.html, which hands the original
// path to the app root as ?p=<pathname + search + hash>. Restore it before
// the router mounts so the first render already matches the real route.
const params = new URLSearchParams(window.location.search)
const pending = params.get('p')
const base = import.meta.env.BASE_URL
if (pending && pending.startsWith('/') && !pending.startsWith('//')) {
  const withoutBase = pending.startsWith(base) ? '/' + pending.slice(base.length) : pending
  window.history.replaceState(null, '', base + withoutBase.replace(/^\/+/, ''))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={base}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
