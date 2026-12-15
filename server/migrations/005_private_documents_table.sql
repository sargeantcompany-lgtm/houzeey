-- Identity documents get their own table, away from listing photos. They are only ever
-- served to admins, through short-lived signed links.
CREATE TABLE IF NOT EXISTS private_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL,
  storage_key TEXT,
  data TEXT,
  mimetype VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (storage_key IS NOT NULL OR data IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_private_documents_user ON private_documents(user_id);

ALTER TABLE identity_verifications ADD COLUMN IF NOT EXISTS document_id UUID REFERENCES private_documents(id) ON DELETE SET NULL;
ALTER TABLE identity_verifications ADD COLUMN IF NOT EXISTS selfie_id UUID REFERENCES private_documents(id) ON DELETE SET NULL;

-- Move documents that were stored alongside listing photos, keeping their ids.
INSERT INTO private_documents (id, user_id, kind, storage_key, data, mimetype, created_at)
SELECT DISTINCT ON (li.id) li.id, iv.user_id,
  CASE WHEN iv.selfie_url LIKE '%/api/images/' || li.id::text THEN 'selfie' ELSE 'document' END,
  li.storage_key, li.data, COALESCE(li.mimetype, 'image/jpeg'), li.created_at
FROM listing_images li
JOIN identity_verifications iv
  ON iv.document_url LIKE '%/api/images/' || li.id::text
  OR iv.selfie_url LIKE '%/api/images/' || li.id::text
WHERE iv.user_id IS NOT NULL AND (li.storage_key IS NOT NULL OR li.data IS NOT NULL)
ON CONFLICT (id) DO NOTHING;

UPDATE identity_verifications iv SET document_id = pd.id
FROM private_documents pd WHERE iv.document_url LIKE '%/api/images/' || pd.id::text;
UPDATE identity_verifications iv SET selfie_id = pd.id
FROM private_documents pd WHERE iv.selfie_url LIKE '%/api/images/' || pd.id::text;

DELETE FROM listing_images li USING private_documents pd WHERE li.id = pd.id;
