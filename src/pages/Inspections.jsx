import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { getSession, loginPath } from '../auth'
import FriendlyNotFound from '../components/FriendlyNotFound'
import BuyerProfile from '../components/BuyerProfile'
import { useWatchTracker } from '../craft/Post'
import './Inspections.css'

function formatDt(dt) {
  return new Date(dt).toLocaleString('en-AU', {
    weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

const STATUS = {
  requested: ['Waiting for the owner', 'is-wait'],
  confirmed: ['Confirmed', 'is-ok'],
  declined: ['Declined', 'is-no'],
}
const MAX_QUESTIONS = 5

function Answers({ answers }) {
  if (!answers?.length) return null
  return (
    <dl className="insp-answers">
      {answers.map((x, i) => <div key={i}><dt>{x.q}</dt><dd>{x.a}</dd></div>)}
    </dl>
  )
}

// Tick the interested buyers to invite to a live open home.
function BuyerPicker({ buyers, invitedIds = [], picked, setPicked }) {
  const open = buyers.filter(b => !invitedIds.includes(b.user_id))
  if (!buyers.length) return <p className="empty-text">No interested buyers yet. Buyers appear here when they tap &ldquo;I&apos;m interested&rdquo; or request an inspection.</p>
  if (!open.length) return <p className="empty-text">Every interested buyer is invited.</p>
  return (
    <div className="invite-list">
      {open.map(b => (
        <label key={b.user_id}>
          <input type="checkbox" checked={picked.includes(b.user_id)}
            onChange={e => setPicked(p => (e.target.checked ? [...p, b.user_id] : p.filter(x => x !== b.user_id)))} />
          <span><strong>{b.name}</strong><BuyerProfile buyer={b} /></span>
        </label>
      ))}
    </div>
  )
}

function OwnerView({ listing, listingId, slots, setSlots, flash }) {
  const [requests, setRequests] = useState([])
  const [buyers, setBuyers] = useState([])
  const [live, setLive] = useState(listing.live_open_homes || [])
  const [questions, setQuestions] = useState(listing.inspection_questions?.length ? listing.inspection_questions : [''])
  const [newSlots, setNewSlots] = useState([''])
  const [liveForm, setLiveForm] = useState({ when: '', url: '' })
  const [picked, setPicked] = useState([])
  const [invitingFor, setInvitingFor] = useState(null)
  const [morePicked, setMorePicked] = useState([])
  const [busy, setBusy] = useState('')

  const load = useCallback(() => {
    api.inspections.forListing(listingId).then(setRequests).catch(() => {})
    api.social.interested(listingId).then(setBuyers).catch(() => {})
  }, [listingId])
  useEffect(() => { load() }, [load])

  async function act(key, fn, done) {
    setBusy(key)
    try { await fn(); if (done) flash('success', done) } catch (err) { flash('error', err.message) } finally { setBusy('') }
  }

  const waiting = requests.filter(r => r.status === 'requested')
  const confirmed = requests.filter(r => r.status === 'confirmed' && new Date(r.datetime) > Date.now() - 3 * 3600 * 1000)

  return <>
    <div className="insp-section">
      <h2>Inspection requests {waiting.length > 0 && <span className="insp-count">{waiting.length}</span>}</h2>
      {waiting.length === 0 ? <p className="empty-text">No requests waiting. Buyers who have watched your video and answered your questions can request a time.</p> : (
        <div className="request-list">
          {waiting.map(r => (
            <div key={r.id} className="request-card">
              <div className="request-head">
                <div><strong>{r.booker_name}</strong><div className="insp-dt">{formatDt(r.datetime)}{!r.slot_id && <span className="muted-tag">Suggested by the buyer</span>}</div></div>
                <div className="request-actions">
                  <button className="btn-primary-sm" disabled={!!busy} onClick={() => act(r.id, async () => { await api.inspections.confirm(r.id); load(); setSlots(s => s.filter(x => x.id !== r.slot_id)) }, `Confirmed. ${r.booker_name} has been told.`)}>Confirm</button>
                  <button className="btn-danger-sm" disabled={!!busy} onClick={() => act(r.id, async () => { await api.inspections.decline(r.id); load() }, 'Request declined.')}>Decline</button>
                </div>
              </div>
              <BuyerProfile buyer={r} />
              <Answers answers={r.answers} />
              {r.notes && <p className="request-note">&ldquo;{r.notes}&rdquo;</p>}
            </div>
          ))}
        </div>
      )}
    </div>

    <div className="insp-section">
      <h2>Confirmed inspections</h2>
      {confirmed.length === 0 ? <p className="empty-text">None yet.</p> : (
        <div className="my-inspections">
          {confirmed.map(b => (
            <div key={b.id} className="my-insp-card" style={{ display: 'block' }}>
              <div className="request-head">
                <div><div className="insp-dt">{formatDt(b.datetime)}</div><div className="insp-address"><strong>{b.booker_name}</strong></div></div>
                <button className="btn-danger-sm" disabled={!!busy} onClick={() => window.confirm(`Cancel ${b.booker_name}'s inspection? They'll be told.`) && act(b.id, async () => { await api.inspections.cancel(b.id); load(); api.inspections.slots(listingId).then(setSlots).catch(() => {}) }, 'Inspection cancelled.')}>Cancel</button>
              </div>
              <BuyerProfile buyer={b} />
              <Answers answers={b.answers} />
            </div>
          ))}
        </div>
      )}
    </div>

    <div className="insp-section">
      <h2>Your questions for buyers</h2>
      <p className="empty-text insp-help">Buyers already answer the standard questions (finance, settlement, and whether they need to sell first). Add up to {MAX_QUESTIONS} of your own. Buyers must answer them before they can request an inspection.</p>
      <form className="slots-form" onSubmit={e => { e.preventDefault(); act('q', async () => { const r = await api.inspections.setQuestions(listingId, questions); setQuestions(r.questions.length ? r.questions : ['']) }, 'Questions saved.') }}>
        {questions.map((q, i) => (
          <div key={i} className="slot-input-row">
            <input value={q} maxLength={200} placeholder={i === 0 ? 'e.g. Do you have pets?' : 'Another question'} aria-label={`Question ${i + 1}`}
              onChange={e => setQuestions(list => list.map((x, j) => (j === i ? e.target.value : x)))} />
            {questions.length > 1 && <button type="button" className="remove-slot" aria-label="Remove question" onClick={() => setQuestions(list => list.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
        {questions.length < MAX_QUESTIONS && <button type="button" className="btn-outline-sm" onClick={() => setQuestions(list => [...list, ''])}>+ Add a question</button>}
        <button type="submit" className="btn-primary-sm" disabled={!!busy}>Save questions</button>
      </form>
    </div>

    <div className="insp-section">
      <h2>Inspection times you offer</h2>
      <p className="empty-text insp-help">Buyers request one of these times, or suggest their own. Nothing is booked until you confirm.</p>
      {slots.length > 0 && <div className="slots-grid" style={{ marginBottom: 16 }}>{slots.map(s => <div key={s.id} className="slot-card"><div className="slot-datetime">{formatDt(s.datetime)}</div></div>)}</div>}
      <form className="slots-form" onSubmit={e => {
        e.preventDefault()
        const valid = newSlots.filter(s => s.trim())
        if (!valid.length) { flash('error', 'Choose at least one time.'); return }
        // Send the exact moment, with the seller's time zone.
        act('slots', async () => { const added = await api.inspections.addSlots(listingId, valid.map(s => new Date(s).toISOString())); setSlots(p => [...p, ...added].sort((a, b) => new Date(a.datetime) - new Date(b.datetime))); setNewSlots(['']) }, 'Times added.')
      }}>
        {newSlots.map((slot, i) => (
          <div key={i} className="slot-input-row">
            <input type="datetime-local" value={slot} aria-label={`Inspection time ${i + 1}`} onChange={e => setNewSlots(prev => prev.map((s, idx) => (idx === i ? e.target.value : s)))} />
            {newSlots.length > 1 && <button type="button" className="remove-slot" aria-label="Remove time" onClick={() => setNewSlots(prev => prev.filter((_, idx) => idx !== i))}>✕</button>}
          </div>
        ))}
        <button type="button" className="btn-outline-sm" onClick={() => setNewSlots(prev => [...prev, ''])}>+ Add another time</button>
        <button type="submit" className="btn-primary-sm" disabled={!!busy}>Save times</button>
      </form>
    </div>

    <div className="insp-section" id="live">
      <h2>Live open home (online)</h2>
      <p className="empty-text insp-help">Optional. Invite serious buyers to watch you walk through the home live on Zoom, Google Meet, Teams, YouTube, Facebook, Instagram or TikTok. They can ask questions in that app&apos;s chat. Set up the call or live stream there first, then paste its link here. Only the buyers you invite see the link.</p>
      {live.length > 0 && (
        <div className="my-inspections" style={{ marginBottom: 16 }}>
          {live.map(lo => {
            const invitedNames = buyers.filter(b => (lo.invited_ids || []).includes(b.user_id)).map(b => b.name)
            return (
              <div key={lo.id} className="my-insp-card" style={{ display: 'block' }}>
                <div className="request-head">
                  <div>
                    <div className="insp-dt">{formatDt(lo.starts_at)}</div>
                    <div className="insp-address" style={{ wordBreak: 'break-all' }}>{lo.url}</div>
                    <div className="insp-address">{invitedNames.length ? `Invited: ${invitedNames.join(', ')}` : 'No one invited yet'}</div>
                  </div>
                  <div className="request-actions">
                    <button className="btn-outline-sm" onClick={() => { setInvitingFor(invitingFor === lo.id ? null : lo.id); setMorePicked([]) }}>Invite buyers</button>
                    <button className="btn-danger-sm" disabled={!!busy} onClick={() => act(lo.id, async () => { await api.social.removeLive(listingId, lo.id); setLive(p => p.filter(x => x.id !== lo.id)) }, 'Live open home removed')}>Remove</button>
                  </div>
                </div>
                {invitingFor === lo.id && (
                  <div style={{ marginTop: 12 }}>
                    <BuyerPicker buyers={buyers} invitedIds={lo.invited_ids} picked={morePicked} setPicked={setMorePicked} />
                    {morePicked.length > 0 && <button className="btn-primary-sm" style={{ marginTop: 10 }} disabled={!!busy}
                      onClick={() => act('inv', async () => { const r = await api.social.inviteLive(listingId, lo.id, morePicked); setLive(p => p.map(x => (x.id === lo.id ? { ...x, invited_ids: r.invited_ids } : x))); setInvitingFor(null) }, 'Invitations sent.')}>Send {morePicked.length} invitation{morePicked.length === 1 ? '' : 's'}</button>}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <form className="slots-form live-form" noValidate onSubmit={e => {
        e.preventDefault()
        if (!liveForm.when) { flash('error', 'Choose the date and time of your live open home.'); return }
        if (!liveForm.url.trim()) { flash('error', 'Paste the link buyers will use to join.'); return }
        act('live', async () => {
          const added = await api.social.addLive(listingId, { starts_at: new Date(liveForm.when).toISOString(), url: liveForm.url.trim(), invite: picked })
          setLive(prev => [...prev, added].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)))
          setLiveForm({ when: '', url: '' })
        }, picked.length ? 'Live open home added and invitations sent.' : 'Live open home added. Invite buyers when you are ready.')
      }}>
        <label>Date and time
          <input type="datetime-local" value={liveForm.when} onChange={e => setLiveForm(f => ({ ...f, when: e.target.value }))} />
        </label>
        <label>Join link
          <input type="url" inputMode="url" placeholder="https://zoom.us/j/…" value={liveForm.url} onChange={e => setLiveForm(f => ({ ...f, url: e.target.value }))} />
        </label>
        <div className="live-invite-pick">
          <strong>Invite</strong>
          <BuyerPicker buyers={buyers} picked={picked} setPicked={setPicked} />
        </div>
        <button type="submit" className="btn-primary-sm" disabled={!!busy}>Add live open home</button>
      </form>
    </div>
  </>
}

function BuyerView({ listing, listingId, slots, mine, setMine, flash, onWatched }) {
  const navigate = useNavigate()
  const userId = getSession()?.id
  const [me, setMe] = useState(null)
  const [profile, setProfile] = useState({ buyer_finance: '', buyer_settle: '', buyer_sell_first: '' })
  const questions = listing.inspection_questions || []
  const [answers, setAnswers] = useState(() => questions.map(() => ''))
  const [choice, setChoice] = useState('')
  const [suggest, setSuggest] = useState('')
  const [notes, setNotes] = useState('')
  const [sending, setSending] = useState(false)
  const watched = useWatchTracker(listing, onWatched)
  const mustWatch = !!(listing.video && !listing.video_watched)

  useEffect(() => {
    if (!userId) return
    api.auth.me().then(u => {
      setMe(u)
      setProfile({ buyer_finance: u.buyer_finance || '', buyer_settle: u.buyer_settle || '', buyer_sell_first: u.buyer_sell_first == null ? '' : String(u.buyer_sell_first) })
    }).catch(() => {})
  }, [userId])

  const forHome = mine.filter(i => i.listing_id === listingId)
  const active = forHome.find(i => ['requested', 'confirmed'].includes(i.status) && new Date(i.datetime) > Date.now())
  const profileDone = profile.buyer_finance && profile.buyer_settle && profile.buyer_sell_first
  const setP = k => e => setProfile(p => ({ ...p, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    if (!profileDone) return flash('error', 'Answer the three buyer questions.')
    if (answers.some(a => !a.trim())) return flash('error', "Answer each of the owner's questions.")
    if (!choice) return flash('error', 'Choose a time, or suggest your own.')
    if (choice === 'suggest' && !suggest) return flash('error', 'Choose the time you would like to suggest.')
    setSending(true)
    try {
      const changed = !me || ['buyer_finance', 'buyer_settle'].some(k => (me[k] || '') !== profile[k]) || String(me.buyer_sell_first) !== profile.buyer_sell_first
      if (changed) setMe(await api.auth.updateProfile(profile))
      const data = { answers, notes: notes.trim() }
      const created = choice === 'suggest'
        ? await api.inspections.request(listingId, { ...data, datetime: new Date(suggest).toISOString() })
        : await api.inspections.book(choice, data)
      setMine(m => [...m, created])
      flash('success', "Request sent. You'll get an email when the owner confirms.")
    } catch (err) {
      flash('error', err.message)
    } finally {
      setSending(false)
    }
  }

  if (!userId) {
    return <div className="insp-section"><p className="empty-text">Sign in to request an inspection.</p><button className="btn-primary-sm" style={{ marginTop: 12 }} onClick={() => navigate(loginPath(`/inspections/${listingId}`))}>Sign in</button></div>
  }

  return <>
    {forHome.length > 0 && (
      <div className="insp-section">
        <h2>Your inspection requests</h2>
        <div className="my-inspections">
          {forHome.map(insp => {
            const [label, cls] = STATUS[insp.status] || [insp.status, '']
            return (
              <div key={insp.id} className="my-insp-card">
                <div>
                  <div className="insp-dt">{formatDt(insp.datetime)}</div>
                  <span className={`insp-status ${cls}`}>{label}</span>
                </div>
                {insp.status !== 'declined' && <button className="btn-danger-sm" onClick={async () => {
                  try { await api.inspections.cancel(insp.id); setMine(m => m.filter(i => i.id !== insp.id)); flash('success', insp.status === 'confirmed' ? 'Inspection cancelled. The owner has been told.' : 'Request withdrawn.') } catch (err) { flash('error', err.message) }
                }}>{insp.status === 'confirmed' ? 'Cancel' : 'Withdraw'}</button>}
              </div>
            )
          })}
        </div>
      </div>
    )}

    {!active && listing.status === 'active' && (
      <form className="insp-section request-form" onSubmit={submit} noValidate>
        <h2>Request an inspection</h2>

        <div className={`step ${mustWatch ? '' : 'is-done'}`}>
          <h3><span className="step-n">1</span> Watch the video tour</h3>
          {!listing.video ? <p className="empty-text">This home doesn&apos;t have a video tour, so you can skip this step.</p>
            : mustWatch ? <>
              <p className="empty-text">The owner asks every buyer to watch the video first. The rest of the form opens once you&apos;ve watched it.</p>
              <div className="watch-first"><video src={listing.video.url} poster={listing.video.thumbnailUrl} controls playsInline onTimeUpdate={watched} /></div>
            </> : <p className="empty-text">✓ Watched</p>}
        </div>

        <fieldset className="step" disabled={mustWatch}>
          <h3><span className="step-n">2</span> Your buyer profile</h3>
          <p className="empty-text">The owner sees these answers. They&apos;re saved to <Link to="/profile">your profile</Link> for next time.</p>
          <div className="q-row">
            <label>Finance
              <select value={profile.buyer_finance} onChange={setP('buyer_finance')}>
                <option value="">Choose…</option><option value="cash">Cash</option><option value="pre_approved">Pre-approved</option><option value="arranging">Still arranging</option>
              </select>
            </label>
            <label>Ready to settle
              <select value={profile.buyer_settle} onChange={setP('buyer_settle')}>
                <option value="">Choose…</option><option value="30">30 days</option><option value="60">60 days</option><option value="90">90+ days</option>
              </select>
            </label>
            <label>Need to sell your own home first?
              <select value={profile.buyer_sell_first} onChange={setP('buyer_sell_first')}>
                <option value="">Choose…</option><option value="false">No</option><option value="true">Yes</option>
              </select>
            </label>
          </div>
        </fieldset>

        {questions.length > 0 && (
          <fieldset className="step" disabled={mustWatch}>
            <h3><span className="step-n">3</span> The owner&apos;s questions</h3>
            {questions.map((q, i) => (
              <label key={i} className="q-answer">{q}
                <textarea rows={2} maxLength={500} value={answers[i] || ''} onChange={e => setAnswers(list => list.map((x, j) => (j === i ? e.target.value : x)))} />
              </label>
            ))}
          </fieldset>
        )}

        <fieldset className="step" disabled={mustWatch}>
          <h3><span className="step-n">{questions.length ? 4 : 3}</span> Choose a time</h3>
          <div className="time-choices">
            {slots.map(s => (
              <label key={s.id} className={`time-choice ${choice === s.id ? 'is-on' : ''}`}>
                <input type="radio" name="time" checked={choice === s.id} onChange={() => setChoice(s.id)} /> {formatDt(s.datetime)}
              </label>
            ))}
            <label className={`time-choice ${choice === 'suggest' ? 'is-on' : ''}`}>
              <input type="radio" name="time" checked={choice === 'suggest'} onChange={() => setChoice('suggest')} /> {slots.length ? 'Suggest another time' : 'Suggest a time'}
            </label>
          </div>
          {choice === 'suggest' && <input className="suggest-input" type="datetime-local" value={suggest} onChange={e => setSuggest(e.target.value)} aria-label="Suggested time" />}
          <label className="q-answer">Message to the owner (optional)
            <textarea rows={2} maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} />
          </label>
        </fieldset>

        <button type="submit" className="btn-primary-sm request-submit" disabled={mustWatch || sending}>{mustWatch ? 'Watch the video first' : sending ? 'Sending…' : 'Request inspection'}</button>
        <p className="empty-text small">Nothing is booked until the owner confirms. We&apos;ll email you either way.</p>
      </form>
    )}
  </>
}

export default function Inspections() {
  const { listingId } = useParams()
  const navigate = useNavigate()
  const userId = getSession()?.id

  const [slots, setSlots] = useState([])
  const [mine, setMine] = useState([])
  const [listing, setListing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState({ type: '', text: '' })

  useEffect(() => {
    let current = true
    Promise.all([
      api.listings.get(listingId),
      api.inspections.slots(listingId),
      userId ? api.inspections.mine() : Promise.resolve([]),
    ])
      .then(([l, s, m]) => {
        if (!current) return
        setListing(l); setSlots(s); setMine(m)
      })
      .catch(() => {})
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [listingId, userId])

  const flash = useCallback((type, text) => {
    setMsg({ type, text })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])
  const markWatched = useCallback(() => setListing(l => (l ? { ...l, video_watched: true } : l)), [])

  if (loading) return <div className="container"><p className="loading-text">Loading…</p></div>
  if (!listing) return <FriendlyNotFound />
  const isOwner = userId === listing.user_id

  return (
    <div className="inspections-page">
      <div className="container">
        <div className="insp-header">
          <button className="back-btn" onClick={() => navigate(`/listing/${listingId}`)}>← Back to listing</button>
          <h1>{isOwner ? 'Inspections and open homes' : 'Inspections'}</h1>
          <p className="insp-listing-title">{listing.address}, {listing.suburb} {listing.state}</p>
        </div>

        {msg.text && <div className={msg.type === 'error' ? 'error-msg' : 'success-msg'} role={msg.type === 'error' ? 'alert' : 'status'}>{msg.text}</div>}

        {isOwner
          ? <OwnerView listing={listing} listingId={listingId} slots={slots} setSlots={setSlots} flash={flash} />
          : <BuyerView listing={listing} listingId={listingId} slots={slots} mine={mine} setMine={setMine} flash={flash} onWatched={markWatched} />}
      </div>
    </div>
  )
}
