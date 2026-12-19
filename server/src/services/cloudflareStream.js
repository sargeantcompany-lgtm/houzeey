// Cloudflare Stream live inputs for Houzeey Live.
// The owner publishes from their phone's browser with WebRTC (WHIP) and buyers watch with
// WebRTC (WHEP). Cloudflare does not record WebRTC streams, so there is no automatic replay.
//
// Railway environment variables (never in code or git):
//   CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_STREAM_TOKEN (API token with Stream Write)
//   Optional, to make playback links expire: CLOUDFLARE_STREAM_SIGNING_KEY_ID and
//   CLOUDFLARE_STREAM_SIGNING_KEY_PEM (the base64 "pem" Cloudflare returns when you create a signing key).
import crypto from 'node:crypto'

const base = () => (process.env.CLOUDFLARE_API_BASE || 'https://api.cloudflare.com/client/v4').replace(/\/$/, '')
export const streamConfigured = () => Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_STREAM_TOKEN)
const signingConfigured = () => Boolean(process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID && process.env.CLOUDFLARE_STREAM_SIGNING_KEY_PEM)

async function cf(method, path, body) {
  const r = await fetch(`${base()}/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/stream${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_STREAM_TOKEN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok || data.success === false) {
    const error = new Error(`Cloudflare Stream ${method} ${path} failed: ${r.status} ${JSON.stringify(data.errors || '')}`)
    error.status = r.status
    throw error
  }
  return data.result
}

// A new live input for one live open home. Returns the owner's secret publish URL and the play URL.
export async function createLiveInput(name) {
  const result = await cf('POST', '/live_inputs', {
    meta: { name: String(name).slice(0, 200) },
    recording: { mode: 'off', requireSignedURLs: signingConfigured() },
  })
  if (!result?.uid || !result.webRTC?.url || !result.webRTCPlayback?.url) throw new Error('Cloudflare Stream returned no WebRTC links')
  return { uid: result.uid, publishUrl: result.webRTC.url, playUrl: result.webRTCPlayback.url }
}

// Deleting the input stops the stream and makes its links stop working.
export async function deleteLiveInput(uid) {
  if (!uid || !streamConfigured()) return
  try {
    await cf('DELETE', `/live_inputs/${encodeURIComponent(uid)}`)
  } catch (error) {
    if (error.status !== 404) console.error(error.message)
  }
}

const b64url = value => Buffer.from(value).toString('base64url')

// The link a viewer plays. With a signing key it carries a token that lasts 4–5 hours.
// The expiry is rounded to the hour so the link stays the same between page refreshes
// (a new link would restart the viewer's video).
export function viewerPlayUrl(uid, playUrl) {
  if (!playUrl || !signingConfigured()) return playUrl
  const kid = process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID
  const pem = Buffer.from(process.env.CLOUDFLARE_STREAM_SIGNING_KEY_PEM, 'base64').toString('utf8')
  const head = b64url(JSON.stringify({ alg: 'RS256', kid }))
  const exp = (Math.floor(Date.now() / 3600000) + 5) * 3600
  const body = b64url(JSON.stringify({ sub: uid, kid, exp }))
  const signature = crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(pem).toString('base64url')
  return playUrl.replace(uid, `${head}.${body}.${signature}`)
}
