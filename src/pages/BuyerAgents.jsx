import { useState } from 'react'
import { api } from '../api'

const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']

// Public sign-up for the buyer's agent network. Houzeey approves each agent before emailing them.
export default function BuyerAgents() {
  const [form, setForm] = useState({ name: '', agency: '', licence: '', email: '', phone: '', areas: '', states: [], consent: false })
  const [error, setError] = useState({})
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(false)

  const set = e => { const { name, value, type, checked } = e.target; setForm(f => ({ ...f, [name]: type === 'checkbox' ? checked : value })); setError({}) }
  const toggleState = s => setForm(f => ({ ...f, states: f.states.includes(s) ? f.states.filter(x => x !== s) : [...f.states, s] }))
  const problem = name => error.field === name && <small className="field-error" id={`${name}-error`}>{error.message}</small>
  const invalid = name => (error.field === name ? { 'aria-invalid': true, 'aria-describedby': `${name}-error` } : {})

  async function submit(e) {
    e.preventDefault()
    setSending(true); setError({})
    try {
      await api.growth.agentSignup(form)
      setDone(true)
    } catch (err) {
      setError({ field: err.field, message: err.message })
    } finally { setSending(false) }
  }

  return (
    <>
      <section className="page-intro">
        <div className="container">
          <p className="eyebrow">For buyer&apos;s agents</p>
          <h1>Hear about private sales first</h1>
          <p className="muted">Owners on Houzeey sell without an agent. Join our buyer&apos;s agent network and we&apos;ll email you new private listings in the suburbs you cover, so you can bring your buyers. It&apos;s free.</p>
        </div>
      </section>
      <div className="container agent-page">
        {done ? (
          <div className="offer-status" role="status">
            <strong>Thanks, we&apos;ve got your details</strong>
            <span>We check every agent before adding them to the network. Once you&apos;re approved, you&apos;ll get an email when a new private listing comes up in your areas. You can unsubscribe at any time.</span>
          </div>
        ) : (
          <form className="agent-form" onSubmit={submit} noValidate>
            <div className="field-grid">
              <label className="field"><span>Your name</span><input name="name" {...invalid('name')} value={form.name} onChange={set} autoComplete="name" maxLength={255} />{problem('name')}</label>
              <label className="field"><span>Agency</span><input name="agency" {...invalid('agency')} value={form.agency} onChange={set} autoComplete="organization" maxLength={255} />{problem('agency')}</label>
              <label className="field"><span>Licence number</span><input name="licence" {...invalid('licence')} value={form.licence} onChange={set} maxLength={100} />{problem('licence')}</label>
              <label className="field"><span>Phone (optional)</span><input name="phone" type="tel" value={form.phone} onChange={set} autoComplete="tel" maxLength={50} /></label>
              <label className="field span-2"><span>Work email</span><input name="email" type="email" {...invalid('email')} value={form.email} onChange={set} autoComplete="email" maxLength={255} />{problem('email')}</label>
              <label className="field span-2"><span>Suburbs or postcodes you cover</span><textarea name="areas" rows={3} {...invalid('areas')} value={form.areas} onChange={set} placeholder="e.g. Paddington, Red Hill, Ashgrove, 4064" />{problem('areas')}</label>
            </div>
            <fieldset className="checks checks-grid" {...invalid('states')}>
              <legend>States you work in</legend>
              {STATES.map(s => <label key={s}><input type="checkbox" checked={form.states.includes(s)} onChange={() => toggleState(s)} /> {s}</label>)}
              {problem('states')}
            </fieldset>
            <label className="check-line"><input type="checkbox" name="consent" checked={form.consent} onChange={set} {...invalid('consent')} /> I agree to receive emails from Houzeey about new private listings in my areas. I can unsubscribe at any time.</label>
            {problem('consent')}
            <button className="btn btn-primary" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Join the network'}</button>
            <p className="muted small-print">We use these details only to send you listings and to check your licence. We never share them with owners or anyone else.</p>
          </form>
        )}
      </div>
    </>
  )
}
