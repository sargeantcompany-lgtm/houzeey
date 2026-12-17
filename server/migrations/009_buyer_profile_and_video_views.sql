-- Buyer profile answers sellers can see, and who has watched each listing's video tour.
-- Additive only.

ALTER TABLE users ADD COLUMN IF NOT EXISTS buyer_finance VARCHAR(20)
  CHECK (buyer_finance IN ('cash', 'pre_approved', 'arranging'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS buyer_settle VARCHAR(10)
  CHECK (buyer_settle IN ('30', '60', '90'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS buyer_sell_first BOOLEAN;

-- Buyers must watch a listing's video tour before booking an inspection.
CREATE TABLE IF NOT EXISTS listing_video_views (
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  watched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (listing_id, user_id)
);
