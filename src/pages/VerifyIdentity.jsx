import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../api'
import './VerifyIdentity.css'

const inReview = s => s?.method === 'didit' && s.status === 'pending' && /review/i.test(s.provider_status || '')
const unfinishedQuick = s => s?.method === 'didit' && s.status === 'pending' && !inReview(s)

function StatusBox({ status }) {
  if (!status) return null
  const quick = status.method === 'didit'
  if (status.status === 'approved') {
    return (
      <div className="verify-status verify-status--green" role="status">
        <div className="verify-status-icon">✅</div>
        <div><strong>Your ID is verified</strong><p>You can now list your home. <Link to="/sell">List your home</Link></p></div>
      </div>
    )
  }
  if (status.status === 'pending' && !quick) {
    return (
      <div className="verify-status verify-status--orange" role="status">
        <div className="verify-status-icon">⏳</div>
        <div><strong>Under review</strong><p>We&apos;re reviewing your documents. This usually takes 1–2 business days.</p></div>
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
        <div><strong>Quick ID check not finished</strong><p>You can pick up where you left off, or upload your ID for Houzeey to review instead.</p></div>
      </div>
    )
  }
  return (
    <div className="verify-status verify-status--red" role="status">
      <div className="verify-status-icon">❌</div>
      <div>
        <strong>{quick ? "We couldn't verify your ID" : 'Your documents were not accepted'}</strong>
        <p>{status.notes || (quick ? "The quick ID check didn't go through." : '')}</p>
        <p>{quick ? 'Try the quick check again, or upload your ID for the Houzeey team to review.' : 'Please resubmit with clearer documents, or try the quick ID check.'}</p>
      </div>
    </div>
  )
}

function UploadForm({ onBack, onDone }) {
  const [documentType, setDocumentType] = useState('passport')
  const [documentFile, setDocumentFile] = useState(null)
  const [selfieFile, setSelfieFile] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!documentFile) return setError('Add a photo or PDF of your ID document.')
    const formData = new FormData()
    formData.append('document_type', documentType)
    formData.append('document', documentFile)
    if (selfieFile) formData.append('selfie', selfieFile)
    setSubmitting(true)
    try {
      onDone(await api.identity.submit(formData))
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="verify-form">
      <button type="button" className="verify-back" onClick={onBack}>← Back to both options</button>
      <h2>Upload your ID for Houzeey to review</h2>

      <div className="form-group">
        <label htmlFor="document_type">Document type</label>
        <select id="document_type" value={documentType} onChange={e => setDocumentType(e.target.value)}>
          <option value="passport">Passport</option>
          <option value="drivers_licence">Driver&apos;s Licence</option>
          <option value="proof_of_age">Proof of Age / Photo card</option>
        </select>
      </div>

      <div className="form-group">
        <label htmlFor="document">Photo or PDF of your ID document (required)</label>
        <p className="field-hint" id="document-hint">All four corners visible, no blur. JPEG, PNG, WebP or PDF.</p>
        <input type="file" id="document" aria-describedby="document-hint" accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={e => setDocumentFile(e.target.files[0])} required />
        {documentFile && <span className="file-chosen">{documentFile.name}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="selfie">Selfie with your ID (optional but recommended)</label>
        <p className="field-hint" id="selfie-hint">A photo of you holding your ID document next to your face.</p>
        <input type="file" id="selfie" aria-describedby="selfie-hint" accept="image/jpeg,image/png,image/webp"
          onChange={e => setSelfieFile(e.target.files[0])} />
        {selfieFile && <span className="file-chosen">{selfieFile.name}</span>}
      </div>

      {error && <div className="error-msg" role="alert">{error}</div>}
      <button type="submit" className="btn-primary btn-full" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit for Verification'}</button>
      <p className="verify-privacy">🔒 Your documents are stored securely and only reviewed by Houzeey staff. They are never shared with other users.</p>
    </form>
  )
}

export default function VerifyIdentity() {
  const location = useLocation()
  const returning = location.pathname.endsWith('/done')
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
        return
      }
      if (tries >= 20) { setStatus(s); setLoading(false); setStillChecking(true); return }
      setTimeout(tick, 3000)
    }
    tick()
    return () => { stopped = true }
  }, [])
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
  const waiting = status?.status === 'pending' && (status.method !== 'didit' || inReview(status))
  const showChoices = view === 'choose' && !loading && !done && !waiting

  return (
    <div className="verify-page">
      <div className="container">
        <div className="verify-card">
          <div className="verify-header">
            <div className="verify-icon">🪪</div>
            <h1>Verify your ID</h1>
            <p>Every seller verifies their identity before listing, so buyers know homes on Houzeey are real.</p>
          </div>

          {view === 'checking' && (
            stillChecking ? (
              <div className="verify-checking" role="status">
                <h2>Still checking</h2>
                <p className="field-hint">Your check hasn&apos;t come back yet. We&apos;ll email you when it does, or you can check again now.</p>
                <button className="btn-primary btn-full" onClick={checkAgain}>Check again</button>
                <button className="verify-back" style={{ marginTop: 14 }} onClick={() => { setView('choose'); setStillChecking(false) }}>See both options</button>
              </div>
            ) : (
              <div className="verify-checking" role="status" aria-live="polite">
                <div className="verify-spinner" aria-hidden="true" />
                <h2>Checking…</h2>
                <p className="field-hint">This usually takes a few seconds.</p>
              </div>
            )
          )}

          {view === 'choose' && (loading ? <p className="loading-text">Loading…</p> : <StatusBox status={status} />)}

          {showChoices && (
            <div className="verify-choices">
              <div className="verify-choice is-quick">
                <h2>Quick ID check <span className="tag">About 2 minutes</span></h2>
                <p>Scan your ID and a selfie (about 2 minutes).</p>
                {error && <div className="error-msg" role="alert">{error}</div>}
                <button className="btn-primary btn-full" onClick={startQuick} disabled={starting}>
                  {starting ? 'Starting…' : unfinishedQuick(status) ? 'Continue quick check' : 'Start quick check'}
                </button>
                <p className="consent">Your ID is checked by our verification partner, Didit, against Australian government records.</p>
              </div>
              <div className="verify-choice">
                <h2>Houzeey&apos;s own check</h2>
                <p>Upload your ID for Houzeey to review. Usually takes 1–2 business days.</p>
                <button className="btn-outline-full" onClick={() => setView('upload')}>Upload my ID</button>
              </div>
            </div>
          )}

          {view === 'upload' && <UploadForm onBack={() => setView('choose')} onDone={s => { setStatus(s); setView('submitted') }} />}

          {view === 'submitted' && (
            <div className="verify-success">
              <div className="success-icon">✅</div>
              <h2>Submitted!</h2>
              <p>Your documents have been submitted for review. We&apos;ll update your account within 1–2 business days.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
