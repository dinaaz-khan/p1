-- Add enhanced bicycle fields for Phase 2
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS brand text;
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS model text;
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS bicycle_type text CHECK (bicycle_type IN ('road','mountain','hybrid','city','electric','folding','cargo','other'));
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS description text CHECK (length(trim(description)) BETWEEN 0 AND 2000);
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS condition text CHECK (condition IN ('excellent','good','fair','poor'));
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS images jsonb DEFAULT '[]'::jsonb;
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS hourly_price numeric(10,2) CHECK (hourly_price >= 0);
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS daily_price numeric(10,2) CHECK (daily_price >= 0);
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS pickup_location text;
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS availability_schedule jsonb DEFAULT '{}'::jsonb;
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS rental_conditions text CHECK (length(trim(rental_conditions)) BETWEEN 0 AND 2000);

-- Add indexes for user-owned bicycle queries
CREATE INDEX IF NOT EXISTS bicycles_type_idx ON bicycles(bicycle_type) WHERE bicycle_type IS NOT NULL;
CREATE INDEX IF NOT EXISTS bicycles_price_idx ON bicycles(hourly_price, daily_price) WHERE hourly_price IS NOT NULL OR daily_price IS NOT NULL;
