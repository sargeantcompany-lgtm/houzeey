// Phase 3, getting buyers: listing codes, share-to-unlock, buyer's agent and buyer emails, Smart Match.
import crypto from 'crypto'
import pool from './db.js'
import { escapeHtml, sendEmail, siteUrl } from './email.js'
import { notify } from './notify.js'
import { publicUrl } from './publicListing.js'

export const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']
export const PROPERTY_TYPES = ['house', 'apartment', 'townhouse', 'unit', 'land', 'rural']

// What each confirmed share unlocks.
export const UNLOCKS = {
  1: "Emailed to buyer's agents who cover your suburb",
  2: 'Featured in our weekly new-in-nearby-suburbs post',
  3: 'Emailed to buyers on Houzeey who want homes like yours',
}

// Who sends these emails (Spam Act: say who it's from and how to reach us).
export const SENDER_LINE = 'Sent by Houzeey (houzeey.com). Questions? Email hello@houzeey.com.'

// A new short code like HZ-4821. Grows to more digits if the 4-digit codes are running out.
export async function newListingCode(db = pool) {
  for (let digits = 4; digits <= 8; digits++) {
    for (let tries = 0; tries < 20; tries++) {
      const n = crypto.randomInt(10 ** (digits - 1), 10 ** digits)
      const code = `HZ-${n}`
      const taken = await db.query('SELECT 1 FROM listings WHERE code = $1', [code])
      if (!taken.rowCount) return code
    }
  }
  throw new Error('Could not make a listing code')
}

// "Paddington, 4064" -> ['paddington', '4064']. Suburbs are matched without caring about capitals.
export function cleanAreas(value, max = 40) {
  const list = Array.isArray(value) ? value : String(value || '').split(/[,;\n]/)
  return [...new Set(list.map(v => String(v).trim().toLowerCase().replace(/\s+/g, ' ')).filter(v => v && v.length <= 60))].slice(0, max)
}

export function cleanStates(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',')
  return [...new Set(list.map(s => String(s).trim().toUpperCase()).filter(s => STATES.includes(s)))]
}

// SQL: does listing l fit saved search s? A hidden ("contact owner") price of 0 fits any price range.
export const SEARCH_MATCH_SQL = `
  (s.state IS NULL OR s.state = l.state)
  AND (cardinality(s.areas) = 0 OR lower(l.suburb) = ANY(s.areas) OR l.postcode = ANY(s.areas))
  AND (s.min_price IS NULL OR l.price = 0 OR COALESCE(l.price_max, l.price) >= s.min_price)
  AND (s.max_price IS NULL OR l.price = 0 OR l.price <= s.max_price)
  AND (s.min_beds IS NULL OR COALESCE(l.beds, 0) >= s.min_beds)
  AND (s.min_baths IS NULL OR COALESCE(l.baths, 0) >= s.min_baths)
  AND (cardinality(s.property_types) = 0 OR l.property_type = ANY(s.property_types))`

// Location only, for the wider buyer email at share 3.
const SEARCH_AREA_SQL = `
  (s.state IS NULL OR s.state = l.state)
  AND (cardinality(s.areas) = 0 OR lower(l.suburb) = ANY(s.areas) OR l.postcode = ANY(s.areas))`

const LIVE_LISTING_SQL = `l.type = 'sale' AND l.status IN ('active', 'under_offer')
  AND u.role IN ('buyer', 'seller') AND u.verified = TRUE`

async function liveListing(listingId) {
  const r = await pool.query(`
    SELECT l.id, l.user_id, l.code, l.title, l.address, l.suburb, l.state, l.postcode, l.property_type,
      l.beds, l.baths, l.price, l.price_max, l.price_display
    FROM listings l JOIN users u ON u.id = l.user_id
    WHERE l.id = $1 AND ${LIVE_LISTING_SQL}`, [listingId])
  return r.rows[0] || null
}

const money = n => `$${Math.round(Number(n) || 0).toLocaleString('en-AU')}`
export function priceLine(l) {
  if (l.price_display === 'contact' || !Number(l.price)) return 'Contact the owner for the price'
  if (l.price_display === 'range' && l.price_max) return `${money(l.price)} – ${money(l.price_max)}`
  return money(l.price)
}
const typeWord = t => ({ house: 'house', apartment: 'apartment', townhouse: 'townhouse', unit: 'unit', land: 'land', rural: 'rural property' })[t] || 'home'
// "3 bed house in Paddington QLD". Never the street, the owner's name or contact details.
export function homeLine(l) {
  const beds = l.beds && !['land', 'rural'].includes(l.property_type) ? `${l.beds} bed ` : ''
  return `${beds}${typeWord(l.property_type)} in ${l.suburb} ${l.state}`
}

