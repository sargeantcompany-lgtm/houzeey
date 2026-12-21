// Public pages that search engines, AI assistants and social apps can read without running JavaScript.
// The website's own server forwards /homes/* and /sitemap.xml here, so they appear on www.houzeey.com.
import { Router } from 'express'
import pool from '../db.js'
import { isUuid } from '../middleware/ids.js'
import { escapeHtml as esc, siteUrl } from '../email.js'
import { createPlaybackUrls, isBucketConfigured } from '../services/videoStorage.js'
import {
  PUBLIC_LISTING_SQL, SUBURB_SLUG_SQL, publicPath, streetName, suburbPath, visibleAddress,
} from '../publicListing.js'

const router = Router()

const LIVE = ['active', 'under_offer']
const GONE = ['withdrawn', 'archived']
const TYPE_LABELS = { house: 'House', apartment: 'Apartment', townhouse: 'Townhouse', unit: 'Unit', land: 'Land', rural: 'Rural' }
const typeLabel = t => TYPE_LABELS[String(t || '').toLowerCase()] || 'Home'
const money = n => '$' + Math.round(Number(n) || 0).toLocaleString('en-AU')

// What the page says about price. Sold homes never show a price.
function priceText(l) {
  if (l.status === 'sold') return 'Sold'
  if (l.price_display === 'contact') return 'Contact owner'
  if (l.price_display === 'range' && l.price_max) return `${money(l.price)} – ${money(l.price_max)}`
  return money(l.price)
}

const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? '' : 's'}`

function facts(l) {
  const out = []
  if (l.beds) out.push(plural(l.beds, 'bed'))
  if (l.baths) out.push(plural(l.baths, 'bath'))
  if (l.cars) out.push(plural(l.cars, 'car space'))
  if (l.land_size) out.push(`${Number(l.land_size).toLocaleString('en-AU')} m² land`)
  return out
}

const placeLine = l => `${l.suburb}, ${l.state} ${l.postcode || ''}`.trim()

function summary(l) {
  const lead = [facts(l).slice(0, 3).join(', '), `${typeLabel(l.property_type).toLowerCase()} in ${placeLine(l)}`].filter(Boolean).join(' ')
  const text = String(l.description || '').replace(/\s+/g, ' ').trim()
  const full = `${lead.charAt(0).toUpperCase()}${lead.slice(1)}. ${text}`.trim()
  return full.length > 200 ? `${full.slice(0, 197).replace(/\s+\S*$/, '')}…` : full
}

// Keeps "</script>" and friends from ever closing the JSON-LD block early.
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`

