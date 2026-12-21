import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { getSession, refreshSession, logout } from '../auth'
import { toast } from '../craft/ui'
import './Profile.css'

const NAME_MAX = 80
const BIO_MAX = 1000
const ROLE_LABELS = { buyer: 'Buyer', seller: 'Seller', admin: 'Admin' }

// The same rule as the server: an 04 mobile, or a +61 number. Blank is fine.
function phoneProblem(phone) {
  const digits = phone.replace(/[\s()-]/g, '')
  if (!digits || /^(\+61[2-478]\d{8}|04\d{8})$/.test(digits)) return ''
  return 'Enter an Australian phone number, like 0400 000 000 or +61 400 000 000.'
}

export default function Profile() {
  const session = getSession()
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState('profile')
  const [form, setForm] = useState({ name: '', phone: '', bio: '', buyer_finance: '', buyer_settle: '', buyer_sell_first: '' })
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm: '' })
  const [avatarPreview, setAvatarPreview] = useState(null)
  const [avatarFile, setAvatarFile] = useState(null)
  const [msg, setMsg] = useState({ type: '', text: '' })
  const [fieldErrors, setFieldErrors] = useState({})
  const [deletePassword, setDeletePassword] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [reviews, setReviews] = useState({ reviews: [], avg_rating: 0, count: 0 })
  const fileRef = useRef()

  useEffect(() => {
    Promise.all([
      api.auth.me(),
      api.reviews.get(session?.id),
    ]).then(([user, rev]) => {
      setProfile(user)
      setForm({
        name: user.name || '', phone: user.phone || '', bio: user.bio || '',
        buyer_finance: user.buyer_finance || '', buyer_settle: user.buyer_settle || '',
        buyer_sell_first: user.buyer_sell_first == null ? '' : String(user.buyer_sell_first),
      })
      setReviews(rev)
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [session?.id])

  function flash(type, text) {
    setMsg({ type, text })
    setTimeout(() => setMsg({ type: '', text: '' }), 4000)
  }

  async function handleSaveProfile(e) {
    e.preventDefault()
    const phone = phoneProblem(form.phone)
    setFieldErrors(phone ? { phone } : {})
    if (phone) return
    setSaving(true)
    try {
      let updated
      if (avatarFile) {
        const fd = new FormData()
        fd.append('name', form.name)
        fd.append('phone', form.phone)
        fd.append('bio', form.bio)
        fd.append('buyer_finance', form.buyer_finance)
        fd.append('buyer_settle', form.buyer_settle)
        fd.append('buyer_sell_first', form.buyer_sell_first)
        fd.append('avatar', avatarFile)
        updated = await api.users.update(fd)
      } else {
        updated = await api.auth.updateProfile(form)
      }
      setProfile(updated)
      refreshSession()
      setAvatarFile(null)
      toast('Profile saved')
    } catch (err) {
      setFieldErrors(err.fields || {})
      flash('error', err.message || 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault()
    if (pwForm.new_password !== pwForm.confirm) {
      flash('error', 'New passwords do not match')
      return
    }
    setSaving(true)
    try {
      await api.auth.changePassword({ current_password: pwForm.current_password, new_password: pwForm.new_password })
      flash('success', 'Password changed successfully.')
      setPwForm({ current_password: '', new_password: '', confirm: '' })
    } catch (err) {
      flash('error', err.message || 'Failed to change password')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteAccount(e) {
    e.preventDefault()
    if (!window.confirm('Delete your Houzeey account? Your listings, saved homes and messages will be removed. This cannot be undone.')) return
    setDeleting(true)
    try {
      await api.auth.deleteAccount(deletePassword)
      logout()
      window.location.assign('/')
    } catch (err) {
      flash('error', err.message || 'Failed to delete account')
      setDeleting(false)
    }
  }

  function handleAvatarChange(e) {
    const file = e.target.files[0]
    if (!file) return
    setAvatarFile(file)
    setAvatarPreview(URL.createObjectURL(file))
  }

  const avatarSrc = avatarPreview || profile?.avatar_url
  const initial = (profile?.name || session?.name || '?')[0].toUpperCase()

  if (loading) return <div className="profile-page"><div className="container"><p>Loading…</p></div></div>

  return (
    <div className="profile-page">
      <div className="container">
        <div className="profile-grid">

          {/* Left card */}
          <aside className="profile-card">
            <div className="profile-avatar-wrap">
              {avatarSrc
                ? <img src={avatarSrc} alt="avatar" className="profile-avatar-img" />
                : <div className="profile-avatar-placeholder">{initial}</div>
              }
              <button className="avatar-change-btn" onClick={() => fileRef.current?.click()} title="Change photo">📷</button>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={handleAvatarChange} />
            </div>

            <h2 className="profile-name">{profile?.name}</h2>
            <div className="profile-role-badge">{ROLE_LABELS[profile?.role] || profile?.role}</div>

            {profile?.verified && <div className="profile-verified">✓ Identity Verified</div>}

            <div className="profile-trust">
              <span className="trust-score">{profile?.trust_score ?? 0}</span>
              <span>Trust score</span>
            </div>

            {reviews.count > 0 && (
              <div className="profile-rating">
                {'★'.repeat(Math.round(reviews.avg_rating))}{'☆'.repeat(5 - Math.round(reviews.avg_rating))}
                <span>{reviews.avg_rating} ({reviews.count} reviews)</span>
              </div>
            )}

            <p className="profile-since">Member since {new Date(profile?.created_at).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}</p>
          </aside>

          {/* Right tabs */}
          <div className="profile-main">
            <div className="profile-tabs">
              {['profile', 'security', 'reviews'].map(t => (
                <button key={t} className={`profile-tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
                  {{ profile: 'My Profile', security: 'Security', reviews: 'Reviews' }[t]}
                </button>
              ))}
            </div>

            {msg.text && <div className={`profile-msg ${msg.type}`}>{msg.text}</div>}

            {/* Profile tab */}
            {tab === 'profile' && (
              <form className="profile-form" onSubmit={handleSaveProfile}>
                <div className="pf-section">
                  <h3>Personal details</h3>
                  <div className="pf-row">
                    <label>
                      Full name
                      <input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} maxLength={NAME_MAX} required />
                      {fieldErrors.name && <span className="pf-field-error" role="alert">{fieldErrors.name}</span>}
                    </label>
                    <label>
                      Phone number
                      <input type="tel" value={form.phone} onChange={e => { setFieldErrors({}); setForm(f => ({ ...f, phone: e.target.value })) }} placeholder="0400 000 000" maxLength={20} aria-invalid={Boolean(fieldErrors.phone)} />
                      {fieldErrors.phone && <span className="pf-field-error" role="alert">{fieldErrors.phone}</span>}
                    </label>
                  </div>
                </div>

                <div className="pf-section">
                  <h3>Your buyer profile</h3>
                  <p className="pf-help">Buying a home? Sellers see these answers and your &ldquo;About you&rdquo; when you register interest, request an inspection or make an offer on their home. Your email and phone stay private.</p>
                  <div className="pf-row">
                    <label>
                      Finance
                      <select value={form.buyer_finance} onChange={e => setForm(f => ({ ...f, buyer_finance: e.target.value }))}>
                        <option value="">Choose…</option>
                        <option value="cash">Cash</option>
                        <option value="pre_approved">Pre-approved</option>
                        <option value="arranging">Still arranging</option>
                      </select>
                      {fieldErrors.buyer_finance && <span className="pf-field-error" role="alert">{fieldErrors.buyer_finance}</span>}
                    </label>
                    <label>
                      Ready to settle
                      <select value={form.buyer_settle} onChange={e => setForm(f => ({ ...f, buyer_settle: e.target.value }))}>
                        <option value="">Choose…</option>
                        <option value="30">30 days</option>
                        <option value="60">60 days</option>
                        <option value="90">90+ days</option>
                      </select>
                      {fieldErrors.buyer_settle && <span className="pf-field-error" role="alert">{fieldErrors.buyer_settle}</span>}
                    </label>
                    <label>
                      Need to sell your own home first?
                      <select value={form.buyer_sell_first} onChange={e => setForm(f => ({ ...f, buyer_sell_first: e.target.value }))}>
                        <option value="">Choose…</option>
                        <option value="false">No</option>
                        <option value="true">Yes</option>
                      </select>
                      {fieldErrors.buyer_sell_first && <span className="pf-field-error" role="alert">{fieldErrors.buyer_sell_first}</span>}
                    </label>
                  </div>
                  <label className="full">
                    About you (optional)
                    <textarea value={form.bio} onChange={e => setForm(f => ({ ...f, bio: e.target.value }))} rows={4} maxLength={BIO_MAX} placeholder="e.g. We're a young family moving from Brisbane, looking for a home near good schools." />
                    {fieldErrors.bio && <span className="pf-field-error" role="alert">{fieldErrors.bio}</span>}
                  </label>
                </div>

                <div className="pf-section">
                  <h3>Account info</h3>
                  <div className="pf-read-only">
                    <span>Email</span>
                    <strong>{profile?.email}</strong>
                  </div>
                  <div className="pf-read-only">
                    <span>Role</span>
                    <strong>{ROLE_LABELS[profile?.role] || profile?.role}</strong>
                  </div>
                  <div className="pf-read-only">
                    <span>Identity verified</span>
                    <strong>{profile?.verified ? '✓ Yes' : <>Not yet. <Link to="/verify-identity" style={{ color: 'var(--green)' }}>Verify now</Link></>}</strong>
                  </div>
                </div>

                <div className="pf-actions">
                  <button type="submit" className="btn-save-profile" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
                </div>
              </form>
            )}

            {/* Security tab */}
            {tab === 'security' && (
              <form className="profile-form" onSubmit={handleChangePassword}>
                <div className="pf-section">
                  <h3>Change password</h3>
                  <label className="full">
                    Current password
                    <input type="password" value={pwForm.current_password} onChange={e => setPwForm(f => ({ ...f, current_password: e.target.value }))} required />
                  </label>
                  <label className="full">
                    New password
                    <input type="password" value={pwForm.new_password} onChange={e => setPwForm(f => ({ ...f, new_password: e.target.value }))} required minLength={8} />
                  </label>
                  <label className="full">
                    Confirm new password
                    <input type="password" value={pwForm.confirm} onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))} required />
                  </label>
                </div>
                <div className="pf-actions">
                  <button type="submit" className="btn-save-profile" disabled={saving}>{saving ? 'Updating…' : 'Update password'}</button>
                </div>
              </form>
            )}

            {tab === 'security' && (
              <form className="profile-form pf-danger" onSubmit={handleDeleteAccount}>
                <div className="pf-section">
                  <h3>Delete account</h3>
                  <p className="pf-danger-text">This permanently deletes your account, your listings, saved homes and messages straight away, and signs you out on every device. Records of offers or settlements already under way are kept for the other party, without your name, email or phone.</p>
                  <label className="full">
                    Enter your password to confirm
                    <input type="password" value={deletePassword} onChange={e => setDeletePassword(e.target.value)} required autoComplete="current-password" />
                  </label>
                </div>
                <div className="pf-actions">
                  <button type="submit" className="btn-delete-account" disabled={deleting}>{deleting ? 'Deleting…' : 'Delete my account'}</button>
                </div>
              </form>
            )}

            {/* Reviews tab */}
            {tab === 'reviews' && (
              <div className="profile-reviews">
                {reviews.count === 0 ? (
                  <p className="pf-empty">No reviews yet.</p>
                ) : (
                  <>
                    <div className="reviews-summary">
                      <span className="reviews-avg">{reviews.avg_rating}</span>
                      <div>
                        <div className="reviews-stars">{'★'.repeat(Math.round(reviews.avg_rating))}{'☆'.repeat(5 - Math.round(reviews.avg_rating))}</div>
                        <span className="reviews-count">{reviews.count} reviews</span>
                      </div>
                    </div>
                    <div className="reviews-list">
                      {reviews.reviews.map(r => (
                        <div key={r.id} className="review-item">
                          <div className="review-header">
                            <span className="review-stars">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
                            <span className="review-date">{new Date(r.created_at).toLocaleDateString('en-AU', { month: 'short', year: 'numeric' })}</span>
                          </div>
                          {r.comment && <p className="review-comment">{r.comment}</p>}
                          <span className="review-by">— {r.reviewer_name || 'Houzeey user'}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
