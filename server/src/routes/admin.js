import { Router } from 'express'
import { publishProblem } from '../publishRules.js'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { checkIds } from '../middleware/ids.js'
import { cleanDirectoryEntry, showable, CANT_SHOW_ERROR } from '../solicitors.js'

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
      // Live = what the public site shows: active, a sale, and the owner is an ID-verified buyer or seller.
      pool.query(`SELECT COUNT(*) FILTER (WHERE u.verified AND u.role IN ('buyer', 'seller')) AS live,
          COUNT(*) FILTER (WHERE NOT (u.verified AND u.role IN ('buyer', 'seller'))) AS hidden
        FROM listings l JOIN users u ON u.id = l.user_id
        WHERE l.status = 'active' AND l.type = 'sale' AND u.role <> 'buyer_agent'`),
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
    const noSolicitor = await pool.query(`
      SELECT COUNT(*) FROM listings l JOIN users u ON u.id = l.user_id
      WHERE l.type = 'sale' AND l.status IN ('active', 'under_offer')
        AND u.verified AND u.role IN ('buyer', 'seller')
        AND NOT EXISTS (SELECT 1 FROM listing_solicitors ls WHERE ls.listing_id = l.id)
    `)

    res.json({
      total_users: parseInt(users.rows[0].count),
      active_listings: parseInt(listings.rows[0].live),
      hidden_active_listings: parseInt(listings.rows[0].hidden),
      total_offers: parseInt(offers.rows[0].count),
      total_reviews: parseInt(reviews.rows[0].count),
      total_contacts: parseInt(contacts.rows[0].count),
      pending_verifications: parseInt(pendingVerifications.rows[0].count),
      pending_offers: parseInt(pendingOffers.rows[0].count),
      listings_without_solicitor: parseInt(noSolicitor.rows[0].count),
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
        (u.verified AND u.role IN ('buyer', 'seller')) AS publicly_visible,
        ls.name AS solicitor_name, ls.firm AS solicitor_firm, ls.email AS solicitor_email,
        ls.licence AS solicitor_licence, (ls.directory_id IS NOT NULL) AS solicitor_from_list
      FROM listings l JOIN users u ON l.user_id = u.id
      LEFT JOIN listing_solicitors ls ON ls.listing_id = l.id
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
      SELECT l.status, l.state, l.contract_ready, l.review_only, u.verified
      FROM listings l JOIN users u ON u.id = l.user_id
      WHERE l.id = $1 AND l.type = 'sale'
    `, [req.params.id])
    if (!current.rowCount) return res.status(404).json({ error: 'Listing not found' })
    if (!['active', 'suspended', 'under_offer', 'sold', 'withdrawn'].includes(status)) {
      return res.status(400).json({ error: 'Choose live, suspended, under offer, sold or withdrawn.' })
    }
    if (status === 'active' && !current.rows[0].verified) {
      return res.status(409).json({ error: "The owner's ID isn't verified, so this listing can't go live." })
    }
    if (['active', 'under_offer'].includes(status)) {
      const blocked = publishProblem(current.rows[0])
      if (blocked) return res.status(409).json({ error: blocked.error, code: blocked.code })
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

// ---------- Solicitor list (owners choose from it when listing) ----------
const DIRECTORY_FIELDS = 'id, firm, contact_name, phone, email, states, suburbs, website, admin_note, referral_fee, hidden, created_at, updated_at'

// GET /api/admin/solicitors — every firm, hidden ones too
router.get('/solicitors', requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT ${DIRECTORY_FIELDS},
        (SELECT COUNT(*)::int FROM listing_solicitors ls WHERE ls.directory_id = d.id) AS listings
      FROM solicitor_directory d ORDER BY hidden, firm`)
    res.json(result.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not load the solicitor list.' })
  }
})

// POST /api/admin/solicitors — starts hidden if it has no contact, email or state yet
router.post('/solicitors', requireAuth, requireAdmin, async (req, res) => {
  const { value, error } = cleanDirectoryEntry(req.body)
  if (error) return res.status(400).json({ error })
  try {
    const result = await pool.query(`
      INSERT INTO solicitor_directory (firm, contact_name, phone, email, states, suburbs, website, admin_note, referral_fee, hidden)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING ${DIRECTORY_FIELDS}`,
    [value.firm, value.contact_name, value.phone, value.email, value.states, value.suburbs, value.website, value.admin_note, value.referral_fee,
      req.body.hidden === true || !showable(value)])
    res.status(201).json(result.rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not add the firm.' })
  }
})

// PUT /api/admin/solicitors/:id — edit the details, or { hidden: true|false } on its own.
// A firm without a contact, email and state is always kept hidden.
router.put('/solicitors/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const keys = Object.keys(req.body || {})
    let result
    if (keys.length === 1 && keys[0] === 'hidden') {
      if (req.body.hidden === false) {
        const f = await pool.query('SELECT contact_name, email, states FROM solicitor_directory WHERE id = $1', [req.params.id])
        if (!f.rowCount) return res.status(404).json({ error: 'Firm not found.' })
        if (!showable(f.rows[0])) return res.status(400).json({ error: CANT_SHOW_ERROR })
      }
      result = await pool.query(
        `UPDATE solicitor_directory SET hidden = $1, updated_at = NOW() WHERE id = $2 RETURNING ${DIRECTORY_FIELDS}`,
        [req.body.hidden === true, req.params.id])
    } else {
      const { value, error } = cleanDirectoryEntry(req.body)
      if (error) return res.status(400).json({ error })
      result = await pool.query(`
        UPDATE solicitor_directory SET firm = $1, contact_name = $2, phone = $3, email = $4, states = $5, suburbs = $6,
          website = $7, admin_note = $8, referral_fee = $9, hidden = COALESCE($10, hidden), updated_at = NOW()
        WHERE id = $11 RETURNING ${DIRECTORY_FIELDS}`,
      [value.firm, value.contact_name, value.phone, value.email, value.states, value.suburbs,
        value.website, value.admin_note, value.referral_fee,
        !showable(value) ? true : typeof req.body.hidden === 'boolean' ? req.body.hidden : null, req.params.id])
    }
    if (!result.rowCount) return res.status(404).json({ error: 'Firm not found.' })
    res.json(result.rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not save the firm.' })
  }
})

export default router
