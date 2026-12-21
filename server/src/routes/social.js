import { Router } from 'express'
import pool from '../db.js'
import { requireAuth, optionalAuth } from '../middleware/auth.js'
import { checkIds } from '../middleware/ids.js'
import { createPlaybackUrls, isBucketConfigured } from '../services/videoStorage.js'
import { notifyAndEmail } from '../notify.js'
import { buyerCard, updateProfile } from '../accounts.js'
import { buyerStatus, pairAnswers, BUYER_PROFILE_ERROR, VERIFY_ID_ERROR } from '../buyerChecks.js'
import { maskAddress, publicUrl } from '../publicListing.js'
import { deleteLiveInput, streamConfigured } from '../services/cloudflareStream.js'

// Social layer for the Craft-style feed: posts, likes, comments, interest and live open homes.
const router = Router()
checkIds(router, 'id', 'liveId')

// Same visibility rule as public search: active sale listings from ID-verified
// private sellers (under offer still shows). A solicitor isn't needed to go live.
const PUBLIC_LISTING = `
  l.status IN ('active', 'under_offer') AND l.type = 'sale'
  AND u.role IN ('buyer', 'seller') AND u.verified = TRUE`

const REVIEW_JOIN = `
  LEFT JOIN LATERAL (
    SELECT status FROM solicitor_reviews
    WHERE listing_id = l.id ORDER BY created_at DESC LIMIT 1
  ) sr ON TRUE`

function intParam(value, fallback, max) {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : fallback
}

// GET /api/social/feed?filter=all|video&q=&limit=&offset=
router.get('/feed', optionalAuth, async (req, res) => {
  const filter = req.query.filter === 'video' ? 'video' : 'all'
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : ''
  const limit = intParam(req.query.limit, 12, 30) || 12
  const offset = intParam(req.query.offset, 0, 100000)
  const params = [req.user?.id || null]
  const conditions = [PUBLIC_LISTING]
  if (q) {
    params.push(`%${q}%`)
    conditions.push(`(l.suburb ILIKE $${params.length} OR l.postcode ILIKE $${params.length} OR l.state ILIKE $${params.length})`)
  }
  if (filter === 'video') conditions.push('v.mp4_key IS NOT NULL')
  params.push(limit, offset)

  try {
    const result = await pool.query(`
      SELECT l.id, l.user_id, l.title, l.description, l.address, l.suburb, l.state, l.postcode,
        l.property_type, l.price, l.price_max, l.price_display, l.beds, l.baths, l.cars,
        l.land_size, l.status, l.features, l.created_at, l.show_address, l.code,
        u.name AS seller_name,
        v.mp4_key, v.thumb_key,
        COALESCE((SELECT array_agg(url ORDER BY display_order) FROM listing_images WHERE listing_id = l.id AND NOT is_private), '{}') AS images,
        (SELECT COUNT(*)::int FROM listing_likes WHERE listing_id = l.id) AS like_count,
        EXISTS (SELECT 1 FROM listing_likes WHERE listing_id = l.id AND user_id = $1) AS liked,
        EXISTS (SELECT 1 FROM saved_listings WHERE listing_id = l.id AND user_id = $1) AS saved,
        EXISTS (SELECT 1 FROM listing_interest WHERE listing_id = l.id AND user_id = $1 AND withdrawn_at IS NULL) AS interested,
        (SELECT MIN(starts_at) FROM live_open_homes WHERE listing_id = l.id AND starts_at > NOW() - INTERVAL '2 hours') AS next_live_at,
        (SELECT COUNT(*)::int FROM listing_comments WHERE listing_id = l.id) AS comment_count,
        COALESCE((
          SELECT json_agg(c ORDER BY c.created_at) FROM (
            SELECT lc.id, lc.body, lc.created_at, cu.name, lc.user_id
            FROM listing_comments lc JOIN users cu ON cu.id = lc.user_id
            WHERE lc.listing_id = l.id
              AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = $1 AND b.blocked_id = lc.user_id)
            ORDER BY lc.created_at DESC LIMIT 2
          ) c
        ), '[]') AS recent_comments
      FROM listings l
      JOIN users u ON u.id = l.user_id
      ${REVIEW_JOIN}
      LEFT JOIN LATERAL (
        SELECT mp4_key, thumb_key FROM videos
        WHERE listing_id = l.id AND status = 'ready' ORDER BY created_at DESC LIMIT 1
      ) v ON TRUE
      WHERE ${conditions.join(' AND ')}
      ORDER BY (v.mp4_key IS NOT NULL) DESC, l.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `, params)

    const canSign = isBucketConfigured()
    const posts = await Promise.all(result.rows.map(async row => {
      let video = null
      if (row.mp4_key && canSign) {
        try {
          const urls = await createPlaybackUrls(row.mp4_key, row.thumb_key)
          video = { url: urls.videoUrl, thumbnailUrl: urls.thumbnailUrl }
        } catch (error) {
          console.error('Could not sign feed video:', error.message)
        }
      }
      const { mp4_key: _m, thumb_key: _t, ...listing } = row
      return { ...maskAddress(listing, req.user?.id), public_url: publicUrl(listing), video }
    }))
    res.json({ posts, hasMore: posts.length === limit })
  } catch (error) {
    console.error('Feed failed:', error)
    res.status(500).json({ error: 'Could not load the feed.' })
  }
})

