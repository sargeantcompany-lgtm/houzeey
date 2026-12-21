import { Router } from 'express'
import { body, validationResult } from 'express-validator'
import pool from '../db.js'
import { requireAuth, optionalAuth } from '../middleware/auth.js'
import { checkIds } from '../middleware/ids.js'
import { upload } from '../middleware/upload.js'
import { saveImage } from '../services/imageStorage.js'
import { createPlaybackUrls, isBucketConfigured } from '../services/videoStorage.js'
import { liveOpenHomes } from './social.js'
import { maskAddress, publicUrl } from '../publicListing.js'
import { saveListingSolicitor, solicitorFromChoice } from '../solicitors.js'
import { alertMatchingBuyers, matchingBuyerCount, newListingCode } from '../growth.js'
import { LIVE_STATUSES, parseTick, publishProblem } from '../publishRules.js'

// Form fields arrive as strings; undefined means "not sent".
const parseShowAddress = v => v === undefined ? null : [true, 'true', '1', 'on', 'yes'].includes(v)

const router = Router()
checkIds(router, 'id')

// Features a seller can tick on the listing form (shown as a tick list on the property page).
const LISTING_FEATURES = new Set([
  'Air conditioning', 'Built-in wardrobes', 'Dishwasher', 'Solar panels', 'Swimming pool',
  'Garden', 'Balcony', 'Study', 'Ensuite', 'Waterfront',
])
function parseFeatures(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',')
  return [...new Set(list.map(v => String(v).trim()).filter(v => LISTING_FEATURES.has(v)))]
}

function parseIntegerQuery(value, fallback, max) {
  if (value === undefined || value === '') return { value: fallback, valid: true }
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return { value: fallback, valid: false }
  const parsed = Number(value)
  return { value: parsed, valid: Number.isSafeInteger(parsed) && parsed <= max }
}

function parsePriceQuery(value) {
  if (value === undefined || value === '') return { value: null, valid: true }
  if (typeof value !== 'string' || !/^\d+(\.\d{1,2})?$/.test(value)) return { value: null, valid: false }
  const parsed = Number(value)
  return { value: parsed, valid: Number.isFinite(parsed) && parsed <= 999999999999 }
}

const SORTS = {
  newest: 'l.created_at DESC',
  price_asc: 'l.price ASC',
  price_desc: 'l.price DESC',
}

