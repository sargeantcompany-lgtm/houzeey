// Houzeey Live rooms: the owner streams from their phone's browser and invited, ID-verified
// buyers watch and chat inside Houzeey. Owners can hide messages and block buyers;
// anyone in the room can report the stream or a message to Houzeey.
import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { checkIds, isUuid } from '../middleware/ids.js'
import { buyerStatus } from '../buyerChecks.js'
import { notify } from '../notify.js'
import { sendAlertEmail } from '../email.js'
import { createLiveInput, deleteLiveInput, streamConfigured, viewerPlayUrl } from '../services/cloudflareStream.js'

const router = Router()
checkIds(router, 'liveId', 'userId')

export const CHAT_MAX = 300
const REPORT_MAX = 1000
const firstName = name => String(name || '').trim().split(/\s+/)[0] || 'Buyer'

// GET /api/live/config: whether Houzeey Live is switched on (Cloudflare keys are set).
router.get('/config', (_req, res) => res.json({ enabled: streamConfigured() }))

// Loads a live room and what this user may do in it.
async function loadRoom(liveId, user) {
  const row = (await pool.query(`
    SELECT lo.*, l.user_id AS owner_id, l.address, l.suburb, l.state, l.status AS listing_status,
      EXISTS (SELECT 1 FROM live_open_home_invites WHERE live_id = lo.id AND user_id = $2) AS invited,
      EXISTS (SELECT 1 FROM listing_live_blocks WHERE listing_id = lo.listing_id AND user_id = $2) AS blocked
    FROM live_open_homes lo JOIN listings l ON l.id = lo.listing_id
    WHERE lo.id = $1 AND lo.kind = 'houzeey'
  `, [liveId, user.id])).rows[0]
  if (!row) return null
  const isOwner = row.owner_id === user.id
  if (!isOwner && !row.invited) return null
  const verified = isOwner || (await buyerStatus(user.id)).verified
  return { row, isOwner, verified, canWatch: isOwner || (verified && !row.blocked) }
}

async function room(req, res) {
  const r = await loadRoom(req.params.liveId, req.user)
  if (!r) { res.status(404).json({ error: 'Live open home not found' }); return null }
  return r
}

// GET /api/live/:liveId
router.get('/:liveId', requireAuth, async (req, res) => {
  try {
    const r = await room(req, res)
    if (!r) return
    const { row, isOwner, canWatch } = r
    const reason = canWatch ? null : row.blocked ? 'blocked' : 'verify'
    const blockedUsers = isOwner ? (await pool.query(`
      SELECT u.id, u.name FROM listing_live_blocks b JOIN users u ON u.id = b.user_id
      WHERE b.listing_id = $1 ORDER BY b.created_at DESC`, [row.listing_id])).rows.map(u => ({ id: u.id, name: u.name })) : undefined
    res.json({
      id: row.id,
      listing: { id: row.listing_id, suburb: row.suburb, state: row.state, ...(isOwner ? { address: row.address } : {}) },
      starts_at: row.starts_at,
      status: row.live_status,
      is_owner: isOwner,
      can_watch: canWatch,
      reason,
      play_url: canWatch && row.live_status === 'live' ? viewerPlayUrl(row.cf_input_uid, row.cf_play_url) : null,
      ...(isOwner ? { blocked_users: blockedUsers, enabled: streamConfigured() } : {}),
    })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not load the live open home.' })
  }
})

