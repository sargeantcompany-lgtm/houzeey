// GET /api/feeds/listings.json: every public listing in one clean format, ready for a
// Google or AI listings feed if one opens in Australia. Admin only for now.
import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'
import { PUBLIC_LISTING_SQL, publicUrl, visibleAddress } from '../publicListing.js'

const router = Router()

router.get('/listings.json', requireAuth, async (req, res) => {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'Admin access required' })
  try {
    const { rows } = await pool.query(`
      SELECT l.*, COALESCE((SELECT array_agg(url ORDER BY display_order) FROM listing_images
        WHERE listing_id = l.id AND NOT is_private), '{}') AS images
      FROM listings l JOIN users u ON u.id = l.user_id
      WHERE l.status IN ('active', 'under_offer', 'sold') AND ${PUBLIC_LISTING_SQL}
      ORDER BY l.created_at DESC`)
    const listings = rows.map(l => {
      const sold = l.status === 'sold'
      const showPrice = !sold && l.price_display !== 'contact'
      return {
        id: l.id,
        url: publicUrl(l),
        status: l.status,
        price: showPrice ? {
          currency: 'AUD',
          amount: l.price_display === 'range' ? null : Number(l.price),
          min: l.price_display === 'range' ? Number(l.price) : null,
          max: l.price_display === 'range' ? Number(l.price_max) : null,
          display: l.price_display,
        } : null,
        address: {
          street: visibleAddress(l) || null,
          full_address_shown: Boolean(l.show_address),
          suburb: l.suburb, state: l.state, postcode: l.postcode, country: 'AU',
        },
        property: {
          type: l.property_type, title: l.title, description: l.description,
          bedrooms: l.beds, bathrooms: l.baths, car_spaces: l.cars, land_size_m2: l.land_size,
          features: l.features || [],
        },
        photos: l.images,
        dates: { listed: l.created_at, updated: l.updated_at },
      }
    })
    res.set('Cache-Control', 'private, no-store').json({ generated_at: new Date().toISOString(), count: listings.length, listings })
  } catch (error) {
    console.error('Listings feed failed:', error)
    res.status(500).json({ error: 'Could not build the feed' })
  }
})

export default router
