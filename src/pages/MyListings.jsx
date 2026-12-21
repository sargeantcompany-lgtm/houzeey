import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../api'
import { FACEBOOK_URL, INSTAGRAM_HANDLE, INSTAGRAM_URL } from '../siteConfig'
import { Cover, FeatureLine, priceText, timeAgo, toast } from '../craft/ui'
import BuyerProfile, { Answers } from '../components/BuyerProfile'
import SolicitorPicker from '../components/SolicitorPicker'
import { EMPTY_SOLICITOR, solicitorPayload, solicitorProblems } from '../solicitorForm'
import { canPublish, COMING_SOON_TEXT, COMING_SOON_TITLE, NSW_CONTRACT_NOTICE, NSW_CONTRACT_TICK, PUBLISH_STATES } from '../publishRules'

const STATUS = {
  draft: ['Draft (private)', 'is-wait'],
  pending_review: ['Not live yet', 'is-wait'],
  needs_changes: ['Not live yet', 'is-turn'],
  active: ['Live', 'is-ok'],
  under_offer: ['Under offer', 'is-offer'],
  sold: ['Sold', 'is-sold'],
  withdrawn: ['Withdrawn', 'is-muted'],
}
const VIDEO = { uploading: 'Video uploading', processing: 'Video processing…', ready: 'Video tour live', failed: 'Video failed – re-upload it from Edit' }

