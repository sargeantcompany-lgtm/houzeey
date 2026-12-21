import { Router } from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { body, validationResult } from 'express-validator'
import pool from '../db.js'
import { createSession, endAllSessions, endSession, requireAuth } from '../middleware/auth.js'
import { cleanEmail, findUserByEmail, NAME_MAX, updateProfile } from '../accounts.js'
import { sendAlertEmail } from '../email.js'

const router = Router()

// Spam protection for sign-up, with no outside service. Bots fill in every box, including a
// hidden "website" box people never see; they submit in under a second; and they put links in
// the name. The website sends form_ms (how long the form was open); the app doesn't, so that
// check only runs when it's sent.
const SIGNUP_MIN_MS = 2500
const SIGNUPS_PER_IP_PER_HOUR = 5
const signupsByIp = new Map()
function tooManySignups(ip) {
  const now = Date.now()
  const recent = (signupsByIp.get(ip) || []).filter(t => now - t < 60 * 60 * 1000)
  signupsByIp.set(ip, recent)
  if (signupsByIp.size > 5000) for (const [k, v] of signupsByIp) if (!v.length) signupsByIp.delete(k)
  return recent.length >= SIGNUPS_PER_IP_PER_HOUR
}
export function looksLikeSpamSignup(b) {
  if (String(b.website || '').trim()) return true
  if (b.form_ms !== undefined && !(Number(b.form_ms) >= SIGNUP_MIN_MS)) return true
  if (/https?:|www\.|<|>|\.(com|net|ru|xyz|top|io)\b/i.test(String(b.name || ''))) return true
  return false
}

