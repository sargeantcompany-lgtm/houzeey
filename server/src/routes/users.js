import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { upload } from '../middleware/upload.js'
import { checkIds } from '../middleware/ids.js'
import { updateProfile } from '../accounts.js'
import { saveImage } from '../services/imageStorage.js'

const router = Router()

// GET /api/users/me/stats — dashboard stats
router.get('/me/stats', requireAuth, async (req, res) => {
  try {
    const [listings, views, enquiries] = await Promise.all([
      pool.query("SELECT COUNT(*) FROM listings WHERE user_id = $1 AND status = 'active' AND type = 'sale'", [req.user.id]),
      pool.query('SELECT COALESCE(SUM(views), 0) FROM listings WHERE user_id = $1', [req.user.id]),
      pool.query(`
        SELECT COUNT(*) FROM messages m
        JOIN conversations c ON m.conversation_id = c.id
        JOIN listings l ON c.listing_id = l.id
        WHERE l.user_id = $1
      `, [req.user.id]),
    ])

    res.json({
      active_listings: parseInt(listings.rows[0].count),
      total_views: parseInt(views.rows[0].coalesce),
      enquiries: parseInt(enquiries.rows[0].count),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch stats' })
  }
})

// GET /api/users/me — own profile
router.get('/me', requireAuth, async (req, res) => {
  try {
    res.json((await updateProfile(req.user.id, {})).user)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch user' })
  }
})

checkIds(router, 'id')

// GET /api/users/:id — public profile
router.get('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, role, verified, avatar_url, created_at FROM users WHERE id = $1',
      [req.params.id]
    )
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' })
    res.json(result.rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch user' })
  }
})

// PUT /api/users/me — update own profile, with an optional new avatar
router.put('/me', requireAuth, upload.single('avatar'), async (req, res) => {
  try {
    const fields = { name: req.body.name, phone: req.body.phone, bio: req.body.bio, buyer_finance: req.body.buyer_finance, buyer_settle: req.body.buyer_settle, buyer_sell_first: req.body.buyer_sell_first }
    let result = await updateProfile(req.user.id, fields)
    if (!result.error && req.file) {
      const avatarUrl = await saveImage(pool, req, { buffer: req.file.buffer, mimetype: req.file.mimetype })
      result = await updateProfile(req.user.id, {}, avatarUrl)
    }
    const { user, error, field } = result
    if (error) return res.status(400).json({ error, errors: [{ field, message: error }] })
    res.json(user)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update profile' })
  }
})

export default router
