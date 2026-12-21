// Reporting and blocking (Apple's rules for apps where people post and message each other).
//  - Anyone signed in can report a listing, a message, a comment or a person to Houzeey.
//    Reports go to support_tickets (type 'abuse') and are emailed to the support inbox.
//  - Anyone can block another person. Blocked people can't message each other (enforced in
//    messages.js), and the blocker no longer sees their conversations or comments.
import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { isUuid } from '../middleware/ids.js'
import { sendAlertEmail } from '../email.js'

const router = Router()
const REPORT_MAX = 1000

// True if either person has blocked the other.
export async function eitherBlocked(a, b, db = pool) {
  const r = await db.query(
    'SELECT 1 FROM user_blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1) LIMIT 1',
    [a, b])
  return r.rowCount > 0
}

// What's being reported, and whose it is. Only things the reporter can see.
async function findReported(kind, id, userId) {
  if (kind === 'listing') {
    const r = await pool.query(`
      SELECT l.id, l.user_id, u.name, l.address, l.suburb, l.state FROM listings l JOIN users u ON u.id = l.user_id
      WHERE l.id = $1 AND (l.status IN ('active', 'under_offer') OR l.user_id = $2)`, [id, userId])
    const l = r.rows[0]
    return l && { owner: l.user_id, summary: `Listing ${l.id}: ${l.address || ''}, ${l.suburb || ''} ${l.state || ''} (owner ${l.name}, user ${l.user_id})` }
  }
  if (kind === 'message') {
    const r = await pool.query(`
      SELECT m.id, m.content, m.sender_id, u.name FROM messages m
      JOIN users u ON u.id = m.sender_id
      JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id AND cp.user_id = $2
      WHERE m.id = $1`, [id, userId])
    const m = r.rows[0]
    return m && { owner: m.sender_id, summary: `Message from ${m.name} (user ${m.sender_id}): "${m.content}"` }
  }
  if (kind === 'comment') {
    const r = await pool.query(`
      SELECT c.id, c.body, c.user_id, c.listing_id, u.name FROM listing_comments c JOIN users u ON u.id = c.user_id
      WHERE c.id = $1`, [id])
    const c = r.rows[0]
    return c && { owner: c.user_id, summary: `Comment on listing ${c.listing_id} by ${c.name} (user ${c.user_id}): "${c.body}"` }
  }
  if (kind === 'user') {
    const r = await pool.query('SELECT id, name FROM users WHERE id = $1', [id])
    const u = r.rows[0]
    return u && { owner: u.id, summary: `Person: ${u.name} (user ${u.id})` }
  }
  return null
}

// POST /api/safety/report { kind: listing | message | comment | user, id, reason }
router.post('/report', requireAuth, async (req, res) => {
  const kind = String(req.body?.kind || '')
  const id = String(req.body?.id || '')
  const reason = String(req.body?.reason ?? '').trim()
  if (!['listing', 'message', 'comment', 'user'].includes(kind)) return res.status(400).json({ error: 'Choose what you are reporting.' })
  if (!isUuid(id)) return res.status(400).json({ error: 'That item isn’t valid.' })
  if (!reason) return res.status(400).json({ error: 'Tell us what’s wrong.' })
  if (reason.length > REPORT_MAX) return res.status(400).json({ error: `Keep it under ${REPORT_MAX} characters.` })
  try {
    const found = await findReported(kind, id, req.user.id)
    if (!found) return res.status(404).json({ error: 'We couldn’t find that. It may have been removed.' })
    const subject = `Report: ${kind}`
    const details = [`Reason: ${reason}`, found.summary].join('\n')
    await pool.query(
      "INSERT INTO support_tickets (user_id, type, subject, description, related_id) VALUES ($1, 'abuse', $2, $3, $4)",
      [req.user.id, subject, details, id])
    res.status(201).json({ ok: true })
    sendAlertEmail({
      to: process.env.SUPPORT_EMAIL || 'hello@houzeey.com',
      replyTo: req.user.email,
      subject,
      heading: subject,
      lines: [`From: ${req.user.name} (${req.user.email})`, ...details.split('\n')],
      buttonText: 'Open Houzeey',
      path: '/admin',
      footer: 'Check the report and act within 24 hours.',
    }).catch(err => console.error('Report email failed:', err.message))
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(500).json({ error: 'Could not send your report.' })
  }
})

// GET /api/safety/blocks: the people I've blocked.
router.get('/blocks', requireAuth, async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT u.id, u.name, b.created_at FROM user_blocks b JOIN users u ON u.id = b.blocked_id
      WHERE b.blocker_id = $1 ORDER BY b.created_at DESC`, [req.user.id])
    res.json(r.rows)
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not load the people you’ve blocked.' })
  }
})

// POST /api/safety/blocks { user_id }
router.post('/blocks', requireAuth, async (req, res) => {
  const userId = String(req.body?.user_id || '')
  if (!isUuid(userId)) return res.status(400).json({ error: 'Choose who to block.' })
  if (userId === req.user.id) return res.status(400).json({ error: 'You can’t block yourself.' })
  try {
    const exists = await pool.query('SELECT 1 FROM users WHERE id = $1', [userId])
    if (!exists.rowCount) return res.status(404).json({ error: 'That person wasn’t found.' })
    await pool.query('INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.user.id, userId])
    res.status(201).json({ blocked: true })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not block that person.' })
  }
})

// DELETE /api/safety/blocks/:userId
router.delete('/blocks/:userId', requireAuth, async (req, res) => {
  if (!isUuid(req.params.userId)) return res.status(400).json({ error: 'That person isn’t valid.' })
  try {
    await pool.query('DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2', [req.user.id, req.params.userId])
    res.json({ blocked: false })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not unblock that person.' })
  }
})

export default router
