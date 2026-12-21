// The website's server on Railway (replaces `serve -s dist`).
// - Serves the built app from dist/, compressed, with long caching for hashed files.
// - Forwards /homes/* and /sitemap.xml to the API, which builds those pages as full HTML
//   so Google, AI assistants and link previews can read them without running JavaScript.
// - Adds a canonical link to every app page, and link-preview tags to /listing/:id.
// - Sends approved guide pages (src/guidePages.js) as full HTML, adds them to the sitemap
//   and /llms.txt, and marks draft guide pages noindex.
// Uses only Node's built-in modules.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { findGuide, publishedGuides, guideHtml, guideJsonLd } from './src/guidePages.js'

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist')
const PORT = Number(process.env.PORT) || 3000
const API = (process.env.API_URL || process.env.VITE_API_URL || 'https://handsome-upliftment-production.up.railway.app').replace(/\/$/, '')
const SITE = (process.env.SITE_URL || 'https://www.houzeey.com').replace(/\/$/, '')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4',
}
const COMPRESSIBLE = /^(text\/|application\/(json|xml|manifest)|image\/svg)/

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// Small in-memory cache so crawlers don't hit the API for every request.
const cache = new Map()
const CACHE_MS = 2 * 60 * 1000
function cached(key) {
  const hit = cache.get(key)
  if (hit && hit.until > Date.now()) return hit.value
  cache.delete(key)
  return null
}
function remember(key, value) {
  if (cache.size > 2000) cache.clear()
  cache.set(key, { value, until: Date.now() + CACHE_MS })
}

// Compressed copies of built files, made once per file (dist doesn't change while running).
const packed = new Map()
const BROTLI = { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }

function send(req, res, status, headers, body, packKey = null) {
  const type = headers['Content-Type'] || ''
  let out = body
  const outHeaders = { ...SECURITY_HEADERS, ...headers, Vary: 'Accept-Encoding' }
  if (body && body.length > 1024 && COMPRESSIBLE.test(type)) {
    const accept = String(req.headers['accept-encoding'] || '')
    const encoding = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null
    if (encoding) {
      const key = packKey && `${encoding}:${packKey}`
      out = (key && packed.get(key)) || (encoding === 'br' ? zlib.brotliCompressSync(body, BROTLI) : zlib.gzipSync(body))
      if (key) packed.set(key, out)
      outHeaders['Content-Encoding'] = encoding
    }
  }
  outHeaders['Content-Length'] = out ? out.length : 0
  res.writeHead(status, outHeaders)
  res.end(req.method === 'HEAD' ? undefined : out)
}

// Asks the API for a public page and passes its answer through (status, type, redirects).
async function proxy(req, res, apiPath, transform = null) {
  let hit = cached(apiPath)
  if (!hit) {
    try {
      const r = await fetch(`${API}${apiPath}`, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'houzeey-web' } })
      hit = {
        status: r.status,
        headers: {
          'Content-Type': r.headers.get('content-type') || 'text/html; charset=utf-8',
          'Cache-Control': r.headers.get('cache-control') || 'public, max-age=60',
          ...(r.headers.get('location') ? { Location: r.headers.get('location') } : {}),
        },
        body: Buffer.from(await r.arrayBuffer()),
      }
      if ([200, 301, 404, 410].includes(r.status)) remember(apiPath, hit)
    } catch (error) {
      console.error('API unavailable for', apiPath, error.message)
      return send(req, res, 503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '30' }, Buffer.from('Houzeey is briefly unavailable. Please try again in a minute.'))
    }
  }
  const body = transform && hit.status === 200 ? Buffer.from(transform(hit.body.toString('utf8'))) : hit.body
  send(req, res, hit.status, hit.headers, body)
}

// Approved guide pages join the sitemap the API builds.
function addGuidesToSitemap(xml) {
  const urls = publishedGuides().map(g => `<url><loc>${esc(SITE + g.path)}</loc></url>`).join('\n')
  return urls ? xml.replace('</urlset>', `${urls}\n</urlset>`) : xml
}

// /llms.txt: a short map of the site for AI assistants.
function llmsTxt() {
  const lines = [
    '# Houzeey',
    '',
    '> Houzeey is an Australian website and app where owners sell their own homes without an agent. Listing is free, with no commission. Sellers and buyers verify their identity.',
    '',
    '## Guides',
    ...publishedGuides().map(g => `- [${g.title}](${SITE}${g.path}): ${g.description}`),
    `- [Selling guides](${SITE}/guides): Plain-English steps for private sellers in Australia.`,
    '',
    '## Homes',
    `- [Homes for sale](${SITE}/buy): Homes listed by their owners.`,
    `- [Sitemap](${SITE}/sitemap.xml): Every public listing and suburb page.`,
    '',
    '## Help',
    `- [Support](${SITE}/support): Common questions and contact.`,
  ]
  return lines.join('\n') + '\n'
}

let indexHtml = null
function readIndex() {
  if (!indexHtml || process.env.NODE_ENV !== 'production') indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')
  return indexHtml
}

// Facts the guide pages depend on, such as whether 10 buyer's agents have joined. Cached like listing details.
async function guideFlags() {
  let flags = cached('guide-flags')
  if (!flags) {
    try {
      const r = await fetch(`${API}/api/growth/network`, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'houzeey-web' } })
      const n = r.ok ? await r.json() : {}
      flags = { agentNetwork: n.agent_network === true }
    } catch { flags = { agentNetwork: false } }
    remember('guide-flags', flags)
  }
  return flags
}

