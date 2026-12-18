-- Payment tracking table
CREATE TABLE IF NOT EXISTS rental_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'USD',
  payment_method text NOT NULL DEFAULT 'razorpay',
  payment_provider_id text,
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','processing','paid','failed','refunded','partial_refund')),
  payment_date timestamptz,
  refund_amount numeric(10,2) CHECK (refund_amount >= 0),
  refund_date timestamptz,
  refund_reason text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payments_booking_idx ON rental_payments(booking_id);
CREATE INDEX IF NOT EXISTS payments_user_idx ON rental_payments(user_id);
CREATE INDEX IF NOT EXISTS payments_status_idx ON rental_payments(payment_status);
CREATE INDEX IF NOT EXISTS payments_provider_idx ON rental_payments(payment_provider_id) WHERE payment_provider_id IS NOT NULL;

-- Owner earnings table
CREATE TABLE IF NOT EXISTS owner_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  listing_id uuid REFERENCES bicycle_listings(id) ON DELETE SET NULL,
  gross_amount numeric(10,2) NOT NULL CHECK (gross_amount >= 0),
  commission_amount numeric(10,2) NOT NULL CHECK (commission_amount >= 0),
  net_amount numeric(10,2) NOT NULL CHECK (net_amount >= 0),
  currency text NOT NULL DEFAULT 'USD',
  commission_percent numeric(5,2) NOT NULL,
  payment_id uuid REFERENCES rental_payments(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','available','paid','withheld')),
  available_date timestamptz,
  paid_date timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS earnings_owner_idx ON owner_earnings(owner_user_id);
CREATE INDEX IF NOT EXISTS earnings_booking_idx ON owner_earnings(booking_id);
CREATE INDEX IF NOT EXISTS earnings_status_idx ON owner_earnings(status);
CREATE INDEX IF NOT EXISTS earnings_available_idx ON owner_earnings(status, available_date) WHERE status = 'available';

-- Notifications table
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('booking_confirmed','booking_cancelled','ride_completed','listing_approved','listing_rejected','rental_request','report_status','payment_status','overdue_ride','station_shortage','redistribution_recommendation','maintenance_alert')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  message text NOT NULL CHECK (length(trim(message)) BETWEEN 1 AND 2000),
  metadata jsonb DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_read_idx ON notifications(user_id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS notifications_type_idx ON notifications(type, created_at DESC);
