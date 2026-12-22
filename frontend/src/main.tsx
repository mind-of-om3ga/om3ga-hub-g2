import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import { App } from './App'
import { installLifecycleTeardown } from './lifecycleTeardown'
import { installRingEventFilter } from './ringFilter'
import './app.css'

function showFatal(msg: string) {
  const el = document.getElementById('root')
  if (el && !el.innerText.trim()) {
    el.innerHTML = `<pre style="padding:16px;color:#dc2626;font-size:13px;white-space:pre-wrap;font-family:monospace">OM3GA Boot Error:\n${msg}</pre>`
  }
}
installLifecycleTeardown()
installRingEventFilter()
window.addEventListener('error', (e) => showFatal(String(e.error?.stack || e.message || e)))
window.addEventListener('unhandledrejection', (e) => showFatal(String(e.reason?.stack || e.reason || e)))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