// The app's page, with a canonical link, and for a listing the title, description and preview image.
async function appPage(req, res, pathname) {
  let html = readIndex()
  let head = ''
  const listingId = pathname.match(/^\/listing\/([^/]+)\/?$/)?.[1]
  let canonical = `${SITE}${pathname === '/' ? '/' : pathname.replace(/\/$/, '')}`
  const guide = findGuide(pathname)
  if (guide && guide.approved) {
    const flags = await guideFlags()
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(guide.title)} | Houzeey</title>`)
      .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(guide.description)}" />`)
      .replace('<div id="root"></div>', `<div id="root">${guideHtml(guide, flags)}</div>`)
    head += `<meta property="og:type" content="article"><meta property="og:site_name" content="Houzeey">`
      + `<meta property="og:title" content="${esc(guide.title)}"><meta property="og:description" content="${esc(guide.description)}">`
      + `<meta property="og:url" content="${esc(canonical)}">`
      + `<script type="application/ld+json">${JSON.stringify(guideJsonLd(guide, SITE, flags)).replace(/</g, '\\u003c')}</script>`
  } else if (guide) {
    head += '<meta name="robots" content="noindex, nofollow">'
  }
  if (listingId && UUID.test(listingId)) {
    const key = `meta:${listingId}`
    let meta = cached(key)
    if (!meta) {
      try {
        const r = await fetch(`${API}/api/seo/meta/${listingId}`, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'houzeey-web' } })
        meta = r.ok ? await r.json() : {}
      } catch { meta = {} }
      remember(key, meta)
    }
    if (meta.canonical) {
      canonical = meta.canonical
      html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(meta.title)}</title>`)
        .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(meta.description)}" />`)
      head += `<meta property="og:type" content="website"><meta property="og:site_name" content="Houzeey">`
        + `<meta property="og:title" content="${esc(meta.title)}"><meta property="og:description" content="${esc(meta.description)}">`
        + `<meta property="og:url" content="${esc(meta.canonical)}">`
        + (meta.image ? `<meta property="og:image" content="${esc(meta.image)}"><meta name="twitter:image" content="${esc(meta.image)}">` : '')
        + `<meta name="twitter:card" content="${meta.image ? 'summary_large_image' : 'summary'}">`
    }
  }
  head = `<link rel="canonical" href="${esc(canonical)}">${head}`
  html = html.replace('</head>', `${head}</head>`)
  send(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }, Buffer.from(html))
}

function staticFile(req, res, pathname) {
  let file
  try { file = path.normalize(path.join(DIST, decodeURIComponent(pathname))) } catch { return false }
  if (!file.startsWith(DIST + path.sep)) return false
  let stat
  try { stat = fs.statSync(file) } catch { return false }
  if (!stat.isFile() || path.basename(file) === 'index.html') return false
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream'
  if (type.startsWith('video/')) { sendVideo(req, res, file, stat.size, type); return true }
  const immutable = pathname.startsWith('/assets/')
  send(req, res, 200, {
    'Content-Type': type,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
  }, fs.readFileSync(file), file)
  return true
}

// Videos are streamed, and sent in pieces when the browser asks (iPhones won't play them otherwise).
function sendVideo(req, res, file, size, type) {
  const headers = { ...SECURITY_HEADERS, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400' }
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim())
  let start = 0, end = size - 1, status = 200
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(Number(m[2]), size - 1) }
    else start = Math.max(0, size - Number(m[2]))
    if (start > end || start >= size) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` })
      return res.end()
    }
    status = 206
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  }
  headers['Content-Length'] = end - start + 1
  res.writeHead(status, headers)
  if (req.method === 'HEAD') return res.end()
  const stream = fs.createReadStream(file, { start, end })
  stream.on('error', () => res.destroy())
  stream.pipe(res)
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(req, res, 405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' }, Buffer.from('Method not allowed'))
    }
    const pathname = new URL(req.url, 'http://x').pathname
    // The Queensland guide became one page for QLD, NSW and VIC.
    if (pathname.replace(/\/$/, '') === '/sell-my-own-home/queensland') {
      res.writeHead(301, { Location: '/sell-my-own-home/queensland-nsw-victoria' })
      return res.end()
    }
    if (pathname === '/healthz') return send(req, res, 200, { 'Content-Type': 'text/plain' }, Buffer.from('ok'))
    if (pathname.startsWith('/homes/')) return await proxy(req, res, `/api/seo${pathname}`)
    if (pathname === '/sitemap.xml') return await proxy(req, res, '/api/seo/sitemap.xml', addGuidesToSitemap)
    if (pathname === '/llms.txt') return send(req, res, 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }, Buffer.from(llmsTxt()))
    if (staticFile(req, res, pathname)) return
    // A missing hashed file is an old build: answer 404 rather than the app page.
    if (pathname.startsWith('/assets/')) return send(req, res, 404, { 'Content-Type': 'text/plain' }, Buffer.from('Not found'))
    await appPage(req, res, pathname)
  } catch (error) {
    console.error('Request failed:', req.url, error)
    if (!res.headersSent) send(req, res, 500, { 'Content-Type': 'text/plain' }, Buffer.from('Something went wrong'))
    else res.end()
  }
})

server.listen(PORT, () => console.log(`Houzeey website on port ${PORT} (API ${API})`))
