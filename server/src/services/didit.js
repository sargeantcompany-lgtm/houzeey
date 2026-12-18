import crypto from 'crypto'

// Didit quick ID check: https://docs.didit.me
// Settings live only in Railway: DIDIT_API_KEY, DIDIT_WEBHOOK_SECRET, DIDIT_WORKFLOW_ID.
// DIDIT_BASE_URL is only for local testing against a stand-in server.
const BASE = process.env.DIDIT_BASE_URL || 'https://verification.didit.me'

export function isDiditConfigured() {
  return Boolean(process.env.DIDIT_API_KEY && process.env.DIDIT_WORKFLOW_ID && process.env.DIDIT_WEBHOOK_SECRET)
}

async function didit(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'x-api-key': process.env.DIDIT_API_KEY, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  })
  const text = await res.text()
  let data = null
  try { data = JSON.parse(text) } catch { /* not JSON */ }
  if (!res.ok) {
    // Never log the API key; the status and Didit's short reason are enough.
    const err = new Error(`Didit ${method} ${path.split('/').slice(0, 3).join('/')} failed with ${res.status}`)
    err.status = res.status
    err.detail = data?.detail || data?.error || null
    throw err
  }
  return data
}

// Starts a session for one of our users. vendor_data is our user id, so the webhook can be matched.
export function createSession(userId, callback) {
  return didit('/v3/session/', {
    method: 'POST',
    body: { workflow_id: process.env.DIDIT_WORKFLOW_ID, vendor_data: userId, callback, callback_method: 'initiator', language: 'en' },
  })
}

// The source of truth for a session's result.
export function getDecision(sessionId) {
  return didit(`/v3/session/${encodeURIComponent(sessionId)}/decision/`)
}

// Didit's status words -> our identity_verifications.status.
// Docs list: Not Started, In Progress, In Review, Approved, Declined, Resubmitted,
// Awaiting User, Abandoned, Expired, Kyc Expired. Compared without case or spaces,
// because some Didit examples write "APPROVED".
const FINAL = { approved: 'approved', declined: 'rejected', abandoned: 'rejected', expired: 'rejected', kycexpired: 'rejected' }
export function normaliseStatus(status) {
  return String(status || '').toLowerCase().replace(/[\s_-]/g, '')
}
export function ourStatus(diditStatus) {
  return FINAL[normaliseStatus(diditStatus)] || 'pending'
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((out, key) => { out[key] = sortKeys(value[key]); return out }, {})
  }
  return value
}

function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const x = Buffer.from(a.trim(), 'utf8')
  const y = Buffer.from(b, 'utf8')
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

// Checks a webhook really came from Didit. Accepts X-Signature-V2 (HMAC of the
// canonical JSON: keys sorted, compact) or X-Signature (HMAC of the raw bytes).
// Rejects anything older or newer than 5 minutes.
export function verifyWebhook(rawBody, headers, secret = process.env.DIDIT_WEBHOOK_SECRET, now = Date.now()) {
  if (!secret || !Buffer.isBuffer(rawBody)) return false
  const timestamp = Number(headers['x-timestamp'])
  if (!Number.isFinite(timestamp) || Math.abs(now / 1000 - timestamp) > 300) return false

  const hmac = data => crypto.createHmac('sha256', secret).update(data).digest('hex')
  if (headers['x-signature'] && sameHex(headers['x-signature'], hmac(rawBody))) return true
  if (headers['x-signature-v2']) {
    let parsed
    try { parsed = JSON.parse(rawBody.toString('utf8')) } catch { return false }
    if (sameHex(headers['x-signature-v2'], hmac(Buffer.from(JSON.stringify(sortKeys(parsed)), 'utf8')))) return true
  }
  return false
}