// GET /api/listings — browse with filters
router.get('/', optionalAuth, async (req, res) => {
  const { type, suburb, state, property_type } = req.query
  const sort = req.query.sort || 'newest'
  const whole = (name, max, fallback = null) => ({ name, max, ...parseIntegerQuery(req.query[name], fallback, max) })
  const bedFilter = whole('beds', 100)
  const bathFilter = whole('baths', 100)
  const carFilter = whole('cars', 100)
  const minLandFilter = whole('min_land_size', 2147483647)
  const maxLandFilter = whole('max_land_size', 2147483647)
  const limitFilter = whole('limit', 60, 20)
  const offsetFilter = whole('offset', 1000000, 0)
  // minPrice / maxPrice are accepted as other spellings of min_price / max_price.
  const minPriceFilter = parsePriceQuery(req.query.min_price ?? req.query.minPrice)
  const maxPriceFilter = parsePriceQuery(req.query.max_price ?? req.query.maxPrice)

  if (typeof sort !== 'string' || !Object.hasOwn(SORTS, sort)) {
    return res.status(400).json({ error: `sort must be one of: ${Object.keys(SORTS).join(', ')}.` })
  }
  if (!limitFilter.valid || limitFilter.value < 1) {
    return res.status(400).json({ error: 'limit must be a whole number from 1 to 60.' })
  }
  if (!minPriceFilter.valid) return res.status(400).json({ error: 'The minimum price must be a number, like 500000.' })
  if (!maxPriceFilter.valid) return res.status(400).json({ error: 'The maximum price must be a number, like 900000.' })
  for (const filter of [bedFilter, bathFilter, carFilter, minLandFilter, maxLandFilter, offsetFilter]) {
    if (!filter.valid) return res.status(400).json({ error: `${filter.name} must be a whole number from 0 to ${filter.max}.` })
  }
  if ([suburb, state, property_type, type].some(value => value !== undefined && typeof value !== 'string')) {
    return res.status(400).json({ error: 'Use each search filter once.' })
  }
  if (minPriceFilter.value != null && maxPriceFilter.value != null && minPriceFilter.value > maxPriceFilter.value) {
    return res.status(400).json({ error: 'Minimum price cannot exceed maximum price.' })
  }
  if (minLandFilter.value != null && maxLandFilter.value != null && minLandFilter.value > maxLandFilter.value) {
    return res.status(400).json({ error: 'Minimum land size cannot exceed maximum land size.' })
  }

  const conditions = ["l.status IN ('active', 'under_offer')", "l.type = 'sale'", "u.role IN ('buyer', 'seller')", "u.verified = TRUE"]
  const params = []
  let p = 1

  if (type && type !== 'sale') conditions.push('1 = 0')
  if (suburb) {
    conditions.push(`(l.suburb ILIKE $${p} OR l.postcode ILIKE $${p})`)
    params.push(`%${suburb}%`)
    p++
  }
  if (state) { conditions.push(`l.state = $${p++}`); params.push(state) }
  if (bedFilter.value != null) { conditions.push(`l.beds >= $${p++}`); params.push(bedFilter.value) }
  if (bathFilter.value != null) { conditions.push(`l.baths >= $${p++}`); params.push(bathFilter.value) }
  if (carFilter.value != null) { conditions.push(`l.cars >= $${p++}`); params.push(carFilter.value) }
  if (minLandFilter.value != null) { conditions.push(`l.land_size >= $${p++}`); params.push(minLandFilter.value) }
  if (maxLandFilter.value != null) { conditions.push(`l.land_size <= $${p++}`); params.push(maxLandFilter.value) }
  if (minPriceFilter.value != null) { conditions.push(`l.price >= $${p++}`); params.push(minPriceFilter.value) }
  if (maxPriceFilter.value != null) { conditions.push(`l.price <= $${p++}`); params.push(maxPriceFilter.value) }
  if (property_type) { conditions.push(`l.property_type = $${p++}`); params.push(property_type) }

  const where = conditions.join(' AND ')

  try {
    const result = await pool.query(`
      SELECT
        l.*,
        u.name AS seller_name,
        u.verified AS seller_verified,
        sr.status AS solicitor_review_status,
        (SELECT url FROM listing_images WHERE listing_id = l.id ORDER BY display_order LIMIT 1) AS primary_image
      FROM listings l
      JOIN users u ON l.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT status FROM solicitor_reviews
        WHERE listing_id = l.id ORDER BY created_at DESC LIMIT 1
      ) sr ON TRUE
      WHERE ${where}
      ORDER BY ${SORTS[sort]}
      LIMIT $${p++} OFFSET $${p++}
    `, [...params, limitFilter.value, offsetFilter.value])

    const countResult = await pool.query(
      `SELECT COUNT(*) FROM listings l
       JOIN users u ON l.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT status FROM solicitor_reviews
         WHERE listing_id = l.id ORDER BY created_at DESC LIMIT 1
       ) sr ON TRUE
       WHERE ${where}`,
      params
    )

    res.json({
      listings: result.rows.map(l => maskAddress(l, req.user?.id)),
      total: parseInt(countResult.rows[0].count),
      limit: limitFilter.value,
      offset: offsetFilter.value,
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch listings' })
  }
})

// GET /api/listings/my — current user's listings
router.get('/my', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        l.*,
        sr.status AS solicitor_review_status,
        ls.name AS solicitor_name, ls.firm AS solicitor_firm, ls.email AS solicitor_email,
        ls.phone AS solicitor_phone, ls.licence AS solicitor_licence, ls.directory_id AS solicitor_directory_id,
        ls.confirmed_at AS solicitor_confirmed_at,
        (SELECT url FROM listing_images WHERE listing_id = l.id ORDER BY display_order LIMIT 1) AS primary_image,
        (SELECT COUNT(*) FROM messages m JOIN conversations c ON m.conversation_id = c.id WHERE c.listing_id = l.id) AS enquiries,
        (SELECT COUNT(*)::int FROM listing_interest WHERE listing_id = l.id AND withdrawn_at IS NULL) AS interested_count,
        (SELECT COUNT(*)::int FROM listing_shares WHERE listing_id = l.id AND status = 'approved') AS approved_shares,
        (SELECT COUNT(*)::int FROM listing_shares WHERE listing_id = l.id AND status = 'pending') AS pending_shares
      FROM listings l
      JOIN users u ON u.id = l.user_id
      LEFT JOIN LATERAL (
        SELECT status FROM solicitor_reviews
        WHERE listing_id = l.id ORDER BY created_at DESC LIMIT 1
      ) sr ON TRUE
      LEFT JOIN listing_solicitors ls ON ls.listing_id = l.id
      WHERE l.user_id = $1 AND l.type = 'sale' AND u.role IN ('buyer', 'seller')
      ORDER BY l.created_at DESC
    `, [req.user.id])
    const matches = await matchingBuyerCount(result.rows.map(l => l.id))
    res.json(result.rows.map(l => ({ ...l, public_url: publicUrl(l), matching_buyers: matches[l.id] || 0 })))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch your listings' })
  }
})

// GET /api/listings/:id
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        l.*,
        u.name AS seller_name,
        u.verified AS seller_verified,
        u.avatar_url AS seller_avatar,
        u.created_at AS seller_since,
        sr.status AS solicitor_review_status
      FROM listings l
      JOIN users u ON l.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT status FROM solicitor_reviews
        WHERE listing_id = l.id ORDER BY created_at DESC LIMIT 1
      ) sr ON TRUE
      WHERE l.id = $1 AND l.type = 'sale' AND u.role IN ('buyer', 'seller') AND u.verified = TRUE
        AND (l.user_id = $2 OR l.status IN ('active', 'under_offer'))
    `, [req.params.id, req.user?.id || null])

    if (result.rows.length === 0) return res.status(404).json({ error: 'Listing not found' })

    const listing = result.rows[0]
    listing.public_url = publicUrl(listing)
    maskAddress(listing, req.user?.id)

    const images = await pool.query(
      'SELECT id, url, display_order FROM listing_images WHERE listing_id = $1 AND NOT is_private ORDER BY display_order',
      [req.params.id]
    )
    listing.images = images.rows

    // Ready video tour (signed playback URL), if the bucket is configured.
    listing.video = null
    const video = await pool.query(
      "SELECT mp4_key, thumb_key FROM videos WHERE listing_id = $1 AND status = 'ready' ORDER BY created_at DESC LIMIT 1",
      [req.params.id]
    )
    if (video.rowCount && isBucketConfigured()) {
      try {
        const urls = await createPlaybackUrls(video.rows[0].mp4_key, video.rows[0].thumb_key)
        listing.video = { url: urls.videoUrl, thumbnailUrl: urls.thumbnailUrl }
      } catch (error) {
        console.error('Could not sign listing video:', error.message)
      }
    }

    listing.live_open_homes = await liveOpenHomes(listing.id, req.user?.id, req.user?.id === listing.user_id)
    listing.video_watched = req.user
      ? (await pool.query('SELECT 1 FROM listing_video_views WHERE listing_id = $1 AND user_id = $2', [listing.id, req.user.id])).rowCount > 0
      : false
    listing.interested = req.user
      ? (await pool.query(
        'SELECT 1 FROM listing_interest WHERE listing_id = $1 AND user_id = $2 AND withdrawn_at IS NULL',
        [listing.id, req.user.id]
      )).rowCount > 0
      : false

    // Increment views
    await pool.query('UPDATE listings SET views = views + 1 WHERE id = $1', [req.params.id])

    res.json(listing)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch listing' })
  }
})

