CREATE TABLE IF NOT EXISTS issue_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  bicycle_id uuid REFERENCES bicycles(id) ON DELETE SET NULL,
  station_id uuid REFERENCES stations(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('damage','safety','shortage','other')),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 5 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (bicycle_id IS NOT NULL OR station_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS issue_reports_status_created_idx ON issue_reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS issue_reports_reporter_idx ON issue_reports(reporter_user_id, created_at DESC);
