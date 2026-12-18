CREATE TABLE stations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  address text NOT NULL CHECK (length(trim(address)) BETWEEN 3 AND 300),
  location geography(Point, 4326) NOT NULL,
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 10000),
  target_inventory integer NOT NULL DEFAULT 0 CHECK (target_inventory >= 0),
  is_active boolean NOT NULL DEFAULT true,
  is_sample boolean NOT NULL DEFAULT false,
  sample_label text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (target_inventory <= capacity),
  CHECK (NOT is_sample OR sample_label IS NOT NULL)
);
CREATE INDEX stations_location_gix ON stations USING gist(location);
CREATE INDEX stations_active_idx ON stations(is_active);

CREATE TABLE bicycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  serial_number text UNIQUE,
  ownership_type text NOT NULL DEFAULT 'platform' CHECK (ownership_type IN ('platform', 'user')),
  owner_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  station_id uuid REFERENCES stations(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','reserved','in_ride','under_maintenance','unavailable','stolen')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((ownership_type='platform' AND owner_user_id IS NULL) OR (ownership_type='user' AND owner_user_id IS NOT NULL)),
  CHECK (ownership_type='platform' OR station_id IS NULL),
  CHECK (status <> 'in_ride' OR station_id IS NULL)
);
CREATE INDEX bicycles_station_status_idx ON bicycles(station_id, status) WHERE ownership_type='platform';
CREATE INDEX bicycles_owner_idx ON bicycles(owner_user_id) WHERE owner_user_id IS NOT NULL;

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  bicycle_id uuid NOT NULL REFERENCES bicycles(id) ON DELETE RESTRICT,
  pickup_station_id uuid REFERENCES stations(id) ON DELETE RESTRICT,
  return_station_id uuid REFERENCES stations(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','in_ride','completed','cancelled')),
  reserved_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz
);
CREATE INDEX bookings_pickup_created_idx ON bookings(pickup_station_id, reserved_at DESC);
CREATE INDEX bookings_return_active_idx ON bookings(return_station_id) WHERE status='in_ride';
CREATE INDEX bookings_user_status_idx ON bookings(user_id, status);
CREATE UNIQUE INDEX one_active_booking_per_bicycle ON bookings(bicycle_id) WHERE status IN ('reserved','in_ride');

CREATE OR REPLACE FUNCTION check_station_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  station_capacity integer;
  station_active boolean;
  assigned_count integer;
  inbound_count integer;
BEGIN
  IF NEW.station_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.ownership_type <> 'platform' THEN
    RAISE EXCEPTION 'Only platform-owned bicycles may be assigned to a station' USING ERRCODE='check_violation';
  END IF;
  SELECT capacity, is_active INTO station_capacity, station_active
    FROM stations WHERE id=NEW.station_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Station does not exist' USING ERRCODE='foreign_key_violation'; END IF;
  IF NOT station_active THEN RAISE EXCEPTION 'Cannot assign bicycles to a deactivated station' USING ERRCODE='check_violation'; END IF;
  SELECT count(*) INTO assigned_count FROM bicycles
    WHERE station_id=NEW.station_id AND ownership_type='platform' AND id IS DISTINCT FROM NEW.id;
    SELECT count(*) INTO inbound_count FROM bookings b JOIN bicycles bike ON bike.id=b.bicycle_id
      WHERE b.return_station_id=NEW.station_id AND b.status='in_ride' AND bike.ownership_type='platform';
  IF assigned_count + inbound_count >= station_capacity THEN
    RAISE EXCEPTION 'Station capacity would be exceeded' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bicycles_station_capacity_guard
  BEFORE INSERT OR UPDATE OF station_id, ownership_type ON bicycles
  FOR EACH ROW EXECUTE FUNCTION check_station_capacity();

CREATE OR REPLACE FUNCTION check_station_capacity_update() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE assigned_count integer; inbound_count integer;
BEGIN
  IF NEW.capacity < OLD.capacity THEN
    SELECT count(*) INTO assigned_count FROM bicycles
      WHERE station_id=OLD.id AND ownership_type='platform';
    SELECT count(*) INTO inbound_count FROM bookings b JOIN bicycles bike ON bike.id=b.bicycle_id
      WHERE b.return_station_id=OLD.id AND b.status='in_ride' AND bike.ownership_type='platform';
    IF assigned_count + inbound_count > NEW.capacity THEN
      RAISE EXCEPTION 'Capacity cannot be lower than assigned and incoming platform bicycles (% assigned, % incoming)', assigned_count, inbound_count USING ERRCODE='check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER station_capacity_update_guard
  BEFORE UPDATE OF capacity ON stations
  FOR EACH ROW EXECUTE FUNCTION check_station_capacity_update();
