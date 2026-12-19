import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { money, toast, typeLabel } from '../craft/ui'

const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']
const TYPES = ['house', 'apartment', 'townhouse', 'unit', 'land', 'rural']
const PRICES = [300000, 400000, 500000, 600000, 700000, 800000, 900000, 1000000, 1250000, 1500000, 2000000, 3000000, 5000000]

// A new search, filled in from the Buy page's filters when it sends people here.
function startingForm(params) {
  const q = (params.get('q') || '').trim()
  const qIsState = STATES.includes(q.toUpperCase())
  return {
    name: '',
    state: (params.get('state') || (qIsState ? q.toUpperCase() : '')).toUpperCase(),
    areas: qIsState ? '' : q,
    min_price: params.get('min_price') || '', max_price: params.get('max_price') || '',
    min_beds: params.get('beds') || '', min_baths: '',
    property_types: params.get('property_type') ? [params.get('property_type')] : [],
  }
}

function describe(s) {
  const where = [s.areas.map(a => a.replace(/\b\w/g, c => c.toUpperCase())).join(', '), s.state].filter(Boolean).join(', ')
  const price = s.min_price && s.max_price ? `${money(s.min_price)} – ${money(s.max_price)}` : s.min_price ? `from ${money(s.min_price)}` : s.max_price ? `up to ${money(s.max_price)}` : 'any price'
  const rooms = [s.min_beds && `${s.min_beds}+ bed`, s.min_baths && `${s.min_baths}+ bath`].filter(Boolean).join(', ')
  const types = s.property_types.length ? s.property_types.map(t => typeLabel(t).toLowerCase()).join(', ') : 'any type'
  return [where, price, rooms, types].filter(Boolean).join(' · ')
}

// Smart Match: buyers save searches and hear when a matching home is listed.
export default function SavedSearches() {
  const [params] = useSearchParams()
  const [data, setData] = useState(null)
  const [form, setForm] = useState(() => startingForm(params))
  const [open, setOpen] = useState(() => params.has('new'))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = () => api.growth.searches().then(setData).catch(e => { setData({ searches: [], email_matches: false }); setError(e.message) })
  useEffect(() => { load() }, [])

  const set = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }))
  const toggleType = t => setForm(f => ({ ...f, property_types: f.property_types.includes(t) ? f.property_types.filter(x => x !== t) : [...f.property_types, t] }))

  async function save(e) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      await api.growth.addSearch(form)
      toast('Search saved. We’ll tell you when a matching home is listed.')
      setOpen(false); setForm(startingForm(new URLSearchParams())); load()
    } catch (err) { setError(err.message) } finally { setSaving(false) }
  }

  async function remove(id) {
    try { await api.growth.deleteSearch(id); load() } catch (err) { toast(err.message) }
  }

  async function setEmail(on) {
    try { await api.growth.setEmailMatches(on); setData(d => ({ ...d, email_matches: on })); toast(on ? 'We’ll email you matching homes' : 'Emails turned off') } catch (err) { toast(err.message) }
  }

  return (
    <>
      <section className="page-intro">
        <div className="container intro-row">
          <div>
            <h1>Smart Match</h1>
            <p className="muted">Save what you&apos;re looking for. When an owner lists a home that fits, we&apos;ll let you know.</p>
          </div>
          {!open && <button className="btn btn-primary" onClick={() => setOpen(true)}>+ New search</button>}
        </div>
      </section>
      <div className="container match-page">
        {error && <p className="form-error" role="alert">{error}</p>}
        {data && (
          <label className="check-line match-email">
            <input type="checkbox" checked={data.email_matches} onChange={e => setEmail(e.target.checked)} />
            <span><strong>Email me homes that match</strong><br /><span className="muted">You&apos;ll always see matches in your notifications. Tick this to get an email too. Every email has an unsubscribe link.</span></span>
          </label>
        )}

        {open && (
          <form className="match-form" onSubmit={save}>
            <h2>New search</h2>
            <div className="field-grid">
              <label className="field span-2"><span>Suburbs or postcodes</span><input name="areas" value={form.areas} onChange={set} placeholder="e.g. Paddington, Red Hill, 4064" /></label>
              <label className="field"><span>State</span><select name="state" value={form.state} onChange={set}><option value="">Any state</option>{STATES.map(s => <option key={s}>{s}</option>)}</select></label>
              <label className="field"><span>Name (optional)</span><input name="name" value={form.name} onChange={set} maxLength={120} placeholder="e.g. Family home near school" /></label>
              <label className="field"><span>Lowest price</span><select name="min_price" value={form.min_price} onChange={set}><option value="">Any</option>{PRICES.map(p => <option key={p} value={p}>{money(p)}</option>)}</select></label>
              <label className="field"><span>Highest price</span><select name="max_price" value={form.max_price} onChange={set}><option value="">Any</option>{PRICES.map(p => <option key={p} value={p}>{money(p)}</option>)}</select></label>
              <label className="field"><span>Bedrooms</span><select name="min_beds" value={form.min_beds} onChange={set}><option value="">Any</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}+</option>)}</select></label>
              <label className="field"><span>Bathrooms</span><select name="min_baths" value={form.min_baths} onChange={set}><option value="">Any</option>{[1, 2, 3].map(n => <option key={n} value={n}>{n}+</option>)}</select></label>
            </div>
            <fieldset className="checks checks-grid">
              <legend>Property type (leave blank for any)</legend>
              {TYPES.map(t => <label key={t}><input type="checkbox" checked={form.property_types.includes(t)} onChange={() => toggleType(t)} /> {typeLabel(t)}</label>)}
            </fieldset>
            <div className="mine-actions">
              <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save search'}</button>
              <button className="btn btn-ghost" type="button" onClick={() => setOpen(false)}>Cancel</button>
            </div>
          </form>
        )}

        {data === null ? <p className="muted">Loading…</p> : data.searches.length ? (
          <ul className="match-list">
            {data.searches.map(s => (
              <li key={s.id}>
                <div><strong>{s.name || 'Saved search'}</strong><p className="muted">{describe(s)}</p></div>
                <button className="btn btn-ghost btn-sm danger" onClick={() => remove(s.id)}>Delete</button>
              </li>
            ))}
          </ul>
        ) : !open && (
          <div className="empty">
            <h2>No saved searches yet</h2>
            <p>Tell us the suburbs, price and size you want, and we&apos;ll let you know when a match is listed.</p>
            <button className="btn btn-primary" onClick={() => setOpen(true)}>Create a search</button>
            <p style={{ marginTop: 12 }}><Link to="/buy">Or browse homes for sale</Link></p>
          </div>
        )}
      </div>
    </>
  )
}
