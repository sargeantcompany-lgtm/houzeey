import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { uploadIdentity } from '../middleware/upload.js'
import { saveDocument } from '../services/imageStorage.js'

const router = Router()

const DOCUMENT_TYPES = new Set(['passport', 'drivers_licence', 'proof_of_age'])

// The documents themselves are only ever shown to admins, so applicants get the status only.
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

// POST /api/identity — submit ID documents
router.post('/', requireAuth, uploadIdentity.fields([
  { name: 'document', maxCount: 1 },
  { name: 'selfie', maxCount: 1 },
]), async (req, res) => {
  const { document_type } = req.body
  if (!DOCUMENT_TYPES.has(document_type)) {
    return res.status(400).json({ error: "Choose a passport, driver's licence, or proof of age / photo card." })
  }

  const documentFile = req.files?.document?.[0]
  const selfieFile = req.files?.selfie?.[0]
  if (!documentFile) {
    return res.status(400).json({ error: 'Upload a photo or PDF of your ID document.' })
  }

  let client
  try {
    client = await pool.connect()
    await client.query('BEGIN')
    const existing = await client.query(
      "SELECT 1 FROM identity_verifications WHERE user_id = $1 AND status = 'approved' LIMIT 1",
      [req.user.id]
    )
    if (existing.rowCount) {
      await client.query('ROLLBACK')
      return res.status(409).json({ error: 'Your identity is already verified' })
    }

    const save = (file, kind) => saveDocument(client, { userId: req.user.id, kind, buffer: file.buffer, mimetype: file.mimetype })
    const documentId = await save(documentFile, 'document')
    const selfieId = selfieFile ? await save(selfieFile, 'selfie') : null

    const result = await client.query(`
      INSERT INTO identity_verifications (user_id, document_type, document_id, selfie_id, status)
      VALUES ($1, $2, $3, $4, 'pending')
      RETURNING ${PUBLIC_FIELDS}
    `, [req.user.id, document_type, documentId, selfieId])
    await client.query('COMMIT')
    res.status(201).json(result.rows[0])
  } catch (err) {
    await client?.query('ROLLBACK').catch(() => {})
    console.error(err)
    res.status(500).json({ error: 'Failed to submit verification' })
  } finally {
    client?.release()
  }
})

export default router
