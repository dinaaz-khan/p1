-- Bicycle listings table for peer-to-peer rentals (Phase 5)
CREATE TABLE IF NOT EXISTS bicycle_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bicycle_id uuid NOT NULL REFERENCES bicycles(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','active','paused','expired')),
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  hourly_price numeric(10,2) CHECK (hourly_price >= 0),
  daily_price numeric(10,2) CHECK (daily_price >= 0),
  pickup_location text NOT NULL CHECK (length(trim(pickup_location)) BETWEEN 3 AND 500),
  availability_schedule jsonb DEFAULT '{}'::jsonb,
  rental_conditions text CHECK (length(trim(rental_conditions)) BETWEEN 0 AND 2000),
  total_earnings numeric(10,2) DEFAULT 0 CHECK (total_earnings >= 0),
  total_rentals integer DEFAULT 0 CHECK (total_rentals >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(bicycle_id)
);

CREATE OR REPLACE FUNCTION check_listing_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  bike_owner uuid;
  bike_type text;
BEGIN
  SELECT owner_user_id, ownership_type INTO bike_owner, bike_type FROM bicycles WHERE id = NEW.bicycle_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bicycle does not exist' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF bike_type <> 'user' OR bike_owner IS DISTINCT FROM NEW.owner_user_id THEN
    RAISE EXCEPTION 'Listing owner must match user-owned bicycle owner' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS bicycle_listings_owner_guard ON bicycle_listings;
CREATE TRIGGER bicycle_listings_owner_guard
  BEFORE INSERT OR UPDATE OF bicycle_id, owner_user_id ON bicycle_listings
  FOR EACH ROW EXECUTE FUNCTION check_listing_owner();

CREATE INDEX IF NOT EXISTS listings_owner_idx ON bicycle_listings(owner_user_id);
CREATE INDEX IF NOT EXISTS listings_status_idx ON bicycle_listings(status);
CREATE INDEX IF NOT EXISTS listings_created_idx ON bicycle_listings(created_at DESC);

-- Commission configuration (for platform fee on P2P rentals)
CREATE TABLE IF NOT EXISTS commission_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commission_percent numeric(5,2) NOT NULL DEFAULT 15.00 CHECK (commission_percent BETWEEN 0 AND 100),
  platform_fee_per_booking numeric(10,2) DEFAULT 0 CHECK (platform_fee_per_booking >= 0),
  is_active boolean NOT NULL DEFAULT true,
  effective_from timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO commission_config (commission_percent, platform_fee_per_booking, is_active)
VALUES (15.00, 0.00, true)
ON CONFLICT DO NOTHING;
