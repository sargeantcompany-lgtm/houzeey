import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { checkIds } from '../middleware/ids.js'
import { notifyAndEmail } from '../notify.js'
import { localTime, mustWatchVideo } from './social.js'
import { buyerCard } from '../accounts.js'

// How inspections work: buyers watch the video tour, answer the three buyer questions
// and the owner's own questions, then request a time. The owner confirms or declines.
const router = Router()
checkIds(router, 'listingId', 'slotId', 'id')

const MAX_QUESTIONS = 5
const QUESTION_MAX = 200
const ANSWER_MAX = 500
const NOTE_MAX = 500
const YEAR = 365 * 24 * 3600 * 1000

function futureDate(value) {
  const d = new Date(value)
  const t = d.getTime()
  return Number.isNaN(t) || t < Date.now() || t > Date.now() + YEAR ? null : d
}

async function ownListing(listingId, userId) {
  const r = await pool.query('SELECT id FROM listings WHERE id = $1 AND user_id = $2', [listingId, userId])
  return r.rowCount > 0
}

// GET /api/inspections/listing/:listingId/slots — open times for a listing
router.get('/listing/:listingId/slots', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT * FROM inspection_slots
      WHERE listing_id = $1 AND datetime > NOW() AND is_booked = FALSE
      ORDER BY datetime ASC
    `, [req.params.listingId])
    res.json(result.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch slots' })
  }
})

// GET /api/inspections/listing/:listingId — every request for a listing, with the buyer's profile (owner only)
router.get('/listing/:listingId', requireAuth, async (req, res) => {
  try {
    const listing = await pool.query('SELECT user_id FROM listings WHERE id = $1', [req.params.listingId])
    if (listing.rows.length === 0) return res.status(404).json({ error: 'Listing not found' })
    if (listing.rows[0].user_id !== req.user.id) return res.status(403).json({ error: 'Not your listing' })

    const result = await pool.query(`
      SELECT i.*, u.name AS booker_name, ${buyerCard('u')}
      FROM inspections i
      JOIN users u ON i.booker_id = u.id
      WHERE i.listing_id = $1
      ORDER BY i.datetime ASC
    `, [req.params.listingId])
    res.json(result.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch inspections' })
  }
})

// GET /api/inspections/received — requests and bookings for all my listings (as owner)
router.get('/received', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT i.*, u.name AS booker_name, ${buyerCard('u')},
             l.title AS listing_title, l.suburb AS listing_suburb
      FROM inspections i
      JOIN users u ON i.booker_id = u.id
      JOIN listings l ON i.listing_id = l.id
      WHERE i.owner_id = $1
      ORDER BY i.datetime ASC
    `, [req.user.id])
    res.json(result.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch received inspections' })
  }
})