// The owner's solicitor or conveyancer for one listing: shown, added or changed.
function SolicitorPanel({ listing, onSaved, autoOpen }) {
  const has = Boolean(listing.solicitor_name)
  const [editing, setEditing] = useState(Boolean(autoOpen) && !has)
  const [value, setValue] = useState({ ...EMPTY_SOLICITOR, choice: 'now' })
  useEffect(() => {
    if (autoOpen) document.getElementById(`solicitor-${listing.id}`)?.scrollIntoView({ block: 'center' })
  }, [autoOpen, listing.id])
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  function start() {
    setValue(has && !listing.solicitor_directory_id
      ? { ...EMPTY_SOLICITOR, choice: 'now', name: listing.solicitor_name || '', firm: listing.solicitor_firm || '', email: listing.solicitor_email || '', phone: listing.solicitor_phone || '', licence: listing.solicitor_licence || '' }
      : { ...EMPTY_SOLICITOR, choice: listing.solicitor_directory_id ? 'list' : 'now', directory_id: listing.solicitor_directory_id || '', confirmed: Boolean(listing.solicitor_confirmed_at) })
    setErrors({}); setEditing(true)
  }

  async function save(e) {
    e.preventDefault()
    const found = solicitorProblems(value)
    setErrors(found)
    if (Object.keys(found).length) return
    setSaving(true)
    try {
      await api.listings.setSolicitor(listing.id, solicitorPayload(value))
      toast('Solicitor saved'); setEditing(false); onSaved()
    } catch (err) {
      if (err.fields) setErrors(err.fields)
      toast(err.message)
    } finally { setSaving(false) }
  }

  return (
    <div className={`mine-solicitor ${has ? '' : 'is-missing'}`} id={`solicitor-${listing.id}`}>
      {!editing ? (
        <p>
          {has
            ? <><strong>Solicitor:</strong> {[listing.solicitor_name, listing.solicitor_firm].filter(Boolean).join(' · ')}</>
            : <><strong>No solicitor yet.</strong> Add one before you accept an offer.</>}
          {' '}<button className="linkish" type="button" onClick={start}>{has ? 'Change' : 'Add solicitor'}</button>
        </p>
      ) : (
        <form onSubmit={save} noValidate>
          <h3>Your solicitor or conveyancer</h3>
          <SolicitorPicker value={value} onChange={v => { setValue(v); setErrors({}) }} state={listing.state} errors={errors} allowLater={false} idPrefix={`sol-${listing.id}`} />
          <div className="mine-actions" style={{ marginTop: 12 }}>
            <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save solicitor'}</button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  )
}

const SHARE_STATUS = { pending: ['Waiting for Houzeey to check', 'is-wait'], approved: ['Confirmed', 'is-ok'], rejected: ['Not confirmed', 'is-turn'] }

// Share to unlock: copy the share text, post it, then tell us where. Each confirmed post unlocks more reach.
function SharePanel({ listing }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [link, setLink] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let live = true
    api.growth.shares(listing.id).then(d => live && setData(d)).catch(e => live && setError(e.message))
    return () => { live = false }
  }, [listing.id])

  async function copy() {
    try { await navigator.clipboard.writeText(data.share_text); toast('Share text copied. Paste it into your post.') } catch { toast('Select the text and copy it.') }
  }

  async function send(e) {
    e.preventDefault()
    setSending(true); setError('')
    try { setData(await api.growth.addShare(listing.id, link.trim())); setLink(''); toast("Thanks. We'll check your post and let you know.") } catch (err) { setError(err.message) } finally { setSending(false) }
  }

  if (!data) return <div className="share-panel">{error ? <p className="form-error" role="alert">{error}</p> : <p className="muted">Loading…</p>}</div>
  return (
    <div className="share-panel">
      <h3>Share to reach more buyers</h3>
      <p className="muted">Post your listing on Facebook, Instagram or anywhere public. Use the share text so your post has your link and code <strong>{data.code}</strong>, and tag Houzeey: <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">{INSTAGRAM_HANDLE}</a> on Instagram, or our Facebook page, <a href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer">facebook.com/houzeeyapp</a>. Then paste the link to your post below. Each post we confirm unlocks more:</p>
      <ol className="share-levels">
        {data.levels.map(l => (
          <li key={l.level} className={l.unlocked ? 'is-on' : ''}>
            <span className="share-tick" aria-hidden="true">{l.unlocked ? '✓' : l.level}</span>
            <span><strong>Share {l.level}:</strong> {l.label}{l.unlocked ? ' (unlocked)' : ''}</span>
          </li>
        ))}
      </ol>
      <div className="share-text">
        <p>{data.share_text}</p>
        <button className="btn btn-outline btn-sm" type="button" onClick={copy}>Copy share text</button>
      </div>
      <form className="share-form" onSubmit={send} noValidate>
        <label className="field"><span>I&apos;ve shared. Link to my post</span>
          <input type="url" value={link} onChange={e => { setLink(e.target.value); setError('') }} placeholder="https://www.facebook.com/…" aria-invalid={Boolean(error)} aria-describedby={error ? `share-err-${listing.id}` : undefined} />
        </label>
        <button className="btn btn-primary btn-sm" type="submit" disabled={sending || !link.trim()}>{sending ? 'Sending…' : "I've shared"}</button>
      </form>
      {error && <p className="form-error" role="alert" id={`share-err-${listing.id}`}>{error}</p>}
      {data.shares.length > 0 && (
        <ul className="share-list">
          {data.shares.map(s => {
            const [label, cls] = SHARE_STATUS[s.status] || [s.status, 'is-muted']
            return (
              <li key={s.id}>
                <span className={`pill ${cls}`}>{label}</span>
                <a href={s.post_url} target="_blank" rel="noopener noreferrer nofollow">{s.post_url}</a>
                {s.status === 'rejected' && s.reason && <small className="muted">{s.reason}</small>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// Buyers who registered interest, with their answers and a quick way to message each one.
function InterestedBuyers({ listing }) {
  const [buyers, setBuyers] = useState(null)
  const [error, setError] = useState('')
  const [writing, setWriting] = useState(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(() => new Set())

  useEffect(() => {
    let live = true
    api.social.interested(listing.id).then(b => live && setBuyers(b)).catch(e => live && (setBuyers([]), setError(e.message)))
    return () => { live = false }
  }, [listing.id])

  function startWriting(b) {
    setWriting(b.user_id)
    setText(`Hi ${b.name.split(' ')[0]}, thanks for your interest in ${listing.address}. Would you like to come to an open home, or join a live one online?`)
  }

  async function send(e, b) {
    e.preventDefault()
    if (!text.trim()) return
    setSending(true)
    try {
      await api.conversations.start({ recipient_id: b.user_id, listing_id: listing.id, message: text.trim() })
      setSent(s => new Set(s).add(b.user_id)); setWriting(null)
      toast(`Message sent to ${b.name}`)
    } catch (err) { toast(err.message) } finally { setSending(false) }
  }

  if (buyers === null) return <p className="muted" style={{ marginTop: 12 }}>Loading…</p>
  if (error) return <p className="form-error" role="alert">{error}</p>
  if (!buyers.length) return <p className="muted" style={{ marginTop: 12 }}>No interested buyers yet. Buyers register their interest from your listing and video tour, after verifying their ID.</p>
  return (
    <ul className="interested-list">
      {buyers.map(b => (
        <li key={b.user_id}>
          <div className="interested-row">
            <strong>{b.name}</strong><span className="muted">{timeAgo(b.created_at)}</span>
            {sent.has(b.user_id)
              ? <Link className="btn btn-outline btn-sm" to="/messages">Sent · open Messages</Link>
              : writing !== b.user_id && <button className="btn btn-outline btn-sm" onClick={() => startWriting(b)}>Message</button>}
          </div>
          <BuyerProfile buyer={b} />
          <Answers answers={b.answers} />
          {writing === b.user_id && (
            <form onSubmit={e => send(e, b)}>
              <textarea rows={3} value={text} onChange={e => setText(e.target.value)} aria-label={`Message to ${b.name}`} maxLength={2000} />
              <div className="mine-actions" style={{ marginTop: 8 }}>
                <button className="btn btn-primary btn-sm" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send'}</button>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setWriting(null)}>Cancel</button>
              </div>
            </form>
          )}
        </li>
      ))}
    </ul>
  )
}

// Why a draft isn't live, and (in NSW) the contract tick that lets it go live.
function DraftNote({ listing, onSaved }) {
  const [saving, setSaving] = useState(false)
  if (listing.review_only) return <div className="state-note" role="note"><p><strong>Test home for Apple App Review.</strong> It can never be published.</p></div>
  if (!PUBLISH_STATES.includes(listing.state)) return <div className="state-note" role="note"><p><strong>{COMING_SOON_TITLE}.</strong> {COMING_SOON_TEXT}</p></div>
  if (listing.state !== 'NSW' || listing.contract_ready) return null
  async function tick(e) {
    setSaving(true)
    try { await api.listings.update(listing.id, { contract_ready: e.target.checked }); toast('Saved. You can now put your home on the market.'); onSaved() } catch (err) { toast(err.message) } finally { setSaving(false) }
  }
  return (
    <div className="state-note" role="note">
      <p>{NSW_CONTRACT_NOTICE}</p>
      <label className="check-line"><input type="checkbox" checked={false} onChange={tick} disabled={saving} /> {NSW_CONTRACT_TICK}</label>
    </div>
  )
}

export default function MyListings() {
  const location = useLocation()
  const [listings, setListings] = useState(null)
  const [videos, setVideos] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  // Opened from the "a buyer is interested" alert.
  const [openInterest, setOpenInterest] = useState(() => new URLSearchParams(location.search).get('interest'))
  const savedDraft = Boolean(location.state?.draft)
  const notice = !location.state?.listingSubmitted ? ''
    : savedDraft ? 'Your listing is saved as a private draft. Only you can see it. It isn’t shown to buyers, posted or emailed until you put it on the market.'
      : 'Your home is live. Share it to reach more buyers. If you haven’t added a solicitor yet, add one before you accept an offer.'
  // Opened from the "add your solicitor" reminder.
  const solicitorFor = new URLSearchParams(location.search).get('solicitor')
  // Opened from a share review alert.
  const [openShare, setOpenShare] = useState(() => new URLSearchParams(location.search).get('share'))

  const load = useCallback(() => {
    api.listings.mine().then(setListings).catch(e => { setListings([]); setError(e.message) })
    api.videos.mine().then(setVideos).catch(() => {})
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!videos.some(v => ['uploading', 'processing'].includes(v.status))) return undefined
    const t = setInterval(() => api.videos.mine().then(setVideos).catch(() => {}), 5000)
    return () => clearInterval(t)
  }, [videos])

  async function run(id, fn, done) {
    setBusy(id)
    try { await fn(); toast(done); load() } catch (e) { toast(e.message) } finally { setBusy(null) }
  }

  return (
    <>
      <section className="page-intro">
        <div className="container intro-row">
          <div>
            <h1>My listings</h1>
            <p className="muted">Manage your properties, offers and buyer messages.</p>
          </div>
          <Link className="btn btn-primary" to="/sell">+ New listing</Link>
        </div>
      </section>
      <div className="container">
        {notice && <p className="offer-status" role="status" style={{ marginTop: 24 }}><strong>{savedDraft ? 'Draft saved' : 'You’re live'}</strong><span>{notice}</span></p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {listings === null ? <p className="muted" style={{ padding: '32px 0' }}>Loading…</p> : listings.length ? (
          <div className="mine-list">
            {listings.map(l => {
              const [label, cls] = STATUS[l.status] || [l.status, 'is-muted']
              const video = videos.find(v => v.listing_id === l.id)
              return (
                <article key={l.id} className="mine-item">
                  <Link className="mine-media" to={`/listing/${l.id}`}><Cover listing={l} /></Link>
                  <div className="mine-body">
                    <span className={`pill ${cls}`}>{label}</span>
                    {video && <span className="pill is-muted" style={{ marginLeft: 6 }}>{VIDEO[video.status] || video.status}</span>}
                    <h2><Link to={`/listing/${l.id}`}>{l.address}, {l.suburb} {l.state} {l.postcode}</Link></h2>
                    <p className="muted">{priceText(l)} · {l.views || 0} views · {Number(l.enquiries) || 0} messages · {Number(l.interested_count) || 0} interested</p>
                    {['active', 'under_offer'].includes(l.status) && <p className="mine-match"><strong>{l.matching_buyers || 0}</strong> buyer{l.matching_buyers === 1 ? '' : 's'} on Houzeey match{l.matching_buyers === 1 ? 'es' : ''} your home{l.code ? <span className="muted"> · Listing code {l.code}</span> : null}</p>}
                    <FeatureLine listing={l} />
                    {l.status === 'draft' && <DraftNote listing={l} onSaved={load} />}
                    {l.status !== 'sold' && <SolicitorPanel key={`${l.id}-${l.solicitor_name || ''}-${solicitorFor === l.id}`} listing={l} onSaved={load} autoOpen={solicitorFor === l.id} />}
                    <div className="mine-actions" style={{ marginTop: 12 }}>
                      <Link className="btn btn-outline btn-sm" to={`/listing/${l.id}`}>View</Link>
                      <Link className="btn btn-outline btn-sm" to={`/listing/${l.id}/edit`}>Edit</Link>
                      <Link className="btn btn-outline btn-sm" to="/offers?tab=selling">Offers</Link>
                      <Link className="btn btn-outline btn-sm" to="/messages">Messages</Link>
                      {['active', 'under_offer'].includes(l.status) && <>
                        <button className="btn btn-outline btn-sm" aria-expanded={openInterest === l.id}
                          onClick={() => setOpenInterest(o => (o === l.id ? null : l.id))}>Interested buyers ({Number(l.interested_count) || 0})</button>
                        <Link className="btn btn-outline btn-sm" to={`/inspections/${l.id}`}>Open homes</Link>
                        <button className="btn btn-outline btn-sm" aria-expanded={openShare === l.id}
                          onClick={() => setOpenShare(o => (o === l.id ? null : l.id))}>Share to unlock ({Math.min(Number(l.approved_shares) || 0, 3)}/3)</button>
                      </>}
                      {['draft', 'pending_review', 'needs_changes', 'withdrawn'].includes(l.status) && !l.review_only && canPublish(l.state, l.contract_ready) && (
                        <button className="btn btn-outline btn-sm" disabled={busy === l.id}
                          onClick={() => run(l.id, () => api.listings.update(l.id, { status: 'active' }), 'Your home is live')}>Put on the market</button>
                      )}
                      {l.status === 'active' && (
                        <button className="btn btn-ghost btn-sm" disabled={busy === l.id}
                          onClick={() => run(l.id, () => api.listings.update(l.id, { status: 'withdrawn' }), 'Listing taken off the market')}>Take off market</button>
                      )}
                      <button className="btn btn-ghost btn-sm danger" disabled={busy === l.id}
                        onClick={() => window.confirm('Delete this listing? This cannot be undone.') && run(l.id, () => api.listings.delete(l.id), 'Listing deleted')}>Delete</button>
                    </div>
                    {openInterest === l.id && <InterestedBuyers listing={l} />}
                    {openShare === l.id && ['active', 'under_offer'].includes(l.status) && <SharePanel listing={l} />}
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="empty">
            <h2>You haven&apos;t listed a property yet</h2>
            <p>It&apos;s free and takes about ten minutes.</p>
            <Link className="btn btn-primary" to="/sell">List your property</Link>
          </div>
        )}
      </div>
    </>
  )
}
