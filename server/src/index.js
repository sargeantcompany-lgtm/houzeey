import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import rateLimit from 'express-rate-limit'
import pool from './db.js'
import authRoutes from './routes/auth.js'
import listingRoutes from './routes/listings.js'
import messageRoutes from './routes/messages.js'
import userRoutes from './routes/users.js'
import savedRoutes from './routes/saved.js'
import reviewRoutes from './routes/reviews.js'
import identityRoutes from './routes/identity.js'
import inspectionRoutes from './routes/inspections.js'
import offerRoutes from './routes/offers.js'
import settlementRoutes from './routes/settlement.js'
import adminRoutes from './routes/admin.js'
import marketingRoutes from './routes/marketing.js'
import notificationRoutes from './routes/notifications.js'
import supportRoutes from './routes/support.js'
import solicitorReviewRoutes from './routes/solicitorReviews.js'
import videoRoutes from './routes/videos.js'
import socialRoutes from './routes/social.js'
import { checkEmailConnection } from './email.js'
import idCheckRoutes, { diditWebhook } from './routes/idCheck.js'
import seoRoutes from './routes/seo.js'
import feedRoutes from './routes/feeds.js'
import { checkIds } from './middleware/ids.js'
import { runMigrations } from './migrations.js'
import { createDownloadUrl } from './services/videoStorage.js'
import { isValidDocumentSignature } from './services/imageStorage.js'

dotenv.config()