// POST /api/auth/register
router.post('/register', [
  body('name').trim().notEmpty().withMessage('Name is required')
    .isLength({ max: NAME_MAX }).withMessage(`Keep your name under ${NAME_MAX} characters`),
  body('email').customSanitizer(cleanEmail).isEmail().withMessage('Valid email required'),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('role').isIn(['buyer', 'seller']).withMessage('Invalid role'),
], async (req, res) => {
  const errors = validationResult(req)
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg })
  }

  const { name, email, password, role } = req.body
  if (looksLikeSpamSignup(req.body)) {
    return res.status(400).json({ error: 'We couldn\'t create your account. Please try again, or email hello@houzeey.com.' })
  }
  if (tooManySignups(req.ip)) {
    return res.status(429).json({ error: 'Too many new accounts from this connection. Please try again in an hour.' })
  }

  try {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email])
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'An account with that email already exists' })
    }

    const password_hash = await bcrypt.hash(password, 12)
    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase()
    const is_admin = Boolean(adminEmail && email.toLowerCase() === adminEmail)
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, is_admin, email_matches, email_matches_at)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 THEN NOW() END)
       RETURNING id, name, email, role, verified, is_admin, avatar_url, created_at, email_matches`,
      [name, email, password_hash, role, is_admin, req.body.email_matches === true]
    )

    const user = result.rows[0]
    signupsByIp.get(req.ip)?.push(Date.now()) ?? signupsByIp.set(req.ip, [Date.now()])
    res.status(201).json({ token: await createSession(user), user })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Registration failed' })
  }
})

// POST /api/auth/login
router.post('/login', [
  body('email').customSanitizer(cleanEmail).isEmail(),
  body('password').notEmpty(),
], async (req, res) => {
  const errors = validationResult(req)
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: 'Invalid email or password' })
  }

  const { email, password } = req.body

  try {
    const user = await findUserByEmail(email, 'id, name, email, role, password_hash, verified, avatar_url, is_admin, phone, bio, trust_score')
    if (!user) return res.status(401).json({ error: 'Invalid email or password' })

    const valid = await bcrypt.compare(password, user.password_hash)
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' })
    }

    const { password_hash, ...safeUser } = user
    res.json({ token: await createSession(safeUser), user: safeUser })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Login failed' })
  }
})

// POST /api/auth/logout — ends this sign-in on the server, so the token stops working
router.post('/logout', requireAuth, async (req, res) => {
  try {
    await endSession(req.user.session_id)
    res.json({ success: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not sign out' })
  }
})

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, email, role, verified, avatar_url, is_admin, phone, bio, trust_score, created_at, buyer_finance, buyer_settle, buyer_sell_first, email_matches FROM users WHERE id = $1',
      [req.user.id]
    )
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' })
    res.json(result.rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch user' })
  }
})

// PUT /api/auth/me — update own profile
router.put('/me', requireAuth, async (req, res) => {
  try {
    const { user, error, field } = await updateProfile(req.user.id, {
      name: req.body.name, phone: req.body.phone, bio: req.body.bio,
      buyer_finance: req.body.buyer_finance, buyer_settle: req.body.buyer_settle, buyer_sell_first: req.body.buyer_sell_first,
    })
    if (error) return res.status(400).json({ error, errors: [{ field, message: error }] })
    res.json(user)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update profile' })
  }
})

// POST /api/auth/change-password
router.post('/change-password', requireAuth, async (req, res) => {
  const { current_password, new_password } = req.body
  if (!current_password || !new_password) {
    return res.status(400).json({ error: 'Both fields are required' })
  }
  if (new_password.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' })
  }
  try {
    const result = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id])
    const valid = await bcrypt.compare(current_password, result.rows[0].password_hash)
    if (!valid) return res.status(401).json({ error: 'Current password is incorrect' })

    const hash = await bcrypt.hash(new_password, 12)
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id])
    await endAllSessions(req.user.id, req.user.session_id)
    res.json({ success: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to change password' })
  }
})

// POST /api/auth/forgot-password
// Always gives the same answer, straight away, so it can't be used to find out who has an account.
router.post('/forgot-password', async (req, res) => {
  const email = cleanEmail(req.body.email)
  if (!email) return res.status(400).json({ error: 'Email is required' })
  res.json({ success: true, message: "If that account exists, we've sent a link." })

  try {
    const user = await findUserByEmail(email, 'id, name, email')
    if (!user) return
    const token = crypto.randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000) // 1 hour

    // Invalidate old tokens
    await pool.query('UPDATE password_reset_tokens SET used = TRUE WHERE user_id = $1', [user.id])
    await pool.query(
      'INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)',
      [user.id, token, expiresAt]
    )
    await sendAlertEmail({
      to: user.email,
      subject: 'Reset your Houzeey password',
      heading: 'Reset your password',
      lines: [`Hi ${user.name},`, 'You asked to reset your password. Use the button below to set a new one. The link works for 1 hour.'],
      buttonText: 'Reset password',
      path: `/reset-password?token=${token}`,
      footer: "If you didn't ask for this, you can ignore this email. Your password won't change.",
    })
  } catch (err) {
    console.error('Password reset email failed:', err.message)
  }
})

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body
  if (!token || !password) return res.status(400).json({ error: 'Token and password are required' })
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' })

  try {
    const result = await pool.query(
      'SELECT * FROM password_reset_tokens WHERE token = $1 AND used = FALSE AND expires_at > NOW()',
      [token]
    )

    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'This reset link is invalid or has expired.' })
    }

    const resetToken = result.rows[0]
    const hash = await bcrypt.hash(password, 12)

    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, resetToken.user_id])
    await endAllSessions(resetToken.user_id)
    await pool.query('UPDATE password_reset_tokens SET used = TRUE WHERE id = $1', [resetToken.id])

    res.json({ success: true, message: 'Password updated successfully.' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to reset password' })
  }
})

// DELETE /api/auth/account — the signed-in user deletes their own account.
// Needs the current password. Removes the user outright; if records that must be kept
// (offers, settlements, payments) still point at them, everything a full delete would remove
// is removed anyway (sign-ins, messages, saved homes, notifications and so on), their listings
// that aren't under offer or sold are deleted, and the user row is kept only as "Deleted user"
// with no name, email, phone or password, so those records stay complete.
router.delete('/account', requireAuth, async (req, res) => {
  const { password } = req.body || {}
  if (!password) return res.status(400).json({ error: 'Enter your password to delete your account' })
  const client = await pool.connect()
  try {
    const found = await client.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id])
    if (found.rows.length === 0) return res.status(404).json({ error: 'Account not found' })
    const valid = await bcrypt.compare(password, found.rows[0].password_hash)
    if (!valid) return res.status(401).json({ error: 'Password is incorrect' })

    await client.query('BEGIN')
    await client.query('SAVEPOINT hard_delete')
    try {
      await client.query('DELETE FROM users WHERE id = $1', [req.user.id])
    } catch (err) {
      if (err.code !== '23503') throw err // only fall back when other records still reference the user
      await client.query('ROLLBACK TO SAVEPOINT hard_delete')
      // Every table whose rows would have been deleted along with the user (ON DELETE CASCADE).
      // Listings are handled below so homes under offer or sold stay for the other party.
      const cascades = await client.query(`
        SELECT DISTINCT kcu.table_name, kcu.column_name
        FROM information_schema.referential_constraints rc
        JOIN information_schema.key_column_usage kcu
          ON kcu.constraint_name = rc.constraint_name AND kcu.constraint_schema = rc.constraint_schema
        JOIN information_schema.constraint_column_usage ccu
          ON ccu.constraint_name = rc.constraint_name AND ccu.constraint_schema = rc.constraint_schema
        WHERE ccu.table_name = 'users' AND ccu.column_name = 'id' AND rc.delete_rule = 'CASCADE'
          AND kcu.constraint_schema = current_schema() AND kcu.table_name <> 'listings'`)
      const ident = name => '"' + String(name).replace(/"/g, '""') + '"'
      for (const { table_name: table, column_name: column } of cascades.rows) {
        await client.query('SAVEPOINT cascade_one')
        try {
          await client.query(`DELETE FROM ${ident(table)} WHERE ${ident(column)} = $1`, [req.user.id])
        } catch (cascadeErr) {
          // A row another kept record depends on: leave it, it has no personal details on its own.
          await client.query('ROLLBACK TO SAVEPOINT cascade_one')
          console.error(`Account delete: kept rows in ${table}:`, cascadeErr.message)
        }
      }
      await client.query(`DELETE FROM listings WHERE user_id = $1 AND status NOT IN ('under_offer', 'sold')`, [req.user.id])
      await client.query(`UPDATE listings SET status = 'withdrawn' WHERE user_id = $1 AND status = 'under_offer'`, [req.user.id])
      await client.query(`
        UPDATE users SET
          name = 'Deleted user',
          email = 'deleted-' || id || '@deleted.houzeey.invalid',
          password_hash = $2,
          phone = NULL, bio = NULL, avatar_url = NULL, verified = FALSE, is_admin = FALSE,
          buyer_finance = NULL, buyer_settle = NULL, buyer_sell_first = NULL
        WHERE id = $1`, [req.user.id, '!deleted-' + crypto.randomBytes(16).toString('hex')])
    }
    await client.query('COMMIT')
    res.json({ success: true })
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    console.error(err)
    res.status(500).json({ error: 'Failed to delete account' })
  } finally {
    client.release()
  }
})

export default router
