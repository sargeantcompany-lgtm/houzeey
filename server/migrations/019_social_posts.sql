-- No paid ads. Every new live listing gets a post for Houzeey's Facebook and Instagram pages,
-- and listings unlocked by a second confirmed share go in a weekly "new in nearby suburbs" post.
-- Posts are saved to Buffer as drafts for an admin to approve, or posted by hand from the admin page.
CREATE TABLE IF NOT EXISTS social_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind VARCHAR(20) NOT NULL,                 -- listing | weekly
  listing_id UUID REFERENCES listings(id) ON DELETE CASCADE,
  week_of DATE,                              -- weekly posts: the Monday (Brisbane time)
  state VARCHAR(10),                         -- weekly posts: one per state
  text TEXT NOT NULL,
  image_url TEXT,
  link TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'queued', -- queued | drafted | failed | done | skipped
  buffer_post_ids TEXT[] NOT NULL DEFAULT '{}',
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_social_posts_listing ON social_posts(listing_id) WHERE kind = 'listing';
CREATE UNIQUE INDEX IF NOT EXISTS uq_social_posts_weekly ON social_posts(week_of, state) WHERE kind = 'weekly';
CREATE INDEX IF NOT EXISTS idx_social_posts_status ON social_posts(status, created_at);

-- Which listings each weekly post featured, so a home is only featured once.
CREATE TABLE IF NOT EXISTS social_post_listings (
  post_id UUID NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, listing_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_social_post_listings_listing ON social_post_listings(listing_id);
