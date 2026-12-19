import { Router } from 'express'
import crypto from 'crypto'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { checkIds } from '../middleware/ids.js'
import { cleanEmail } from '../accounts.js'
import { notifyAndEmail } from '../notify.js'
import { publicUrl } from '../publicListing.js'
import {
  PROPERTY_TYPES, STATES, UNLOCKS, applyShareUnlocks, cleanAreas, cleanStates, homeLine, priceLine,
} from '../growth.js'

// Phase 3 routes: sharing, buyer's agents, unsubscribe, Smart Match searches, and the admin side of each.
const router = Router()
checkIds(router, 'id', 'listingId')

function requireAdmin(req, res, next) {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'Admin access required' })
  next()
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const text = (v, max) => String(v ?? '').trim().slice(0, max)
const MAX_SHARES = 10

function cleanPostUrl(value) {
  const raw = String(value || '').trim()
  if (!raw || raw.length > 500) return null
  try {
    const u = new URL(raw)
    return ['http:', 'https:'].includes(u.protocol) && u.hostname.includes('.') ? u.toString() : null
  } catch { return null }
}

// ---------- 3a. Share to unlock (owner) ----------

async function ownerListing(req, res) {
  const r = await pool.query(
    "SELECT id, user_id, code, status, title, address, suburb, state, postcode, property_type, beds, price, price_max, price_display FROM listings WHERE id = $1 AND user_id = $2 AND type = 'sale'",
    [req.params.listingId, req.user.id])
  if (!r.rowCount) { res.status(404).json({ error: 'Listing not found.' }); return null }
  return r.rows[0]
}

async function shareSummary(l) {
  const [shares, unlocks] = await Promise.all([
    pool.query('SELECT id, post_url, status, reason, created_at, reviewed_at FROM listing_shares WHERE listing_id = $1 ORDER BY created_at DESC', [l.id]),
    pool.query('SELECT level, unlocked_at FROM listing_unlocks WHERE listing_id = $1 ORDER BY level', [l.id]),
  ])
  const approved = shares.rows.filter(s => s.status === 'approved').length
  return {
    code: l.code,
    public_url: publicUrl(l),
    share_text: `I'm selling my home privately on Houzeey: ${homeLine(l)}. ${priceLine(l)}. See the video tour and register your interest: ${publicUrl(l)} @houzeey ${l.code}`,
    approved,
    shares: shares.rows,
    unlocks: unlocks.rows,
    levels: Object.entries(UNLOCKS).map(([level, label]) => ({ level: Number(level), label, unlocked: approved >= Number(level) })),
  }
}

// GET /api/growth/listings/:listingId/shares
router.get('/listings/:listingId/shares', requireAuth, async (req, res) => {
  try {
    const l = await ownerListing(req, res)
    if (l) res.json(await shareSummary(l))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not load your shares.' })
  }
})

// POST /api/growth/listings/:listingId/shares { post_url } — "I've shared"
router.post('/listings/:listingId/shares', requireAuth, async (req, res) => {
  try {
    const l = await ownerListing(req, res)
    if (!l) return
    if (!['active', 'under_offer'].includes(l.status)) return res.status(409).json({ error: 'Your listing needs to be live before you share it.' })
    const postUrl = cleanPostUrl(req.body.post_url)
    if (!postUrl) return res.status(400).json({ error: 'Paste the link to your post, starting with https://', field: 'post_url' })
    const count = Number((await pool.query('SELECT COUNT(*) FROM listing_shares WHERE listing_id = $1', [l.id])).rows[0].count)
    if (count >= MAX_SHARES) return res.status(409).json({ error: `You can send up to ${MAX_SHARES} posts for one listing.` })
    const inserted = await pool.query(
      'INSERT INTO listing_shares (listing_id, user_id, post_url) VALUES ($1, $2, $3) ON CONFLICT (listing_id, post_url) DO NOTHING RETURNING id',
      [l.id, req.user.id, postUrl])
    if (!inserted.rowCount) return res.status(409).json({ error: "You've already sent that post.", field: 'post_url' })
    res.status(201).json(await shareSummary(l))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not save your post.' })
  }
})

