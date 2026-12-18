-- Quick ID check through Didit, alongside Houzeey's own upload-and-review check.
-- We keep only the session id, the status, the method and dates. No ID images,
-- document numbers or selfies are copied from Didit.

ALTER TABLE identity_verifications ADD COLUMN IF NOT EXISTS method VARCHAR(10) NOT NULL DEFAULT 'upload'
  CHECK (method IN ('upload', 'didit'));
ALTER TABLE identity_verifications ADD COLUMN IF NOT EXISTS didit_session_id UUID UNIQUE;
-- Didit's own status word, e.g. "In Review" or "Abandoned", so we can explain it to the user.
ALTER TABLE identity_verifications ADD COLUMN IF NOT EXISTS provider_status VARCHAR(30);
-- When Didit last changed the session, to ignore webhooks that arrive out of order.
ALTER TABLE identity_verifications ADD COLUMN IF NOT EXISTS provider_updated_at TIMESTAMPTZ;
