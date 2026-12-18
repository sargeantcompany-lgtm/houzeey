import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { Icon } from '../craft/ui'

// "Register your interest": a verified ID (the Didit check), the 3 standard buyer
// questions, then the owner's own questions. It is not an offer.
export default function RegisterInterest({ listing, onClose, onDone }) {
  const [me, setMe] = useState(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [profile, setProfile] = useState({ buyer_finance: '', buyer_settle: '', buyer_sell_first: '' })
  const questions = listing.inspection_questions || []
  const [answers, setAnswers] = useState(() => questions.map(() => ''))

  useEffect(() => {
    api.auth.me().then(u => {
      setMe(u)
      setProfile({ buyer_finance: u.buyer_finance || '', buyer_settle: u.buyer_settle || '', buyer_sell_first: u.buyer_sell_first == null ? '' : String(u.buyer_sell_first) })
    }).catch(err => setError(err.message))
  }, [])

  useEffect(() => {
    const key = e => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  const setP = k => e => setProfile(p => ({ ...p, [k]: e.target.value }))
  const back = `/listing/${listing.id}?interested=1`

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (!profile.buyer_finance || !profile.buyer_settle || !profile.buyer_sell_first) return setError('Answer the three buyer questions.')
    if (answers.some(a => !a.trim())) return setError("Answer each of the owner's questions.")
    setSending(true)
    try {
      await api.social.interest(listing.id, { ...profile, answers })
      onDone()
    } catch (err) {
      if (err.code === 'verify_id') setMe(m => ({ ...m, verified: false }))
      setError(err.message)
      setSending(false)
    }
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="interestTitle" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-card">
        <button className="icon-btn modal-close" onClick={onClose} aria-label="Close"><Icon.close /></button>
        <h2 id="interestTitle">Register your interest</h2>
        <p className="muted">{listing.address}, {listing.suburb}</p>

        {!me ? (error ? <p className="form-error" role="alert">{error}</p> : <p className="muted">Loading…</p>)
          : !me.verified ? (
            <div className="interest-verify">
              <h3>First, verify your ID</h3>
              <p>Every buyer verifies their ID before registering interest, so owners know who they&apos;re dealing with. It takes about 2 minutes: scan your ID and take a selfie.</p>
              <p className="muted">Your ID is checked by our verification partner, Didit. Houzeey doesn&apos;t keep your ID documents.</p>
              <Link className="btn btn-primary btn-block" to={`/verify-identity?next=${encodeURIComponent(back)}`}>Verify my ID</Link>
              <p className="muted small-print">You&apos;ll come back here when you&apos;re done.</p>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <h3>About you</h3>
              <p className="muted">The owner sees these answers. They&apos;re saved to <Link to="/profile">your profile</Link> for next time.</p>
              <label className="field"><span>Is your finance approved?</span>
                <select value={profile.buyer_finance} onChange={setP('buyer_finance')}>
                  <option value="">Choose…</option><option value="cash">Cash buyer</option><option value="pre_approved">Yes, pre-approved</option><option value="arranging">Still arranging</option>
                </select>
              </label>
              <label className="field"><span>When could you settle?</span>
                <select value={profile.buyer_settle} onChange={setP('buyer_settle')}>
                  <option value="">Choose…</option><option value="30">30 days</option><option value="60">60 days</option><option value="90">90 days or more</option>
                </select>
              </label>
              <label className="field"><span>Would your offer be subject to selling your own home?</span>
                <select value={profile.buyer_sell_first} onChange={setP('buyer_sell_first')}>
                  <option value="">Choose…</option><option value="false">No</option><option value="true">Yes</option>
                </select>
              </label>

              {questions.length > 0 && <>
                <h3>The owner&apos;s questions</h3>
                {questions.map((q, i) => (
                  <label key={i} className="field"><span>{q}</span>
                    <textarea rows={2} maxLength={500} value={answers[i] || ''} onChange={e => setAnswers(list => list.map((x, j) => (j === i ? e.target.value : x)))} />
                  </label>
                ))}
              </>}

              <p className="interest-not-offer"><strong>Registering interest is not an offer.</strong> It tells the owner you&apos;re a serious buyer, so they can message you or invite you to an inspection or live open home. You can make an offer later.</p>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="btn btn-primary btn-block" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Register my interest'}</button>
              <p className="muted small-print">The owner sees your name, your answers and that your ID is verified. Your email and phone stay private.</p>
            </form>
          )}
      </div>
    </div>
  )
}