// ---------- 3a. Share review (admin) ----------

// GET /api/growth/admin/shares?status=pending
router.get('/admin/shares', requireAuth, requireAdmin, async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending'
  try {
    const r = await pool.query(`
      SELECT s.id, s.post_url, s.status, s.reason, s.created_at, s.reviewed_at,
        l.id AS listing_id, l.code, l.title, l.suburb, l.state, u.name AS owner_name,
        (SELECT COUNT(*)::int FROM listing_shares x WHERE x.listing_id = l.id AND x.status = 'approved') AS approved_count
      FROM listing_shares s
      JOIN listings l ON l.id = s.listing_id
      JOIN users u ON u.id = l.user_id
      WHERE s.status = $1
      ORDER BY s.created_at ${status === 'pending' ? 'ASC' : 'DESC'}
      LIMIT 200`, [status])
    res.json(r.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not load shares.' })
  }
})

// PUT /api/growth/admin/shares/:id { status: 'approved' | 'rejected', reason }
router.put('/admin/shares/:id', requireAuth, requireAdmin, async (req, res) => {
  const status = req.body.status
  if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Choose confirm or reject.' })
  const reason = text(req.body.reason, 500) || null
  try {
    const r = await pool.query(`
      UPDATE listing_shares SET status = $1, reason = $2, reviewed_by = $3, reviewed_at = NOW()
      WHERE id = $4 AND status = 'pending'
      RETURNING listing_id, user_id`, [status, reason, req.user.id, req.params.id])
    if (!r.rowCount) return res.status(409).json({ error: 'This post has already been reviewed.' })
    const { listing_id: listingId, user_id: ownerId } = r.rows[0]
    let unlocked = []
    if (status === 'approved') unlocked = await applyShareUnlocks(listingId)
    const approved = Number((await pool.query("SELECT COUNT(*) FROM listing_shares WHERE listing_id = $1 AND status = 'approved'", [listingId])).rows[0].count)
    res.json({ status, approved, unlocked })
    const body = status === 'approved'
      ? `Thanks for sharing. ${unlocked.length ? `You unlocked: ${unlocked.map(l => UNLOCKS[l].toLowerCase()).join('; ')}.` : 'All three unlocks are already on.'}${approved < 3 ? ` Share ${3 - approved} more time${3 - approved === 1 ? '' : 's'} to unlock the rest.` : ''}`
      : `We couldn't confirm your post${reason ? `: ${reason}` : '. Check it is public and shows your listing code'}. You can send another link.`
    notifyAndEmail(ownerId, {
      type: 'share', title: status === 'approved' ? 'Your share is confirmed' : "We couldn't confirm your share",
      body, link: `/my-listings?share=${listingId}`, buttonText: 'Open My listings',
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not save the review.' })
  }
})

// ---------- 3b. Buyer's agent network ----------

// POST /api/growth/buyer-agents — public sign-up form
router.post('/buyer-agents', async (req, res) => {
  const v = {
    name: text(req.body.name, 255), agency: text(req.body.agency, 255), licence: text(req.body.licence, 100),
    email: cleanEmail(text(req.body.email, 255)), phone: text(req.body.phone, 50) || null,
    states: cleanStates(req.body.states), areas: cleanAreas(req.body.areas),
  }
  const problem = !v.name ? ['name', 'Enter your name.']
    : !v.agency ? ['agency', 'Enter your agency.']
      : !v.licence ? ['licence', 'Enter your licence number.']
        : !EMAIL.test(v.email) ? ['email', 'Enter a valid email.']
          : !v.states.length ? ['states', 'Choose at least one state.']
            : !v.areas.length ? ['areas', 'Add at least one suburb or postcode you cover.'] : null
  if (problem) return res.status(400).json({ error: problem[1], field: problem[0] })
  if (req.body.consent !== true) return res.status(400).json({ error: 'Tick the box to agree to receive listing emails.', field: 'consent' })
  try {
    const r = await pool.query(`
      INSERT INTO buyer_agents (name, agency, licence, email, phone, states, areas, unsubscribe_token)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (email) DO NOTHING RETURNING id`,
    [v.name, v.agency, v.licence, v.email, v.phone, v.states, v.areas, crypto.randomBytes(24).toString('hex')])
    // Same reply either way, so the form can't be used to find out who has signed up.
    res.status(201).json({ received: true, new: Boolean(r.rowCount) })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not send your details. Please try again.' })
  }
})

// GET /api/growth/admin/buyer-agents?status=pending
router.get('/admin/buyer-agents', requireAuth, requireAdmin, async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending'
  try {
    const r = await pool.query(`
      SELECT id, name, agency, licence, email, phone, states, areas, status, source, source_note, unsubscribed_at, reviewed_at, created_at
      FROM buyer_agents WHERE status = $1 ORDER BY created_at DESC LIMIT 500`, [status])
    res.json(r.rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: "Could not load buyer's agents." })
  }
})

