import { useEffect, useState } from 'react'
import { api } from '../api'

const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']
const BLANK = { firm: '', contact_name: '', phone: '', email: '', states: [], suburbs: '', website: '', admin_note: '', referral_fee: false }
const complete = f => Boolean(f.contact_name && f.email && f.states?.length)

// Admin: the solicitor list owners choose from. Add, edit and hide firms.
export default function AdminSolicitors() {
  const [firms, setFirms] = useState(null)
  const [form, setForm] = useState(null) // null = closed; { id?, ...fields }
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = () => api.admin.solicitors().then(setFirms).catch(e => { setFirms([]); setError(e.message) })
  useEffect(() => { load() }, [])

  const set = patch => setForm(f => ({ ...f, ...patch }))
  const toggleState = s => set({ states: form.states.includes(s) ? form.states.filter(x => x !== s) : [...form.states, s] })

  async function save(e) {
    e.preventDefault()
    setSaving(true); setError('')
    const { id, ...fields } = form
    try {
      if (id) await api.admin.updateSolicitor(id, fields)
      else await api.admin.addSolicitor(fields)
      setForm(null); load()
    } catch (err) { setError(err.message) } finally { setSaving(false) }
  }

  async function setHidden(f, hidden) {
    setError('')
    try { await api.admin.updateSolicitor(f.id, { hidden }); load() } catch (err) { setError(err.message) }
  }

  return (
    <div className="admin-section admin-solicitors">
      <div className="admin-sol-head">
        <p className="muted">Owners can pick a firm from this list when they list their home, or later from My listings. It&apos;s shown as <strong>suggestions only</strong>, with the disclaimer, and never with fees. Don&apos;t call any firm &quot;approved&quot;, &quot;partner&quot; or &quot;verified&quot;. Hidden firms aren&apos;t shown to owners. A firm stays hidden until it has a contact, an email and a state. Listings that already chose a firm keep its details.</p>
        {!form && <button className="act-btn act-green" onClick={() => setForm({ ...BLANK })}>+ Add a firm</button>}
      </div>
      {error && <div className="error-msg" role="alert" onClick={() => setError('')}>{error} ✕</div>}

      {form && (
        <form className="admin-sol-form" onSubmit={save}>
          <h3>{form.id ? 'Edit firm' : 'Add a firm'}</h3>
          <label>Firm name<input value={form.firm} onChange={e => set({ firm: e.target.value })} maxLength={255} required /></label>
          <label>Contact name<input value={form.contact_name || ''} onChange={e => set({ contact_name: e.target.value })} maxLength={255} /></label>
          <label>Phone<input type="tel" value={form.phone || ''} onChange={e => set({ phone: e.target.value })} maxLength={50} /></label>
          <label>Email<input type="email" value={form.email || ''} onChange={e => set({ email: e.target.value })} maxLength={255} /></label>
          <label>Website (optional)<input type="url" value={form.website || ''} onChange={e => set({ website: e.target.value })} maxLength={500} placeholder="https://www.firm.com.au" /></label>
          <fieldset>
            <legend>States served</legend>
            {STATES.map(s => <label key={s} className="admin-sol-state"><input type="checkbox" checked={form.states.includes(s)} onChange={() => toggleState(s)} /> {s}</label>)}
          </fieldset>
          <label>Suburbs or areas served (optional)<textarea rows={2} value={form.suburbs} onChange={e => set({ suburbs: e.target.value })} maxLength={2000} placeholder="e.g. Gold Coast, Brisbane south" /></label>
          <label>Private note (only admins see this)<textarea rows={2} value={form.admin_note || ''} onChange={e => set({ admin_note: e.target.value })} maxLength={2000} placeholder="e.g. confirmed by email they handle owner sales" /></label>
          <label className="admin-sol-check"><input type="checkbox" checked={form.referral_fee} onChange={e => set({ referral_fee: e.target.checked })} /> Houzeey gets a referral fee from this firm (adds &quot;Houzeey may receive a referral fee from some firms on this list.&quot; for owners)</label>
          {!complete(form) && <p className="muted">This firm will stay hidden until it has a contact name, an email and at least one state.</p>}
          <div className="admin-actions">
            <button className="act-btn act-green" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button className="act-btn" type="button" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      {firms === null ? <p className="muted">Loading…</p> : !firms.length ? (
        <p className="muted">The list is empty. Owners can still add their own solicitor.</p>
      ) : (
        <div className="admin-table">
          <div className="admin-table-head"><span>Firm</span><span>Contact</span><span>Serves</span><span>Status</span><span>Actions</span></div>
          {firms.map(f => (
            <div key={f.id} className="admin-table-row">
              <div>
                <div className="listing-title-cell">{f.firm}</div>
                <div className="listing-location-cell">{f.listings} listing{f.listings === 1 ? '' : 's'} chose them{f.referral_fee ? ' · referral fee' : ''}</div>
                {f.website && <a href={f.website} target="_blank" rel="noopener noreferrer"><small>{f.website}</small></a>}
                {f.admin_note && <div><small className="muted">{f.admin_note}</small></div>}
              </div>
              <span>{f.contact_name || <em className="muted">No contact yet</em>}<br /><small>{f.email}{f.phone ? ` · ${f.phone}` : ''}</small></span>
              <span>{f.states.join(', ') || '—'}{f.suburbs ? <><br /><small>{f.suburbs}</small></> : null}</span>
              <span className={`listing-status ${f.hidden ? 'status-withdrawn' : 'status-active'}`}>{f.hidden ? 'Hidden' : 'Shown'}</span>
              <div className="admin-actions">
                <button className="act-btn act-orange" onClick={() => setForm({ id: f.id, firm: f.firm, contact_name: f.contact_name || '', phone: f.phone || '', email: f.email || '', states: f.states, suburbs: f.suburbs, website: f.website || '', admin_note: f.admin_note || '', referral_fee: f.referral_fee })}>Edit</button>
                <button className={`act-btn ${f.hidden ? 'act-green' : 'act-red'}`} onClick={() => setHidden(f, !f.hidden)} disabled={f.hidden && !complete(f)} title={f.hidden && !complete(f) ? 'Add a contact, email and state first' : undefined}>{f.hidden ? 'Show' : 'Hide'}</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
