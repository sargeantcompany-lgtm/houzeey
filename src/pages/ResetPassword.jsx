import { useState } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { api } from '../api'
import Logo from '../components/Logo'
import { SUPPORT_EMAIL } from '../siteConfig'
import './Auth.css'

export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const navigate = useNavigate()
  const [form, setForm] = useState({ password: '', confirm: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (form.password !== form.confirm) {
      setError('Passwords do not match')
      return
    }
    setLoading(true)
    setError('')
    try {
      await api.auth.resetPassword(token, form.password)
      setDone(true)
      setTimeout(() => navigate('/login'), 2500)
    } catch (err) {
      setError(err.message || 'This reset link is invalid or has expired.')
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <Link to="/" className="auth-logo" aria-label="Houzeey home">
            <Logo />
          </Link>
          <h1>This reset link isn&apos;t valid</h1>
          <p className="auth-sub">It may be incomplete. Request a new link and we&apos;ll email it to you.</p>
          <Link to="/forgot-password" className="auth-btn">Request a new link</Link>
          <p className="auth-footer-link"><a href={`mailto:${SUPPORT_EMAIL}`}>Contact support</a></p>
        </div>
      </div>
    )
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <Link to="/" className="auth-logo" aria-label="Houzeey home">
          <Logo />
        </Link>

        {done ? (
          <div className="auth-success-state">
            <div className="auth-success-icon">✓</div>
            <h2>Password updated</h2>
            <p>Your password has been changed. Redirecting to login…</p>
          </div>
        ) : (
          <>
            <h1>Set new password</h1>
            <p className="auth-sub">Choose a strong password for your account.</p>

            <form onSubmit={handleSubmit} className="auth-form">
              <label>
                New password
                <input
                  type="password"
                  value={form.password}
                  onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                  required
                  minLength={8}
                  autoFocus
                  placeholder="At least 8 characters"
                />
              </label>
              <label>
                Confirm new password
                <input
                  type="password"
                  value={form.confirm}
                  onChange={e => setForm(f => ({ ...f, confirm: e.target.value }))}
                  required
                />
              </label>

              {error && <p className="auth-error">{error}</p>}

              <button type="submit" className="auth-btn" disabled={loading}>
                {loading ? 'Saving…' : 'Set new password'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
