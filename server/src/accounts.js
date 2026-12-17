import validator from 'validator'
import pool from './db.js'

export const cleanEmail = value => String(value ?? '').trim().toLowerCase()

// Finds an account by email. Accounts created before December 2026 were saved with the
// "+alias" and Gmail dots stripped, so fall back to that form when there is no exact match.
export async function findUserByEmail(email, fields) {
  const exact = cleanEmail(email)
  if (!exact) return null
  const result = await pool.query(`SELECT ${fields} FROM users WHERE email = $1`, [exact])
  if (result.rowCount) return result.rows[0]
  const legacy = validator.normalizeEmail(exact)
  if (!legacy || legacy === exact) return null
  return (await pool.query(`SELECT ${fields} FROM users WHERE email = $1`, [legacy])).rows[0] || null
}

const PROFILE_FIELDS = 'id, name, email, role, verified, avatar_url, is_admin, phone, bio, trust_score, created_at, buyer_finance, buyer_settle, buyer_sell_first'

// What a seller sees about a buyer who is interested in, inspects or offers on their home.
// Never email or phone: those stay private until the buyer shares them.
export const buyerCard = u => `${u}.verified AS buyer_verified, ${u}.bio AS buyer_bio, ${u}.buyer_finance, ${u}.buyer_settle, ${u}.buyer_sell_first`

export const BUYER_FINANCE = ['cash', 'pre_approved', 'arranging']
export const BUYER_SETTLE = ['30', '60', '90']
export const NAME_MAX = 80
export const BIO_MAX = 1000

// Accepts +61 numbers or 04 mobiles, with spaces, dashes or brackets.
function cleanPhone(value) {
  const digits = value.replace(/[\s()-]/g, '')
  return /^(\+61[2-478]\d{8}|04\d{8})$/.test(digits) ? digits : null
}

// Updates name, phone, bio and avatar only. Role, admin, verified and trust score can
// never be set from here. Leaving a field out keeps it; an empty phone or bio clears it.
export async function updateProfile(userId, { name, phone, bio, buyer_finance: finance, buyer_settle: settle, buyer_sell_first: sellFirst }, avatarUrl = null) {
  const values = {}
  if (name !== undefined) {
    values.name = String(name).trim()
    if (!values.name) return { error: 'Enter your name.', field: 'name' }
    if (values.name.length > NAME_MAX) return { error: `Keep your name under ${NAME_MAX} characters.`, field: 'name' }
  }
  if (phone !== undefined) {
    const text = String(phone ?? '').trim()
    values.phone = text ? cleanPhone(text) : null
    if (text && !values.phone) {
      return { error: 'Enter an Australian phone number, like 0400 000 000 or +61 400 000 000.', field: 'phone' }
    }
  }
  if (bio !== undefined) {
    values.bio = String(bio ?? '').trim() || null
    if (values.bio?.length > BIO_MAX) return { error: `Keep your bio under ${BIO_MAX} characters.`, field: 'bio' }
  }
  if (finance !== undefined) {
    values.buyer_finance = finance === '' || finance === null ? null : String(finance)
    if (values.buyer_finance && !BUYER_FINANCE.includes(values.buyer_finance)) return { error: 'Choose how you are paying.', field: 'buyer_finance' }
  }
  if (settle !== undefined) {
    values.buyer_settle = settle === '' || settle === null ? null : String(settle)
    if (values.buyer_settle && !BUYER_SETTLE.includes(values.buyer_settle)) return { error: 'Choose when you could settle.', field: 'buyer_settle' }
  }
  if (sellFirst !== undefined) {
    const v = String(sellFirst)
    if (!['', 'null', 'true', 'false'].includes(v)) return { error: 'Choose yes or no.', field: 'buyer_sell_first' }
    values.buyer_sell_first = v === 'true' ? true : v === 'false' ? false : null
  }
  if (avatarUrl) values.avatar_url = avatarUrl

  const columns = Object.keys(values)
  if (columns.length) {
    await pool.query(
      `UPDATE users SET ${columns.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
      [userId, ...Object.values(values)]
    )
  }
  return { user: (await pool.query(`SELECT ${PROFILE_FIELDS} FROM users WHERE id = $1`, [userId])).rows[0] }
}