// GET /api/social/states — listing counts per state for "Explore by state"
router.get('/states', async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT l.state, COUNT(*)::int AS count
      FROM listings l JOIN users u ON u.id = l.user_id ${REVIEW_JOIN}
      WHERE ${PUBLIC_LISTING}
      GROUP BY l.state
    `)
    res.json(Object.fromEntries(result.rows.map(r => [r.state, r.count])))
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not load state counts.' })
  }
})

async function assertVisible(listingId, userId) {
  const result = await pool.query(`
    SELECT l.id FROM listings l JOIN users u ON u.id = l.user_id ${REVIEW_JOIN}
    WHERE l.id = $1 AND ((${PUBLIC_LISTING}) OR l.user_id = $2)
  `, [listingId, userId || null])
  return result.rowCount > 0
}

async function likeSummary(listingId, userId) {
  const result = await pool.query(`
    SELECT (SELECT COUNT(*)::int FROM listing_likes WHERE listing_id = $1) AS like_count,
      EXISTS (SELECT 1 FROM listing_likes WHERE listing_id = $1 AND user_id = $2) AS liked
  `, [listingId, userId])
  return result.rows[0]
}

// POST /api/social/listings/:id/like
router.post('/listings/:id/like', requireAuth, async (req, res) => {
  try {
    if (!(await assertVisible(req.params.id, req.user.id))) return res.status(404).json({ error: 'Listing not found' })
    await pool.query('INSERT INTO listing_likes (listing_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.params.id, req.user.id])
    res.json(await likeSummary(req.params.id, req.user.id))
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not like this home.' })
  }
})

// DELETE /api/social/listings/:id/like
router.delete('/listings/:id/like', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM listing_likes WHERE listing_id = $1 AND user_id = $2', [req.params.id, req.user.id])
    res.json(await likeSummary(req.params.id, req.user.id))
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not update your like.' })
  }
})

// GET /api/social/listings/:id/comments
router.get('/listings/:id/comments', optionalAuth, async (req, res) => {
  try {
    if (!(await assertVisible(req.params.id, req.user?.id))) return res.status(404).json({ error: 'Listing not found' })
    const result = await pool.query(`
      SELECT lc.id, lc.body, lc.created_at, u.name, lc.user_id
      FROM listing_comments lc JOIN users u ON u.id = lc.user_id
      WHERE lc.listing_id = $1
        AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = $2 AND b.blocked_id = lc.user_id)
      ORDER BY lc.created_at ASC LIMIT 200
    `, [req.params.id, req.user?.id || null])
    res.json(result.rows)
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not load comments.' })
  }
})

// POST /api/social/listings/:id/comments { body }
router.post('/listings/:id/comments', requireAuth, async (req, res) => {
  const body = String(req.body?.body || '').trim()
  if (!body || body.length > 300) return res.status(400).json({ error: 'Comments must be 1 to 300 characters.' })
  try {
    if (!(await assertVisible(req.params.id, req.user.id))) return res.status(404).json({ error: 'Listing not found' })
    const result = await pool.query(`
      INSERT INTO listing_comments (listing_id, user_id, body) VALUES ($1, $2, $3)
      RETURNING id, body, created_at
    `, [req.params.id, req.user.id, body])
    const user = await pool.query('SELECT name FROM users WHERE id = $1', [req.user.id])
    res.status(201).json({ ...result.rows[0], name: user.rows[0]?.name })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not post your comment.' })
  }
})

// ---------- "I'm interested" ----------

// Active (not under offer) public listing, with what the alerts need.
async function openListing(listingId) {
  const result = await pool.query(`
    SELECT l.id, l.user_id, l.title, l.address, l.suburb, l.state, l.inspection_questions FROM listings l
    JOIN users u ON u.id = l.user_id ${REVIEW_JOIN}
    WHERE l.id = $1 AND ${PUBLIC_LISTING} AND l.status = 'active'
  `, [listingId])
  return result.rows[0] || null
}

// POST /api/social/listings/:id/interest { buyer_finance, buyer_settle, buyer_sell_first, answers }
// Register your interest: needs a verified ID, the 3 standard buyer questions and an answer to
// each of the owner's own questions. It is not an offer.
router.post('/listings/:id/interest', requireAuth, async (req, res) => {
  try {
    const listing = await openListing(req.params.id)
    if (!listing) return res.status(404).json({ error: 'This home is no longer taking interest.' })
    if (listing.user_id === req.user.id) return res.status(400).json({ error: 'This is your own listing.' })

    let buyer = await buyerStatus(req.user.id)
    if (!buyer.verified) return res.status(403).json(VERIFY_ID_ERROR)

    // The 3 standard answers live on the buyer's profile, so they're filled in next time.
    const body = req.body || {}
    if (['buyer_finance', 'buyer_settle', 'buyer_sell_first'].some(k => body[k] !== undefined)) {
      const saved = await updateProfile(req.user.id, {
        buyer_finance: body.buyer_finance, buyer_settle: body.buyer_settle, buyer_sell_first: body.buyer_sell_first,
      })
      if (saved.error) return res.status(400).json({ error: saved.error, field: saved.field, code: 'buyer_profile' })
      buyer = await buyerStatus(req.user.id)
    }
    if (!buyer.profileDone) return res.status(400).json(BUYER_PROFILE_ERROR)

    const paired = pairAnswers(listing.inspection_questions, body.answers)
    if (paired.error) return res.status(400).json({ error: paired.error, code: paired.code })

    const result = await pool.query(`
      INSERT INTO listing_interest (listing_id, user_id, answers) VALUES ($1, $2, $3)
      ON CONFLICT (listing_id, user_id) DO UPDATE SET withdrawn_at = NULL, answers = EXCLUDED.answers
      RETURNING (xmax = 0) AS is_new
    `, [listing.id, req.user.id, JSON.stringify(paired.answers)])
    res.json({ interested: true })
    // Only the first time, so switching it off and on again doesn't email the owner twice.
    if (result.rows[0].is_new) {
      await notifyAndEmail(listing.user_id, {
        type: 'interest',
        title: 'A buyer registered interest in your home',
        body: `${buyer.name || 'A buyer'} registered interest in ${listing.address}, ${listing.suburb}. Their ID is verified. Read their answers, then send them a message or invite them to an open home.`,
        link: `/my-listings?interest=${listing.id}`,
        buttonText: 'See interested buyers',
      })
    }
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(500).json({ error: 'Could not save your interest.' })
  }
})

// DELETE /api/social/listings/:id/interest
router.delete('/listings/:id/interest', requireAuth, async (req, res) => {
  try {
    await pool.query(
      'UPDATE listing_interest SET withdrawn_at = NOW() WHERE listing_id = $1 AND user_id = $2 AND withdrawn_at IS NULL',
      [req.params.id, req.user.id]
    )
    res.json({ interested: false })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not update your interest.' })
  }
})

// GET /api/social/listings/:id/interested — the owner's list of interested buyers
router.get('/listings/:id/interested', requireAuth, async (req, res) => {
  try {
    const owner = await pool.query('SELECT 1 FROM listings WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id])
    if (!owner.rowCount) return res.status(404).json({ error: 'Listing not found' })
    // Name only: buyers' email and phone stay private, the owner replies through Messages.
    const result = await pool.query(`
      SELECT li.user_id, u.name, li.created_at, li.answers, ${buyerCard('u')}
      FROM listing_interest li JOIN users u ON u.id = li.user_id
      WHERE li.listing_id = $1 AND li.withdrawn_at IS NULL
      ORDER BY li.created_at DESC
    `, [req.params.id])
    res.json(result.rows)
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not load interested buyers.' })
  }
})

// ---------- Video tour watched ----------

// True when the listing has a playable video tour this buyer hasn't watched yet.
export async function mustWatchVideo(listingId, userId) {
  if (!isBucketConfigured()) return false
  const result = await pool.query(`
    SELECT EXISTS (SELECT 1 FROM videos WHERE listing_id = $1 AND status = 'ready') AS has_video,
           EXISTS (SELECT 1 FROM listing_video_views WHERE listing_id = $1 AND user_id = $2) AS watched
  `, [listingId, userId])
  const { has_video: hasVideo, watched } = result.rows[0]
  return hasVideo && !watched
}

// POST /api/social/listings/:id/watched — the buyer watched (most of) the video tour
router.post('/listings/:id/watched', requireAuth, async (req, res) => {
  try {
    if (!(await assertVisible(req.params.id, req.user.id))) return res.status(404).json({ error: 'Listing not found' })
    await pool.query(
      'INSERT INTO listing_video_views (listing_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.params.id, req.user.id]
    )
    res.json({ watched: true })
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not save that you watched the video.' })
  }
})

// ---------- Live open homes ----------

// Only well-known video-call and live-stream sites, so a listing can't send buyers to a lookalike page.
const LIVE_HOSTS = ['zoom.us', 'meet.google.com', 'teams.microsoft.com', 'teams.live.com', 'youtube.com', 'youtu.be', 'facebook.com', 'fb.watch', 'instagram.com', 'tiktok.com']
// Replays can also be shared from Google Drive (where Meet saves recordings) or Vimeo.
const REPLAY_HOSTS = [...LIVE_HOSTS, 'drive.google.com', 'vimeo.com']
export function cleanLiveUrl(value, hosts = LIVE_HOSTS) {
  let url
  try { url = new URL(String(value || '').trim()) } catch { return null }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const host = url.hostname.toLowerCase()
  if (!hosts.some(h => host === h || host.endsWith(`.${h}`))) return null
  return url.toString().slice(0, 1000)
}

// Shows the time where the home is, not where the server is.
const STATE_ZONES = { NSW: 'Australia/Sydney', ACT: 'Australia/Sydney', VIC: 'Australia/Melbourne', TAS: 'Australia/Hobart', QLD: 'Australia/Brisbane', SA: 'Australia/Adelaide', NT: 'Australia/Darwin', WA: 'Australia/Perth' }
export function localTime(date, state) {
  return new Date(date).toLocaleString('en-AU', {
    timeZone: STATE_ZONES[state] || 'Australia/Sydney',
    weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
  })
}

// Upcoming live open homes for a listing. Live open homes are by invitation: the join link
// only goes to the owner and the buyers they invited. The owner also gets the invite list.
export async function liveOpenHomes(listingId, userId, isOwner) {
  // Joining needs a verified ID, so an old invitation alone doesn't show the link.
  const verified = !!userId && (await buyerStatus(userId)).verified
  const result = await pool.query(`
    SELECT lo.id, lo.starts_at, lo.url, lo.replay_url, lo.kind, lo.live_status,
      (lo.starts_at <= NOW() - INTERVAL '2 hours' AND lo.live_status <> 'live') OR lo.live_status = 'ended' AS past,
      EXISTS (SELECT 1 FROM live_open_home_invites WHERE live_id = lo.id AND user_id = $2) AS invited,
      COALESCE((SELECT array_agg(user_id) FROM live_open_home_invites WHERE live_id = lo.id), '{}') AS invited_ids
    FROM live_open_homes lo
    WHERE lo.listing_id = $1 AND (
      (lo.starts_at > NOW() - INTERVAL '2 hours' AND lo.live_status <> 'ended') OR lo.live_status = 'live'
      OR (lo.starts_at > NOW() - INTERVAL '90 days' AND (lo.replay_url IS NOT NULL OR $3::boolean))
    )
    ORDER BY lo.starts_at ASC
  `, [listingId, userId || null, Boolean(isOwner)])
  // A replay goes to verified buyers who were invited or registered interest, so buyers who missed it can catch up.
  const interested = !!userId && !isOwner && verified && (await pool.query(
    'SELECT 1 FROM listing_interest WHERE listing_id = $1 AND user_id = $2 AND withdrawn_at IS NULL', [listingId, userId])).rowCount > 0
  return result.rows.map(({ invited_ids: ids, ...r }) => ({
    ...r,
    url: r.past || r.kind === 'houzeey' ? null : isOwner || (r.invited && verified) ? r.url : null,
    // Houzeey Live opens a room inside Houzeey (/live/:id) for the owner and verified invitees.
    room: r.kind === 'houzeey' && !r.past && (isOwner || (r.invited && verified)),
    replay_url: isOwner || (verified && (r.invited || interested)) ? r.replay_url : null,
    has_replay: Boolean(r.replay_url),
    ...(isOwner ? { invited_ids: ids } : {}),
  }))
}

// Records invitations for buyers who registered interest in the listing and whose ID is
// verified. Returns the newly invited user ids.
async function recordInvites(liveId, listingId, userIds) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map(String))]
  if (!ids.length) return []
  const { rows } = await pool.query(`
    INSERT INTO live_open_home_invites (live_id, user_id)
    SELECT $1, li.user_id FROM listing_interest li JOIN users u ON u.id = li.user_id
    WHERE li.listing_id = $2 AND li.withdrawn_at IS NULL AND u.verified = TRUE AND li.user_id::text = ANY($3::text[])
    ON CONFLICT DO NOTHING RETURNING user_id
  `, [liveId, listingId, ids])
  return rows.map(r => r.user_id)
}

async function emailInvites(userIds, live, listing) {
  for (const userId of userIds) {
    await notifyAndEmail(userId, {
      type: 'inspection',
      title: "You're invited to a live open home",
      body: `The owner of ${listing.address}, ${listing.suburb} invited you to a live open home on ${localTime(live.starts_at, listing.state)} (${listing.state} time). They'll walk through the home on video and you can ask questions as they go. ${live.kind === 'houzeey' ? 'You watch inside Houzeey: open the listing page when it starts.' : 'The join link is on the listing page.'}`,
      link: `/listing/${listing.id}#live`,
      buttonText: 'See the invitation',
    })
  }
}

