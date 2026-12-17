-- Inspections become requests the owner confirms, owners can ask their own questions,
-- and live open homes are by invitation. Additive only.

-- Up to 5 questions the owner wants answered before an inspection.
ALTER TABLE listings ADD COLUMN IF NOT EXISTS inspection_questions JSONB NOT NULL DEFAULT '[]';

-- The buyer's answers, stored with the question text: [{ "q": "...", "a": "..." }].
-- status: requested (waiting for the owner), confirmed, declined. Existing bookings stay confirmed.
ALTER TABLE inspections ADD COLUMN IF NOT EXISTS answers JSONB NOT NULL DEFAULT '[]';
CREATE INDEX IF NOT EXISTS idx_inspections_listing_status ON inspections(listing_id, status);

CREATE TABLE IF NOT EXISTS live_open_home_invites (
  live_id UUID NOT NULL REFERENCES live_open_homes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (live_id, user_id)
);
