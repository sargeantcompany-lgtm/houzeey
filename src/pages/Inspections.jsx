import { useCallback, useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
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

export default function Inspections() {
  const { listingId } = useParams()
  const navigate = useNavigate()
  const userId = getSession()?.id

  const [slots, setSlots] = useState([])
  const [myInspections, setMyInspections] = useState([])
  const [listing, setListing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [newSlots, setNewSlots] = useState([''])
  const [adding, setAdding] = useState(false)
  const [booking, setBooking] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [live, setLive] = useState([])
  const [liveForm, setLiveForm] = useState({ when: '', url: '' })
  const [liveBusy, setLiveBusy] = useState(false)

  const [booked, setBooked] = useState([])
  const isOwner = listing && userId === listing.user_id
  const markWatched = useCallback(() => setListing(l => (l ? { ...l, video_watched: true } : l)), [])
  const watched = useWatchTracker(listing || {}, markWatched)
  const mustWatch = !!(listing?.video && !isOwner && !listing.video_watched)

  useEffect(() => {
    let current = true
    const promises = [
      api.listings.get(listingId),
      api.inspections.slots(listingId),
    ]
    if (userId) {
      promises.push(api.inspections.mine())
    }

    Promise.all(promises)
      .then(([l, s, mine]) => {
        if (!current) return
        setListing(l)
        setLive(l.live_open_homes || [])
        if (userId && l.user_id === userId) api.inspections.forListing(listingId).then(b => current && setBooked(b)).catch(() => {})
        setSlots(s)
        if (mine) setMyInspections(mine)
      })
      .catch(() => {})
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => { current = false }
  }, [listingId, userId])

  async function handleAddSlots(e) {
    e.preventDefault()
    setError('')
    // Send the exact moment (with the seller's time zone), not a bare local time the server would read as UTC.
    const validSlots = newSlots.filter(s => s.trim()).map(s => new Date(s).toISOString())
    if (!validSlots.length) return setError('Please enter at least one time slot')

    setAdding(true)
    try {
      const added = await api.inspections.addSlots(listingId, validSlots)
      setSlots(prev => [...prev, ...added])
      setNewSlots([''])
      setSuccess('Time slots added successfully')
    } catch (err) {
      setError(err.message)
    } finally {
      setAdding(false)
    }
  }

  async function handleAddLive(e) {
    e.preventDefault()
    setError(''); setSuccess('')
    if (!liveForm.when) return setError('Choose the date and time of your live open home.')
    if (!liveForm.url.trim()) return setError('Paste the link buyers will use to join.')
    setLiveBusy(true)
    try {
      const added = await api.social.addLive(listingId, { starts_at: new Date(liveForm.when).toISOString(), url: liveForm.url.trim() })
      setLive(prev => [...prev, added].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)))
      setLiveForm({ when: '', url: '' })
      setSuccess('Live open home added. Interested buyers have been told.')
    } catch (err) {
      setError(err.message)
    } finally {
      setLiveBusy(false)
    }
  }

  async function handleRemoveLive(liveId) {
    setError(''); setSuccess('')
    try {
      await api.social.removeLive(listingId, liveId)
      setLive(prev => prev.filter(l => l.id !== liveId))
      setSuccess('Live open home removed')
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleBook(slotId) {
    setError('')
    setBooking(slotId)
    try {
      await api.inspections.book(slotId)
      setSlots(prev => prev.filter(s => s.id !== slotId))
      setSuccess('Inspection booked! You\'ll see it in your dashboard.')
    } catch (err) {
      if (err.message?.includes('video tour')) setListing(l => ({ ...l, video_watched: false }))
      setError(err.message)
    } finally {
      setBooking(null)
    }
  }

  async function handleCancel(id) {
    try {
      await api.inspections.cancel(id)
      setMyInspections(prev => prev.filter(i => i.id !== id))
      setSuccess('Inspection cancelled')
    } catch (err) {
      setError(err.message)
    }
  }

  if (loading) return <div className="container"><p className="loading-text">Loading…</p></div>
  if (!listing) return <FriendlyNotFound />
  if (!listing) return <div className="container"><p role="alert">{error || 'Listing not found.'}</p></div>

  return (
    <div className="inspections-page">
      <div className="container">
        <div className="insp-header">
          <button className="back-btn" onClick={() => navigate(`/listing/${listingId}`)}>← Back to listing</button>
          <h1>Inspection Bookings</h1>
          <p className="insp-listing-title">{listing.title} — {listing.suburb}, {listing.state}</p>
        </div>

        {error && <div className="error-msg">{error}</div>}
        {success && <div className="success-msg">{success}</div>}

        {/* Owner: add time slots */}
        {isOwner && (
          <div className="insp-section">
            <h2>Add Available Time Slots</h2>
            <form onSubmit={handleAddSlots} className="slots-form">
              {newSlots.map((slot, i) => (
                <div key={i} className="slot-input-row">
                  <input
                    type="datetime-local"
                    value={slot}
                    onChange={e => setNewSlots(prev => prev.map((s, idx) => idx === i ? e.target.value : s))}
                  />
                  {newSlots.length > 1 && (
                    <button type="button" className="remove-slot" onClick={() => setNewSlots(prev => prev.filter((_, idx) => idx !== i))}>✕</button>
                  )}
                </div>
              ))}
              <button type="button" className="btn-outline-sm" onClick={() => setNewSlots(prev => [...prev, ''])}>+ Add another slot</button>
              <button type="submit" className="btn-primary-sm" disabled={adding}>{adding ? 'Adding…' : 'Save Slots'}</button>
            </form>
          </div>
        )}

        {/* Owner: who is coming, with their buyer profile */}
        {isOwner && (
          <div className="insp-section">
            <h2>Booked Inspections</h2>
            {booked.length === 0 ? <p className="empty-text">No bookings yet.</p> : (
              <div className="my-inspections">
                {booked.map(b => (
                  <div key={b.id} className="my-insp-card" style={{ display: 'block' }}>
                    <div className="insp-dt">{formatDt(b.datetime)}</div>
                    <div className="insp-address"><strong>{b.booker_name}</strong></div>
                    <BuyerProfile buyer={b} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Buyers watch the video tour before booking */}
        {mustWatch && (
          <div className="watch-first" id="watch">
            <strong>Watch the video tour first</strong>
            <p className="empty-text" style={{ textAlign: 'left', margin: '4px 0 0' }}>The owner asks every buyer to watch the video before booking, so inspections are for people who already like the home. Booking opens once you&apos;ve watched it.</p>
            <video src={listing.video.url} poster={listing.video.thumbnailUrl} controls playsInline onTimeUpdate={watched} />
          </div>
        )}

        {/* Owner: live (online) open homes */}
        {isOwner && (
          <div className="insp-section">
            <h2>Live Open Home (online)</h2>
            <p className="empty-text" style={{ textAlign: 'left' }}>Optional. Walk buyers through your home live on Zoom, Google Meet, Teams, YouTube, Facebook, Instagram or TikTok. Set up the call or live stream in that app first, then paste its link here. Signed-in buyers see the link on your listing.</p>
            {live.length > 0 && (
              <div className="my-inspections" style={{ marginBottom: 16 }}>
                {live.map(lo => (
                  <div key={lo.id} className="my-insp-card">
                    <div>
                      <div className="insp-dt">{formatDt(lo.starts_at)}</div>
                      <div className="insp-address" style={{ wordBreak: 'break-all' }}>{lo.url}</div>
                    </div>
                    <button className="btn-danger-sm" onClick={() => handleRemoveLive(lo.id)}>Remove</button>
                  </div>
                ))}
              </div>
            )}
            <form onSubmit={handleAddLive} className="slots-form live-form" noValidate>
              <label>Date and time
                <input type="datetime-local" value={liveForm.when} onChange={e => setLiveForm(f => ({ ...f, when: e.target.value }))} />
              </label>
              <label>Join link
                <input type="url" inputMode="url" placeholder="https://zoom.us/j/…" value={liveForm.url} onChange={e => setLiveForm(f => ({ ...f, url: e.target.value }))} />
              </label>
              <button type="submit" className="btn-primary-sm" disabled={liveBusy}>{liveBusy ? 'Adding…' : 'Add live open home'}</button>
            </form>
          </div>
        )}

        {/* Available slots */}
        <div className="insp-section">
          <h2>Available Inspection Times</h2>
          {slots.length === 0 ? (
            <p className="empty-text">No inspection times available yet.</p>
          ) : (
            <div className="slots-grid">
              {slots.map(slot => (
                <div key={slot.id} className="slot-card">
                  <div className="slot-datetime">{formatDt(slot.datetime)}</div>
                  {!isOwner && userId && (
                    <button
                      className="btn-primary-sm"
                      onClick={() => handleBook(slot.id)}
                      disabled={booking === slot.id || mustWatch}
                    >
                      {mustWatch ? 'Watch the video first' : booking === slot.id ? 'Booking…' : 'Book Inspection'}
                    </button>
                  )}
                  {!userId && (
                    <button className="btn-outline-sm" onClick={() => navigate(loginPath())}>Log in to book</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* My bookings */}
        {userId && myInspections.length > 0 && (
          <div className="insp-section">
            <h2>My Booked Inspections</h2>
            <div className="my-inspections">
              {myInspections.filter(i => i.listing_id === listingId).map(insp => (
                <div key={insp.id} className="my-insp-card">
                  <div>
                    <div className="insp-dt">{formatDt(insp.datetime)}</div>
                    <div className="insp-address">{insp.listing_address}</div>
                  </div>
                  <button className="btn-danger-sm" onClick={() => handleCancel(insp.id)}>Cancel</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
