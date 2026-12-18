ALTER TABLE users ALTER COLUMN email TYPE text;
CREATE UNIQUE INDEX IF NOT EXISTS users_manager_email_uq ON users (lower(email)) WHERE role='manager' AND email IS NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='manager_email_required') THEN
    ALTER TABLE users ADD CONSTRAINT manager_email_required CHECK (role <> 'manager' OR email IS NOT NULL) NOT VALID;
  END IF;
END $$;