const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']
const requiredText = (field, message, max) => body(field).trim()
  .notEmpty().withMessage(message).bail()
  .isLength({ max }).withMessage(`Keep this under ${max} characters.`)
const optionalCount = (field, max) => body(field).optional({ values: 'falsy' })
  .isInt({ min: 0, max }).withMessage(`Enter a whole number from 0 to ${max.toLocaleString('en-AU')}.`)

// Replies with every problem, so the form can show each one beside its field.
function fieldErrors(res, errors) {
  return res.status(400).json({ error: errors[0].message, errors })
}

// POST /api/listings — create listing with images
router.post('/', requireAuth, upload.array('images', 20), [
  body('type').equals('sale').withMessage('Houzeey only accepts private property sales.'),
  body('property_type').isIn(['house', 'apartment', 'townhouse', 'unit', 'land', 'rural']).withMessage('Choose a property type.'),
  requiredText('title', 'Add a headline.', 255),
  requiredText('address', 'Enter the street address.', 255),
  requiredText('suburb', 'Enter the suburb.', 100),
  body('state').isIn(STATES).withMessage('Choose a state or territory.'),
  body('postcode').trim().matches(/^\d{4}$/).withMessage('Enter a 4-digit postcode.'),
  optionalCount('beds', 100),
  optionalCount('baths', 100),
  optionalCount('cars', 100),
  optionalCount('land_size', 2147483647),
  body('price').isFloat({ min: 0, max: 9999999999 }).withMessage('Enter the asking price as a number, like 850000.'),
  body('price_display').optional().isIn(['exact', 'contact', 'range']).withMessage('Choose how the price is shown.'),
  body('price_max').optional({ values: 'falsy' }).isFloat({ min: 0, max: 9999999999 }).withMessage('Enter the top price as a number, like 900000.'),
], async (req, res) => {
  const errors = validationResult(req)
  if (!errors.isEmpty()) {
    return fieldErrors(res, errors.array({ onlyFirstError: true }).map(e => ({ field: e.path, message: e.msg })))
  }

  const {
    type, property_type, title, address, suburb, state, postcode,
    beds, baths, cars, land_size, description, price, price_display, price_max,
  } = req.body

  if (price_display === 'range' && (!price_max || Number(price_max) <= Number(price))) {
    return fieldErrors(res, [{ field: 'price_max', message: 'The maximum asking price must be greater than the minimum.' }])
  }
  if (price_display !== 'contact' && Number(price) <= 0) {
    return fieldErrors(res, [{ field: 'price', message: 'Enter an asking price or choose Contact for price.' }])
  }

  const seller = await pool.query('SELECT role, verified FROM users WHERE id = $1', [req.user.id])
  if (!seller.rowCount) return res.status(401).json({ error: 'Your account could not be found.' })
  if (!['buyer', 'seller'].includes(seller.rows[0].role)) {
    return res.status(403).json({ error: 'Only private buyer or seller accounts can create listings.' })
  }
  if (!seller.rows[0].verified) {
    return res.status(403).json({ error: 'Verify your identity before creating a private sale listing.' })
  }

  // The solicitor is optional: added now, chosen from Houzeey's list, or added later.
  const chosen = await solicitorFromChoice(req.body)
  if (chosen.errors) return fieldErrors(res, chosen.errors)

  // A home goes live only when it's allowed to (see publishRules.js); otherwise, or when the
  // owner asks, it's saved as a private draft.
  const contractReady = parseTick(req.body.contract_ready) === true
  const blocked = publishProblem({ state, contract_ready: contractReady, review_only: false })
  const status = blocked || parseTick(req.body.save_as_draft) ? 'draft' : 'active'

  let client
  let committed = false
  let listing
  try {
    client = await pool.connect()
    await client.query('BEGIN')

    const result = await client.query(`
      INSERT INTO listings
        (user_id, type, property_type, title, address, suburb, state, postcode,
         beds, baths, cars, land_size, description, price, price_display, price_max, features, show_address, status, code,
         contract_ready, contract_ready_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$20,$19,$21, CASE WHEN $21 THEN NOW() END)
      RETURNING *
    `, [
      req.user.id, type, property_type, title, address, suburb, state, postcode,
      beds || null, baths || null, cars || null, land_size || null,
      description, price, price_display || 'exact', price_max || null, parseFeatures(req.body.features),
      parseShowAddress(req.body.show_address) === true,
      await newListingCode(client),
      status, contractReady,
    ])

    listing = result.rows[0]

    if (chosen.solicitor) await saveListingSolicitor(client, listing.id, chosen.solicitor)

    if (req.files && req.files.length > 0) {
      for (let i = 0; i < req.files.length; i++) {
        const file = req.files[i]
        await saveImage(client, req, {
          listingId: listing.id, buffer: file.buffer, mimetype: file.mimetype, order: i,
        })
      }
    }

    await client.query('COMMIT')
    committed = true
  } catch (err) {
    if (client && !committed) await client.query('ROLLBACK')
    console.error(err)
    return res.status(500).json({ error: 'Failed to create listing' })
  } finally {
    if (client) client.release()
  }

  listing.has_solicitor = Boolean(chosen.solicitor)
  listing.publish_problem = blocked
  res.status(201).json(listing)
  // Smart Match: tell buyers whose saved searches fit this home.
  if (status === 'active') alertMatchingBuyers(listing.id)
})

