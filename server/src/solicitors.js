import pool from './db.js'
import { cleanEmail } from './accounts.js'

export const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']

export const NEED_SOLICITOR_ERROR = {
  error: 'Add your solicitor or conveyancer before you accept an offer. Go to My listings and choose "Add solicitor".',
  code: 'need_solicitor',
}

const text = v => String(v ?? '').trim()
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

// Checks a solicitor typed in by an owner. Returns { value } or { errors: [{ field, message }] }.
// Field names match the listing form (solicitor_name etc.); the old app's registration number counts as the licence.
export function cleanOwnSolicitor(body) {
  const value = {
    name: text(body.solicitor_name ?? body.name),
    firm: text(body.solicitor_firm ?? body.firm),
    email: cleanEmail(text(body.solicitor_email ?? body.email)),
    phone: text(body.solicitor_phone ?? body.phone),
    licence: text(body.solicitor_licence ?? body.solicitor_registration_number ?? body.licence),
  }
  const errors = []
  const check = (ok, field, message) => { if (!ok) errors.push({ field, message }) }
  check(value.name, 'solicitor_name', "Enter your solicitor or conveyancer's name.")
  check(value.name.length <= 255, 'solicitor_name', 'Keep this under 255 characters.')
  check(value.firm.length <= 255, 'solicitor_firm', 'Keep this under 255 characters.')
  check(EMAIL.test(value.email) && value.email.length <= 255, 'solicitor_email', 'Enter a valid email, like name@lawfirm.com.au.')
  check(value.phone.length <= 50, 'solicitor_phone', 'Keep this under 50 characters.')
  check(value.licence.length <= 100, 'solicitor_licence', 'Keep this under 100 characters.')
  return errors.length ? { errors } : { value: { ...value, firm: value.firm || null, phone: value.phone || null, licence: value.licence || null } }
}

// Checks a firm an admin adds to the list. Returns { value } or { error }.
export function cleanDirectoryEntry(body) {
  const states = (Array.isArray(body.states) ? body.states : String(body.states || '').split(','))
    .map(s => text(s).toUpperCase()).filter(Boolean)
  const value = {
    firm: text(body.firm),
    contact_name: text(body.contact_name) || null,
    phone: text(body.phone) || null,
    email: cleanEmail(text(body.email)) || null,
    states: [...new Set(states)],
    suburbs: text(body.suburbs),
    website: text(body.website) || null,
    admin_note: text(body.admin_note),
    referral_fee: body.referral_fee === true,
  }
  if (!value.firm || value.firm.length > 255) return { error: 'Enter the firm name (under 255 characters).' }
  // Contact, email and states can wait while the firm is hidden (see showable).
  if (value.contact_name && value.contact_name.length > 255) return { error: 'Keep the contact name under 255 characters.' }
  if (value.email && (!EMAIL.test(value.email) || value.email.length > 255)) return { error: 'Enter a valid email for the firm.' }
  if (value.phone && value.phone.length > 50) return { error: 'Keep the phone number under 50 characters.' }
  if (value.states.some(s => !STATES.includes(s))) return { error: 'Choose states from the list.' }
  if (value.suburbs.length > 2000) return { error: 'Keep the suburbs list under 2,000 characters.' }
  if (value.website && (!/^https?:\/\/[^\s]+\.[^\s]+$/i.test(value.website) || value.website.length > 500)) return { error: 'Enter the website as a full address, like https://www.firm.com.au.' }
  if (value.admin_note.length > 2000) return { error: 'Keep the note under 2,000 characters.' }
  return { value }
}

// A firm can only be shown to owners once it has a contact, an email and at least one state.
export const CANT_SHOW_ERROR = 'Add a contact name, email and at least one state before showing this firm to owners.'
export const showable = f => Boolean(f.contact_name && f.email && f.states?.length)

// Works out the solicitor an owner chose when listing or later.
// choice: 'now' (typed in), 'list' (from Houzeey's list) or 'later' (none yet).
// Returns { solicitor } (null for later) or { errors }.
export async function solicitorFromChoice(body, db = pool) {
  const typed = text(body.solicitor_name)
  const choice = text(body.solicitor_choice) || (typed ? 'now' : 'later')
  if (choice === 'later') return { solicitor: null }
  if (choice === 'list') {
    const id = text(body.solicitor_directory_id)
    const found = /^[0-9a-f-]{36}$/i.test(id)
      ? await db.query(`SELECT id, firm, contact_name, phone, email FROM solicitor_directory
          WHERE id = $1 AND NOT hidden AND contact_name IS NOT NULL AND email IS NOT NULL`, [id])
      : { rowCount: 0 }
    if (!found.rowCount) return { errors: [{ field: 'solicitor_directory_id', message: 'Choose a firm from the list.' }] }
    // The owner must have confirmed they're choosing an independent firm, not part of Houzeey.
    if (![true, 'true', '1'].includes(body.solicitor_confirmed)) {
      return { errors: [{ field: 'solicitor_confirmed', message: 'Please confirm you\'re choosing this firm. They\'re an independent firm, not part of Houzeey.' }] }
    }
    const f = found.rows[0]
    return { solicitor: { directory_id: f.id, name: f.contact_name, firm: f.firm, email: f.email, phone: f.phone, licence: null, confirmed_at: new Date() } }
  }
  if (choice !== 'now') return { errors: [{ field: 'solicitor_choice', message: 'Choose add now, choose from our list, or add later.' }] }
  const own = cleanOwnSolicitor(body)
  if (own.errors) return own
  return { solicitor: { directory_id: null, ...own.value } }
}

export async function saveListingSolicitor(db, listingId, s) {
  await db.query(`
    INSERT INTO listing_solicitors (listing_id, directory_id, name, firm, email, phone, licence, confirmed_at, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
    ON CONFLICT (listing_id) DO UPDATE SET directory_id = EXCLUDED.directory_id, name = EXCLUDED.name,
      firm = EXCLUDED.firm, email = EXCLUDED.email, phone = EXCLUDED.phone, licence = EXCLUDED.licence,
      confirmed_at = CASE WHEN listing_solicitors.directory_id = EXCLUDED.directory_id AND listing_solicitors.confirmed_at IS NOT NULL
        THEN listing_solicitors.confirmed_at ELSE EXCLUDED.confirmed_at END,
      updated_at = NOW()
  `, [listingId, s.directory_id, s.name, s.firm, s.email, s.phone, s.licence, s.confirmed_at || null])
}
