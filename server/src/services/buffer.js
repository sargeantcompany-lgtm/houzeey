// Buffer (buffer.com) API: saves posts as drafts on Houzeey's Facebook and Instagram channels.
// Railway variables (never in code):
//   BUFFER_API_KEY           key from publish.buffer.com/settings/api (posts and assets:write)
//   BUFFER_ORGANIZATION_ID   the Buffer organisation that holds Houzeey's channels
//   BUFFER_CHANNEL_IDS       comma-separated channel ids (Houzeey's Facebook page and Instagram)
// BUFFER_API_BASE and BUFFER_UPLOAD_BASE only change the addresses for tests.

const apiBase = () => process.env.BUFFER_API_BASE || 'https://api.buffer.com'
const uploadBase = () => process.env.BUFFER_UPLOAD_BASE || 'https://uploads.buffer.com'
const key = () => process.env.BUFFER_API_KEY
const org = () => process.env.BUFFER_ORGANIZATION_ID
export const channelIds = () => String(process.env.BUFFER_CHANNEL_IDS || '').split(',').map(s => s.trim()).filter(Boolean)

export const bufferConfigured = () => Boolean(key() && org() && channelIds().length)

async function gql(query, variables = {}) {
  const res = await fetch(apiBase(), {
    method: 'POST',
    headers: { authorization: `Bearer ${key()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30000),
  })
  if (res.status === 429) throw new Error(`Buffer rate limit reached. Try again in ${res.headers.get('retry-after') || 'a few'} seconds.`)
  let body = null
  try { body = await res.json() } catch { /* not JSON */ }
  if (!res.ok && !body) throw new Error(`Buffer replied ${res.status}.`)
  if (body?.errors?.length) {
    const e = body.errors[0]
    throw new Error(`Buffer: ${e.extensions?.code === 'UNAUTHORIZED' ? 'the API key was refused' : e.message || 'error'}`)
  }
  return body?.data || {}
}

let channelCache = null
// { id: 'facebook' | 'instagram' | ... } for the channels in BUFFER_CHANNEL_IDS.
async function channelServices() {
  if (channelCache && channelCache.at > Date.now() - 3600000) return channelCache.map
  const data = await gql('query Channels($org: OrganizationId!) { channels(input: { organizationId: $org }) { id name service } }', { org: org() })
  const map = {}
  for (const c of data.channels || []) map[c.id] = String(c.service || '').toLowerCase()
  channelCache = { at: Date.now(), map }
  return map
}

const wait = ms => new Promise(r => setTimeout(r, ms))

// Uploads a photo to Buffer from its public address and returns the Buffer asset id.
async function uploadImage(url) {
  const headers = { authorization: `Bearer ${key()}`, 'content-type': 'application/json', prefer: 'wait=30' }
  const name = `houzeey-${Date.now()}.jpg`
  let res = await fetch(`${uploadBase()}/uploads/url`, {
    method: 'POST', headers, body: JSON.stringify({ url, metadata: { name, organizationId: org() } }), signal: AbortSignal.timeout(45000),
  })
  if (res.status === 422) {
    // Buffer couldn't fetch it: download the photo here and send the bytes.
    const img = await fetch(url, { signal: AbortSignal.timeout(30000) })
    if (!img.ok) throw new Error(`Could not load the listing photo (${img.status}).`)
    const bytes = Buffer.from(await img.arrayBuffer())
    const b64 = s => Buffer.from(s).toString('base64')
    res = await fetch(`${uploadBase()}/uploads`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key()}`, 'tus-resumable': '1.0.0', 'content-type': 'application/offset+octet-stream',
        'upload-length': String(bytes.length), 'upload-metadata': `filename ${b64(name)},organizationId ${b64(org())}`,
      },
      body: bytes, signal: AbortSignal.timeout(60000),
    })
  }
  if (res.status === 429) throw new Error('Buffer upload limit reached. Try again later.')
  if (![200, 201, 202].includes(res.status)) throw new Error(`Buffer photo upload failed (${res.status}).`)
  const asset = await res.json()
  if (!asset?.id) throw new Error('Buffer photo upload gave no id.')
  if (asset.status === 'ready' || res.status === 201) return asset.id
  // Still processing: check with growing gaps, for up to about 2 minutes.
  for (let gap = 5000; gap <= 60000; gap *= 2) {
    await wait(Number(process.env.BUFFER_POLL_MS) || gap)
    const data = await gql('query Assets($org: OrganizationId!, $ids: [AssetId!]) { assets(input: { organizationId: $org, ids: $ids }) { edges { node { id status } } } }',
      { org: org(), ids: [asset.id] })
    const status = data.assets?.edges?.[0]?.node?.status
    if (status === 'ready') return asset.id
    if (status === 'failed') throw new Error('Buffer could not process the listing photo.')
  }
  throw new Error('Buffer took too long to process the listing photo.')
}

const CREATE = `mutation CreateDraft($input: CreatePostInput!) {
  createPost(input: $input) {
    ... on PostActionSuccess { post { id } }
    ... on MutationError { message }
  }
}`

// Saves the post as a draft on every configured channel. Returns the Buffer post ids.
export async function saveDrafts({ text, imageUrl }) {
  const services = await channelServices()
  const assetId = imageUrl ? await uploadImage(imageUrl) : null
  const ids = []
  for (const channelId of channelIds()) {
    const service = services[channelId]
    if (!service) throw new Error(`Buffer channel ${channelId} wasn't found in the organisation.`)
    if (service === 'instagram' && !assetId) continue // Instagram needs a photo
    const metadata = service === 'instagram' ? { instagram: { type: 'post', shouldShareToFeed: true } }
      : service === 'facebook' ? { facebook: { type: 'post' } } : undefined
    const input = {
      channelId, text: text.slice(0, service === 'instagram' ? 2200 : 5000),
      schedulingType: 'automatic', mode: 'addToQueue', saveToDraft: true,
      assets: assetId ? [{ image: { id: assetId } }] : [],
      ...(metadata ? { metadata } : {}),
    }
    const data = await gql(CREATE, { input })
    const r = data.createPost || {}
    if (!r.post?.id) throw new Error(`Buffer (${service}): ${r.message || 'the draft was not saved'}`)
    ids.push(r.post.id)
  }
  return ids
}