// The owner's solicitor or conveyancer for a listing. Only the owner can see or change it.
async function ownListing(req, res) {
  const found = await pool.query("SELECT id FROM listings WHERE id = $1 AND user_id = $2 AND type = 'sale'", [req.params.id, req.user.id])
  if (!found.rowCount) { res.status(404).json({ error: 'Listing not found.' }); return false }
  return true
}

// GET /api/listings/:id/solicitor
router.get('/:id/solicitor', requireAuth, async (req, res) => {
  try {
    if (!(await ownListing(req, res))) return
    const s = await pool.query('SELECT directory_id, name, firm, email, phone, licence, updated_at FROM listing_solicitors WHERE listing_id = $1', [req.params.id])
    res.json({ solicitor: s.rows[0] || null })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not load the solicitor.' })
  }
})

// PUT /api/listings/:id/solicitor — body { solicitor_choice: 'now' | 'list', ... }
router.put('/:id/solicitor', requireAuth, async (req, res) => {
  try {
    if (!(await ownListing(req, res))) return
    const body = { ...req.body, solicitor_choice: req.body.solicitor_choice || (req.body.solicitor_directory_id ? 'list' : 'now') }
    if (body.solicitor_choice === 'later') return res.status(400).json({ error: 'Add a solicitor, or choose one from the list.' })
    const chosen = await solicitorFromChoice(body)
    if (chosen.errors) return fieldErrors(res, chosen.errors)
    await saveListingSolicitor(pool, req.params.id, chosen.solicitor)
    const s = await pool.query('SELECT directory_id, name, firm, email, phone, licence, updated_at FROM listing_solicitors WHERE listing_id = $1', [req.params.id])
    res.json({ solicitor: s.rows[0] })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not save the solicitor.' })
  }
})