// POST /api/social/listings/:id/live { starts_at, url, invite } — owner adds a live open home and invites buyers
router.post('/listings/:id/live', requireAuth, async (req, res) => {
  const kind = req.body?.kind === 'houzeey' ? 'houzeey' : 'link'
  if (kind === 'houzeey' && !streamConfigured()) {
    return res.status(400).json({ error: 'Houzeey Live isn’t switched on yet. Paste a Zoom or Google Meet link instead.' })
  }
  const url = kind === 'houzeey' ? null : cleanLiveUrl(req.body?.url)
  const startsAt = new Date(req.body?.starts_at)
  if (kind === 'link' && !url) {
    return res.status(400).json({ error: 'Paste the full https link from Zoom, Google Meet, Teams, YouTube, Facebook, Instagram or TikTok.' })
  }
  if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() < Date.now() - 5 * 60 * 1000 || startsAt.getTime() > Date.now() + 365 * 24 * 3600 * 1000) {
    return res.status(400).json({ error: 'Choose a date and time in the next 12 months.' })
  }
  try {
    const listing = (await pool.query(
      "SELECT id, user_id, address, suburb, state, status FROM listings WHERE id = $1 AND user_id = $2 AND status NOT IN ('sold', 'withdrawn')",
      [req.params.id, req.user.id]
    )).rows[0]
    if (!listing) return res.status(404).json({ error: 'Listing not found' })
    const upcoming = await pool.query('SELECT COUNT(*)::int AS n FROM live_open_homes WHERE listing_id = $1 AND starts_at > NOW()', [listing.id])
    if (upcoming.rows[0].n >= 10) return res.status(400).json({ error: 'You can have up to 10 upcoming live open homes. Remove one first.' })

    const created = (await pool.query(
      'INSERT INTO live_open_homes (listing_id, starts_at, url, kind) VALUES ($1, $2, $3, $4) RETURNING id, starts_at, url, kind',
      [listing.id, startsAt.toISOString(), url, kind]
    )).rows[0]
    const invited = await recordInvites(created.id, listing.id, req.body?.invite)
    res.status(201).json({ ...created, invited_ids: invited })
    await emailInvites(invited, created, listing)
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(500).json({ error: 'Could not add the live open home.' })
  }
})

