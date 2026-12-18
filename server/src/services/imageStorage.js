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