// DELETE /api/listings/:id/solicitor
router.delete('/:id/solicitor', requireAuth, async (req, res) => {
  try {
    if (!(await ownListing(req, res))) return
    await pool.query('DELETE FROM listing_solicitors WHERE listing_id = $1', [req.params.id])
    res.json({ solicitor: null })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not remove the solicitor.' })
  }
})

// PUT /api/listings/:id
router.put('/:id', requireAuth, upload.array('images', 20), async (req, res) => {
  const requestedStatus = req.body.status
  if (requestedStatus && !['draft', 'active', 'under_offer', 'sold', 'withdrawn'].includes(requestedStatus)) {
    return res.status(400).json({ error: 'Invalid listing status.' })
  }
  if (req.body.type && req.body.type !== 'sale') {
    return res.status(400).json({ error: 'Houzeey only accepts private property sales.' })
  }

  try {
    const existing = await pool.query(
      `SELECT l.user_id, l.type, l.status, l.state, l.contract_ready, l.review_only, u.role, u.verified
       FROM listings l JOIN users u ON u.id = l.user_id WHERE l.id = $1`,
      [req.params.id]
    )
    if (!existing.rowCount) return res.status(404).json({ error: 'Listing not found' })
    const current = existing.rows[0]
    if (current.user_id !== req.user.id) return res.status(403).json({ error: 'Not your listing' })
    if (current.type !== 'sale') return res.status(403).json({ error: 'Only private sale listings are supported.' })
    if (!['buyer', 'seller'].includes(current.role)) {
      return res.status(403).json({ error: 'Only private buyer or seller accounts can manage sale listings.' })
    }
    // Listings go live without a solicitor's approval; the owner's verified ID is what counts.
    if (requestedStatus === 'active' && current.status !== 'active') {
      if (!current.verified) return res.status(403).json({ error: 'Verify your ID before putting your home on the market.' })
      if (current.status === 'sold') return res.status(409).json({ error: 'This home is marked as sold. List it again as a new listing.' })
    }
    if (['under_offer', 'sold'].includes(requestedStatus) && !['active', 'under_offer'].includes(current.status)) {
      return res.status(409).json({ error: 'A listing must be live before it can be marked under offer or sold.' })
    }

    const {
      type, property_type, title, address, suburb, state, postcode,
      beds, baths, cars, land_size, description, price, price_display, price_max,
    } = req.body
    if (state !== undefined && state !== null && !STATES.includes(state)) {
      return res.status(400).json({ error: 'Choose a state or territory.' })
    }

    // The home can only be (or stay) live if the rules allow it after this change.
    const contractReady = parseTick(req.body.contract_ready)
    const nextStatus = requestedStatus || current.status
    if (LIVE_STATUSES.includes(nextStatus)) {
      const blocked = publishProblem({
        state: state || current.state,
        contract_ready: contractReady ?? current.contract_ready,
        review_only: current.review_only,
      })
      if (blocked) {
        const live = LIVE_STATUSES.includes(current.status)
        return res.status(409).json({
          code: blocked.code,
          error: live && !requestedStatus ? `Take your home off the market before making this change. ${blocked.error}` : blocked.error,
        })
      }
    }

    const result = await pool.query(`
      UPDATE listings SET
        type = COALESCE($1, type),
        property_type = COALESCE($2, property_type),
        title = COALESCE($3, title),
        address = COALESCE($4, address),
        suburb = COALESCE($5, suburb),
        state = COALESCE($6, state),
        postcode = COALESCE($7, postcode),
        beds = COALESCE($8, beds),
        baths = COALESCE($9, baths),
        cars = COALESCE($10, cars),
        land_size = COALESCE($11, land_size),
        description = COALESCE($12, description),
        price = COALESCE($13, price),
        price_display = COALESCE($14, price_display),
        price_max = COALESCE($15, price_max),
        status = COALESCE($16, status),
        show_address = COALESCE($18::boolean, show_address),
        contract_ready_at = CASE WHEN $19::boolean IS TRUE AND NOT contract_ready THEN NOW()
                                 WHEN $19::boolean IS FALSE THEN NULL ELSE contract_ready_at END,
        contract_ready = COALESCE($19::boolean, contract_ready),
        updated_at = NOW()
      WHERE id = $17
      RETURNING *
    `, [type, property_type, title, address, suburb, state, postcode,
        beds, baths, cars, land_size, description, price, price_display, price_max, requestedStatus || null,
        req.params.id, parseShowAddress(req.body.show_address), contractReady])

    res.json(result.rows[0])
    if (requestedStatus === 'active' && current.status !== 'active') alertMatchingBuyers(req.params.id)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to update listing' })
  }
})

// DELETE /api/listings/:id
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const existing = await pool.query('SELECT user_id FROM listings WHERE id = $1', [req.params.id])
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Listing not found' })
    if (existing.rows[0].user_id !== req.user.id) return res.status(403).json({ error: 'Not your listing' })

    await pool.query('DELETE FROM listings WHERE id = $1', [req.params.id])
    res.json({ success: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to delete listing' })
  }
})

export default router
