-- Buyers can say they're interested in a home, and sellers can add live (online) open homes.
-- Additive only.

CREATE TABLE IF NOT EXISTS listing_interest (
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Set when the buyer takes their interest back. Kept so turning it on again doesn't email the seller twice.
  withdrawn_at TIMESTAMPTZ,
  PRIMARY KEY (listing_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_listing_interest_user ON listing_interest(user_id);

CREATE TABLE IF NOT EXISTS live_open_homes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL,
  url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_live_open_homes_listing ON live_open_homes(listing_id, starts_at);