const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#17323a;background:#f6f8f8;line-height:1.55}
a{color:#1b6570}header,footer{background:#fff}header .in,footer .in,main{max-width:1080px;margin:0 auto;padding:0 18px}
header{border-bottom:1px solid #e3e9ea}header .in{display:flex;align-items:center;justify-content:space-between;height:64px}
.logo{display:flex;align-items:center;gap:8px;font-weight:900;font-size:22px;color:#17323a;text-decoration:none;letter-spacing:.5px}
nav a{margin-left:18px;text-decoration:none;font-weight:600;color:#17323a}main{padding:22px 18px 40px}
.crumbs{font-size:14px;color:#5b7076;margin-bottom:10px}.crumbs a{color:#5b7076}
h1{font-size:30px;line-height:1.2;margin:0 0 6px}.where{color:#5b7076;margin:0 0 14px}
.price{font-size:26px;font-weight:800;margin:0 0 10px}.pill{display:inline-block;background:#1b6570;color:#fff;border-radius:99px;padding:3px 12px;font-size:14px;font-weight:700;margin-left:8px;vertical-align:middle}
.pill.sold{background:#c0392b}.facts{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 18px;padding:0;list-style:none}
.facts li{background:#fff;border:1px solid #e3e9ea;border-radius:10px;padding:6px 12px;font-weight:600}
.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;margin:0 0 22px}
.gallery img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:12px;background:#e3e9ea;display:block}
.gallery img:first-child{grid-column:1/-1;aspect-ratio:16/9}
.grid{display:grid;grid-template-columns:1fr 320px;gap:26px}@media(max-width:820px){.grid{grid-template-columns:1fr}h1{font-size:24px}nav a.hide{display:none}}
.card{background:#fff;border:1px solid #e3e9ea;border-radius:16px;padding:20px}.card h2{margin-top:0;font-size:20px}
.cta{display:block;text-align:center;background:#1b6570;color:#fff;text-decoration:none;font-weight:800;border-radius:12px;padding:14px 16px;font-size:17px}
.note{font-size:14px;color:#5b7076}video{width:100%;border-radius:12px;background:#000;margin:0 0 18px;aspect-ratio:16/9}
.features{columns:2;padding-left:18px}.list{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px;padding:0;list-style:none}
.list a{display:block;background:#fff;border:1px solid #e3e9ea;border-radius:14px;overflow:hidden;text-decoration:none;color:#17323a}
.list img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block;background:#e3e9ea}.list .b{padding:12px 14px}.list strong{display:block;font-size:18px}
footer{border-top:1px solid #e3e9ea;margin-top:30px}footer .in{padding:22px 18px;font-size:14px;color:#5b7076}footer a{margin-right:14px}`

function page({ title, description, canonical, image, body, robots, schema = [], status }) {
  const site = siteUrl()
  return `<!doctype html>
<html lang="en-AU"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${robots ? `<meta name="robots" content="${robots}">` : ''}
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
<link rel="icon" type="image/svg+xml" href="/houzeey.svg"><meta name="theme-color" content="#3bb54a">
${canonical && status !== 'gone' ? `<meta property="og:type" content="website"><meta property="og:site_name" content="Houzeey">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}"><meta property="og:locale" content="en_AU">
${image ? `<meta property="og:image" content="${esc(image)}"><meta name="twitter:image" content="${esc(image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}">` : ''}
${schema.map(jsonLd).join('\n')}
<style>${CSS}</style>
</head><body>
<header><div class="in"><a class="logo" href="${site}/"><img src="/houzeey.svg" alt="" width="30" height="30">HOUZEEY</a>
<nav><a href="${site}/buy">Buy</a><a class="hide" href="${site}/tours">Video tours</a><a href="${site}/sell">Sell</a></nav></div></header>
<main>${body}</main>
<footer><div class="in"><a href="${site}/buy">Homes for sale</a><a href="${site}/guides">Selling guides</a><a href="${site}/support">Support</a><a href="${site}/privacy">Privacy</a><a href="${site}/terms">Terms</a>
<p>Houzeey is Australia's private property marketplace: homes listed by the people who own them. Always get independent legal advice before signing a contract of sale.</p></div></footer>
</body></html>`
}

function sendPage(res, status, html, maxAge = 300) {
  res.status(status).set({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': status === 200 ? `public, max-age=${maxAge}` : 'public, max-age=60',
  }).send(html)
}

function notFound(res) {
  sendPage(res, 404, page({
    title: 'Home not found | Houzeey', description: 'This page could not be found on Houzeey.', robots: 'noindex',
    body: `<h1>We couldn't find that home</h1><p>It may not be published yet. <a href="${siteUrl()}/buy">See homes for sale</a>.</p>`,
  }))
}

function gone(res) {
  sendPage(res, 410, page({
    title: 'This home is no longer listed | Houzeey', description: 'This home is no longer listed on Houzeey.', robots: 'noindex', status: 'gone',
    body: `<h1>This home is no longer listed</h1><p>The owner has taken it off the market. <a href="${siteUrl()}/buy">See homes for sale</a>.</p>`,
  }))
}

// Matches the listing type to the schema.org type Google and AI tools understand.
function residenceType(t) {
  if (t === 'apartment' || t === 'unit') return 'Apartment'
  if (t === 'house') return 'SingleFamilyResidence'
  if (t === 'land' || t === 'rural') return 'Place'
  return 'House'
}

function postalAddress(l) {
  const street = visibleAddress(l)
  return {
    '@type': 'PostalAddress',
    ...(street ? { streetAddress: street } : {}),
    addressLocality: l.suburb, addressRegion: l.state, ...(l.postcode ? { postalCode: l.postcode } : {}), addressCountry: 'AU',
  }
}

function listingSchema(l, url, images) {
  const type = residenceType(l.property_type)
  const home = { '@type': type, name: l.title, address: postalAddress(l) }
  if (type !== 'Place') {
    if (l.beds) { home.numberOfBedrooms = l.beds; home.numberOfRooms = l.beds }
    if (l.baths) home.numberOfBathroomsTotal = l.baths
  }
  if (l.land_size) {
    home.additionalProperty = [{ '@type': 'PropertyValue', name: 'Land size', value: Number(l.land_size), unitCode: 'MTK', unitText: 'm²' }]
  }
  if (l.cars) {
    home.additionalProperty = [...(home.additionalProperty || []), { '@type': 'PropertyValue', name: 'Car spaces', value: l.cars }]
  }
  const offer = { '@type': 'Offer', url, priceCurrency: 'AUD', businessFunction: 'http://purl.org/goodrelations/v1#Sell' }
  if (l.status === 'sold') offer.availability = 'https://schema.org/SoldOut'
  else {
    offer.availability = 'https://schema.org/InStock'
    if (l.price_display === 'range' && l.price_max) {
      offer.priceSpecification = { '@type': 'PriceSpecification', minPrice: Number(l.price), maxPrice: Number(l.price_max), priceCurrency: 'AUD' }
    } else if (l.price_display !== 'contact') offer.price = Number(l.price)
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: l.title,
    description: String(l.description || '').trim() || summary(l),
    url,
    ...(images.length ? { image: images } : {}),
    datePosted: new Date(l.created_at).toISOString(),
    dateModified: new Date(l.updated_at || l.created_at).toISOString(),
    mainEntity: home,
    offers: offer,
  }
}

function breadcrumbs(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, ...(it.url ? { item: it.url } : {}) })),
  }
}

const paragraphs = text => String(text || '').split(/\n\s*\n|\r?\n/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('')

async function findListing(id) {
  const result = await pool.query(`
    SELECT l.*, (${PUBLIC_LISTING_SQL}) AS is_public
    FROM listings l JOIN users u ON u.id = l.user_id
    WHERE l.id = $1 AND l.type = 'sale'`, [id])
  return result.rows[0]
}

// GET /api/seo/homes/:state/:suburb/:slug: one listing's public page.
router.get('/homes/:state/:suburb/:slug', async (req, res) => {
  const id = String(req.params.slug).slice(-36)
  if (!isUuid(id)) return notFound(res)
  try {
    const l = await findListing(id)
    if (!l) return notFound(res)
    if (GONE.includes(l.status)) return gone(res)
    if (!l.is_public || ![...LIVE, 'sold'].includes(l.status)) return notFound(res)

    const site = siteUrl()
    const path = publicPath(l)
    if (req.originalUrl.split('?')[0] !== `/api/seo${path}`) return res.redirect(301, path)

    const url = `${site}${path}`
    const images = (await pool.query(
      'SELECT url FROM listing_images WHERE listing_id = $1 AND NOT is_private ORDER BY display_order LIMIT 20', [l.id],
    )).rows.map(r => r.url)

    let video = null
    if (l.status !== 'sold' && isBucketConfigured()) {
      const v = await pool.query("SELECT mp4_key, thumb_key FROM videos WHERE listing_id = $1 AND status = 'ready' ORDER BY created_at DESC LIMIT 1", [l.id])
      if (v.rowCount) {
        try { video = await createPlaybackUrls(v.rows[0].mp4_key, v.rows[0].thumb_key) } catch (error) { console.error('SEO video sign failed:', error.message) }
      }
    }

    const live = LIVE.includes(l.status)
    const street = visibleAddress(l)
    const where = [street, placeLine(l)].filter(Boolean).join(', ')
    const price = priceText(l)
    const title = `${l.title} | ${l.status === 'sold' ? 'Sold' : price}, ${l.suburb} ${l.state} | Houzeey`
    const description = summary(l)
    const stateUrl = `${site}/buy?state=${encodeURIComponent(l.state)}`
    const suburbUrl = `${site}${suburbPath(l.state, l.suburb)}`
    const factList = [typeLabel(l.property_type), ...facts(l)]
    const features = Array.isArray(l.features) ? l.features : []
    const interestUrl = `${site}/listing/${l.id}?interested=1`
    const status = l.status === 'sold' ? '<span class="pill sold">Sold</span>' : l.status === 'under_offer' ? '<span class="pill">Under offer</span>' : ''

    const body = `
<div class="crumbs"><a href="${site}/">Home</a> › <a href="${esc(stateUrl)}">${esc(l.state)}</a> › ${live ? `<a href="${esc(suburbUrl)}">${esc(l.suburb)}</a>` : esc(l.suburb)}</div>
<h1>${esc(l.title)}</h1>
<p class="where">${esc(where)}</p>
<p class="price">${esc(price)}${status}</p>
<ul class="facts">${factList.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
${images.length ? `<div class="gallery">${images.map((src, i) => `<img src="${esc(src)}" alt="${esc(`${l.title}, photo ${i + 1}`)}" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" width="800" height="600">`).join('')}</div>` : ''}
<div class="grid"><div>
${video ? `<h2>Video tour</h2><video controls playsinline preload="none" poster="${esc(video.thumbnailUrl || '')}" src="${esc(video.videoUrl)}"></video>` : ''}
<h2>About this home</h2>${paragraphs(l.description) || '<p>The owner has not added a description yet.</p>'}
${features.length ? `<h2>Features</h2><ul class="features">${features.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
</div><aside><div class="card">
${live && l.state === 'NSW' ? '<p class="note"><strong>Contract of sale available.</strong> Message the owner to ask for a copy.</p>' : ''}
${live ? `<h2>Interested in this home?</h2><p>Watch the video tour, then register your interest. The owner sees your buyer profile and can invite you to inspect.</p>
<a class="cta" href="${esc(interestUrl)}">Register your interest</a>
<p class="note">You'll sign in or create a Houzeey account first.</p>` : `<h2>This home has sold</h2><p><a href="${site}/buy">See homes for sale</a></p>`}
<p class="note">Listed privately by the owner on Houzeey. No agent.</p>
</div></aside></div>`

    const schema = [
      listingSchema(l, url, images),
      breadcrumbs([{ name: 'Home', url: `${site}/` }, { name: l.state, url: stateUrl }, { name: l.suburb, url: live ? suburbUrl : undefined }, { name: l.title }]),
    ]
    sendPage(res, 200, page({ title, description, canonical: url, image: images[0], body, schema }))
  } catch (error) {
    console.error('SEO listing page failed:', error)
    res.status(500).type('text/plain').send('Something went wrong. Please try again.')
  }
})

// GET /api/seo/homes/:state/:suburb: every home for sale in a suburb. Only exists while at least one is live.
router.get('/homes/:state/:suburb', async (req, res) => {
  const state = String(req.params.state).toLowerCase()
  const suburb = String(req.params.suburb).toLowerCase()
  if (!/^[a-z]{2,3}$/.test(state) || !/^[a-z0-9-]{1,100}$/.test(suburb)) return notFound(res)
  try {
    const { rows } = await pool.query(`
      SELECT l.*, (SELECT url FROM listing_images WHERE listing_id = l.id AND NOT is_private ORDER BY display_order LIMIT 1) AS primary_image
      FROM listings l JOIN users u ON u.id = l.user_id
      WHERE l.status IN ('active', 'under_offer') AND ${PUBLIC_LISTING_SQL}
        AND lower(l.state) = $1 AND ${SUBURB_SLUG_SQL('l.suburb')} = $2
      ORDER BY l.created_at DESC LIMIT 200`, [state, suburb])
    if (!rows.length) return notFound(res)

    const site = siteUrl()
    const path = suburbPath(rows[0].state, rows[0].suburb)
    if (req.originalUrl.split('?')[0] !== `/api/seo${path}`) return res.redirect(301, path)
    const url = `${site}${path}`
    const name = `${rows[0].suburb}, ${rows[0].state}`
    const count = plural(rows.length, 'home')
    const title = `Homes for sale by owner in ${name} | Houzeey`
    const description = `${count} for sale privately by their owners in ${name}. Watch video tours, see the price and register your interest on Houzeey.`

    const body = `
<div class="crumbs"><a href="${site}/">Home</a> › <a href="${site}/buy?state=${encodeURIComponent(rows[0].state)}">${esc(rows[0].state)}</a> › ${esc(rows[0].suburb)}</div>
<h1>Homes for sale by owner in ${esc(name)}</h1>
<p class="where">${esc(count)} listed privately by their owners. No agents.</p>
<ul class="list">${rows.map((l, i) => `<li><a href="${esc(publicPath(l))}">
${l.primary_image ? `<img src="${esc(l.primary_image)}" alt="${esc(l.title)}" ${i < 3 ? '' : 'loading="lazy"'} decoding="async" width="400" height="300">` : ''}
<div class="b"><strong>${esc(priceText(l))}${l.status === 'under_offer' ? ' · Under offer' : ''}</strong>${esc(l.title)}<br><span class="note">${esc([visibleAddress(l) || streetName(l.address), typeLabel(l.property_type), ...facts(l).slice(0, 3)].filter(Boolean).join(' · '))}</span></div></a></li>`).join('')}</ul>`

    const schema = [
      { '@context': 'https://schema.org', '@type': 'ItemList', name: title, itemListElement: rows.map((l, i) => ({ '@type': 'ListItem', position: i + 1, url: `${site}${publicPath(l)}`, name: l.title })) },
      breadcrumbs([{ name: 'Home', url: `${site}/` }, { name: rows[0].state, url: `${site}/buy?state=${encodeURIComponent(rows[0].state)}` }, { name: rows[0].suburb }]),
    ]
    sendPage(res, 200, page({ title, description, canonical: url, image: rows[0].primary_image, body, schema }))
  } catch (error) {
    console.error('SEO suburb page failed:', error)
    res.status(500).type('text/plain').send('Something went wrong. Please try again.')
  }
})

// Public website pages that should always be in the sitemap.
const STATIC_PAGES = ['/', '/buy', '/tours', '/guides', '/support', '/terms', '/privacy']

// GET /api/seo/sitemap.xml: every public page, rebuilt on each request so it is always current.
router.get('/sitemap.xml', async (_req, res) => {
  try {
    const site = siteUrl()
    const { rows } = await pool.query(`
      SELECT l.id, l.address, l.suburb, l.state, l.status, l.updated_at, l.created_at
      FROM listings l JOIN users u ON u.id = l.user_id
      WHERE l.status IN ('active', 'under_offer', 'sold') AND ${PUBLIC_LISTING_SQL}
      ORDER BY l.created_at DESC LIMIT 45000`)
    const suburbs = new Map()
    for (const l of rows) {
      if (!LIVE.includes(l.status)) continue
      const key = suburbPath(l.state, l.suburb)
      const at = new Date(l.updated_at || l.created_at)
      if (!suburbs.has(key) || suburbs.get(key) < at) suburbs.set(key, at)
    }
    const entry = (loc, lastmod) => `<url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${lastmod.toISOString()}</lastmod>` : ''}</url>`
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${STATIC_PAGES.map(p => entry(`${site}${p}`)).join('\n')}
${[...suburbs].map(([p, at]) => entry(`${site}${p}`, at)).join('\n')}
${rows.map(l => entry(`${site}${publicPath(l)}`, new Date(l.updated_at || l.created_at))).join('\n')}
</urlset>`
    res.set({ 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=600' }).send(xml)
  } catch (error) {
    console.error('Sitemap failed:', error)
    res.status(500).type('text/plain').send('Sitemap unavailable')
  }
})

// GET /api/seo/meta/:id: link-preview details for the app's own /listing/:id page,
// so older shared links also show the photo and price and point Google at the public page.
router.get('/meta/:id', async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Not found' })
  try {
    const l = await findListing(req.params.id)
    if (!l || !l.is_public || ![...LIVE, 'sold'].includes(l.status)) return res.status(404).json({ error: 'Not found' })
    const image = (await pool.query(
      'SELECT url FROM listing_images WHERE listing_id = $1 AND NOT is_private ORDER BY display_order LIMIT 1', [l.id],
    )).rows[0]?.url || null
    res.set('Cache-Control', 'public, max-age=300').json({
      canonical: `${siteUrl()}${publicPath(l)}`,
      title: `${l.title} | ${priceText(l)}, ${l.suburb} ${l.state} | Houzeey`,
      description: summary(l),
      image,
    })
  } catch (error) {
    console.error('SEO meta failed:', error)
    res.status(500).json({ error: 'Failed' })
  }
})


export default router
