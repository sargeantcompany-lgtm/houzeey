import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { STATES } from '../solicitors.js'

// Houzeey's solicitor list, for owners choosing a solicitor or conveyancer.
const router = Router()

// GET /api/solicitors?state=QLD — firms serving that state first, hidden firms never shown.
// Recommendations only: no fees, no admin notes.
router.get('/', requireAuth, async (req, res) => {
  const state = STATES.includes(String(req.query.state || '').toUpperCase()) ? String(req.query.state).toUpperCase() : null
  try {
    const result = await pool.query(`
      SELECT id, firm, contact_name, phone, email, states, suburbs, website, referral_fee,
        ($1::text IS NOT NULL AND $1 = ANY(states)) AS serves_state
      FROM solicitor_directory
      WHERE NOT hidden AND contact_name IS NOT NULL AND email IS NOT NULL
      ORDER BY serves_state DESC, firm
    `, [state])
    res.json(result.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not load the solicitor list.' })
  }
})

export default router
