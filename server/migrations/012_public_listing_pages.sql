-- Public listing pages: the owner chooses whether the house number is shown.
-- Off by default, so only the street and suburb are public unless the owner opts in.
ALTER TABLE listings ADD COLUMN IF NOT EXISTS show_address BOOLEAN NOT NULL DEFAULT FALSE;