// POST /api/social/listings/:id/live/:liveId/invite { user_ids } — invite more buyers
router.post('/listings/:id/live/:liveId/invite', requireAuth, async (req, res) => {
  try {
    const listing = (await pool.query('SELECT id, address, suburb, state FROM listings WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id])).rows[0]
    if (!listing) return res.status(404).json({ error: 'Listing not found' })
    const live = (await pool.query('SELECT id, starts_at, kind FROM live_open_homes WHERE id = $1 AND listing_id = $2 AND starts_at > NOW() - INTERVAL \'2 hours\'', [req.params.liveId, listing.id])).rows[0]
    if (!live) return res.status(404).json({ error: 'Live open home not found' })
    const added = await recordInvites(live.id, listing.id, req.body?.user_ids)
    const ids = (await pool.query('SELECT user_id FROM live_open_home_invites WHERE live_id = $1', [live.id])).rows.map(r => r.user_id)
    res.json({ invited: added.length, invited_ids: ids })
    await emailInvites(added, live, listing)
  } catch (error) {
    console.error(error)
    if (!res.headersSent) res.status(500).json({ error: 'Could not send the invitations.' })
  }
})

// PUT /api/social/listings/:id/live/:liveId/replay { replay_url } — owner adds (or clears, with '') the replay link
router.put('/listings/:id/live/:liveId/replay', requireAuth, async (req, res) => {
  const raw = String(req.body?.replay_url ?? '').trim()
  const replay = raw ? cleanLiveUrl(raw, REPLAY_HOSTS) : null
  if (raw && !replay) {
    return res.status(400).json({ error: 'Paste the full https link to the recording from Zoom, YouTube, Google Drive, Vimeo, Facebook, Instagram or TikTok.' })
  }
  try {
    const result = await pool.query(`
      UPDATE live_open_homes lo SET replay_url = $1
      FROM listings l
      WHERE lo.id = $2 AND lo.listing_id = $3 AND l.id = lo.listing_id AND l.user_id = $4
      RETURNING lo.id, lo.replay_url
    `, [replay, req.params.liveId, req.params.id, req.user.id])
    if (!result.rowCount) return res.status(404).json({ error: 'Live open home not found' })
    res.json(result.rows[0])
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not save the replay link.' })
  }
})

// DELETE /api/social/listings/:id/live/:liveId
router.delete('/listings/:id/live/:liveId', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      DELETE FROM live_open_homes lo USING listings l
      WHERE lo.id = $1 AND lo.listing_id = $2 AND l.id = lo.listing_id AND l.user_id = $3
      RETURNING lo.cf_input_uid
    `, [req.params.liveId, req.params.id, req.user.id])
    if (!result.rowCount) return res.status(404).json({ error: 'Live open home not found' })
    res.json({ success: true })
    await deleteLiveInput(result.rows[0].cf_input_uid)
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Could not remove the live open home.' })
  }
})

export default router