// GET /api/inspections/mine — my inspection requests (as buyer)
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT i.*, l.title AS listing_title, l.address AS listing_address,
             l.suburb AS listing_suburb, u.name AS owner_name
      FROM inspections i
      JOIN listings l ON i.listing_id = l.id
      JOIN users u ON i.owner_id = u.id
      WHERE i.booker_id = $1
      ORDER BY i.datetime ASC
    `, [req.user.id])
    res.json(result.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch your inspections' })
  }
})

// POST /api/inspections/listing/:listingId/slots — owner adds times buyers can request
router.post('/listing/:listingId/slots', requireAuth, async (req, res) => {
  const { slots } = req.body // array of ISO date strings

  if (!slots || !Array.isArray(slots) || slots.length === 0 || slots.length > 20) {
    return res.status(400).json({ error: 'Add between 1 and 20 times.' })
  }
  const dates = slots.map(futureDate)
  if (dates.some(d => !d)) return res.status(400).json({ error: 'Choose times in the next 12 months.' })

  try {
    const listing = await pool.query('SELECT user_id FROM listings WHERE id = $1', [req.params.listingId])
    if (listing.rows.length === 0) return res.status(404).json({ error: 'Listing not found' })
    if (listing.rows[0].user_id !== req.user.id) return res.status(403).json({ error: 'Not your listing' })

    const inserted = []
    for (const d of dates) {
      const r = await pool.query(
        'INSERT INTO inspection_slots (listing_id, datetime) VALUES ($1, $2) RETURNING *',
        [req.params.listingId, d.toISOString()]
      )
      inserted.push(r.rows[0])
    }

    res.status(201).json(inserted)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to add slots' })
  }
})

// PUT /api/inspections/listing/:listingId/questions { questions: [string] } — the owner's own questions
router.put('/listing/:listingId/questions', requireAuth, async (req, res) => {
  const list = req.body?.questions
  if (!Array.isArray(list)) return res.status(400).json({ error: 'Send a list of questions.' })
  const questions = list.map(q => String(q ?? '').trim()).filter(Boolean)
  if (questions.length > MAX_QUESTIONS) return res.status(400).json({ error: `You can ask up to ${MAX_QUESTIONS} questions.` })
  if (questions.some(q => q.length > QUESTION_MAX)) return res.status(400).json({ error: `Keep each question under ${QUESTION_MAX} characters.` })
  try {
    if (!(await ownListing(req.params.listingId, req.user.id))) return res.status(404).json({ error: 'Listing not found' })
    await pool.query('UPDATE listings SET inspection_questions = $2 WHERE id = $1', [req.params.listingId, JSON.stringify(questions)])
    res.json({ questions })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not save your questions.' })
  }
})

// Shared by "request one of the owner's times" and "suggest a time".
async function requestInspection(req, res, { listingId, slot, datetime }) {
  const notes = String(req.body?.notes ?? '').trim()
  if (notes.length > NOTE_MAX) return res.status(400).json({ error: `Keep your message under ${NOTE_MAX} characters.` })

  const listing = (await pool.query(
    "SELECT id, user_id, address, suburb, state, inspection_questions FROM listings WHERE id = $1 AND status = 'active'",
    [listingId]
  )).rows[0]
  if (!listing) return res.status(404).json({ error: 'This home is not taking inspection requests.' })
  if (listing.user_id === req.user.id) return res.status(400).json({ error: 'Cannot book your own listing inspection' })

  if (await mustWatchVideo(listing.id, req.user.id)) {
    return res.status(403).json({ error: 'Watch the video tour of this home before requesting an inspection.', code: 'watch_video' })
  }

  const buyer = (await pool.query('SELECT name, buyer_finance, buyer_settle, buyer_sell_first FROM users WHERE id = $1', [req.user.id])).rows[0]
  if (!buyer.buyer_finance || !buyer.buyer_settle || buyer.buyer_sell_first === null) {
    return res.status(400).json({ error: 'Answer the three buyer questions first: finance, settlement and whether you need to sell first.', code: 'buyer_profile' })
  }

  const questions = Array.isArray(listing.inspection_questions) ? listing.inspection_questions : []
  const given = Array.isArray(req.body?.answers) ? req.body.answers : []
  const answers = questions.map((q, i) => ({ q, a: String(given[i] ?? '').trim() }))
  if (answers.some(x => !x.a)) return res.status(400).json({ error: "Answer each of the owner's questions.", code: 'answers' })
  if (answers.some(x => x.a.length > ANSWER_MAX)) return res.status(400).json({ error: `Keep each answer under ${ANSWER_MAX} characters.`, code: 'answers' })

  const active = await pool.query(`
    SELECT 1 FROM inspections
    WHERE listing_id = $1 AND booker_id = $2 AND status IN ('requested', 'confirmed') AND datetime > NOW()
  `, [listing.id, req.user.id])
  if (active.rowCount) {
    return res.status(409).json({ error: 'You already have an inspection request for this home. Cancel it first to ask for a different time.' })
  }

  const when = slot ? slot.datetime : datetime
  const created = (await pool.query(`
    INSERT INTO inspections (slot_id, listing_id, owner_id, booker_id, datetime, notes, answers, status)
    VALUES ($1, $2, $3, $4, $5, $6, $7, 'requested') RETURNING *
  `, [slot?.id || null, listing.id, listing.user_id, req.user.id, when, notes || null, JSON.stringify(answers)])).rows[0]

  // Asking for an inspection also counts as interest, so the owner can invite them to a live open home.
  await pool.query(`
    INSERT INTO listing_interest (listing_id, user_id) VALUES ($1, $2)
    ON CONFLICT (listing_id, user_id) DO UPDATE SET withdrawn_at = NULL
  `, [listing.id, req.user.id])

  res.status(201).json(created)

  await notifyAndEmail(listing.user_id, {
    type: 'inspection',
    title: 'New inspection request',
    body: `${buyer.name} asked to inspect ${listing.address}, ${listing.suburb} on ${localTime(when, listing.state)} (${listing.state} time)${slot ? '' : ', a time they suggested'}. Read their buyer profile and answers, then confirm or decline.`,
    link: `/inspections/${listing.id}`,
    buttonText: 'Review the request',
  })
}

// POST /api/inspections/book/:slotId { answers, notes } — request one of the owner's times
router.post('/book/:slotId', requireAuth, async (req, res) => {
  try {
    const slot = (await pool.query('SELECT * FROM inspection_slots WHERE id = $1', [req.params.slotId])).rows[0]
    if (!slot) return res.status(404).json({ error: 'Slot not found' })
    if (slot.is_booked) return res.status(409).json({ error: 'Slot already booked' })
    if (new Date(slot.datetime) < new Date()) return res.status(400).json({ error: 'That time has passed.' })
    await requestInspection(req, res, { listingId: slot.listing_id, slot })
  } catch (err) {
    console.error(err)
    if (!res.headersSent) res.status(500).json({ error: 'Failed to request inspection' })
  }
})

// POST /api/inspections/request/:listingId { datetime, answers, notes } — suggest your own time
router.post('/request/:listingId', requireAuth, async (req, res) => {
  const datetime = futureDate(req.body?.datetime)
  if (!datetime) return res.status(400).json({ error: 'Choose a time in the next 12 months.' })
  try {
    await requestInspection(req, res, { listingId: req.params.listingId, datetime: datetime.toISOString() })
  } catch (err) {
    console.error(err)
    if (!res.headersSent) res.status(500).json({ error: 'Failed to request inspection' })
  }
})

async function tellBuyer(inspection, title, body) {
  const l = (await pool.query('SELECT address, suburb, state FROM listings WHERE id = $1', [inspection.listing_id])).rows[0]
  if (!l) return
  await notifyAndEmail(inspection.booker_id, {
    type: 'inspection',
    title,
    body: body(`${l.address}, ${l.suburb}`, `${localTime(inspection.datetime, l.state)} (${l.state} time)`),
    link: `/inspections/${inspection.listing_id}`,
    buttonText: 'See your inspection',
  })
}

// POST /api/inspections/:id/confirm — owner confirms a request
router.post('/:id/confirm', requireAuth, async (req, res) => {
  const client = await pool.connect()
  let confirmed
  let bumped = []
  try {
    await client.query('BEGIN')
    const insp = (await client.query(
      'SELECT * FROM inspections WHERE id = $1 AND owner_id = $2 FOR UPDATE',
      [req.params.id, req.user.id]
    )).rows[0]
    if (!insp) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Inspection not found' }) }
    if (insp.status !== 'requested') { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Only waiting requests can be confirmed.' }) }

    if (insp.slot_id) {
      const slot = (await client.query('SELECT is_booked FROM inspection_slots WHERE id = $1 FOR UPDATE', [insp.slot_id])).rows[0]
      if (slot?.is_booked) {
        await client.query('ROLLBACK')
        return res.status(409).json({ error: 'You already confirmed another buyer for that time. Decline this request, or message the buyer to find another time.' })
      }
      await client.query('UPDATE inspection_slots SET is_booked = TRUE WHERE id = $1', [insp.slot_id])
      // Anyone else waiting on the same time is let go.
      bumped = (await client.query(`
        UPDATE inspections SET status = 'declined'
        WHERE slot_id = $1 AND id <> $2 AND status = 'requested' RETURNING *
      `, [insp.slot_id, insp.id])).rows
    }
    confirmed = (await client.query("UPDATE inspections SET status = 'confirmed' WHERE id = $1 RETURNING *", [insp.id])).rows[0]
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    console.error(err)
    return res.status(500).json({ error: 'Could not confirm the inspection.' })
  } finally {
    client.release()
  }

  res.json(confirmed)
  await tellBuyer(confirmed, 'Inspection confirmed', (home, when) => `The owner confirmed your inspection of ${home} on ${when}.`)
  for (const b of bumped) {
    await tellBuyer(b, 'Inspection time taken', (home, when) => `The ${when} inspection time at ${home} went to another buyer. You can request another time.`)
  }
})

// POST /api/inspections/:id/decline — owner declines a request
router.post('/:id/decline', requireAuth, async (req, res) => {
  try {
    const declined = (await pool.query(`
      UPDATE inspections SET status = 'declined'
      WHERE id = $1 AND owner_id = $2 AND status = 'requested' RETURNING *
    `, [req.params.id, req.user.id])).rows[0]
    if (!declined) return res.status(404).json({ error: 'No waiting request found.' })
    res.json(declined)
    await tellBuyer(declined, 'Inspection request declined', home => `The owner of ${home} can't fit in that inspection. You can message them or request another time.`)
  } catch (err) {
    console.error(err)
    if (!res.headersSent) res.status(500).json({ error: 'Could not decline the request.' })
  }
})

