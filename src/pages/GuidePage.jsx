import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getSession } from '../auth'
import { api } from '../api'
import { blocks, findGuide, publicView, textParts } from '../guidePages'
import NotFound from './NotFound'
import './GuidePage.css'

function Rich({ text }) {
  return textParts(text).map((p, i) => (p.href ? <Link key={i} to={p.href}>{p.text}</Link> : p.em ? <em key={i}>{p.text}</em> : <span key={i}>{p.text}</span>))
}

function Blocks({ value, first }) {
  return blocks(value).map((b, i) => (typeof b === 'string'
    ? <p key={i} className={first || undefined}><Rich text={b} /></p>
    : <ol key={i} className="guide-list">{b.ol.map((t, j) => <li key={j}><Rich text={t} /></li>)}</ol>))
}

// Admins see held items with the reason; everyone else never sees them.
function Held({ reason }) {
  return reason ? <p className="guide-held" role="note">HELD, not shown to the public: {reason}</p> : null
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
  const found = findGuide(pathname)
  const isAdmin = !!getSession()?.is_admin
  const [flags, setFlags] = useState({ agentNetwork: false })
  const needsFlags = !!found?.faqs?.some(f => f.needs)
  useEffect(() => {
    if (needsFlags) api.growth.network().then(n => setFlags({ agentNetwork: n.agent_network === true })).catch(() => {})
  }, [needsFlags])
  if (!found || (!found.approved && !isAdmin)) return <NotFound />
  const guide = isAdmin ? found : publicView(found, flags)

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
        <Blocks value={guide.answer} first="guide-page-answer" />

        {guide.kind === 'calculator' && <CommissionCalculator />}

        {guide.steps && (
          <ol className="guide-steps">
            {guide.steps.map(s => (
              <li key={s.name} className={s.hold ? 'guide-is-held' : undefined}>
                <Held reason={s.hold} />
                <h2>{s.name}</h2>
                <p><Rich text={s.text} /></p>
                {s.list && <ul>{s.list.map(t => <li key={t}><Rich text={t} /></li>)}</ul>}
              </li>
            ))}
          </ol>
        )}

        {guide.faqs && guide.faqs.map(f => (
          <section key={f.q} className={'guide-faq' + (f.hold ? ' guide-is-held' : '')}>
            <Held reason={f.hold} />
            {isAdmin && f.needs && <p className="guide-held" role="note">Until 10 buyer&apos;s agents are approved, the public sees: &quot;{f.without}&quot;{flags.agentNetwork ? ' (10 reached: the full answer shows)' : ''}</p>}
            <h2>{f.q}</h2>
            <Blocks value={f.a} />
          </section>
        ))}

        {(guide.sections || []).map(s => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            <Blocks value={s.paragraphs} />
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
