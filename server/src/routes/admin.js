import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { checkIds } from '../middleware/ids.js'

const router = Router()
checkIds(router, 'id')

// Middleware: must be admin
function requireAdmin(req, res, next) {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'Admin access required' })
  next()
}

// GET /api/admin/stats — platform overview
router.get('/stats', requireAuth, requireAdmin, async (req, res) => {
  try {
    const [users, listings, offers, reviews, contacts] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM users'),
      pool.query("SELECT COUNT(*) FROM listings l JOIN users u ON u.id = l.user_id WHERE l.status = 'active' AND l.type = 'sale' AND u.role <> 'buyer_agent' AND u.verified = TRUE"),
      pool.query('SELECT COUNT(*) FROM offers'),
      pool.query('SELECT COUNT(*) FROM reviews'),
      pool.query('SELECT COUNT(*) FROM contacts'),
    ])

    // Didit checks waiting on a manual review in the Didit console.
    const pendingVerifications = await pool.query(
      "SELECT COUNT(*) FROM identity_verifications WHERE status = 'pending' AND method = 'didit' AND provider_status ILIKE '%review%'"
    )
    const pendingOffers = await pool.query(
      "SELECT COUNT(*) FROM offers WHERE status = 'pending'"
    )
    const pendingSolicitorReviews = await pool.query(`
      SELECT COUNT(*)
      FROM solicitor_reviews sr
      JOIN listings l ON l.id = sr.listing_id
      WHERE sr.status = 'pending' AND sr.expires_at > NOW() AND l.status = 'pending_review'
    `)

    res.json({
      total_users: parseInt(users.rows[0].count),
      active_listings: parseInt(listings.rows[0].count),
      total_offers: parseInt(offers.rows[0].count),
      total_reviews: parseInt(reviews.rows[0].count),
      total_contacts: parseInt(contacts.rows[0].count),
      pending_verifications: parseInt(pendingVerifications.rows[0].count),
      pending_offers: parseInt(pendingOffers.rows[0].count),
      pending_solicitor_reviews: parseInt(pendingSolicitorReviews.rows[0].count),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch admin stats' })
  }
})

// GET /api/admin/users — list all users
router.get('/users', requireAuth, requireAdmin, async (req, res) => {
  const { search, limit = 50, offset = 0 } = req.query
  try {
    let query = `
      SELECT id, name, email, role, verified, is_admin, trust_score, created_at
      FROM users
    `
    const params = []
    if (search) {
      query += ` WHERE name ILIKE $1 OR email ILIKE $1`
      params.push(`%${search}%`)
    }
    query += ` ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`
    params.push(parseInt(limit), parseInt(offset))

    const result = await pool.query(query, params)
    const count = await pool.query(
      search ? `SELECT COUNT(*) FROM users WHERE name ILIKE $1 OR email ILIKE $1` : 'SELECT COUNT(*) FROM users',
      search ? [`%${search}%`] : []
    )
    res.json({ users: result.rows, total: parseInt(count.rows[0].count) })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch users' })
  }
})

// PUT /api/admin/users/:id — update user (verify, ban, make admin)
router.put('/users/:id', requireAuth, requireAdmin, async (req, res) => {
  const { verified, is_admin, role } = req.body
  try {
    const result = await pool.query(`
      UPDATE users SET
        verified = COALESCE($1, verified),
        is_admin = COALESCE($2, is_admin),
        role = COALESCE($3, role)
      WHERE id = $4
      RETURNING id, name, email, role, verified, is_admin, trust_score, created_at
    `, [
      verified !== undefined ? verified : null,
      is_admin !== undefined ? is_admin : null,
      role || null,
      req.params.id,
    ])
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' })
    res.json(result.rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update user' })
  }
})

// DELETE /api/admin/users/:id
router.delete('/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM users WHERE id = $1', [req.params.id])
    res.json({ success: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to delete user' })
  }
})

// GET /api/admin/listings — all listings
router.get('/listings', requireAuth, requireAdmin, async (req, res) => {
  const { status, limit = 50, offset = 0 } = req.query
  try {
    const conditions = ["l.type = 'sale'", "u.role <> 'buyer_agent'"]
    const params = []
    if (status) { conditions.push(`l.status = $${params.length + 1}`); params.push(status) }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const result = await pool.query(`
      SELECT l.*, u.name AS owner_name, u.email AS owner_email,
        sr.status AS solicitor_review_status,
        sr.solicitor_name, sr.solicitor_firm, sr.registration_number,
        sr.registration_state, sr.reviewer_name, sr.reviewer_registration_number,
        sr.reviewed_at, sr.notes AS solicitor_review_notes
      FROM listings l JOIN users u ON l.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT status, solicitor_name, solicitor_firm, registration_number,
          registration_state, reviewer_name, reviewer_registration_number,
          reviewed_at, notes
        FROM solicitor_reviews
        WHERE listing_id = l.id
        ORDER BY created_at DESC LIMIT 1
      ) sr ON TRUE
      ${where}
      ORDER BY l.created_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `, [...params, parseInt(limit), parseInt(offset)])

    res.json(result.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch listings' })
  }
})

// PUT /api/admin/listings/:id — update listing status
router.put('/listings/:id', requireAuth, requireAdmin, async (req, res) => {
  const { status } = req.body
  try {
    const current = await pool.query(`
      SELECT l.status, u.verified,
        (SELECT sr.status FROM solicitor_reviews sr WHERE sr.listing_id = l.id ORDER BY sr.created_at DESC LIMIT 1) AS solicitor_review_status
      FROM listings l JOIN users u ON u.id = l.user_id
      WHERE l.id = $1 AND l.type = 'sale'
    `, [req.params.id])
    if (!current.rowCount) return res.status(404).json({ error: 'Listing not found' })
    if (status === 'active' && (
      current.rows[0].status === 'pending_review' ||
      !current.rows[0].verified ||
      current.rows[0].solicitor_review_status !== 'approved'
    )) {
      return res.status(409).json({ error: 'This listing must be approved by its nominated solicitor before publication.' })
    }

    const result = await pool.query(
      'UPDATE listings SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [status, req.params.id]
    )
    if (result.rows.length === 0) return res.status(404).json({ error: 'Listing not found' })
    res.json(result.rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update listing' })
  }
})

// DELETE /api/admin/listings/:id
router.delete('/listings/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM listings WHERE id = $1', [req.params.id])
    res.json({ success: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to delete listing' })
  }
})

export default router
