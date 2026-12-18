-- Phase 1-14 Complete Platform Schema Extensions

-- 1. Users security & profile enhancements
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

-- 2. OTP audit records table
CREATE TABLE IF NOT EXISTS otp_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('signup','login','manager_2fa')),
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','verified','failed','expired')),
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS otp_records_phone_idx ON otp_records(phone_e164, created_at DESC);

-- 3. Stations: support virtual station types (colleges, housing societies, railway stations, shops, community)
ALTER TABLE stations ADD COLUMN IF NOT EXISTS station_type text NOT NULL DEFAULT 'standard';
ALTER TABLE stations DROP CONSTRAINT IF EXISTS stations_station_type_check;
ALTER TABLE stations ADD CONSTRAINT stations_station_type_check
  CHECK (station_type IN ('standard','college','housing_society','railway_station','shop','community'));

-- 4. Bicycles: last confirmed location metadata
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS last_confirmed_location text;
ALTER TABLE bicycles ADD COLUMN IF NOT EXISTS last_confirmed_at timestamptz;

-- 5. Bicycle listings: optional coordinates for map discovery
ALTER TABLE bicycle_listings ADD COLUMN IF NOT EXISTS latitude double precision;
ALTER TABLE bicycle_listings ADD COLUMN IF NOT EXISTS longitude double precision;
ALTER TABLE bicycle_listings ADD COLUMN IF NOT EXISTS location geography(Point, 4326);
CREATE INDEX IF NOT EXISTS bicycle_listings_location_gix ON bicycle_listings USING gist(location) WHERE location IS NOT NULL;

-- 6. Bookings: P2P support, QR verification, duration & fare estimation, overdue tracking
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_type text NOT NULL DEFAULT 'platform';
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_booking_type_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_booking_type_check CHECK (booking_type IN ('platform','p2p'));

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS listing_id uuid REFERENCES bicycle_listings(id) ON DELETE SET NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS owner_approval_status text NOT NULL DEFAULT 'not_required';
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_owner_approval_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_owner_approval_status_check
  CHECK (owner_approval_status IN ('not_required','pending','accepted','rejected'));

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS estimated_duration_minutes integer NOT NULL DEFAULT 60 CHECK (estimated_duration_minutes > 0);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS expected_return_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS qr_token text;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS qr_verified_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS estimated_fare numeric(10,2) DEFAULT 0 CHECK (estimated_fare >= 0);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_notes text;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS return_notes text;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS is_overdue boolean NOT NULL DEFAULT false;

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('pending_approval','reserved','in_ride','completed','cancelled','rejected'));

DROP INDEX IF EXISTS one_active_booking_per_bicycle;
CREATE UNIQUE INDEX one_active_booking_per_bicycle ON bookings(bicycle_id) WHERE status IN ('pending_approval','reserved','in_ride');
CREATE INDEX IF NOT EXISTS bookings_expected_return_idx ON bookings(return_station_id, expected_return_at) WHERE status = 'in_ride';

-- 7. Rides: QR and overdue metadata
ALTER TABLE rides ADD COLUMN IF NOT EXISTS qr_verified boolean NOT NULL DEFAULT false;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS overdue_minutes integer NOT NULL DEFAULT 0;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS notes text;

