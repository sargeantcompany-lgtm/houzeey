// What a seller sees about a buyer: their answers and "about me". Never email or phone.
const FINANCE_LABELS = { cash: 'Cash buyer', pre_approved: 'Finance pre-approved', arranging: 'Still arranging finance' }
const SETTLE_LABELS = { 30: 'Can settle in 30 days', 60: 'Can settle in 60 days', 90: 'Needs 90+ days to settle' }

export default function BuyerProfile({ buyer }) {
  const facts = [
    FINANCE_LABELS[buyer.buyer_finance],
    SETTLE_LABELS[buyer.buyer_settle],
    buyer.buyer_sell_first === true ? 'Needs to sell their home first' : buyer.buyer_sell_first === false ? "Doesn't need to sell first" : null,
  ].filter(Boolean)
  return (
    <div className="buyer-profile">
      {buyer.buyer_verified && <span className="buyer-fact is-ok">✓ Identity checked</span>}
      {facts.map(f => <span key={f} className="buyer-fact">{f}</span>)}
      {buyer.buyer_bio
        ? <p className="buyer-bio">{buyer.buyer_bio}</p>
        : !facts.length && <p className="muted buyer-bio">This buyer hasn&apos;t filled in their buyer profile yet.</p>}
    </div>
  )
}

// The buyer's answers to the owner's own questions, given when they registered interest.
export function Answers({ answers }) {
  if (!answers?.length) return null
  return (
    <dl className="insp-answers">
      {answers.map((x, i) => <div key={i}><dt>{x.q}</dt><dd>{x.a}</dd></div>)}
    </dl>
  )
}