// POST /api/growth/admin/buyer-agents/import { rows: [{ name, agency, email, phone, licence, states, areas }], source_note, published: true }
// Adds many agents at once, approved, from their own published business details (agency website, directory).
// Spam Act: only addresses the agents publish for their work, and not ones that say "no marketing".
// Existing emails are left alone, so an agent who unsubscribed is never added back.
router.post('/admin/buyer-agents/import', requireAuth, requireAdmin, async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : []
  if (!rows.length) return res.status(400).json({ error: 'There are no agents to add.' })
  if (rows.length > 3000) return res.status(400).json({ error: 'Add at most 3,000 agents at a time.' })
  if (req.body.published !== true) return res.status(400).json({ error: 'Tick the box to confirm these are published business emails.' })
  const note = text(req.body.source_note, 255)
  if (!note) return res.status(400).json({ error: 'Say where the list came from, for example "Agency websites, December 2026".' })
  const problems = []
  const good = []
  const seen = new Set()
  rows.forEach((r, i) => {
    const v = {
      name: text(r?.name, 255), agency: text(r?.agency, 255), licence: text(r?.licence, 100) || null,
      email: cleanEmail(text(r?.email, 255)), phone: text(r?.phone, 50) || null,
      states: cleanStates(r?.states), areas: cleanAreas(r?.areas, 200),
    }
    const why = !v.name ? 'no name' : !v.agency ? 'no agency' : !EMAIL.test(v.email) ? 'email is not valid'
      : !v.states.length ? 'no state' : !v.areas.length ? 'no suburbs or postcodes' : seen.has(v.email) ? 'listed twice' : null
    if (why) problems.push({ row: i + 1, why })
    else { seen.add(v.email); good.push(v) }
  })
  try {
    let added = 0
    for (const v of good) {
      const r = await pool.query(`
        INSERT INTO buyer_agents (name, agency, licence, email, phone, states, areas, unsubscribe_token, status, reviewed_at, source, source_note)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'approved', NOW(), 'admin', $9)
        ON CONFLICT (email) DO NOTHING`,
      [v.name, v.agency, v.licence, v.email, v.phone, v.states, v.areas, crypto.randomBytes(24).toString('hex'), note])
      added += r.rowCount
    }
    res.json({ added, already: good.length - added, problems: problems.slice(0, 200), problem_count: problems.length })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: "Could not add the agents." })
  }
})

