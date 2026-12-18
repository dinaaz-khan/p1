-- Add ride distance and duration tracking to bookings
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS distance_km numeric(10,2) CHECK (distance_km >= 0);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS fare_amount numeric(10,2) CHECK (fare_amount >= 0);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS fare_currency text DEFAULT 'USD';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_id uuid;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_status text CHECK (payment_status IN ('pending','paid','refunded','failed'));

-- Create rides table for detailed ride tracking
CREATE TABLE IF NOT EXISTS rides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  bicycle_id uuid NOT NULL REFERENCES bicycles(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  pickup_station_id uuid REFERENCES stations(id) ON DELETE SET NULL,
  dropoff_station_id uuid REFERENCES stations(id) ON DELETE SET NULL,
  pickup_location geography(Point, 4326),
  dropoff_location geography(Point, 4326),
  actual_pickup_time timestamptz,
  actual_dropoff_time timestamptz,
  distance_km numeric(10,2) CHECK (distance_km >= 0),
  duration_minutes integer CHECK (duration_minutes >= 0),
  fare_amount numeric(10,2) CHECK (fare_amount >= 0),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','interrupted','abandoned')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rides_booking_idx ON rides(booking_id);
CREATE INDEX IF NOT EXISTS rides_bicycle_idx ON rides(bicycle_id);
CREATE INDEX IF NOT EXISTS rides_user_idx ON rides(user_id);
CREATE INDEX IF NOT EXISTS rides_pickup_idx ON rides(pickup_station_id);
CREATE INDEX IF NOT EXISTS rides_dropoff_idx ON rides(dropoff_station_id);

-- Create green mobility records table
CREATE TABLE IF NOT EXISTS green_mobility_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bicycle_id uuid REFERENCES bicycles(id) ON DELETE SET NULL,
  ride_id uuid REFERENCES rides(id) ON DELETE SET NULL,
  distance_km numeric(10,2) NOT NULL CHECK (distance_km >= 0),
  co2_saved_kg numeric(10,2) NOT NULL CHECK (co2_saved_kg >= 0),
  ride_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS green_mobility_user_idx ON green_mobility_records(user_id);
CREATE INDEX IF NOT EXISTS green_mobility_date_idx ON green_mobility_records(ride_date DESC);
CREATE INDEX IF NOT EXISTS green_mobility_ride_idx ON green_mobility_records(ride_id);

-- Create function to calculate ride summary
CREATE OR REPLACE FUNCTION calculate_ride_summary(user_id uuid)
RETURNS TABLE (
  total_rides bigint,
  total_distance_km numeric,
  total_co2_saved_kg numeric,
  green_mobility_score integer
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    COUNT(r.id)::bigint AS total_rides,
    COALESCE(SUM(r.distance_km), 0) AS total_distance_km,
    COALESCE(SUM(g.co2_saved_kg), 0) AS total_co2_saved_kg,
    COALESCE(
      LEAST(
        FLOOR(COALESCE(SUM(r.distance_km), 0) * 10) +
        FLOOR(COALESCE(SUM(g.co2_saved_kg), 0) * 100) +
        FLOOR(COUNT(r.id) * 5),
        1000
      ),
      0
    )::integer AS green_mobility_score
  FROM rides r
  LEFT JOIN green_mobility_records g ON g.ride_id = r.id
  WHERE r.user_id = calculate_ride_summary.user_id AND r.status = 'completed';
END;
$$ LANGUAGE plpgsql;
