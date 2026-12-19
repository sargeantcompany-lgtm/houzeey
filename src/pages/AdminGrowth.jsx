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

// A CSV file or pasted spreadsheet rows -> agent rows. Handles quoted cells and tabs.
const AGENT_COLUMNS = { name: ['name', 'agent', 'agent name', 'full name'], agency: ['agency', 'company', 'business'], email: ['email', 'email address'],
  phone: ['phone', 'mobile', 'phone number'], licence: ['licence', 'license', 'licence number', 'license number'],
  states: ['state', 'states'], areas: ['areas', 'suburbs', 'suburb', 'postcodes', 'postcode', 'suburbs or postcodes'] }
function parseAgentSheet(input) {
  const raw = String(input || '').replace(/^\uFEFF/, '')
  const sep = raw.split('\n')[0].includes('\t') ? '\t' : ','
  const lines = []
  let row = [], cell = '', quoted = false
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (quoted) {
      if (c === '"' && raw[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false; else cell += c
    } else if (c === '"') quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && raw[i + 1] === '\n') i++; row.push(cell); lines.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); lines.push(row) }
  const rows = lines.filter(r => r.some(c => c.trim()))
  if (!rows.length) return { rows: [], missing: [] }
  const head = rows[0].map(h => h.trim().toLowerCase())
  const at = {}
  for (const [key, names] of Object.entries(AGENT_COLUMNS)) at[key] = head.findIndex(h => names.includes(h))
  const missing = ['name', 'agency', 'email', 'states', 'areas'].filter(k => at[k] < 0)
  const list = s => String(s || '').split(/[;|]/).map(x => x.trim()).filter(Boolean)
  const out = rows.slice(1).map(r => {
    const get = k => (at[k] >= 0 ? String(r[at[k]] || '').trim() : '')
    return { name: get('name'), agency: get('agency'), email: get('email'), phone: get('phone'), licence: get('licence'),
      states: list(get('states').replace(/,/g, ';')), areas: list(get('areas')) }
  })
  return { rows: out, missing }
}

function AddAgents({ onDone }) {
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState('')
  const [note, setNote] = useState('')
  const [published, setPublished] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const parsed = parseAgentSheet(sheet)

  function readFile(e) {
    const f = e.target.files?.[0]
    if (!f) return
    const r = new FileReader()
    r.onload = () => { setSheet(String(r.result || '')); setResult(null) }
    r.readAsText(f)
  }
  async function add() {
    setError(''); setResult(null); setBusy(true)
    try {
      const r = await api.growth.importAgents({ rows: parsed.rows, source_note: note, published })
      setResult(r); onDone()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  if (!open) return <button className="btn btn-outline add-agents-open" onClick={() => setOpen(true)}>Add buyer&apos;s agents from a list</button>
  return (
    <div className="add-agents">
      <h3>Add buyer&apos;s agents from a list</h3>
      <p className="muted">Save the spreadsheet as CSV and choose it, or copy the rows (with the heading row) and paste them below.
        Columns: <strong>name, agency, email, state, suburbs</strong>, and optionally phone and licence.
        Put more than one state or suburb in a cell with a semicolon, for example <em>Paddington; Red Hill; 4064</em>.
        Agents already on Houzeey, including anyone who unsubscribed, are skipped. Added agents are approved straight away.</p>
      <input type="file" accept=".csv,text/csv,text/plain" onChange={readFile} aria-label="Choose a CSV file" />
      <textarea rows={6} placeholder={'name,agency,email,phone,licence,state,suburbs\nJane Citizen,Example Buyers Agency,jane@example.com,,,QLD,Paddington; Red Hill; 4064'}
        value={sheet} onChange={e => { setSheet(e.target.value); setResult(null) }} aria-label="Pasted agent rows" />
      {sheet && (parsed.missing.length
        ? <p className="error-msg" role="alert">The heading row is missing: {parsed.missing.join(', ')}.</p>
        : <p className="muted">{parsed.rows.length} agent{parsed.rows.length === 1 ? '' : 's'} found. First: {parsed.rows[0]?.name || '-'} ({parsed.rows[0]?.agency || '-'}), {parsed.rows[0]?.email || '-'}, {parsed.rows[0]?.states.join(', ')}, {parsed.rows[0]?.areas.join(', ')}</p>)}
      <label>Where did this list come from?
        <input value={note} maxLength={255} placeholder="e.g. Agency websites, December 2026" onChange={e => setNote(e.target.value)} />
      </label>
      <label className="add-agents-check">
        <input type="checkbox" checked={published} onChange={e => setPublished(e.target.checked)} />
        <span>These are business emails the agents publish themselves (for example on their agency website), and none of them say they don&apos;t want marketing emails.</span>
      </label>
      {error && <div className="error-msg" role="alert">{error}</div>}
      {result && (
        <div className="success-msg" role="status">
          Added {result.added}. Already on Houzeey: {result.already}.{result.problem_count ? ` Skipped ${result.problem_count} with problems:` : ''}
          {result.problems?.length > 0 && <ul>{result.problems.slice(0, 20).map(p => <li key={p.row}>Row {p.row + 1}: {p.why}</li>)}</ul>}
        </div>
      )}
      <div className="add-agents-actions">
        <button className="btn btn-primary" disabled={busy || !parsed.rows.length || parsed.missing.length > 0 || !published || !note.trim()} onClick={add}>
          {busy ? 'Adding…' : `Add ${parsed.rows.length || ''} agents`}
        </button>
        <button className="btn btn-outline" onClick={() => setOpen(false)}>Close</button>
      </div>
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
      <AddAgents onDone={() => (status === 'approved' ? load() : setStatus('approved'))} />
      <StatusSwitch value={status} onChange={v => { setRows(null); setStatus(v) }} options={[['pending', 'To approve'], ['approved', 'Approved'], ['rejected', 'Rejected']]} />
      {error && <div className="error-msg" role="alert" onClick={() => setError('')}>{error} ✕</div>}
      {rows === null ? <p className="muted">Loading…</p> : !rows.length ? <p className="muted">Nothing here.</p> : (
        <div className="admin-table">
          <div className="admin-table-head"><span>Agent</span><span>Contact</span><span>Areas</span><span>Signed up</span><span>Actions</span></div>
          {rows.map(a => (
            <div key={a.id} className="admin-table-row">
              <div><div className="listing-title-cell">{a.name}</div><div className="listing-location-cell">{a.agency}{a.licence ? ` · Licence ${a.licence}` : ''}{a.source === 'admin' ? <> · <small title={a.source_note || ''}>Added from a list</small></> : null}</div></div>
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
