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
    contact_name: text(body.contact_name),
    phone: text(body.phone) || null,
    email: cleanEmail(text(body.email)),
    states: [...new Set(states)],
    suburbs: text(body.suburbs),
  }
  if (!value.firm || value.firm.length > 255) return { error: 'Enter the firm name (under 255 characters).' }
  if (!value.contact_name || value.contact_name.length > 255) return { error: 'Enter a contact name (under 255 characters).' }
  if (!EMAIL.test(value.email) || value.email.length > 255) return { error: 'Enter a valid email for the firm.' }
  if (value.phone && value.phone.length > 50) return { error: 'Keep the phone number under 50 characters.' }
  if (!value.states.length || value.states.some(s => !STATES.includes(s))) return { error: 'Choose at least one state the firm serves.' }
  if (value.suburbs.length > 2000) return { error: 'Keep the suburbs list under 2,000 characters.' }
  return { value }
}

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
      ? await db.query('SELECT id, firm, contact_name, phone, email FROM solicitor_directory WHERE id = $1 AND NOT hidden', [id])
      : { rowCount: 0 }
    if (!found.rowCount) return { errors: [{ field: 'solicitor_directory_id', message: 'Choose a firm from the list.' }] }
    const f = found.rows[0]
    return { solicitor: { directory_id: f.id, name: f.contact_name, firm: f.firm, email: f.email, phone: f.phone, licence: null } }
  }
  if (choice !== 'now') return { errors: [{ field: 'solicitor_choice', message: 'Choose add now, choose from our list, or add later.' }] }
  const own = cleanOwnSolicitor(body)
  if (own.errors) return own
  return { solicitor: { directory_id: null, ...own.value } }
}

export async function saveListingSolicitor(db, listingId, s) {
  await db.query(`
    INSERT INTO listing_solicitors (listing_id, directory_id, name, firm, email, phone, licence, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
    ON CONFLICT (listing_id) DO UPDATE SET directory_id = EXCLUDED.directory_id, name = EXCLUDED.name,
      firm = EXCLUDED.firm, email = EXCLUDED.email, phone = EXCLUDED.phone, licence = EXCLUDED.licence, updated_at = NOW()
  `, [listingId, s.directory_id, s.name, s.firm, s.email, s.phone, s.licence])
}
