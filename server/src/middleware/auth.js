import jwt from 'jsonwebtoken'
import pool from '../db.js'

// A sign-in lasts 30 days at most, and ends after 14 days without use.
const MAX_AGE_DAYS = 30
const IDLE_DAYS = 14

export async function createSession(user) {
  // Tidy up this person's expired sessions while we are here.
  await pool.query(
    `DELETE FROM sessions WHERE user_id = $1
       AND (last_seen_at < NOW() - INTERVAL '${IDLE_DAYS} days' OR created_at < NOW() - INTERVAL '${MAX_AGE_DAYS} days')`,
    [user.id]
  )
  const result = await pool.query('INSERT INTO sessions (user_id) VALUES ($1) RETURNING id', [user.id])
  return jwt.sign({ sid: result.rows[0].id }, process.env.JWT_SECRET, { expiresIn: `${MAX_AGE_DAYS}d` })
}

export async function endSession(sessionId) {
  await pool.query('DELETE FROM sessions WHERE id = $1', [sessionId])
}

// Signs a user out everywhere, optionally keeping the device they are using now.
export async function endAllSessions(userId, exceptSessionId = null) {
  await pool.query('DELETE FROM sessions WHERE user_id = $1 AND ($2::uuid IS NULL OR id <> $2)', [userId, exceptSessionId])
}

// Returns { id, email, name, role, is_admin, session_id }, or null if not signed in.
async function loadUser(req) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  let payload
  try {
    payload = jwt.verify(header.slice(7), process.env.JWT_SECRET)
  } catch {
    return null
  }
  if (!payload.sid) return null // issued before sessions existed: sign in again
  const result = await pool.query(`
    SELECT u.id, u.email, u.name, u.role, u.is_admin, s.id AS session_id,
      s.last_seen_at < NOW() - INTERVAL '1 hour' AS stale
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = $1 AND s.last_seen_at > NOW() - INTERVAL '${IDLE_DAYS} days'
  `, [payload.sid])
  if (!result.rowCount) return null
  const { stale, ...user } = result.rows[0]
  if (stale) await pool.query('UPDATE sessions SET last_seen_at = NOW() WHERE id = $1', [user.session_id])
  return user
}

export async function requireAuth(req, res, next) {
  try {
    const user = await loadUser(req)
    if (!user) return res.status(401).json({ error: 'Please log in to continue.', signed_out: true })
    req.user = user
    next()
  } catch (err) {
    next(err)
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const user = await loadUser(req)
    if (user) req.user = user
    next()
  } catch (err) {
    next(err)
  }
}
