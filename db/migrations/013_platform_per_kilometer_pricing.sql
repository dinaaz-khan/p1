ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS rate_per_km numeric(10,2) CHECK (rate_per_km >= 0),
  ADD COLUMN IF NOT EXISTS estimated_distance_km numeric(10,2) CHECK (estimated_distance_km >= 0);
