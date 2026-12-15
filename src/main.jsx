import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './craft/styles.css'
import './craft/social.css'
import App from './App.jsx'

// Pages load on demand. If a tab was open during a new release, its old page files are gone,
// so reload to pick up the new ones (at most once a minute, in case the site is down).
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('houzeey_reloaded_at') || 0)
  if (Date.now() - last < 60000) return
  sessionStorage.setItem('houzeey_reloaded_at', String(Date.now()))
  window.location.reload()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
