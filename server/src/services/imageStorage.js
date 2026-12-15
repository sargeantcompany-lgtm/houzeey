import crypto from 'crypto'
import { isBucketConfigured, uploadObject } from './videoStorage.js'

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }

// Uploads to the private bucket when configured; falls back to base64 in PostgreSQL
// only when no bucket is set (e.g. local dev).
async function storeBytes(folder, buffer, mimetype) {
  if (isBucketConfigured()) {
    const storageKey = `${folder}/${crypto.randomUUID()}.${EXTENSIONS[mimetype] || 'bin'}`
    await uploadObject(storageKey, buffer, mimetype)
    return { storageKey, data: null }
  }
  if (process.env.NODE_ENV === 'production') {
    console.warn('Bucket not configured: storing file in PostgreSQL. Configure BUCKET_* variables.')
  }
  return { storageKey: null, data: buffer.toString('base64') }
}

// Saves a public photo (listing photo or avatar) and returns its URL.
export async function saveImage(db, req, { listingId = null, buffer, mimetype, order = 0 }) {
  const id = crypto.randomUUID()
  const url = `${req.protocol}://${req.get('host')}/api/images/${id}`
  const { storageKey, data } = await storeBytes('images', buffer, mimetype)
  await db.query(
    `INSERT INTO listing_images (id, listing_id, url, storage_key, data, mimetype, display_order)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, listingId, url, storageKey, data, mimetype, order],
  )
  return url
}

// --- Identity documents: admins only ---
// Saves an ID document or selfie and returns its private_documents id.
export async function saveDocument(db, { userId, kind, buffer, mimetype }) {
  const { storageKey, data } = await storeBytes('identity', buffer, mimetype)
  const result = await db.query(
    'INSERT INTO private_documents (user_id, kind, storage_key, data, mimetype) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [userId, kind, storageKey, data, mimetype],
  )
  return result.rows[0].id
}

// Links opened from the admin panel can't carry a login, so the admin API signs them.
const SIGNED_URL_TTL_SECONDS = 15 * 60

function signatureFor(id, expires) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET)
    .update(`document:${id}:${expires}`).digest('hex')
}

export function signedDocumentUrl(req, id) {
  if (!id) return null
  const expires = Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SECONDS
  return `${req.protocol}://${req.get('host')}/api/documents/${id}?expires=${expires}&sig=${signatureFor(id, expires)}`
}

export function isValidDocumentSignature(id, expires, sig) {
  const exp = Number(expires)
  if (!sig || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false
  const expected = Buffer.from(signatureFor(id, exp))
  const given = Buffer.from(String(sig))
  return expected.length === given.length && crypto.timingSafeEqual(expected, given)
}
