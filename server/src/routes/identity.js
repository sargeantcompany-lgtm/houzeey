import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'

// ID checks are done by Didit (routes/idCheck.js). Houzeey's own upload-and-review check
// was removed in December 2026; this only reports the latest status.
const router = Router()

const PUBLIC_FIELDS = 'id, method, document_type, status, provider_status, notes, created_at, reviewed_at'

// GET /api/identity/me — get my verification status
router.get('/me', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${PUBLIC_FIELDS} FROM identity_verifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [req.user.id]
    )
    res.json(result.rows[0] || null)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch verification status' })
  }
})

// POST /api/identity — the old upload check. Older app versions may still call it.
router.post('/', requireAuth, (req, res) => {
  res.status(410).json({ error: 'Houzeey no longer reviews uploaded IDs. Use the quick ID check instead. It takes about 2 minutes.', code: 'use_quick_check' })
})

export default router