// DELETE /api/inspections/:id — buyer cancels their request, or either side cancels a confirmed inspection
router.delete('/:id', requireAuth, async (req, res) => {
  const client = await pool.connect()
  let i
  try {
    await client.query('BEGIN')
    i = (await client.query('SELECT * FROM inspections WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0]
    if (!i) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Inspection not found' })
    }
    if (i.booker_id !== req.user.id && i.owner_id !== req.user.id) {
      await client.query('ROLLBACK')
      return res.status(403).json({ error: 'Not authorised' })
    }

    // Only a confirmed inspection holds the time; a waiting request never did.
    if (i.status === 'confirmed' && i.slot_id) {
      await client.query('UPDATE inspection_slots SET is_booked = FALSE WHERE id = $1', [i.slot_id])
    }
    await client.query('DELETE FROM inspections WHERE id = $1', [req.params.id])

    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    console.error(err)
    return res.status(500).json({ error: 'Failed to cancel inspection' })
  } finally {
    client.release()
  }

  res.json({ success: true })
  if (i.status !== 'confirmed') return
  try {
    const l = (await pool.query('SELECT address, suburb, state FROM listings WHERE id = $1', [i.listing_id])).rows[0]
    const who = (await pool.query('SELECT name FROM users WHERE id = $1', [req.user.id])).rows[0]
    const other = req.user.id === i.owner_id ? i.booker_id : i.owner_id
    if (l) {
      await notifyAndEmail(other, {
        type: 'inspection',
        title: 'Inspection cancelled',
        body: `${who?.name || 'The other party'} cancelled the inspection of ${l.address}, ${l.suburb} on ${localTime(i.datetime, l.state)} (${l.state} time).`,
        link: `/inspections/${i.listing_id}`,
        buttonText: 'Open Houzeey',
      })
    }
  } catch (err) {
    console.error('Cancel alert failed:', err.message)
  }
})

export default router