// Marketing email with sender details and a one-click unsubscribe link.
export async function sendMarketingEmail({ to, subject, heading, lines, url, buttonText, unsubscribeToken, why }) {
  const unsubscribeUrl = `${siteUrl()}/unsubscribe?t=${encodeURIComponent(unsubscribeToken)}`
  await sendEmail({
    to,
    subject: subject.replace(/[\r\n]+/g, ' '),
    headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>, <mailto:hello@houzeey.com?subject=Unsubscribe>` },
    text: `${heading}\n\n${lines.join('\n\n')}\n\n${buttonText}: ${url}\n\n${why}\n${SENDER_LINE}\nUnsubscribe: ${unsubscribeUrl}\n`,
    html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#173b49">
      <h2 style="color:#1b6570;margin:0 0 12px">${escapeHtml(heading)}</h2>
      ${lines.map(line => `<p style="margin:0 0 12px;white-space:pre-wrap">${escapeHtml(line)}</p>`).join('')}
      <p style="margin:20px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#1b6570;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:700">${escapeHtml(buttonText)}</a></p>
      <p style="color:#6b7b82;font-size:13px">${escapeHtml(why)}<br>${escapeHtml(SENDER_LINE)}<br><a href="${escapeHtml(unsubscribeUrl)}" style="color:#6b7b82">Unsubscribe</a></p>
    </div>`,
  })
}

// Sends one at a time and keeps going if one address fails. Returns how many went.
async function sendEach(rows, build) {
  let sent = 0
  for (const row of rows) {
    try {
      await sendMarketingEmail(build(row))
      sent++
    } catch (err) {
      console.error('Marketing email failed:', err.message)
    }
  }
  return sent
}

// Share 1: email approved buyer's agents who cover the suburb (or postcode) and haven't unsubscribed.
async function emailBuyerAgents(l) {
  const agents = await pool.query(`
    SELECT id, name, email, unsubscribe_token, source FROM buyer_agents
    WHERE status = 'approved' AND unsubscribed_at IS NULL
      AND (cardinality(states) = 0 OR $1 = ANY(states))
      AND (lower($2) = ANY(areas) OR $3 = ANY(areas))
  `, [l.state, l.suburb, l.postcode])
  const url = publicUrl(l)
  return sendEach(agents.rows, a => ({
    to: a.email,
    subject: `New private sale in ${l.suburb}: ${homeLine(l)}`,
    heading: `A new private sale in ${l.suburb}`,
    lines: [`Hi ${a.name.split(' ')[0]},`, `${homeLine(l)[0].toUpperCase()}${homeLine(l).slice(1)}. ${priceLine(l)}. Listing ${l.code}.`,
      'The owner is selling privately on Houzeey. Your buyers can watch the video tour and register interest on the listing.'],
    url, buttonText: 'See the listing',
    unsubscribeToken: a.unsubscribe_token,
    why: a.source === 'admin'
      ? "You're getting this because your email is published as a buyer's agent covering this area. Unsubscribe and we won't email you again."
      : "You're getting this because you signed up to Houzeey's buyer's agent network for this area.",
  }))
}

// Share 3: email buyers who ticked "Email me homes that match" and saved a search covering this area,
// unless Smart Match already emailed them about this home.
async function emailAreaBuyers(l) {
  const buyers = await pool.query(`
    SELECT DISTINCT u.id, u.name, u.email, u.unsubscribe_token
    FROM saved_searches s
    JOIN users u ON u.id = s.user_id
    CROSS JOIN (SELECT $1::uuid AS id, $2::varchar AS state, $3::varchar AS suburb, $4::varchar AS postcode) l
    WHERE u.email_matches = TRUE AND u.id <> $5 AND u.unsubscribe_token IS NOT NULL
      AND ${SEARCH_AREA_SQL}
      AND NOT EXISTS (SELECT 1 FROM listing_alerts_sent a WHERE a.listing_id = l.id AND a.user_id = u.id AND a.emailed)
  `, [l.id, l.state, l.suburb, l.postcode, l.user_id])
  const sent = await sendEach(buyers.rows, b => buyerEmail(l, b, 'A home in an area you saved'))
  for (const b of buyers.rows) {
    await pool.query(`INSERT INTO listing_alerts_sent (listing_id, user_id, emailed) VALUES ($1, $2, TRUE)
      ON CONFLICT (listing_id, user_id) DO UPDATE SET emailed = TRUE`, [l.id, b.id])
  }
  return sent
}

