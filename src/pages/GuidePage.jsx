import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getSession } from '../auth'
import { findGuide, textParts } from '../guidePages'
import NotFound from './NotFound'
import './GuidePage.css'

function Rich({ text }) {
  return textParts(text).map((p, i) => (p.href ? <Link key={i} to={p.href}>{p.text}</Link> : <span key={i}>{p.text}</span>))
}

const money = n => '$' + Math.round(n).toLocaleString('en-AU')

function CommissionCalculator() {
  const [price, setPrice] = useState('')
  const [rate, setRate] = useState('')
  const [gst, setGst] = useState(false)
  const p = Number(String(price).replace(/[^0-9.]/g, ''))
  const r = Number(rate)
  const ok = p > 0 && r > 0 && r <= 10
  const commission = ok ? p * r / 100 * (gst ? 1.1 : 1) : 0
  return (
    <div className="guide-calc">
      <label>
        Expected sale price ($)
        <input inputMode="numeric" placeholder="e.g. 850000" value={price} maxLength={12} onChange={e => setPrice(e.target.value)} />
      </label>
      <label>
        Commission rate you were quoted (%)
        <input inputMode="decimal" placeholder="e.g. 2.5" value={rate} maxLength={5} onChange={e => setRate(e.target.value)} />
      </label>
      <label className="guide-calc-check">
        <input type="checkbox" checked={gst} onChange={e => setGst(e.target.checked)} />
        My quote is before GST (add 10%)
      </label>
      <div className="guide-calc-result" aria-live="polite">
        {ok
          ? <>Estimated commission: <strong>{money(commission)}</strong></>
          : r > 10 ? 'Check the commission rate. It should be a percentage, such as 2.5.' : 'Type your price and commission rate to see the estimate.'}
      </div>
    </div>
  )
}

export default function GuidePage() {
  const { pathname } = useLocation()
  const guide = findGuide(pathname)
  const isAdmin = !!getSession()?.is_admin
  if (!guide || (!guide.approved && !isAdmin)) return <NotFound />

  return (
    <article className="guide-page">
      {!guide.approved && (
        <div className="guide-draft-banner" role="note">
          DRAFT. Only admins can see this page. Google cannot see it. To be checked by: {guide.checkBy}.
        </div>
      )}
      <div className="container guide-page-body">
        <p className="guide-page-updated">Last updated {guide.updated}</p>
        <h1>{guide.title}</h1>
        {guide.answer.map((p, i) => <p key={i} className="guide-page-answer"><Rich text={p} /></p>)}

        {guide.kind === 'calculator' && <CommissionCalculator />}

        {guide.steps && (
          <ol className="guide-steps">
            {guide.steps.map(s => (
              <li key={s.name}>
                <h2>{s.name}</h2>
                <p><Rich text={s.text} /></p>
              </li>
            ))}
          </ol>
        )}

        {guide.faqs && guide.faqs.map(f => (
          <section key={f.q} className="guide-faq">
            <h2>{f.q}</h2>
            <p><Rich text={f.a} /></p>
          </section>
        ))}

        {(guide.sections || []).map(s => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            {s.paragraphs.map((p, i) => <p key={i}><Rich text={p} /></p>)}
          </section>
        ))}

        {guide.note && <p className="guide-page-note">{guide.note}</p>}

        <div className="guide-page-cta">
          <p>Listing on Houzeey is free, with no commission.</p>
          <Link className="btn btn-primary" to="/sell">List your home</Link>
        </div>
      </div>
    </article>
  )
}
