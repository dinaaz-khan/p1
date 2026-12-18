ALTER TABLE bicycles
  ADD COLUMN IF NOT EXISTS age_years integer CHECK (age_years BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS is_sample boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sample_label text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bicycles_sample_label_required'
  ) THEN
    ALTER TABLE bicycles
      ADD CONSTRAINT bicycles_sample_label_required
      CHECK (NOT is_sample OR sample_label IS NOT NULL) NOT VALID;
  END IF;
END $$;

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS hourly_rate numeric(10,2) CHECK (hourly_rate >= 0),
  ADD COLUMN IF NOT EXISTS daily_rate numeric(10,2) CHECK (daily_rate >= 0),
  ADD COLUMN IF NOT EXISTS unlock_fee numeric(10,2) CHECK (unlock_fee >= 0);

ALTER TABLE bookings ALTER COLUMN fare_currency SET DEFAULT 'INR';

INSERT INTO platform_settings (key, value)
VALUES (
  'pricing_defaults',
  '{"platformHourlyRate":2.50,"platformDailyRate":18.00,"platformUnlockFee":0.50,"currency":"INR","overdueMinutesThreshold":15}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

UPDATE platform_settings
SET value = jsonb_set(value, '{platformDailyRate}', '18.00'::jsonb, true)
WHERE key = 'pricing_defaults' AND NOT (value ? 'platformDailyRate');
