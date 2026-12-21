import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import Logo from '../components/Logo'
import { loginPath, register, safeNext } from '../auth'
import './Auth.css'

const ROLES = [
  { value: 'buyer', label: 'Buyer — looking to purchase' },
  { value: 'seller', label: 'Seller — listing my property for sale' },
]

export default function Register() {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', role: 'buyer', email_matches: false, website: '' })
  const openedAt = useRef(0)
  if (!openedAt.current) openedAt.current = Date.now()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))

  function handleChange(e) {
    setError('')
    setForm(f => ({ ...f, [e.target.name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (form.password.length < 8) { setError('Password must be at least 8 characters.'); return }
    if (form.password !== form.confirm) { setError('Passwords do not match.'); return }
    setLoading(true)
    try {
      await register({ ...form, form_ms: Date.now() - openedAt.current })
      navigate(next, { replace: true })
    } catch (err) {
      setError(err.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <Link to="/" className="auth-logo" aria-label="Houzeey home">
          <Logo />
        </Link>
        <h1>Create your account</h1>
        <p className="auth-sub">Buy or sell property directly with private owners.</p>

        <form onSubmit={handleSubmit} className="auth-form">
          {error && <p className="auth-error">{error}</p>}
          <label>
            Full name
            <input type="text" name="name" value={form.name} onChange={handleChange} placeholder="Jane Smith" maxLength={80} required />
          </label>
          <label>
            Email
            <input type="email" name="email" value={form.email} onChange={handleChange} placeholder="you@example.com" required />
          </label>
          <label>
            I am a...
            <select name="role" value={form.role} onChange={handleChange}>
              {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>
          <label>
            Password
            <input type="password" name="password" value={form.password} onChange={handleChange} placeholder="Min 8 characters" required />
          </label>
          <label>
            Confirm password
            <input type="password" name="confirm" value={form.confirm} onChange={handleChange} placeholder="••••••••" required />
          </label>
          {/* Spam trap: hidden from people, filled in by bots. */}
          <div className="auth-trap" aria-hidden="true">
            <label>Website<input type="text" name="website" value={form.website} onChange={handleChange} tabIndex={-1} autoComplete="off" /></label>
          </div>
          <label className="auth-check">
            <input type="checkbox" name="email_matches" checked={form.email_matches} onChange={handleChange} />
            <span>Email me homes that match what I&apos;m looking for. You can unsubscribe at any time.</span>
          </label>
          <button type="submit" className="auth-submit" disabled={loading}>
            {loading ? 'Creating account…' : 'Create Account'}
          </button>
        </form>

        <p className="auth-switch">
          Already have an account? <Link to={loginPath(next)}>Log in</Link>
        </p>
      </div>
    </div>
  )
}