// PUT /api/growth/admin/buyer-agents/:id { status }
router.put('/admin/buyer-agents/:id', requireAuth, requireAdmin, async (req, res) => {
  if (!['approved', 'rejected', 'pending'].includes(req.body.status)) return res.status(400).json({ error: 'Choose approve or reject.' })
  try {
    const r = await pool.query(
      'UPDATE buyer_agents SET status = $1, reviewed_at = NOW() WHERE id = $2 RETURNING id, status',
      [req.body.status, req.params.id])
    if (!r.rowCount) return res.status(404).json({ error: 'Not found.' })
    res.json(r.rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not save.' })
  }
})

// ---------- Unsubscribe (buyer's agents and buyers) ----------

// POST /api/growth/unsubscribe { token }
router.post('/unsubscribe', async (req, res) => {
  const token = String(req.body.token || req.query.t || '').trim()
  if (!/^[a-f0-9]{32,64}$/.test(token)) return res.status(400).json({ error: 'This unsubscribe link is not valid.' })
  try {
    const agent = await pool.query('UPDATE buyer_agents SET unsubscribed_at = COALESCE(unsubscribed_at, NOW()) WHERE unsubscribe_token = $1 RETURNING id', [token])
    const user = await pool.query('UPDATE users SET email_matches = FALSE WHERE unsubscribe_token = $1 RETURNING id', [token])
    if (!agent.rowCount && !user.rowCount) return res.status(404).json({ error: 'This unsubscribe link is not valid.' })
    res.json({ unsubscribed: true, kind: agent.rowCount ? 'agent' : 'buyer' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not unsubscribe you. Email hello@houzeey.com and we will do it.' })
  }
})

// ---------- 3e. Smart Match saved searches ----------

function cleanSearch(body) {
  const num = (v, max) => {
    if (v === undefined || v === null || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : NaN
  }
  const s = {
    name: text(body.name, 120) || null,
    state: STATES.includes(String(body.state || '').toUpperCase()) ? String(body.state).toUpperCase() : null,
    areas: cleanAreas(body.areas, 20),
    min_price: num(body.min_price, 1e10), max_price: num(body.max_price, 1e10),
    min_beds: num(body.min_beds, 20), min_baths: num(body.min_baths, 20),
    property_types: [...new Set((Array.isArray(body.property_types) ? body.property_types : []).filter(t => PROPERTY_TYPES.includes(t)))],
  }
  for (const k of ['min_price', 'max_price', 'min_beds', 'min_baths']) {
    if (Number.isNaN(s[k])) return { error: 'Use whole numbers for price, beds and baths.', field: k }
  }
  if (s.min_price != null && s.max_price != null && s.min_price > s.max_price) return { error: 'The lowest price must be below the highest.', field: 'max_price' }
  if (!s.state && !s.areas.length) return { error: 'Choose a state or add a suburb.', field: 'areas' }
  return { value: s }
}

const SEARCH_FIELDS = 'id, name, state, areas, min_price, max_price, min_beds, min_baths, property_types, created_at'

// GET /api/growth/searches
router.get('/searches', requireAuth, async (req, res) => {
  try {
    const [searches, me] = await Promise.all([
      pool.query(`SELECT ${SEARCH_FIELDS} FROM saved_searches WHERE user_id = $1 ORDER BY created_at DESC`, [req.user.id]),
      pool.query('SELECT email_matches FROM users WHERE id = $1', [req.user.id]),
    ])
    res.json({ searches: searches.rows, email_matches: Boolean(me.rows[0]?.email_matches) })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not load your searches.' })
  }
})

// POST /api/growth/searches
router.post('/searches', requireAuth, async (req, res) => {
  const { value: s, error, field } = cleanSearch(req.body)
  if (error) return res.status(400).json({ error, field })
  try {
    const count = Number((await pool.query('SELECT COUNT(*) FROM saved_searches WHERE user_id = $1', [req.user.id])).rows[0].count)
    if (count >= 10) return res.status(409).json({ error: 'You can save up to 10 searches. Delete one first.' })
    const r = await pool.query(`
      INSERT INTO saved_searches (user_id, name, state, areas, min_price, max_price, min_beds, min_baths, property_types)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${SEARCH_FIELDS}`,
    [req.user.id, s.name, s.state, s.areas, s.min_price, s.max_price, s.min_beds, s.min_baths, s.property_types])
    if (req.body.email_matches === true) {
      await pool.query('UPDATE users SET email_matches = TRUE, email_matches_at = NOW() WHERE id = $1', [req.user.id])
    }
    res.status(201).json(r.rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not save your search.' })
  }
})

// DELETE /api/growth/searches/:id
router.delete('/searches/:id', requireAuth, async (req, res) => {
  try {
    const r = await pool.query('DELETE FROM saved_searches WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id])
    if (!r.rowCount) return res.status(404).json({ error: 'Search not found.' })
    res.json({ deleted: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not delete the search.' })
  }
})

// PUT /api/growth/email-matches { email_matches: true|false }
router.put('/email-matches', requireAuth, async (req, res) => {
  const on = req.body.email_matches === true
  try {
    await pool.query('UPDATE users SET email_matches = $1, email_matches_at = CASE WHEN $1 THEN NOW() ELSE email_matches_at END WHERE id = $2', [on, req.user.id])
    res.json({ email_matches: on })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not save that.' })
  }
})

// ---------- 3d. Ad queue (admin launches ads in Meta by hand) ----------

// GET /api/growth/admin/ads — live listings with the ad still to launch at their current area
router.get('/admin/ads', requireAuth, requireAdmin, async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT l.id, l.code, l.title, l.address, l.show_address, l.suburb, l.state, l.postcode, l.property_type,
        l.beds, l.baths, l.price, l.price_max, l.price_display, l.created_at,
        (SELECT url FROM listing_images WHERE listing_id = l.id AND NOT is_private ORDER BY display_order LIMIT 1) AS photo,
        EXISTS (SELECT 1 FROM listing_unlocks x WHERE x.listing_id = l.id AND x.level = 2) AS wider,
        (SELECT json_agg(json_build_object('level', a.level, 'launched_on', a.launched_on) ORDER BY a.level) FROM listing_ads a WHERE a.listing_id = l.id) AS launches
      FROM listings l JOIN users u ON u.id = l.user_id
      WHERE l.type = 'sale' AND l.status = 'active' AND u.role IN ('buyer', 'seller') AND u.verified = TRUE
      ORDER BY l.created_at DESC
      LIMIT 200`)
    const items = r.rows.map(l => {
      const level = l.wider ? 2 : 1
      const launches = l.launches || []
      return {
        listing_id: l.id, code: l.code, photo: l.photo,
        headline: `${homeLine(l)[0].toUpperCase()}${homeLine(l).slice(1)}, sold by the owner`,
        price: priceLine(l), suburb: `${l.suburb} ${l.state} ${l.postcode}`, link: publicUrl(l),
        ad_text: `Private sale, no agent: ${homeLine(l)}. ${priceLine(l)}. Watch the video tour on Houzeey. ${l.code}`,
        level,
        suggested_area: level === 2 ? `${l.suburb} ${l.state} + 40 km (wider area, unlocked by sharing)` : `${l.suburb} ${l.state} + 15 km`,
        launches,
        launched: launches.some(a => a.level === level),
        created_at: l.created_at,
      }
    })
    res.json(items)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not load the ad queue.' })
  }
})

// POST /api/growth/admin/ads/:listingId { level, launched_on: 'YYYY-MM-DD' }
router.post('/admin/ads/:listingId', requireAuth, requireAdmin, async (req, res) => {
  const level = Number(req.body.level)
  const day = String(req.body.launched_on || '')
  if (![1, 2].includes(level)) return res.status(400).json({ error: 'Choose the normal or wider area.' })
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return res.status(400).json({ error: 'Choose the date you launched the ad.' })
  try {
    await pool.query(`
      INSERT INTO listing_ads (listing_id, level, launched_on, launched_by) VALUES ($1, $2, $3, $4)
      ON CONFLICT (listing_id, level) DO UPDATE SET launched_on = EXCLUDED.launched_on, launched_by = EXCLUDED.launched_by`,
    [req.params.listingId, level, day, req.user.id])
    res.json({ launched: true })
  } catch (err) {
    if (err.code === '23503') return res.status(404).json({ error: 'Listing not found.' })
    console.error(err)
    res.status(500).json({ error: 'Could not save.' })
  }
})

export default router
