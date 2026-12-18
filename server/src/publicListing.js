// Shared rules for what the public sees of a listing: its web address and how much of the street address shows.
import { siteUrl } from './email.js'

// "12 Banksia Street" -> "Banksia Street"; "Unit 3/12A Smith St" -> "Smith St".
// Drops leading unit words and anything containing a digit, so the house number never shows.
export function streetName(address) {
  let rest = String(address || '').trim()
  for (let i = 0; i < 6; i++) {
    // A unit word only counts when a number follows it, so "Villa Street" or "Flat Rock Road" stay whole.
    const next = rest
      .replace(/^(?:unit|units|u|apt|apartment|flat|lot|shop|suite|level|villa|townhouse|no)\.?\s*(?=[^\s,]*\d)/i, '')
      .replace(/^[^\s,]*\d[^\s,]*[\s,/-]*/, '')
    if (next === rest) break
    rest = next
  }
  return rest.trim()
}

export function slugify(text) {
  return String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

// SQL version of slugify for suburbs (ASCII names), used to find a suburb page's listings.
export const SUBURB_SLUG_SQL = col => `trim(both '-' from lower(regexp_replace(${col}, '[^a-zA-Z0-9]+', '-', 'g')))`

// /homes/{state}/{suburb}/{street}-{id}. Built from the street name only, so the
// address never leaks the house number and stays the same if the owner changes the show-address choice.
export function publicPath(l) {
  const street = slugify(streetName(l.address)) || 'home'
  return `/homes/${slugify(l.state) || 'au'}/${slugify(l.suburb) || 'suburb'}/${street}-${l.id}`
}

export const publicUrl = l => `${siteUrl()}${publicPath(l)}`

export const suburbPath = (state, suburb) => `/homes/${slugify(state)}/${slugify(suburb)}`

// The street line others may see: the full address only when the owner chose to show it.
export function visibleAddress(l, viewerId = null) {
  if (!l || l.show_address || (viewerId && viewerId === l.user_id)) return l?.address || ''
  return streetName(l.address)
}

// Hides the house number on a listing row sent to someone other than the owner.
export function maskAddress(l, viewerId = null) {
  if (l && 'address' in l) l.address = visibleAddress(l, viewerId)
  return l
}

// A listing is public when it is a sale listing by a verified private seller whose solicitor approved it.
export const PUBLIC_LISTING_SQL = `
  l.type = 'sale' AND u.role IN ('buyer', 'seller') AND u.verified = TRUE
  AND (SELECT status FROM solicitor_reviews WHERE listing_id = l.id ORDER BY created_at DESC LIMIT 1) = 'approved'`
