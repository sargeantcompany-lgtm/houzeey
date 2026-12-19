import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const when = v => (v ? new Date(v).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

function StatusSwitch({ value, onChange, options }) {
  return (
    <div className="admin-sub-tabs" role="tablist">
      {options.map(([key, label]) => (
        <button key={key} role="tab" aria-selected={value === key} className={`admin-sub-tab ${value === key ? 'active' : ''}`} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  )
}

// Owners say "I've shared" with a link to their post. Check the post is public and shows the listing code, then confirm.
export function AdminShares() {
  const [status, setStatus] = useState('pending')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [reasons, setReasons] = useState({})

  const load = useCallback(() => { api.growth.adminShares(status).then(setRows).catch(e => { setRows([]); setError(e.message) }) }, [status])
  useEffect(() => { load() }, [load])

  async function review(id, decision) {
    setError('')
    try {
      const r = await api.growth.reviewShare(id, { status: decision, reason: reasons[id] || '' })
      setRows(list => list.filter(x => x.id !== id))
      if (decision === 'approved' && r.unlocked?.length) setError('')
    } catch (e) { setError(e.message) }
  }

  return (
    <div className="admin-section">
      <p className="muted admin-help">Open each post. Confirm it if it&apos;s public and shows the listing link or code. Share 1 emails buyer&apos;s agents in the suburb, share 2 widens the ad area, share 3 emails buyers who asked for matching homes.</p>
      <StatusSwitch value={status} onChange={v => { setRows(null); setStatus(v) }} options={[['pending', 'To check'], ['approved', 'Confirmed'], ['rejected', 'Rejected']]} />
      {error && <div className="error-msg" role="alert" onClick={() => setError('')}>{error} ✕</div>}
      {rows === null ? <p className="muted">Loading…</p> : !rows.length ? <p className="muted">Nothing here.</p> : (
        <div className="admin-table">
          <div className="admin-table-head"><span>Listing</span><span>Post</span><span>Sent</span><span>Shares confirmed</span><span>Actions</span></div>
          {rows.map(s => (
            <div key={s.id} className="admin-table-row">
              <div><div className="listing-title-cell">{s.code} · {s.suburb} {s.state}</div><div className="listing-location-cell">{s.owner_name}</div></div>
              <a className="admin-link" href={s.post_url} target="_blank" rel="noopener noreferrer nofollow">{s.post_url}</a>
              <span>{when(s.created_at)}</span>
              <span>{s.approved_count} of 3{s.reason ? <><br /><small>{s.reason}</small></> : null}</span>
              {status === 'pending' ? (
                <div className="admin-actions admin-actions-col">
                  <input className="admin-reason" aria-label={`Reason if rejecting ${s.code}`} placeholder="Reason if rejecting (optional)" value={reasons[s.id] || ''} onChange={e => setReasons(r => ({ ...r, [s.id]: e.target.value }))} maxLength={500} />
                  <div className="admin-actions">
                    <button className="act-btn act-green" onClick={() => review(s.id, 'approved')}>Confirm</button>
                    <button className="act-btn act-red" onClick={() => review(s.id, 'rejected')}>Reject</button>
                  </div>
                </div>
              ) : <span>{when(s.reviewed_at)}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// Buyer's agents who signed up. Check the licence, then approve. Approved agents get listing emails for their areas.
export function AdminAgents() {
  const [status, setStatus] = useState('pending')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(() => { api.growth.adminAgents(status).then(setRows).catch(e => { setRows([]); setError(e.message) }) }, [status])
  useEffect(() => { load() }, [load])

  async function review(id, next) {
    setError('')
    try { await api.growth.reviewAgent(id, next); setRows(list => list.filter(x => x.id !== id)) } catch (e) { setError(e.message) }
  }

  return (
    <div className="admin-section">
      <p className="muted admin-help">Check each agent&apos;s licence on your state&apos;s public register before approving. Approved agents are emailed when a listing in their area gets its first confirmed share.</p>
      <StatusSwitch value={status} onChange={v => { setRows(null); setStatus(v) }} options={[['pending', 'To approve'], ['approved', 'Approved'], ['rejected', 'Rejected']]} />
      {error && <div className="error-msg" role="alert" onClick={() => setError('')}>{error} ✕</div>}
      {rows === null ? <p className="muted">Loading…</p> : !rows.length ? <p className="muted">Nothing here.</p> : (
        <div className="admin-table">
          <div className="admin-table-head"><span>Agent</span><span>Contact</span><span>Areas</span><span>Signed up</span><span>Actions</span></div>
          {rows.map(a => (
            <div key={a.id} className="admin-table-row">
              <div><div className="listing-title-cell">{a.name}</div><div className="listing-location-cell">{a.agency} · Licence {a.licence}</div></div>
              <span>{a.email}{a.phone ? <><br /><small>{a.phone}</small></> : null}</span>
              <span>{a.states.join(', ')}<br /><small>{a.areas.join(', ')}</small></span>
              <span>{when(a.created_at)}{a.unsubscribed_at ? <><br /><small>Unsubscribed</small></> : null}</span>
              <div className="admin-actions">
                {status !== 'approved' && <button className="act-btn act-green" onClick={() => review(a.id, 'approved')}>Approve</button>}
                {status !== 'rejected' && <button className="act-btn act-red" onClick={() => review(a.id, 'rejected')}>{status === 'approved' ? 'Remove' : 'Reject'}</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// Ready-made ads to launch by hand in Meta Ads Manager. Mark each one launched with the date.
export function AdminAds() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [dates, setDates] = useState({})
  const [show, setShow] = useState('todo')

  const load = () => api.growth.adminAds().then(setRows).catch(e => { setRows([]); setError(e.message) })
  useEffect(() => { load() }, [])

  async function launch(a) {
    setError('')
    try { await api.growth.launchAd(a.listing_id, a.level, dates[a.listing_id] || today()); load() } catch (e) { setError(e.message) }
  }
  async function copy(t) { try { await navigator.clipboard.writeText(t) } catch { /* select by hand */ } }

  const list = (rows || []).filter(a => (show === 'todo' ? !a.launched : a.launched))
  return (
    <div className="admin-section">
      <p className="muted admin-help">Each live listing gets an ad for its area. When an owner&apos;s second share is confirmed, the listing comes back here with a wider area. Create the ad in Meta Ads Manager, then mark it launched.</p>
      <StatusSwitch value={show} onChange={setShow} options={[['todo', 'To launch'], ['done', 'Launched']]} />
      {error && <div className="error-msg" role="alert" onClick={() => setError('')}>{error} ✕</div>}
      {rows === null ? <p className="muted">Loading…</p> : !list.length ? <p className="muted">Nothing here.</p> : (
        <div className="ad-queue">
          {list.map(a => (
            <article key={`${a.listing_id}-${a.level}`} className="ad-card">
              {a.photo ? <img src={a.photo} alt="" /> : <div className="ad-photo-missing">No photo</div>}
              <div className="ad-body">
                <p className="ad-code">{a.code}{a.level === 2 && <span className="ad-wider">Wider area</span>}</p>
                <h3>{a.headline}</h3>
                <p><strong>{a.price}</strong> · {a.suburb}</p>
                <p className="muted">Suggested area: {a.suggested_area}</p>
                <p className="ad-text">{a.ad_text} <button className="linkish" onClick={() => copy(a.ad_text)}>Copy text</button></p>
                <p className="ad-link"><a href={a.link} target="_blank" rel="noopener noreferrer">{a.link}</a> <button className="linkish" onClick={() => copy(a.link)}>Copy link</button></p>
                {a.launches.length > 0 && <p className="muted">Launched: {a.launches.map(l => `${l.level === 2 ? 'wider' : 'normal'} area on ${when(l.launched_on)}`).join(', ')}</p>}
                {!a.launched && (
                  <div className="admin-actions">
                    <label className="ad-date">Launched on <input type="date" value={dates[a.listing_id] || today()} onChange={e => setDates(d => ({ ...d, [a.listing_id]: e.target.value }))} /></label>
                    <button className="act-btn act-green" onClick={() => launch(a)}>Mark launched</button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
