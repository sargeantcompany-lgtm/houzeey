import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { getSession, loginPath } from '../auth'
import { SUPPORT_EMAIL } from '../siteConfig'
import './Support.css'

const TICKET_TYPES = [
  { value: 'general', label: 'General enquiry' },
  { value: 'listing', label: 'Listing issue' },
  { value: 'account', label: 'Account problem' },
  { value: 'dispute', label: 'Transaction dispute' },
  { value: 'abuse', label: 'Report user/content' },
  { value: 'verification', label: 'Identity verification' },
  { value: 'other', label: 'Other' },
]

export default function Support() {
  const session = getSession()
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ type: 'general', subject: '', description: '' })
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')

  // getSession() returns a new object each render, so depend on the user id only;
  // depending on the object itself re-ran this effect in an endless request loop.
  const userId = session?.id
  useEffect(() => {
    if (userId) {
      api.support.mine().then(setTickets).catch(() => {}).finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [userId])

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const ticket = await api.support.create(form)
      setTickets(prev => [ticket, ...prev])
      setForm({ type: 'general', subject: '', description: '' })
      setSuccess(true)
      setTimeout(() => setSuccess(false), 5000)
    } catch (err) {
      setError(err.message || 'Failed to submit ticket')
    } finally {
      setSubmitting(false)
    }
  }

  const statusBadge = (s) => ({
    open: { bg: '#fff8e1', color: '#b45309', label: 'Open' },
    in_progress: { bg: '#e8f0ff', color: '#3a5cbf', label: 'In Progress' },
    resolved: { bg: 'var(--green-light)', color: 'var(--green-dark)', label: 'Resolved' },
    closed: { bg: '#f5f5f5', color: '#666', label: 'Closed' },
  }[s] || { bg: '#f5f5f5', color: '#666', label: s })

  return (
    <div className="support-page">
      <div className="container">
        <div className="support-hero">
          <h1>Support & Help</h1>
          <p>Have a problem or question? We're here to help. Submit a ticket and our team will get back to you shortly.</p>
        </div>

        <div className="support-grid">
          {/* Submit form */}
          <div className="support-card">
            <h2>Submit a ticket</h2>

            {success && (
              <div className="support-success">
                ✓ Your ticket has been submitted. We'll reply by email within 1 business day.
              </div>
            )}

            {!session ? (
              <>
                <p className="support-note">Log in first, so we can see your account and reply to you. Can&apos;t log in? Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
                <Link className="btn btn-primary btn-block" to={loginPath('/support')}>Log in to submit a ticket</Link>
              </>
            ) : (
            <form onSubmit={handleSubmit}>
              <label>
                Type
                <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                  {TICKET_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>
              <label>
                Subject
                <input
                  type="text"
                  value={form.subject}
                  onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}
                  placeholder="Briefly describe your issue"
                  maxLength={255}
                  required
                />
              </label>
              <label>
                Description
                <textarea
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  rows={6}
                  placeholder="Please provide as much detail as possible, including any relevant listing IDs, dates, or screenshots."
                  required
                />
              </label>

              {error && <p className="support-error">{error}</p>}

              <button type="submit" className="support-btn" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit ticket'}
              </button>
            </form>
            )}
          </div>

          {/* My tickets + FAQ */}
          <div>
            {/* FAQ */}
            <div className="support-card">
              <h2>Common questions</h2>
              <div className="faq-list">
                {FAQS.map((f, i) => <FaqItem key={i} q={f.q} a={f.a} />)}
              </div>
            </div>

            {/* Existing tickets */}
            {session && (
              <div className="support-card" style={{ marginTop: 20 }}>
                <h2>My tickets</h2>
                {loading ? <p className="support-empty">Loading…</p>
                  : tickets.length === 0 ? <p className="support-empty">No tickets yet.</p>
                  : (
                    <div className="tickets-list">
                      {tickets.map(t => {
                        const badge = statusBadge(t.status)
                        return (
                          <div key={t.id} className="ticket-row">
                            <div className="ticket-info">
                              <div className="ticket-subject">{t.subject}</div>
                              <div className="ticket-meta">{TICKET_TYPES.find(x => x.value === t.type)?.label} · {new Date(t.created_at).toLocaleDateString('en-AU')}</div>
                              {t.admin_response && <div className="ticket-response"><strong>Response:</strong> {t.admin_response}</div>}
                            </div>
                            <span className="ticket-status" style={{ background: badge.bg, color: badge.color }}>{badge.label}</span>
                          </div>
                        )
                      })}
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="faq-item">
      <button className="faq-q" onClick={() => setOpen(o => !o)}>
        {q}
        <span className={`faq-arrow ${open ? 'open' : ''}`}>›</span>
      </button>
      {open && <div className="faq-a">{a}</div>}
    </div>
  )
}

const FAQS = [
  { q: 'How do I list my property?', a: 'Log in, click "Sell" in the nav, and follow the steps. Your home goes live once you publish it. You can add your solicitor or conveyancer then or later (except in NSW), but you need one before you accept an offer.' },
  { q: 'Which states can I sell in?', a: "Houzeey publishes homes in Queensland, New South Wales and Victoria for now. In other states it's coming soon, and you can save your listing as a draft." },
  { q: 'Selling in NSW?', a: "Your contract of sale must be prepared by a solicitor or licensed conveyancer before you can advertise your home. You can save your listing as a draft until it's ready. To publish, tick \"My contract of sale is ready, with the required documents attached, and buyers can ask to see it.\" Buyers then see that the contract is available and can message you for a copy." },
  { q: 'Are there any listing fees?', a: 'Houzeey is free for owners. There are no listing fees or paid upgrades.' },
  { q: 'How do inspections work?', a: "Buyers watch your video tour first, then register their interest in your home. They come qualified, with the standard questions already answered: Is their finance approved? Can they settle in 30, 60 or 90 days? Do they need to sell their own home first? You can add up to five questions of your own, and buyers answer them before they can request an inspection. When a buyer feels like the right fit, they request a time and you choose whether to confirm it. You can also invite serious buyers to a live open home on Zoom, Google Meet, YouTube or a similar app, where they ask questions in the chat as you walk through. It's like online dating: get to know your buyers first, then confirm the inspections you're comfortable with." },
  { q: 'How does the offer process work?', a: 'Buyers submit a structured offer through the platform. Sellers can accept, reject, or counter. All activity is logged with timestamps.' },
  { q: 'How do I verify my identity?', a: 'Click your name at the top of the page (on a phone, open the menu and tap "My account"), then choose "Verify Identity". Tap "Start quick check", scan your passport or driver’s licence and take a selfie. It takes about 2 minutes and is done by our verification partner, Didit. Buyers can also start it from the "Register your interest" button on any home.' },
  { q: 'How do I report a suspicious listing or user?', a: 'In the Houzeey app, tap "Report" on the listing, or open a conversation and tap "Report or block". You can also use this support form and select "Report user/content" as the ticket type. Include as much detail as possible. We check every report within 24 hours.' },
]
