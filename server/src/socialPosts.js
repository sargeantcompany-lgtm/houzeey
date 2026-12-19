// Posts for Houzeey's own Facebook and Instagram pages (no paid ads).
//  - Every listing that goes live gets one post.
//  - Listings unlocked by a second confirmed share are featured in a weekly
//    "new in nearby suburbs" post, one per state, built on Monday morning (Brisbane time).
// Posts go to Buffer as drafts for an admin to approve when Buffer is set up
// (services/buffer.js); otherwise they wait on the admin page to be posted by hand.
// Never the owner's name or contact details, and never the street address.
import pool from './db.js'
import { publicUrl } from './publicListing.js'
import { homeLine, priceLine } from './growth.js'
import { bufferConfigured, saveDrafts } from './services/buffer.js'

const LIVE_SQL = `l.type = 'sale' AND l.status IN ('active', 'under_offer')
  AND u.role IN ('buyer', 'seller') AND u.verified = TRUE`
const LISTING_COLS = `l.id, l.code, l.address, l.suburb, l.state, l.postcode, l.property_type, l.beds, l.baths,
  l.price, l.price_max, l.price_display,
  (SELECT url FROM listing_images WHERE listing_id = l.id AND NOT is_private ORDER BY display_order LIMIT 1) AS image_url`
const MAX_ATTEMPTS = 3

const cap = s => s.charAt(0).toUpperCase() + s.slice(1)
// Buffer has to fetch the photo, so use https outside local testing.
const publicImage = url => (url && /^http:\/\/(?!localhost|127\.)/.test(url) ? url.replace(/^http:/, 'https:') : url || null)

export function listingPostText(l) {
  return [
    `New private sale: ${cap(homeLine(l))}. ${priceLine(l)}.`,
    'No agent. Deal directly with the owner, watch the video tour and register your interest on Houzeey.',
    `See it: ${publicUrl(l)}`,
    `Or search listing code ${l.code} on houzeey.com`,
    '#privatesale #forsalebyowner',
  ].join('\n\n')
}

export function weeklyPostText(state, listings) {
  return [
    `New in nearby suburbs this week (${state}):`,
    listings.map(l => `• ${cap(homeLine(l))}. ${priceLine(l)}. Code ${l.code}`).join('\n'),
    'Private sales with no agent. Search the listing code on houzeey.com to watch the video tour.',
    '#privatesale #forsalebyowner',
  ].join('\n\n')
}

// Monday of this week in Brisbane (UTC+10, no daylight saving), and whether it's past 9am Monday.
export function brisbaneWeek(now = new Date()) {
  const b = new Date(now.getTime() + 10 * 3600000)
  const daysSinceMonday = (b.getUTCDay() + 6) % 7
  const monday = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() - daysSinceMonday))
  return { weekOf: monday.toISOString().slice(0, 10), ready: daysSinceMonday > 0 || b.getUTCHours() >= 9 }
}

// One post for each live listing that doesn't have one yet.
async function queueListingPosts() {
  const r = await pool.query(`
    SELECT ${LISTING_COLS} FROM listings l JOIN users u ON u.id = l.user_id
    WHERE ${LIVE_SQL} AND NOT EXISTS (SELECT 1 FROM social_posts p WHERE p.kind = 'listing' AND p.listing_id = l.id)
    ORDER BY l.created_at LIMIT 50`)
  for (const l of r.rows) {
    await pool.query(`INSERT INTO social_posts (kind, listing_id, text, image_url, link) VALUES ('listing', $1, $2, $3, $4)
      ON CONFLICT DO NOTHING`, [l.id, listingPostText(l), publicImage(l.image_url), publicUrl(l)])
  }
  return r.rowCount
}

// Weekly: live listings with share 2 unlocked that haven't been featured yet, one post per state.
async function queueWeeklyPosts(now) {
  const { weekOf, ready } = brisbaneWeek(now)
  if (!ready) return 0
  const r = await pool.query(`
    SELECT ${LISTING_COLS} FROM listings l JOIN users u ON u.id = l.user_id
    JOIN listing_unlocks x ON x.listing_id = l.id AND x.level = 2
    WHERE ${LIVE_SQL} AND NOT EXISTS (SELECT 1 FROM social_post_listings s WHERE s.listing_id = l.id)
    ORDER BY l.state, x.unlocked_at`)
  const byState = {}
  for (const l of r.rows) (byState[l.state] ||= []).push(l)
  let made = 0
  for (const [state, all] of Object.entries(byState)) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const exists = await client.query("SELECT 1 FROM social_posts WHERE kind = 'weekly' AND week_of = $1 AND state = $2", [weekOf, state])
      if (exists.rowCount) { await client.query('ROLLBACK'); continue } // this week's post is made; the rest wait for next week
      const homes = all.slice(0, 10)
      const post = await client.query(`INSERT INTO social_posts (kind, week_of, state, text, image_url, link)
        VALUES ('weekly', $1, $2, $3, $4, 'https://houzeey.com') RETURNING id`,
      [weekOf, state, weeklyPostText(state, homes), publicImage(homes.find(h => h.image_url)?.image_url)])
      for (const h of homes) await client.query('INSERT INTO social_post_listings (post_id, listing_id) VALUES ($1, $2)', [post.rows[0].id, h.id])
      await client.query('COMMIT')
      made++
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      if (err.code !== '23505') throw err // someone else made it first
    } finally {
      client.release()
    }
  }
  return made
}

// Saves one post to Buffer as drafts. A listing that is no longer live is skipped.
export async function sendPost(id) {
  const claimed = await pool.query(`UPDATE social_posts SET attempts = attempts + 1, error = NULL
    WHERE id = $1 AND status IN ('queued', 'failed') RETURNING *`, [id])
  const post = claimed.rows[0]
  if (!post) return null
  if (post.kind === 'listing') {
    const live = await pool.query(`SELECT 1 FROM listings l JOIN users u ON u.id = l.user_id WHERE l.id = $1 AND ${LIVE_SQL}`, [post.listing_id])
    if (!live.rowCount) {
      return (await pool.query("UPDATE social_posts SET status = 'skipped', error = 'The listing is no longer live.' WHERE id = $1 RETURNING *", [id])).rows[0]
    }
  }
  try {
    const ids = await saveDrafts({ text: post.text, imageUrl: post.image_url })
    return (await pool.query("UPDATE social_posts SET status = 'drafted', buffer_post_ids = $2, sent_at = NOW() WHERE id = $1 RETURNING *", [id, ids])).rows[0]
  } catch (err) {
    return (await pool.query("UPDATE social_posts SET status = 'failed', error = $2 WHERE id = $1 RETURNING *", [id, String(err.message).slice(0, 500)])).rows[0]
  }
}

let running = false
export async function socialSweep(now = new Date()) {
  if (running) return
  running = true
  try {
    await queueListingPosts()
    await queueWeeklyPosts(now)
    if (bufferConfigured()) {
      const due = await pool.query(`SELECT id FROM social_posts WHERE (status = 'queued' OR (status = 'failed' AND attempts < $1))
        ORDER BY created_at LIMIT 10`, [MAX_ATTEMPTS])
      for (const p of due.rows) await sendPost(p.id)
    }
  } catch (err) {
    console.error('Social posts:', err.message)
  } finally {
    running = false
  }
}

export function startSocialPosts() {
  const minutes = Number(process.env.SOCIAL_SWEEP_MINUTES) || 10
  setTimeout(() => socialSweep(), 20000).unref()
  setInterval(() => socialSweep(), minutes * 60000).unref()
}