async function initDb() {
  await pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(50) NOT NULL DEFAULT 'buyer',
      verified BOOLEAN DEFAULT FALSE,
      avatar_url TEXT,
      is_admin BOOLEAN DEFAULT FALSE,
      trust_score INTEGER DEFAULT 0,
      phone VARCHAR(50),
      bio TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Add columns if they don't exist yet (safe for existing DBs)
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT FALSE;`)
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS trust_score INTEGER DEFAULT 0;`)
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(50);`)
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS listings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      type VARCHAR(20) NOT NULL,
      property_type VARCHAR(50),
      title VARCHAR(255),
      address TEXT,
      suburb VARCHAR(100),
      state VARCHAR(50),
      postcode VARCHAR(10),
      beds INTEGER,
      baths INTEGER,
      cars INTEGER,
      land_size INTEGER,
      description TEXT,
      price NUMERIC(12,2),
      price_display VARCHAR(20) DEFAULT 'exact',
      price_max NUMERIC(12,2),
      status VARCHAR(20) DEFAULT 'active',
      views INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS listing_images (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id UUID REFERENCES listings(id) ON DELETE CASCADE,
      url TEXT,
      data TEXT,
      mimetype VARCHAR(50),
      display_order INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)
  await pool.query(`ALTER TABLE listing_images ADD COLUMN IF NOT EXISTS data TEXT;`)
  await pool.query(`ALTER TABLE listing_images ADD COLUMN IF NOT EXISTS mimetype VARCHAR(50);`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS solicitor_reviews (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      solicitor_name VARCHAR(255) NOT NULL,
      solicitor_firm VARCHAR(255) NOT NULL,
      solicitor_email VARCHAR(255) NOT NULL,
      solicitor_phone VARCHAR(50),
      registration_number VARCHAR(100) NOT NULL,
      registration_state VARCHAR(3) NOT NULL,
      token_hash VARCHAR(64) UNIQUE NOT NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      reviewer_name VARCHAR(255),
      reviewer_registration_number VARCHAR(100),
      notes TEXT,
      expires_at TIMESTAMPTZ NOT NULL,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_solicitor_reviews_listing ON solicitor_reviews(listing_id, created_at DESC);`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id UUID REFERENCES listings(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversation_participants (
      conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (conversation_id, user_id)
    );`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id UUID REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      read BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS leases (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID REFERENCES users(id),
      landlord_id UUID REFERENCES users(id),
      listing_id UUID REFERENCES listings(id),
      monthly_amount NUMERIC(10,2),
      due_day INTEGER DEFAULT 1,
      start_date DATE,
      end_date DATE,
      status VARCHAR(20) DEFAULT 'active',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      lease_id UUID REFERENCES leases(id),
      user_id UUID REFERENCES users(id),
      listing_id UUID REFERENCES listings(id),
      amount NUMERIC(10,2) NOT NULL,
      method VARCHAR(50) DEFAULT 'card',
      status VARCHAR(20) DEFAULT 'paid',
      receipt_id VARCHAR(50),
      due_date DATE,
      paid_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS saved_listings (
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      listing_id UUID REFERENCES listings(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (user_id, listing_id)
    );`)

  // Identity verification
  await pool.query(`
    CREATE TABLE IF NOT EXISTS identity_verifications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      document_type VARCHAR(50),
      document_url TEXT,
      selfie_url TEXT,
      status VARCHAR(20) DEFAULT 'pending',
      reviewed_by UUID REFERENCES users(id),
      reviewed_at TIMESTAMPTZ,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Reviews
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reviews (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      reviewer_id UUID REFERENCES users(id) ON DELETE CASCADE,
      reviewee_id UUID REFERENCES users(id) ON DELETE CASCADE,
      listing_id UUID REFERENCES listings(id) ON DELETE SET NULL,
      rating INTEGER CHECK (rating BETWEEN 1 AND 5),
      comment TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Inspection slots + bookings
  await pool.query(`
    CREATE TABLE IF NOT EXISTS inspection_slots (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id UUID REFERENCES listings(id) ON DELETE CASCADE,
      datetime TIMESTAMPTZ NOT NULL,
      is_booked BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS inspections (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      slot_id UUID REFERENCES inspection_slots(id),
      listing_id UUID REFERENCES listings(id) ON DELETE CASCADE,
      owner_id UUID REFERENCES users(id),
      booker_id UUID REFERENCES users(id),
      datetime TIMESTAMPTZ NOT NULL,
      status VARCHAR(20) DEFAULT 'confirmed',
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Offers
  await pool.query(`
    CREATE TABLE IF NOT EXISTS offers (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id UUID REFERENCES listings(id) ON DELETE CASCADE,
      buyer_id UUID REFERENCES users(id),
      seller_id UUID REFERENCES users(id),
      agent_id UUID REFERENCES users(id),
      offer_price NUMERIC(12,2) NOT NULL,
      settlement_date DATE,
      finance_clause BOOLEAN DEFAULT FALSE,
      finance_days INTEGER,
      building_inspection BOOLEAN DEFAULT FALSE,
      building_days INTEGER,
      deposit_amount NUMERIC(12,2),
      deposit_due_days INTEGER DEFAULT 7,
      inclusions TEXT,
      exclusions TEXT,
      conditions TEXT,
      status VARCHAR(20) DEFAULT 'pending',
      current_offer_by VARCHAR(10) DEFAULT 'buyer',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS offer_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      offer_id UUID REFERENCES offers(id) ON DELETE CASCADE,
      made_by UUID REFERENCES users(id),
      made_by_role VARCHAR(10),
      offer_price NUMERIC(12,2),
      settlement_date DATE,
      finance_clause BOOLEAN,
      building_inspection BOOLEAN,
      conditions TEXT,
      note TEXT,
      action VARCHAR(20),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Settlement milestones
  await pool.query(`
    CREATE TABLE IF NOT EXISTS settlement_milestones (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      offer_id UUID REFERENCES offers(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      description TEXT,
      due_date DATE,
      completed BOOLEAN DEFAULT FALSE,
      completed_at TIMESTAMPTZ,
      completed_by UUID REFERENCES users(id),
      sort_order INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Rental applications
  await pool.query(`
    CREATE TABLE IF NOT EXISTS rental_applications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id UUID REFERENCES listings(id) ON DELETE CASCADE,
      tenant_id UUID REFERENCES users(id),
      landlord_id UUID REFERENCES users(id),
      employer_name VARCHAR(255),
      employer_contact VARCHAR(255),
      employment_type VARCHAR(50),
      annual_income NUMERIC(12,2),
      reference1_name VARCHAR(255),
      reference1_phone VARCHAR(50),
      reference1_relation VARCHAR(100),
      reference2_name VARCHAR(255),
      reference2_phone VARCHAR(50),
      reference2_relation VARCHAR(100),
      id_document_url TEXT,
      current_address TEXT,
      current_rent NUMERIC(10,2),
      rental_history TEXT,
      num_occupants INTEGER DEFAULT 1,
      pets BOOLEAN DEFAULT FALSE,
      pet_description TEXT,
      message TEXT,
      move_in_date DATE,
      status VARCHAR(20) DEFAULT 'pending',
      landlord_notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Notifications
  await pool.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      type VARCHAR(50) DEFAULT 'system',
      title VARCHAR(255) NOT NULL,
      body TEXT,
      link TEXT,
      read BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Password reset tokens
  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      token VARCHAR(128) UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Support tickets
  await pool.query(`
    CREATE TABLE IF NOT EXISTS support_tickets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      type VARCHAR(50) DEFAULT 'general',
      subject VARCHAR(255) NOT NULL,
      description TEXT NOT NULL,
      related_id UUID,
      status VARCHAR(20) DEFAULT 'open',
      admin_response TEXT,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Audit log
  await pool.query(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      action VARCHAR(100) NOT NULL,
      entity_type VARCHAR(50),
      entity_id UUID,
      meta JSONB,
      ip_address VARCHAR(64),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Marketing contacts
  await pool.query(`
    CREATE TABLE IF NOT EXISTS contacts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email VARCHAR(255) UNIQUE NOT NULL,
      name VARCHAR(255),
      phone VARCHAR(50),
      type VARCHAR(50) DEFAULT 'general',
      source VARCHAR(100),
      subscribed BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  // Email / SMS campaigns
  await pool.query(`
    CREATE TABLE IF NOT EXISTS campaigns (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name VARCHAR(255) NOT NULL,
      subject VARCHAR(500) NOT NULL,
      body TEXT NOT NULL,
      type VARCHAR(20) DEFAULT 'email',
      filter_type VARCHAR(50) DEFAULT 'all',
      status VARCHAR(20) DEFAULT 'draft',
      sent_count INTEGER DEFAULT 0,
      failed_count INTEGER DEFAULT 0,
      created_by UUID REFERENCES users(id),
      sent_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );`)

  await runMigrations()
  console.log('Database tables ready')
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const PORT = process.env.PORT || 3001

// Railway (and most hosts) sit behind one proxy hop. Without this, every visitor
// shares the proxy's IP and therefore one rate-limit bucket.
app.set('trust proxy', 1)

// Rate limiting
// Strict limit only for credential attempts (login, register, password reset).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  skip: req => req.method === 'GET' || ['/me', '/logout'].includes(req.path),
  message: { error: 'Too many attempts, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
})

// General per-visitor limit. Image redirects and health checks are excluded so a
// page full of listing photos doesn't use up a visitor's allowance.
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1500,
  skip: req => req.path.startsWith('/api/images/') || req.path.startsWith('/api/seo/') || req.path === '/health',
  message: { error: 'Too many requests, please slow down.' },
  standardHeaders: true,
  legacyHeaders: false,
})

// CLIENT_URL may list several origins separated by commas (e.g. www and apex domains).
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map(origin => origin.trim().replace(/\/$/, ''))
  .filter(Boolean)
  // The iPhone and Android apps (Capacitor) load the site from these local origins.
  .concat(['capacitor://localhost', 'https://localhost', 'http://localhost'])

app.use(cors({
  origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
  credentials: true,
}))

app.use(generalLimiter)

// Public listing pages and the sitemap. Most requests come through the website's server
// (one IP, which caches them), so they get their own, larger allowance.
const seoLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 6000, standardHeaders: true, legacyHeaders: false })
app.use('/api/seo', seoLimiter, seoRoutes)

// Didit's webhook needs the exact bytes to check its signature, so it is read before the JSON parser.
app.post('/api/webhooks/didit', express.raw({ type: '*/*', limit: '2mb' }), diditWebhook)

app.use(express.json())
app.use(express.urlencoded({ extended: true }))

const uploadDir = path.join(__dirname, '../../', process.env.UPLOAD_DIR || 'uploads')
app.use('/uploads', express.static(uploadDir))

// Routes
app.use('/api/auth', authLimiter, authRoutes)
app.use('/api/listings', listingRoutes)
app.use('/api/conversations', messageRoutes)
app.use('/api/users', userRoutes)
app.use('/api/saved', savedRoutes)
app.use('/api/reviews', reviewRoutes)
app.use('/api/identity', identityRoutes)
app.use('/api/id-check', idCheckRoutes)
app.use('/api/inspections', inspectionRoutes)
app.use('/api/offers', offerRoutes)
app.use('/api/settlement', settlementRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/marketing', marketingRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/support', supportRoutes)
app.use('/api/solicitor-reviews', solicitorReviewRoutes)
app.use('/api/videos', videoRoutes)
app.use('/api/social', socialRoutes)
app.use('/api/feeds', feedRoutes)

checkIds(app, 'id')

// Listing photos and avatars
app.get('/api/images/:id', async (req, res) => {
  try {
    const result = await pool.query('SELECT data, mimetype, storage_key, is_private FROM listing_images WHERE id = $1', [req.params.id])
    if (result.rows.length === 0) return res.status(404).end()
    const { data, mimetype, storage_key: storageKey, is_private: isPrivate } = result.rows[0]
    if (isPrivate) return res.status(404).end()
    if (storageKey) {
      // Bucket-stored image: redirect to a short-lived signed URL so bytes never pass through the API.
      const signedUrl = await createDownloadUrl(storageKey, mimetype)
      res.setHeader('Cache-Control', 'private, max-age=3000')
      return res.redirect(302, signedUrl)
    }
    if (!data) return res.status(404).end()
    res.setHeader('Content-Type', mimetype || 'image/jpeg')
    res.setHeader('Cache-Control', 'public, max-age=31536000')
    res.send(Buffer.from(data, 'base64'))
  } catch {
    res.status(500).end()
  }
})

// Identity documents. Only the admin panel is given these links, and they expire after 15 minutes.
app.get('/api/documents/:id', async (req, res) => {
  try {
    if (!isValidDocumentSignature(req.params.id, req.query.expires, req.query.sig)) {
      return res.status(404).json({ error: 'This document link is not valid or has expired. Reload the admin page.' })
    }
    const result = await pool.query('SELECT data, mimetype, storage_key FROM private_documents WHERE id = $1', [req.params.id])
    if (!result.rowCount) return res.status(404).json({ error: 'Document not found' })
    const { data, mimetype, storage_key: storageKey } = result.rows[0]
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    if (storageKey) return res.redirect(302, await createDownloadUrl(storageKey, mimetype, 5 * 60))
    res.setHeader('Content-Type', mimetype)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.send(Buffer.from(data, 'base64'))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Could not open the document' })
  }
})

app.get('/health', (_, res) => res.json({ status: 'ok', service: 'houzeey-api' }))
app.use((_, res) => res.status(404).json({ error: 'Not found' }))
app.use((err, _, res, __) => {
  // Upload limits (file too big, too many files) are the sender's to fix, not a server fault.
  const status = err.name === 'MulterError' ? 400 : err.status || 500
  if (status >= 500) console.error(err)
  const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be smaller than 20 MB.' : err.message
  res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : message })
})

// After a deploy or restart the database can take a while to become reachable.
// Keep trying for up to 90 seconds instead of crashing on the first attempt.
async function waitForDatabase() {
  const deadline = Date.now() + 90_000
  for (;;) {
    try {
      await pool.query('SELECT 1')
      return
    } catch (err) {
      if (Date.now() > deadline) throw err
      console.warn(`Database not reachable yet (${err.code || err.message}). Retrying…`)
      await new Promise(resolve => setTimeout(resolve, 3000))
    }
  }
}

waitForDatabase()
  .then(initDb)
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Houzeey API running on port ${PORT}`)
      checkEmailConnection()
    })
  })
  .catch(err => {
    console.error('Failed to initialise database:', err)
    process.exit(1)
  })
