import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { siteUrl } from '../email.js'
import { notifyAndEmail } from '../notify.js'
import { createSession, getDecision, isDiditConfigured, ourStatus, verifyWebhook } from '../services/didit.js'

// Quick ID check through Didit. Houzeey's own upload check (routes/identity.js) stays as it is.
// Both end the same way: users.verified = TRUE.
const router = Router()

// Where Didit sends the person when they finish. Query parameters Didit adds are hints only.
export function diditCallbackUrl() {
  return `${siteUrl()}/verify-identity/done`
}

// Applies a Didit status to our record. Never downgrades an approved check, and ignores
// events older than the last one applied (Didit doesn't guarantee delivery order).
export async function applyDiditStatus(sessionId, diditStatus, changedAt = new Date()) {
  const status = ourStatus(diditStatus)
  const client = await pool.connect()
  let row
  let changed = false
  try {
    await client.query('BEGIN')
    row = (await client.query(
      "SELECT * FROM identity_verifications WHERE didit_session_id = $1 AND method = 'didit' FOR UPDATE",
      [sessionId]
    )).rows[0]
    if (!row) { await client.query('ROLLBACK'); return null }
    if (row.status === 'approved' || (row.provider_updated_at && new Date(row.provider_updated_at) > changedAt)) {
      await client.query('ROLLBACK')
      return row
    }
    changed = row.status !== status
    row = (await client.query(`
      UPDATE identity_verifications SET
        status = $2::varchar, provider_status = $3, provider_updated_at = $4,
        reviewed_at = CASE WHEN $2::varchar = 'pending' THEN reviewed_at ELSE NOW() END,
        notes = CASE WHEN $2::varchar = 'rejected' THEN $5 ELSE notes END
      WHERE id = $1 RETURNING *
    `, [row.id, status, String(diditStatus).slice(0, 30), changedAt,
      /abandon|expire/i.test(diditStatus) ? "The quick ID check wasn't finished." : "Didit couldn't confirm your ID."])).rows[0]
    if (status === 'approved') await client.query('UPDATE users SET verified = TRUE WHERE id = $1', [row.user_id])
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }

  if (changed && status === 'approved') {
    await notifyAndEmail(row.user_id, {
      type: 'verification', title: 'Your ID is verified',
      body: 'Your quick ID check passed. You can now list your home on Houzeey.',
      link: '/sell', buttonText: 'List your home',
    })
  } else if (changed && status === 'rejected' && !/abandon|expire/i.test(diditStatus)) {
    await notifyAndEmail(row.user_id, {
      type: 'verification', title: "We couldn't verify your ID",
      body: "The quick ID check didn't go through. You can try it again, or upload your ID for the Houzeey team to review instead.",
      link: '/verify-identity', buttonText: 'Try again',
    })
  }
  return row
}

// POST /api/id-check/didit/start — returns the Didit link to open
router.post('/didit/start', requireAuth, async (req, res) => {
  if (!isDiditConfigured()) {
    return res.status(503).json({ error: "The quick ID check isn't available right now. Please upload your ID for Houzeey to review instead." })
  }
  try {
    const user = (await pool.query('SELECT verified FROM users WHERE id = $1', [req.user.id])).rows[0]
    if (user?.verified) return res.status(409).json({ error: 'Your identity is already verified' })

    const callback = diditCallbackUrl()
    const session = await createSession(req.user.id, callback)
    if (!session?.session_id || !session?.url) throw new Error('Didit returned no session')

    // Didit hands back the same unfinished session if one exists, so this is safe to repeat.
    await pool.query(`
      INSERT INTO identity_verifications (user_id, method, didit_session_id, status, provider_status)
      VALUES ($1, 'didit', $2, 'pending', $3)
      ON CONFLICT (didit_session_id) DO UPDATE SET created_at = NOW()
    `, [req.user.id, session.session_id, String(session.status || 'Not Started').slice(0, 30)])

    res.json({ url: session.url, session_id: session.session_id, callback })
  } catch (err) {
    console.error('Didit start failed:', err.message, err.detail || '')
    res.status(502).json({ error: "We couldn't start the quick ID check. Please try again, or upload your ID for Houzeey to review." })
  }
})

// GET /api/id-check/didit/status — the latest check, re-asked from Didit while it's still pending
router.get('/didit/status', requireAuth, async (req, res) => {
  try {
    let row = (await pool.query(
      "SELECT * FROM identity_verifications WHERE user_id = $1 AND method = 'didit' ORDER BY created_at DESC LIMIT 1",
      [req.user.id]
    )).rows[0]
    if (!row) return res.json(null)
    if (row.status === 'pending' && isDiditConfigured()) {
      try {
        const decision = await getDecision(row.didit_session_id)
        if (decision?.status && decision.vendor_data === req.user.id) {
          row = (await applyDiditStatus(row.didit_session_id, decision.status)) || row
        }
      } catch (err) {
        console.error('Didit decision check failed:', err.message)
      }
    }
    const pick = (({ id, method, document_type, status, provider_status, notes, created_at, reviewed_at }) =>
      ({ id, method, document_type, status, provider_status, notes, created_at, reviewed_at }))
    res.json(pick(row))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not check your ID status.' })
  }
})

// POST /api/webhooks/didit — mounted with the raw body (see index.js) so the signature can be checked
export async function diditWebhook(req, res) {
  if (!verifyWebhook(req.body, req.headers)) {
    return res.status(401).json({ error: 'Invalid signature' })
  }
  let event
  try { event = JSON.parse(req.body.toString('utf8')) } catch { return res.status(400).json({ error: 'Bad JSON' }) }

  // Answer quickly (Didit waits 5 seconds), then do the work.
  res.json({ ok: true })
  if (event.webhook_type !== 'status.updated' || !event.session_id || !event.status) return
  try {
    const row = (await pool.query(
      "SELECT user_id FROM identity_verifications WHERE didit_session_id = $1 AND method = 'didit'",
      [event.session_id]
    )).rows[0]
    if (!row) return
    if (event.vendor_data && event.vendor_data !== row.user_id) {
      console.error('Didit webhook: vendor_data does not match the session owner; ignored')
      return
    }
    const changedAt = Number.isFinite(event.created_at) ? new Date(event.created_at * 1000) : new Date()
    await applyDiditStatus(event.session_id, event.status, changedAt)
  } catch (err) {
    console.error('Didit webhook failed:', err.message)
  }
}

export default router
