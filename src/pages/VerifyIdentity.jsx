import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api'
import './VerifyIdentity.css'

const inReview = s => s?.method === 'didit' && s.status === 'pending' && /review/i.test(s.provider_status || '')
const unfinishedQuick = s => s?.method === 'didit' && s.status === 'pending' && !inReview(s)

// Where to go after the check, e.g. back to the listing a buyer was registering interest in.
// Kept in sessionStorage because Didit sends people back to /verify-identity/done.
const NEXT_KEY = 'houzeey_verify_next'
function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/verify-identity') ? value : null
}
function readNext() {
  try { return safeNext(sessionStorage.getItem(NEXT_KEY)) } catch { return null }
}

function StatusBox({ status, next }) {
  if (!status) return null
  const quick = status.method === 'didit'
  if (status.status === 'approved') {
    return (
      <div className="verify-status verify-status--green" role="status">
        <div className="verify-status-icon">✅</div>
        <div><strong>Your ID is verified</strong>{next
          ? <p>You can now register your interest. <Link to={next}>Continue</Link></p>
          : <p>You can now list your home, register interest in homes and request inspections. <Link to="/sell">List your home</Link> or <Link to="/buy">find a home</Link>.</p>}</div>
      </div>
    )
  }
  // Houzeey's own upload check has closed. Anyone still waiting on it uses the quick check.
  if (!quick) {
    return (
      <div className="verify-status verify-status--orange" role="status">
        <div className="verify-status-icon">🪪</div>
        <div><strong>Please use the quick ID check</strong><p>Houzeey no longer reviews uploaded IDs. The quick check below takes about 2 minutes.</p></div>
      </div>
    )
  }
  if (inReview(status)) {
    return (
      <div className="verify-status verify-status--orange" role="status">
        <div className="verify-status-icon">⏳</div>
        <div><strong>Being reviewed</strong><p>Your quick ID check needs a closer look by our verification partner. We&apos;ll email you as soon as it&apos;s done.</p></div>
      </div>
    )
  }
  if (unfinishedQuick(status)) {
    return (
      <div className="verify-status verify-status--orange" role="status">
        <div className="verify-status-icon">⏸️</div>
        <div><strong>ID check not finished</strong><p>You can pick up where you left off.</p></div>
      </div>
    )
  }
  return (
    <div className="verify-status verify-status--red" role="status">
      <div className="verify-status-icon">❌</div>
      <div>
        <strong>We couldn&apos;t verify your ID</strong>
        <p>{status.notes || "The ID check didn't go through."}</p>
        <p>You can try again. Have your passport or driver&apos;s licence ready, in good light. If it keeps failing, contact <a href="mailto:hello@houzeey.com">hello@houzeey.com</a>.</p>
      </div>
    </div>
  )
}

export default function VerifyIdentity() {
  const location = useLocation()
  const navigate = useNavigate()
  const returning = location.pathname.endsWith('/done')
  const [next] = useState(() => {
    const fromUrl = safeNext(new URLSearchParams(location.search).get('next'))
    try {
      if (fromUrl) sessionStorage.setItem(NEXT_KEY, fromUrl)
      else if (!returning) sessionStorage.removeItem(NEXT_KEY)
    } catch { /* private browsing */ }
    return fromUrl || readNext()
  })
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState(returning ? 'checking' : 'choose')
  const [stillChecking, setStillChecking] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (returning) return
    api.identity.me().then(setStatus).catch(() => setStatus(null)).finally(() => setLoading(false))
  }, [returning])

  // Back from Didit: ask our server (which asks Didit) until there's an answer.
  // The status in Didit's return link is only a hint, so it isn't used.
  const poll = useCallback(() => {
    let tries = 0
    let stopped = false
    const tick = async () => {
      if (stopped) return
      tries += 1
      const s = await api.idCheck.status().catch(() => null)
      if (stopped) return
      if (s && (s.status !== 'pending' || inReview(s))) {
        setStatus(s); setLoading(false); setView('choose')
        // Verified while registering interest: straight back to the listing.
        const back = readNext()
        if (s.status === 'approved' && back) {
          try { sessionStorage.removeItem(NEXT_KEY) } catch { /* ignore */ }
          navigate(back, { replace: true })
        }
        return
      }
      if (tries >= 20) { setStatus(s); setLoading(false); setStillChecking(true); return }
      setTimeout(tick, 3000)
    }
    tick()
    return () => { stopped = true }
  }, [navigate])
  useEffect(() => (returning ? poll() : undefined), [returning, poll])
  const checkAgain = () => { setStillChecking(false); setView('checking'); poll() }

  async function startQuick() {
    setError('')
    setStarting(true)
    try {
      const { url } = await api.idCheck.start()
      window.location.assign(url)
    } catch (err) {
      setError(err.message)
      setStarting(false)
    }
  }

  const done = status?.status === 'approved'
  const waiting = inReview(status)
  const showChoices = view === 'choose' && !loading && !done && !waiting

  return (
    <div className="verify-page">
      <div className="container">
        <div className="verify-card">
          <div className="verify-header">
            <div className="verify-icon">🪪</div>
            <h1>Verify your ID</h1>
            <p>{next
              ? 'Every buyer verifies their ID before registering interest, so owners know who they’re dealing with.'
              : 'Everyone verifies their ID before selling or registering interest, so homes and buyers on Houzeey are real.'}</p>
          </div>

          {view === 'checking' && (
            stillChecking ? (
              <div className="verify-checking" role="status">
                <h2>Still checking</h2>
                <p className="field-hint">Your check hasn&apos;t come back yet. We&apos;ll email you when it does, or you can check again now.</p>
                <button className="btn-primary btn-full" onClick={checkAgain}>Check again</button>
                <button className="verify-back" style={{ marginTop: 14 }} onClick={() => { setView('choose'); setStillChecking(false) }}>Back</button>
              </div>
            ) : (
              <div className="verify-checking" role="status" aria-live="polite">
                <div className="verify-spinner" aria-hidden="true" />
                <h2>Checking…</h2>
                <p className="field-hint">This usually takes a few seconds.</p>
              </div>
            )
          )}

          {view === 'choose' && (loading ? <p className="loading-text">Loading…</p> : <StatusBox status={status} next={next} />)}

          {showChoices && (
            <div className="verify-choices">
              <div className="verify-choice is-quick">
                <h2>Quick ID check <span className="tag">About 2 minutes</span></h2>
                <p>Scan your passport or driver&apos;s licence and take a selfie.</p>
                {error && <div className="error-msg" role="alert">{error}</div>}
                <button className="btn-primary btn-full" onClick={startQuick} disabled={starting}>
                  {starting ? 'Starting…' : unfinishedQuick(status) ? 'Continue quick check' : 'Start quick check'}
                </button>
                <p className="consent">Your ID is checked by our verification partner, Didit, against Australian government records. Houzeey keeps only the result, never your ID documents.</p>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