-- 8. Rental payments: Razorpay fields
ALTER TABLE rental_payments ADD COLUMN IF NOT EXISTS razorpay_order_id text;
ALTER TABLE rental_payments ADD COLUMN IF NOT EXISTS razorpay_payment_id text;
ALTER TABLE rental_payments ADD COLUMN IF NOT EXISTS razorpay_signature text;
CREATE INDEX IF NOT EXISTS payments_razorpay_order_idx ON rental_payments(razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;

-- 9. Issue reports: expanded categories, statuses, priority, staff assignment, resolution notes, photo
ALTER TABLE issue_reports ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'medium';
ALTER TABLE issue_reports DROP CONSTRAINT IF EXISTS issue_reports_priority_check;
ALTER TABLE issue_reports ADD CONSTRAINT issue_reports_priority_check CHECK (priority IN ('low','medium','high','critical'));
ALTER TABLE issue_reports ADD COLUMN IF NOT EXISTS assigned_to_name text;
ALTER TABLE issue_reports ADD COLUMN IF NOT EXISTS assigned_to_user_id uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE issue_reports ADD COLUMN IF NOT EXISTS resolution_notes text;
ALTER TABLE issue_reports ADD COLUMN IF NOT EXISTS photo_url text;
ALTER TABLE issue_reports ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

ALTER TABLE issue_reports DROP CONSTRAINT IF EXISTS issue_reports_category_check;
ALTER TABLE issue_reports ADD CONSTRAINT issue_reports_category_check
  CHECK (category IN ('damage','unavailable','incorrect_availability','station_issue','safety','shortage','other'));

ALTER TABLE issue_reports DROP CONSTRAINT IF EXISTS issue_reports_status_check;
ALTER TABLE issue_reports ADD CONSTRAINT issue_reports_status_check
  CHECK (status IN ('pending','under_review','in_progress','resolved','rejected','open','closed'));

-- 10. Maintenance records table
CREATE TABLE IF NOT EXISTS maintenance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bicycle_id uuid NOT NULL REFERENCES bicycles(id) ON DELETE CASCADE,
  report_id uuid REFERENCES issue_reports(id) ON DELETE SET NULL,
  station_id uuid REFERENCES stations(id) ON DELETE SET NULL,
  reported_by uuid REFERENCES users(id) ON DELETE SET NULL,
  assigned_to_name text,
  issue_summary text NOT NULL CHECK (length(trim(issue_summary)) BETWEEN 3 AND 500),
  work_notes text,
  cost numeric(10,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','in_progress','completed','cancelled')),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS maintenance_bicycle_idx ON maintenance_records(bicycle_id, created_at DESC);
CREATE INDEX IF NOT EXISTS maintenance_status_idx ON maintenance_records(status, created_at DESC);

-- 11. Demand records & deterministic predictions
CREATE TABLE IF NOT EXISTS demand_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id uuid NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  record_date date NOT NULL,
  hour_of_day integer NOT NULL CHECK (hour_of_day BETWEEN 0 AND 23),
  bookings_count integer NOT NULL DEFAULT 0 CHECK (bookings_count >= 0),
  completions_count integer NOT NULL DEFAULT 0 CHECK (completions_count >= 0),
  shortage_events integer NOT NULL DEFAULT 0 CHECK (shortage_events >= 0),
  is_sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(station_id, record_date, hour_of_day, is_sample)
);
CREATE INDEX IF NOT EXISTS demand_records_station_date_idx ON demand_records(station_id, record_date DESC);

CREATE TABLE IF NOT EXISTS demand_predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id uuid NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  prediction_date date NOT NULL,
  hour_of_day integer NOT NULL CHECK (hour_of_day BETWEEN 0 AND 23),
  predicted_demand numeric(8,2) NOT NULL CHECK (predicted_demand >= 0),
  confidence_level text NOT NULL DEFAULT 'low' CHECK (confidence_level IN ('insufficient_data','low','medium','high')),
  algorithm_version text NOT NULL DEFAULT 'deterministic-moving-avg-v1',
  is_sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS demand_predictions_station_idx ON demand_predictions(station_id, prediction_date DESC);

-- 12. Redistribution recommendations & bicycle transfers
CREATE TABLE IF NOT EXISTS redistribution_recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_station_id uuid NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  to_station_id uuid NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  recommended_count integer NOT NULL CHECK (recommended_count > 0),
  distance_m integer NOT NULL CHECK (distance_m >= 0),
  from_surplus integer NOT NULL DEFAULT 0,
  to_shortage integer NOT NULL DEFAULT 0,
  rationale text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','completed')),
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_station_id <> to_station_id)
);
CREATE INDEX IF NOT EXISTS redist_status_idx ON redistribution_recommendations(status, created_at DESC);

CREATE TABLE IF NOT EXISTS bicycle_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recommendation_id uuid REFERENCES redistribution_recommendations(id) ON DELETE SET NULL,
  from_station_id uuid NOT NULL REFERENCES stations(id) ON DELETE RESTRICT,
  to_station_id uuid NOT NULL REFERENCES stations(id) ON DELETE RESTRICT,
  bicycle_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  bicycle_count integer NOT NULL CHECK (bicycle_count > 0),
  assigned_to_name text,
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','in_transit','completed','cancelled')),
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  started_at timestamptz,
  completed_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_station_id <> to_station_id)
);
CREATE INDEX IF NOT EXISTS transfers_status_idx ON bicycle_transfers(status, created_at DESC);

-- 13. Notifications: expand allowed notification types
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'booking_confirmed','booking_cancelled','booking_rejected','booking_request_accepted',
    'ride_completed','listing_approved','listing_rejected','rental_request',
    'report_status','payment_status','overdue_ride','station_shortage',
    'redistribution_recommendation','maintenance_alert','new_listing','new_report'
  ));

-- 14. Green mobility methodology columns
ALTER TABLE green_mobility_records ADD COLUMN IF NOT EXISTS assumed_replaced_mode text NOT NULL DEFAULT 'mixed_urban_motorized';
ALTER TABLE green_mobility_records ADD COLUMN IF NOT EXISTS emission_factor_kg_per_km numeric(6,4) NOT NULL DEFAULT 0.1200;

-- 15. Platform settings table (commission, overdue threshold, pricing defaults)
CREATE TABLE IF NOT EXISTS platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO platform_settings (key, value) VALUES
  ('pricing_defaults', '{"platformHourlyRate": 2.50, "platformUnlockFee": 0.50, "currency": "INR", "overdueMinutesThreshold": 15}'::jsonb),
  ('sustainability_methodology', '{"emissionFactorKgPerKm": 0.12, "assumedReplacementShare": 0.65, "baselineCarKgPerKm": 0.185, "note": "Assumes 65% of short bicycle trips replace motorized urban transport (cars, scooters, ride-hail) at a blended 0.185 kg CO2/km baseline, yielding 0.12 kg CO2 avoided per km cycled."}'::jsonb)
ON CONFLICT (key) DO NOTHING;
