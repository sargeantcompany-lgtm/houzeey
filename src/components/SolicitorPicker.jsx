import { useEffect, useState } from 'react'
import { api } from '../api'
import { SOLICITOR_DISCLAIMER, SOLICITOR_DISCLAIMER_TITLE, REFERRAL_FEE_LINE, confirmFirmText } from '../solicitorForm'

// "Add now", "Choose from our list" or (when allowed) "Add later".
export default function SolicitorPicker({ value, onChange, state, errors = {}, allowLater = true, idPrefix = 'sol' }) {
  const [firms, setFirms] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [asking, setAsking] = useState(null) // the firm waiting for "Continue?"
  const set = patch => onChange({ ...value, ...patch })

  useEffect(() => {
    if (value.choice !== 'list' || firms) return undefined
    let live = true
    api.solicitors.list(state).then(f => live && setFirms(f)).catch(e => { if (live) { setFirms([]); setLoadError(e.message) } })
    return () => { live = false }
  }, [value.choice, firms, state])

  const problem = name => errors[name] && <small className="field-error" id={`${idPrefix}-${name}-error`}>{errors[name]}</small>
  const invalid = name => (errors[name] ? { 'aria-invalid': true, 'aria-describedby': `${idPrefix}-${name}-error` } : {})
  const choices = [
    ['now', 'Add now', 'Type in your own solicitor or conveyancer.'],
    ['list', 'Choose from our list', 'Suggestions only. You’re free to use anyone.'],
    ...(allowLater ? [['later', 'Add later', 'You can list now. You’ll need one before you accept an offer.']] : []),
  ]

  return (
    <div className="sol-picker">
      <div className="sol-choices" role="radiogroup" aria-label="Your solicitor or conveyancer">
        {choices.map(([key, label, hint]) => (
          <label key={key} className={`sol-choice ${value.choice === key ? 'is-on' : ''}`}>
            <input type="radio" name={`${idPrefix}-choice`} value={key} checked={value.choice === key} onChange={() => set({ choice: key })} />
            <span><strong>{label}</strong><small className="muted">{hint}</small></span>
          </label>
        ))}
      </div>

      {value.choice === 'now' && (
        <div className="field-grid">
          <label className="field"><span>Full name</span><input {...invalid('solicitor_name')} value={value.name} onChange={e => set({ name: e.target.value })} maxLength={255} />{problem('solicitor_name')}</label>
          <label className="field"><span>Firm (optional)</span><input value={value.firm} onChange={e => set({ firm: e.target.value })} maxLength={255} /></label>
          <label className="field span-2"><span>Email</span><input {...invalid('solicitor_email')} type="email" value={value.email} onChange={e => set({ email: e.target.value })} placeholder="name@lawfirm.com.au" maxLength={255} />{problem('solicitor_email')}</label>
          <label className="field"><span>Phone (optional)</span><input type="tel" value={value.phone} onChange={e => set({ phone: e.target.value })} maxLength={50} /></label>
          <label className="field"><span>Licence or registration number (optional)</span><input value={value.licence} onChange={e => set({ licence: e.target.value })} maxLength={100} /></label>
        </div>
      )}

      {value.choice === 'list' && (
        <div className="sol-disclaimer" role="note">
          <strong>{SOLICITOR_DISCLAIMER_TITLE}</strong>
          <p>{SOLICITOR_DISCLAIMER}</p>
          {firms?.some(f => f.referral_fee) && <p>{REFERRAL_FEE_LINE}</p>}
        </div>
      )}

      {value.choice === 'list' && (
        firms === null ? <p className="muted">Loading the list…</p>
          : loadError ? <p className="form-error" role="alert">{loadError}</p>
            : !firms.length ? <p className="muted sol-empty">Our list is empty for now. Choose &quot;Add now&quot; to type in your own{allowLater ? ', or add one later' : ''}.</p>
              : (
                <fieldset className="sol-firms" {...invalid('solicitor_directory_id')}>
                  <legend className="visually-hidden">Choose a firm</legend>
                  {firms.map(f => (
                    <div key={f.id} className="sol-firm-wrap">
                      <label className={`sol-firm ${value.directory_id === f.id && value.confirmed ? 'is-on' : ''}`}>
                        <input type="radio" name={`${idPrefix}-firm`} value={f.id} checked={value.directory_id === f.id && value.confirmed}
                          onChange={() => setAsking(f)} />
                        <span>
                          <strong>{f.firm}</strong>
                          <small>{f.contact_name}{f.phone ? ` · ${f.phone}` : ''} · {f.email}</small>
                          <small className="muted">Serves {f.states.join(', ')}{f.suburbs ? ` · ${f.suburbs}` : ''}</small>
                        </span>
                      </label>
                      {f.website && <a className="sol-site" href={f.website} target="_blank" rel="noopener noreferrer">Visit {f.firm.replace(/\s*\(.*\)$/, '')}’s website ↗</a>}
                      {asking?.id === f.id && (
                        <div className="sol-confirm" role="alertdialog" aria-label="Confirm your choice">
                          <p>{confirmFirmText(f.firm)}</p>
                          <div className="sol-confirm-actions">
                            <button type="button" className="btn btn-primary" onClick={() => { set({ directory_id: f.id, confirmed: true }); setAsking(null) }}>Continue</button>
                            <button type="button" className="btn btn-ghost" onClick={() => setAsking(null)}>Cancel</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  {problem('solicitor_directory_id')}
                </fieldset>
              )
      )}
    </div>
  )
}
