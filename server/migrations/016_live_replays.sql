-- Phase 4: the owner can add a replay link after a live open home (recording on Zoom, YouTube, Google Drive, etc).
ALTER TABLE live_open_homes ADD COLUMN IF NOT EXISTS replay_url TEXT;