function buyerEmail(l, b, heading) {
  return {
    to: b.email,
    subject: `${heading}: ${homeLine(l)}`,
    heading,
    lines: [`Hi ${b.name.split(' ')[0]},`, `${homeLine(l)[0].toUpperCase()}${homeLine(l).slice(1)}. ${priceLine(l)}.`,
      'It is a private sale on Houzeey, so you deal directly with the owner. Watch the video tour and register your interest.'],
    url: publicUrl(l), buttonText: 'See the home',
    unsubscribeToken: b.unsubscribe_token,
    why: 'You\'re getting this because you ticked "Email me homes that match" on Houzeey.',
  }
}

// Called when an admin confirms a share. Unlocks the next level once, and does what it unlocks.
export async function applyShareUnlocks(listingId) {
  const count = Number((await pool.query(
    "SELECT COUNT(*) FROM listing_shares WHERE listing_id = $1 AND status = 'approved'", [listingId])).rows[0].count)
  const done = []
  for (let level = 1; level <= Math.min(count, 3); level++) {
    const inserted = await pool.query(
      'INSERT INTO listing_unlocks (listing_id, level) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING level', [listingId, level])
    if (!inserted.rowCount) continue
    done.push(level)
    const l = await liveListing(listingId)
    if (!l) continue
    let sent = 0
    if (level === 1) sent = await emailBuyerAgents(l)
    if (level === 3) sent = await emailAreaBuyers(l)
    await pool.query('UPDATE listing_unlocks SET emails_sent = $3 WHERE listing_id = $1 AND level = $2', [listingId, level, sent])
  }
  return done
}

// Smart Match: when a home goes live, tell every buyer whose saved search fits it (bell),
// and email the ones who ticked "Email me homes that match". Each buyer hears once per home.
export async function alertMatchingBuyers(listingId) {
  try {
    const l = await liveListing(listingId)
    if (!l) return 0
    const matches = await pool.query(`
      SELECT DISTINCT u.id, u.name, u.email, u.email_matches, u.unsubscribe_token
      FROM saved_searches s
      JOIN users u ON u.id = s.user_id
      CROSS JOIN (SELECT $1::uuid AS id, $2::varchar AS state, $3::varchar AS suburb, $4::varchar AS postcode,
        $5::numeric AS price, $6::numeric AS price_max, $7::int AS beds, $8::int AS baths, $9::varchar AS property_type) l
      WHERE u.id <> $10 AND ${SEARCH_MATCH_SQL}
        AND NOT EXISTS (SELECT 1 FROM listing_alerts_sent a WHERE a.listing_id = l.id AND a.user_id = u.id)
    `, [l.id, l.state, l.suburb, l.postcode, l.price, l.price_max, l.beds, l.baths, l.property_type, l.user_id])
    for (const b of matches.rows) {
      const claimed = await pool.query(
        'INSERT INTO listing_alerts_sent (listing_id, user_id, emailed) VALUES ($1, $2, FALSE) ON CONFLICT DO NOTHING RETURNING 1', [l.id, b.id])
      if (!claimed.rowCount) continue
      await notify(b.id, { type: 'match', title: 'A new home matches your search', body: `${homeLine(l)}. ${priceLine(l)}.`, link: `/listing/${l.id}` })
      if (b.email_matches && b.unsubscribe_token) {
        try {
          await sendMarketingEmail(buyerEmail(l, b, 'A new home matches your search'))
          await pool.query('UPDATE listing_alerts_sent SET emailed = TRUE WHERE listing_id = $1 AND user_id = $2', [l.id, b.id])
        } catch (err) {
          console.error('Smart Match email failed:', err.message)
        }
      }
    }
    return matches.rowCount
  } catch (err) {
    console.error('Smart Match failed:', err.message)
    return 0
  }
}

// How many other buyers' saved searches fit this listing (the owner sees a count only).
export async function matchingBuyerCount(listingIds) {
  if (!listingIds.length) return {}
  const r = await pool.query(`
    SELECT l.id, COUNT(DISTINCT s.user_id)::int AS n
    FROM listings l
    JOIN saved_searches s ON s.user_id <> l.user_id AND ${SEARCH_MATCH_SQL}
    WHERE l.id = ANY($1::uuid[])
    GROUP BY l.id`, [listingIds])
  return Object.fromEntries(r.rows.map(row => [row.id, row.n]))
}
