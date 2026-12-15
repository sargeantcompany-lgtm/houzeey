import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { checkIds, isUuid } from '../middleware/ids.js'
import { sendAlertEmail } from '../email.js'
import { notifyAndEmail } from '../notify.js'

const router = Router()
checkIds(router, 'id')

const TICKET_TYPES = new Set(['general', 'listing', 'account', 'dispute', 'abuse', 'verification', 'other'])

// GET /api/support — my tickets
router.get('/', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    )
    res.json(result.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch tickets' })
  }
})

// POST /api/support — create ticket
router.post('/', requireAuth, async (req, res) => {
  const { type, subject, description, related_id } = req.body
  if (!subject || !description) {
    return res.status(400).json({ error: 'subject and description are required' })
  }
  if (String(subject).length > 255) return res.status(400).json({ error: 'Keep the subject under 255 characters.' })
  if (type && !TICKET_TYPES.has(type)) return res.status(400).json({ error: 'Choose a ticket type from the list.' })
  if (related_id && !isUuid(related_id)) return res.status(400).json({ error: 'That id is not valid.' })

  try {
    const result = await pool.query(`
      INSERT INTO support_tickets (user_id, type, subject, description, related_id)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `, [req.user.id, type || 'general', subject, description, related_id || null])

    res.status(201).json(result.rows[0])

    // Let the Houzeey inbox know. Failures are logged; the ticket is already saved.
    sendAlertEmail({
      to: process.env.SUPPORT_EMAIL || 'hello@houzeey.com',
      replyTo: req.user.email,
      subject: `New support ticket: ${subject}`,
      heading: 'New support ticket',
      lines: [`From: ${req.user.name} (${req.user.email})`, `Subject: ${subject}`, String(description)],
      buttonText: 'Open Houzeey',
      path: '/admin',
      footer: 'Reply to this email to answer the customer directly.',
    }).catch(err => console.error('Support ticket email failed:', err.message))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to create ticket' })
  }
})

// GET /api/support/admin — admin: all tickets
router.get('/admin', requireAuth, async (req, res) => {
  if (!req.user.is_admin) return res.status(403).json({ error: 'Admin only' })
  const { status } = req.query
  try {
    const where = status ? 'WHERE st.status = $1' : ''
    const params = status ? [status] : []
    const result = await pool.query(`
      SELECT st.*, u.name AS user_name, u.email AS user_email
      FROM support_tickets st
      JOIN users u ON st.user_id = u.id
      ${where}
      ORDER BY st.created_at DESC
    `, params)
    res.json(result.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch tickets' })
  }
})

// PUT /api/support/:id — admin updates ticket status/response
router.put('/:id', requireAuth, async (req, res) => {
  if (!req.user.is_admin) return res.status(403).json({ error: 'Admin only' })
  const { status, admin_response } = req.body
  try {
    const result = await pool.query(
      'UPDATE support_tickets SET status = COALESCE($1, status), admin_response = COALESCE($2, admin_response), updated_at = NOW() WHERE id = $3 RETURNING *',
      [status || null, admin_response || null, req.params.id]
    )
    const ticket = result.rows[0]
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' })
    res.json(ticket)
    if (admin_response && ticket.user_id) {
      notifyAndEmail(ticket.user_id, {
        type: 'support',
        title: 'We replied to your support ticket',
        body: `${ticket.subject}\n\n${admin_response}`,
        link: '/support',
        buttonText: 'View your ticket',
      })
    }
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update ticket' })
  }
})

export default router
