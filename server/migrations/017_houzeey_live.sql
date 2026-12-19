-- Houzeey Live: owners stream from their phone's browser (Cloudflare Stream, WebRTC),
-- invited verified buyers watch and chat inside Houzeey. Live chat can be moderated.
ALTER TABLE live_open_homes ALTER COLUMN url DROP NOT NULL;
ALTER TABLE live_open_homes ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'link';
ALTER TABLE live_open_homes ADD COLUMN IF NOT EXISTS live_status TEXT NOT NULL DEFAULT 'scheduled';
ALTER TABLE live_open_homes ADD COLUMN IF NOT EXISTS cf_input_uid TEXT;
ALTER TABLE live_open_homes ADD COLUMN IF NOT EXISTS cf_publish_url TEXT;
ALTER TABLE live_open_homes ADD COLUMN IF NOT EXISTS cf_play_url TEXT;
ALTER TABLE live_open_homes ADD COLUMN IF NOT EXISTS went_live_at TIMESTAMPTZ;
ALTER TABLE live_open_homes ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS live_chat (
  id BIGSERIAL PRIMARY KEY,
  live_id UUID NOT NULL REFERENCES live_open_homes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_live_chat_live ON live_chat(live_id, id);

-- An owner can block a buyer from watching and chatting in their live open homes.
CREATE TABLE IF NOT EXISTS listing_live_blocks (
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (listing_id, user_id)
);
