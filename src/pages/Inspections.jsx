import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { getSession, loginPath } from '../auth'
import FriendlyNotFound from '../components/FriendlyNotFound'
import BuyerProfile, { Answers } from '../components/BuyerProfile'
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

// Tick the interested buyers to invite to a live open home. Only buyers with a verified ID can join.
function BuyerPicker({ buyers, invitedIds = [], picked, setPicked }) {
  const open = buyers.filter(b => b.buyer_verified && !invitedIds.includes(b.user_id))
  if (!buyers.length) return <p className="empty-text">No interested buyers yet. Buyers appear here when they register their interest.</p>
  if (!open.length) return <p className="empty-text">Every interested buyer with a verified ID is invited.</p>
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
  const [liveForm, setLiveForm] = useState({ when: '', url: '', kind: '' })
  const [liveEnabled, setLiveEnabled] = useState(false)
  const [picked, setPicked] = useState([])
  const [invitingFor, setInvitingFor] = useState(null)
  const [morePicked, setMorePicked] = useState([])
  const [busy, setBusy] = useState('')

  const load = useCallback(() => {
    api.inspections.forListing(listingId).then(setRequests).catch(() => {})
    api.social.interested(listingId).then(setBuyers).catch(() => {})
    api.live.config().then(c => setLiveEnabled(!!c.enabled)).catch(() => {})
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
      {waiting.length === 0 ? <p className="empty-text">No requests waiting. Buyers who have watched your video and registered their interest can request a time.</p> : (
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
      <p className="empty-text insp-help">Buyers already answer the standard questions (finance, settlement, and whether they need to sell first). Add up to {MAX_QUESTIONS} of your own. Buyers answer them when they register their interest.</p>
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
      <p className="empty-text insp-help">Optional. Invite serious buyers to watch you walk through the home live and ask questions as you go. {liveEnabled ? 'Use Houzeey Live to film from your phone’s web browser while buyers watch and chat inside Houzeey, or paste a Zoom, Google Meet, Teams, YouTube, Facebook, Instagram or TikTok link.' : 'Set up the call or live stream on Zoom, Google Meet, Teams, YouTube, Facebook, Instagram or TikTok first, then paste its link here.'} Only the buyers you invite can join.</p>
      {live.length > 0 && (
        <div className="my-inspections" style={{ marginBottom: 16 }}>
          {live.map(lo => {
            const invitedNames = buyers.filter(b => (lo.invited_ids || []).includes(b.user_id)).map(b => b.name)
            return (
              <div key={lo.id} className="my-insp-card" style={{ display: 'block' }}>
                <div className="request-head">
                  <div>
                    <div className="insp-dt">{formatDt(lo.starts_at)}{lo.past ? " · finished" : ""}</div>
                    <div className="insp-address" style={{ wordBreak: 'break-all' }}>{lo.kind === 'houzeey' ? (lo.live_status === 'live' ? 'Houzeey Live · live now' : 'Houzeey Live') : lo.url}</div>
                    <div className="insp-address">{invitedNames.length ? `Invited: ${invitedNames.join(', ')}` : 'No one invited yet'}</div>
                  </div>
                  <div className="request-actions">
                    {!lo.past && lo.kind === 'houzeey' && <Link className="btn-primary-sm" to={`/live/${lo.id}`}>{lo.live_status === 'live' ? 'Back to live' : 'Go live'}</Link>}
                    {!lo.past && <button className="btn-outline-sm" onClick={() => { setInvitingFor(invitingFor === lo.id ? null : lo.id); setMorePicked([]) }}>Invite buyers</button>}
                    <button className="btn-danger-sm" disabled={!!busy} onClick={() => act(lo.id, async () => { await api.social.removeLive(listingId, lo.id); setLive(p => p.filter(x => x.id !== lo.id)) }, 'Live open home removed')}>Remove</button>
                  </div>
                </div>
                <ReplayLink lo={lo} listingId={listingId} busy={busy} act={act} onSaved={replay_url => setLive(p => p.map(x => (x.id === lo.id ? { ...x, replay_url, has_replay: Boolean(replay_url) } : x)))} />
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
        const kind = liveEnabled && liveForm.kind !== 'link' ? 'houzeey' : 'link'
        if (kind === 'link' && !liveForm.url.trim()) { flash('error', 'Paste the link buyers will use to join.'); return }
        act('live', async () => {
          const added = await api.social.addLive(listingId, { starts_at: new Date(liveForm.when).toISOString(), kind, ...(kind === 'link' ? { url: liveForm.url.trim() } : {}), invite: picked })
          setLive(prev => [...prev, added].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)))
          setLiveForm({ when: '', url: '', kind: liveForm.kind })
        }, picked.length ? 'Live open home added and invitations sent.' : 'Live open home added. Invite buyers when you are ready.')
      }}>
        <label>Date and time
          <input type="datetime-local" value={liveForm.when} onChange={e => setLiveForm(f => ({ ...f, when: e.target.value }))} />
        </label>
        {liveEnabled && (
          <fieldset className="live-kind">
            <legend>How will you stream?</legend>
            <label><input type="radio" name="live-kind" checked={liveForm.kind !== 'link'} onChange={() => setLiveForm(f => ({ ...f, kind: 'houzeey' }))} /> Houzeey Live: film from your phone’s browser, buyers watch and chat in Houzeey</label>
            <label><input type="radio" name="live-kind" checked={liveForm.kind === 'link'} onChange={() => setLiveForm(f => ({ ...f, kind: 'link' }))} /> A Zoom, Google Meet or other link</label>
          </fieldset>
        )}
        {(!liveEnabled || liveForm.kind === 'link') && (
          <label>Join link
            <input type="url" inputMode="url" placeholder="https://zoom.us/j/…" value={liveForm.url} onChange={e => setLiveForm(f => ({ ...f, url: e.target.value }))} />
          </label>
        )}
        <div className="live-invite-pick">
          <strong>Invite</strong>
          <BuyerPicker buyers={buyers} picked={picked} setPicked={setPicked} />
        </div>
        <button type="submit" className="btn-primary-sm" disabled={!!busy}>Add live open home</button>
      </form>
    </div>
  </>
}

// After a live open home: paste the recording link so invited and interested buyers can watch it later.
function ReplayLink({ lo, listingId, busy, act, onSaved }) {
  const [value, setValue] = useState(lo.replay_url || '')
  const saved = lo.replay_url || ''
  return (
    <form className="replay-form" noValidate onSubmit={e => {
      e.preventDefault()
      act(`replay-${lo.id}`, async () => { const r = await api.social.setReplay(listingId, lo.id, value.trim()); onSaved(r.replay_url) }, value.trim() ? 'Replay link saved. Invited and interested buyers can watch it.' : 'Replay link removed.')
    }}>
      <label>Replay link {lo.past ? '' : '(add it after the live open home)'}
        <input type="url" inputMode="url" placeholder="https://youtube.com/… or your Zoom recording link" value={value} onChange={e => setValue(e.target.value)} />
      </label>
      <button type="submit" className="btn-outline-sm" disabled={!!busy || value.trim() === saved}>{saved && !value.trim() ? 'Remove replay' : 'Save replay link'}</button>
    </form>
  )
}

function BuyerView({ listing, listingId, slots, mine, setMine, flash, onWatched }) {
  const navigate = useNavigate()
  const userId = getSession()?.id
  const [verified, setVerified] = useState(null)
  const [choice, setChoice] = useState('')
  const [suggest, setSuggest] = useState('')
  const [notes, setNotes] = useState('')
  const [sending, setSending] = useState(false)
  const watched = useWatchTracker(listing, onWatched)
  const mustWatch = !!(listing.video && !listing.video_watched)

  useEffect(() => {
    if (!userId) return
    api.auth.me().then(u => setVerified(!!u.verified)).catch(() => {})
  }, [userId])

  const forHome = mine.filter(i => i.listing_id === listingId)
  const active = forHome.find(i => ['requested', 'confirmed'].includes(i.status) && new Date(i.datetime) > Date.now())
  const registered = !!listing.interested
  const locked = mustWatch || !registered
  const interestLink = `/listing/${listingId}?interested=1`

  async function submit(e) {
    e.preventDefault()
    if (!registered) return flash('error', 'Register your interest in this home first.')
    if (!choice) return flash('error', 'Choose a time, or suggest your own.')
    if (choice === 'suggest' && !suggest) return flash('error', 'Choose the time you would like to suggest.')
    setSending(true)
    try {
      const data = { notes: notes.trim() }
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

        <div className={`step ${registered ? 'is-done' : ''}`}>
          <h3><span className="step-n">2</span> Register your interest</h3>
          {registered
            ? <p className="empty-text">✓ Registered. The owner has your answers and knows your ID is verified.</p>
            : <>
              <p className="empty-text">{verified === false
                ? 'Verify your ID (about 2 minutes), then answer the standard buyer questions and the owner’s questions. It’s not an offer.'
                : 'Answer the standard buyer questions and the owner’s questions. It’s not an offer.'}</p>
              <Link className="btn-outline-sm" to={interestLink}>Register your interest</Link>
            </>}
        </div>

        <fieldset className="step" disabled={locked}>
          <h3><span className="step-n">3</span> Choose a time</h3>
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

        <button type="submit" className="btn-primary-sm request-submit" disabled={locked || sending}>{mustWatch ? 'Watch the video first' : !registered ? 'Register your interest first' : sending ? 'Sending…' : 'Request inspection'}</button>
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
