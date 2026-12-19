-- Buyer's agents added in bulk by an admin (from agents' own published business details),
-- as well as those who sign up themselves. Licence is optional for added agents.
ALTER TABLE buyer_agents ALTER COLUMN licence DROP NOT NULL;
ALTER TABLE buyer_agents ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'signup'; -- signup | admin
ALTER TABLE buyer_agents ADD COLUMN IF NOT EXISTS source_note VARCHAR(255);
