-- Phase 3: getting buyers. Listing codes, share to unlock, buyer's agents, buyer emails, ad queue, Smart Match.

-- 3a. A short code for each listing, like HZ-4821, used in social posts.
ALTER TABLE listings ADD COLUMN IF NOT EXISTS code VARCHAR(12);
CREATE UNIQUE INDEX IF NOT EXISTS idx_listings_code ON listings(code);
DO $$
DECLARE r RECORD; c TEXT;
BEGIN
  FOR r IN SELECT id FROM listings WHERE code IS NULL LOOP
    LOOP
      c := 'HZ-' || (1000 + floor(random() * 9000))::int;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM listings WHERE code = c);
    END LOOP;
    UPDATE listings SET code = c WHERE id = r.id;
  END LOOP;
END $$;

-- 3a. The owner says "I've shared" with a link to their post; an admin confirms or rejects it.
CREATE TABLE IF NOT EXISTS listing_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_url TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  reason TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (listing_id, post_url)
);
CREATE INDEX IF NOT EXISTS idx_listing_shares_status ON listing_shares(status, created_at);

-- What each confirmed share unlocked, and when (1 = buyer's agents, 2 = wider ad area, 3 = buyer emails).
CREATE TABLE IF NOT EXISTS listing_unlocks (
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  level SMALLINT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  emails_sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (listing_id, level)
);

-- 3b. Buyer's agents who want to hear about new private listings in their areas. An admin approves each one.
CREATE TABLE IF NOT EXISTS buyer_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  agency VARCHAR(255) NOT NULL,
  licence VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  phone VARCHAR(50),
  states TEXT[] NOT NULL DEFAULT '{}',
  areas TEXT[] NOT NULL DEFAULT '{}', -- suburbs (lower case) or postcodes
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  unsubscribe_token VARCHAR(64) NOT NULL UNIQUE,
  unsubscribed_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3c/3e. Buyers choose "Email me homes that match". Each user gets a private unsubscribe token.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_matches BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_matches_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS unsubscribe_token VARCHAR(64)
  DEFAULT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
UPDATE users SET unsubscribe_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') WHERE unsubscribe_token IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_unsubscribe_token ON users(unsubscribe_token);

-- 3e. Smart Match saved searches.
CREATE TABLE IF NOT EXISTS saved_searches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120),
  state VARCHAR(3),
  areas TEXT[] NOT NULL DEFAULT '{}', -- suburbs (lower case) or postcodes; empty = anywhere in the state
  min_price NUMERIC,
  max_price NUMERIC,
  min_beds INTEGER,
  min_baths INTEGER,
  property_types TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saved_searches_user ON saved_searches(user_id);

-- Who has already been told about which listing, so nobody gets the same home twice.
CREATE TABLE IF NOT EXISTS listing_alerts_sent (
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emailed BOOLEAN NOT NULL DEFAULT FALSE,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (listing_id, user_id)
);

-- 3d. Ads Adam launches himself in Meta. Level 1 = the normal area, level 2 = the wider area.
CREATE TABLE IF NOT EXISTS listing_ads (
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  level SMALLINT NOT NULL,
  launched_on DATE NOT NULL,
  launched_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (listing_id, level)
);