// POST /api/live/:liveId/start: owner only. Returns the secret link the browser streams to.
router.post('/:liveId/start', requireAuth, async (req, res) => {
  try {
    const r = await room(req, res)
    if (!r) return
    const { row, isOwner } = r
    if (!isOwner) return res.status(403).json({ error: 'Only the owner can go live.' })
    if (!streamConfigured()) return res.status(503).json({ error: 'Houzeey Live isn’t switched on yet. Use a Zoom or Google Meet link for now.' })
    if (row.live_status === 'ended') return res.status(409).json({ error: 'This live open home has finished. Add a new one to go live again.' })
    if (['sold', 'withdrawn'].includes(row.listing_status)) return res.status(409).json({ error: 'This home is no longer on the market.' })
    const starts = new Date(row.starts_at).getTime()
    if (Date.now() < starts - 60 * 60 * 1000) return res.status(409).json({ error: 'You can go live from 1 hour before the start time.' })
    if (Date.now() > starts + 4 * 60 * 60 * 1000 && row.live_status !== 'live') return res.status(409).json({ error: 'This live open home was more than 4 hours ago. Add a new one.' })

    let { cf_input_uid: uid, cf_publish_url: publishUrl } = row
    if (!uid) {
      const input = await createLiveInput(`Houzeey live ${row.id}`)
      uid = input.uid
      publishUrl = input.publishUrl
      await pool.query('UPDATE live_open_homes SET cf_input_uid = $1, cf_publish_url = $2, cf_play_url = $3 WHERE id = $4',
        [input.uid, input.publishUrl, input.playUrl, row.id])
    }
    const first = !row.went_live_at
    await pool.query("UPDATE live_open_homes SET live_status = 'live', went_live_at = COALESCE(went_live_at, NOW()) WHERE id = $1", [row.id])
    res.json({ publish_url: publishUrl, status: 'live' })

    if (first) {
      const buyers = (await pool.query(`
        SELECT i.user_id FROM live_open_home_invites i
        WHERE i.live_id = $1 AND NOT EXISTS (SELECT 1 FROM listing_live_blocks b WHERE b.listing_id = $2 AND b.user_id = i.user_id)
      `, [row.id, row.listing_id])).rows
      for (const b of buyers) {
        await notify(b.user_id, {
          type: 'live',
          title: 'A live open home has started',
          body: `The owner in ${row.suburb} is live now. Tap to watch and ask questions.`,
          link: `/live/${row.id}`,
        }).catch(err => console.error('Live notification failed:', err.message))
      }
    }
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(502).json({ error: 'Could not start the live stream. Please try again.' })
  }
})

// POST /api/live/:liveId/end: owner only. Stops the stream for everyone.
router.post('/:liveId/end', requireAuth, async (req, res) => {
  try {
    const r = await room(req, res)
    if (!r) return
    if (!r.isOwner) return res.status(403).json({ error: 'Only the owner can end the live open home.' })
    await pool.query(`
      UPDATE live_open_homes SET live_status = 'ended', ended_at = NOW(), cf_input_uid = NULL, cf_publish_url = NULL, cf_play_url = NULL
      WHERE id = $1`, [r.row.id])
    res.json({ status: 'ended' })
    await deleteLiveInput(r.row.cf_input_uid)
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(500).json({ error: 'Could not end the live open home.' })
  }
})

// GET /api/live/:liveId/chat?after=<id>
router.get('/:liveId/chat', requireAuth, async (req, res) => {
  try {
    const r = await room(req, res)
    if (!r) return
    if (!r.canWatch) return res.status(403).json({ error: 'You can’t see this chat.' })
    const after = /^\d{1,18}$/.test(String(req.query.after || '')) ? String(req.query.after) : '0'
    const { rows } = await pool.query(`
      SELECT * FROM (
        SELECT c.id, c.body, c.created_at, c.user_id, u.name FROM live_chat c JOIN users u ON u.id = c.user_id
        WHERE c.live_id = $1 AND c.id > $2 AND NOT c.hidden
        ORDER BY c.id DESC LIMIT 200
      ) recent ORDER BY id ASC`, [r.row.id, after])
    const ownerId = r.row.owner_id
    res.json({
      status: r.row.live_status,
      messages: rows.map(m => ({
        id: Number(m.id),
        body: m.body,
        created_at: m.created_at,
        name: m.user_id === ownerId ? 'Owner' : firstName(m.name),
        is_owner: m.user_id === ownerId,
        mine: m.user_id === req.user.id,
        ...(r.isOwner && m.user_id !== ownerId ? { user_id: m.user_id } : {}),
      })),
    })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not load the chat.' })
  }
})

// POST /api/live/:liveId/chat { body }
router.post('/:liveId/chat', requireAuth, async (req, res) => {
  const body = String(req.body?.body ?? '').trim()
  if (!body) return res.status(400).json({ error: 'Type a message first.' })
  if (body.length > CHAT_MAX) return res.status(400).json({ error: `Keep messages under ${CHAT_MAX} characters.` })
  try {
    const r = await room(req, res)
    if (!r) return
    if (!r.canWatch) return res.status(403).json({ error: r.row.blocked ? 'The owner has blocked you from this chat.' : 'Verify your ID to join the chat.' })
    if (r.row.live_status === 'ended') return res.status(409).json({ error: 'This live open home has finished.' })
    const recent = await pool.query(
      "SELECT 1 FROM live_chat WHERE live_id = $1 AND user_id = $2 AND created_at > NOW() - INTERVAL '2 seconds'", [r.row.id, req.user.id])
    if (recent.rowCount) return res.status(429).json({ error: 'Slow down a little before sending another message.' })
    const m = (await pool.query(
      'INSERT INTO live_chat (live_id, user_id, body) VALUES ($1, $2, $3) RETURNING id, body, created_at', [r.row.id, req.user.id, body])).rows[0]
    res.status(201).json({ id: Number(m.id), body: m.body, created_at: m.created_at, mine: true, is_owner: r.isOwner, name: r.isOwner ? 'Owner' : firstName(req.user.name) })
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(500).json({ error: 'Could not send your message.' })
  }
})

// DELETE /api/live/:liveId/chat/:messageId: owner hides a message.
router.delete('/:liveId/chat/:messageId', requireAuth, async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.messageId)) return res.status(404).json({ error: 'Message not found' })
  try {
    const r = await room(req, res)
    if (!r) return
    if (!r.isOwner) return res.status(403).json({ error: 'Only the owner can remove messages.' })
    const done = await pool.query('UPDATE live_chat SET hidden = true WHERE id = $1 AND live_id = $2', [req.params.messageId, r.row.id])
    if (!done.rowCount) return res.status(404).json({ error: 'Message not found' })
    res.json({ ok: true })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not remove the message.' })
  }
})

// POST /api/live/:liveId/block { user_id }: owner blocks a buyer from watching and chatting
// in this home's live open homes, and hides their messages.
router.post('/:liveId/block', requireAuth, async (req, res) => {
  const userId = req.body?.user_id
  if (!isUuid(userId)) return res.status(400).json({ error: 'Choose who to block.' })
  try {
    const r = await room(req, res)
    if (!r) return
    if (!r.isOwner) return res.status(403).json({ error: 'Only the owner can block people.' })
    if (userId === req.user.id) return res.status(400).json({ error: 'You can’t block yourself.' })
    const invited = await pool.query(`
      SELECT 1 FROM live_open_home_invites i JOIN live_open_homes lo ON lo.id = i.live_id
      WHERE lo.listing_id = $1 AND i.user_id = $2 LIMIT 1`, [r.row.listing_id, userId])
    if (!invited.rowCount) return res.status(404).json({ error: 'That person isn’t in your live open homes.' })
    await pool.query('INSERT INTO listing_live_blocks (listing_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [r.row.listing_id, userId])
    await pool.query(`
      UPDATE live_chat SET hidden = true WHERE user_id = $1
      AND live_id IN (SELECT id FROM live_open_homes WHERE listing_id = $2)`, [userId, r.row.listing_id])
    res.json({ ok: true })
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(500).json({ error: 'Could not block that person.' })
  }
})

// DELETE /api/live/:liveId/block/:userId: owner unblocks a buyer.
router.delete('/:liveId/block/:userId', requireAuth, async (req, res) => {
  try {
    const r = await room(req, res)
    if (!r) return
    if (!r.isOwner) return res.status(403).json({ error: 'Only the owner can unblock people.' })
    await pool.query('DELETE FROM listing_live_blocks WHERE listing_id = $1 AND user_id = $2', [r.row.listing_id, req.params.userId])
    res.json({ ok: true })
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(500).json({ error: 'Could not unblock that person.' })
  }
})

// POST /api/live/:liveId/report { reason, message_id? }: report the stream or a message to Houzeey.
router.post('/:liveId/report', requireAuth, async (req, res) => {
  const reason = String(req.body?.reason ?? '').trim()
  if (!reason) return res.status(400).json({ error: 'Tell us what’s wrong.' })
  if (reason.length > REPORT_MAX) return res.status(400).json({ error: `Keep it under ${REPORT_MAX} characters.` })
  const messageId = req.body?.message_id
  if (messageId != null && !/^\d{1,18}$/.test(String(messageId))) return res.status(400).json({ error: 'That message isn’t valid.' })
  try {
    const r = await room(req, res)
    if (!r) return
    let reported = null
    if (messageId != null) {
      reported = (await pool.query(`
        SELECT c.id, c.body, c.user_id, u.name FROM live_chat c JOIN users u ON u.id = c.user_id
        WHERE c.id = $1 AND c.live_id = $2`, [messageId, r.row.id])).rows[0]
      if (!reported) return res.status(404).json({ error: 'Message not found' })
    }
    const subject = reported ? 'Report: live chat message' : 'Report: live open home'
    const details = [
      `Reason: ${reason}`,
      `Live open home: ${r.row.id} (listing ${r.row.listing_id}, ${r.row.suburb} ${r.row.state})`,
      reported ? `Message from ${reported.name} (user ${reported.user_id}): "${reported.body}"` : 'About: the live stream',
    ].join('\n')
    await pool.query(
      "INSERT INTO support_tickets (user_id, type, subject, description, related_id) VALUES ($1, 'abuse', $2, $3, $4)",
      [req.user.id, subject, details, r.row.id])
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
    }).catch(err => console.error('Live report email failed:', err.message))
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(500).json({ error: 'Could not send your report.' })
  }
})

export default router
