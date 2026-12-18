import { pool } from '../../db/pool.js';

const stationSelect = `
  WITH fleet AS (
    SELECT station_id, count(*)::int AS assigned_count,
      count(*) FILTER (WHERE status='available')::int AS available_count,
      count(*) FILTER (WHERE status='reserved')::int AS reserved_count,
      count(*) FILTER (WHERE status='under_maintenance')::int AS maintenance_count
    FROM bicycles WHERE ownership_type='platform' AND station_id IS NOT NULL GROUP BY station_id
  ), inbound AS (
    SELECT b.return_station_id AS station_id, count(*)::int AS occupied_count
    FROM bookings b JOIN bicycles bike ON bike.id=b.bicycle_id AND bike.ownership_type='platform'
    WHERE b.status='in_ride' GROUP BY b.return_station_id
  ), activity AS (
    SELECT b.pickup_station_id AS station_id, count(*)::int AS booking_count
    FROM bookings b JOIN bicycles bike ON bike.id=b.bicycle_id AND bike.ownership_type='platform'
    WHERE b.reserved_at >= now() - interval '7 days' GROUP BY b.pickup_station_id
  )
  SELECT s.id, s.name, s.address, ST_Y(s.location::geometry)::float8 AS latitude,
    ST_X(s.location::geometry)::float8 AS longitude, s.capacity, s.target_inventory,
    s.is_active, s.is_sample, s.sample_label, s.created_at, s.updated_at,
    COALESCE(f.assigned_count,0)::int AS assigned_count,
    COALESCE(f.available_count,0)::int AS available_count,
    COALESCE(f.reserved_count,0)::int AS reserved_count,
    COALESCE(i.occupied_count,0)::int AS occupied_count,
    COALESCE(f.maintenance_count,0)::int AS maintenance_count,
    COALESCE(a.booking_count,0)::int AS bookings_last_7_days,
    CASE WHEN s.capacity=0 THEN 0 ELSE round((COALESCE(f.assigned_count,0)::numeric / s.capacity) * 100)::int END AS utilization_percent,
    GREATEST(s.target_inventory - COALESCE(f.available_count,0),0)::int AS shortage_count,
    GREATEST(COALESCE(f.available_count,0) - s.target_inventory,0)::int AS surplus_count,
    CASE WHEN $4::double precision IS NULL THEN NULL ELSE
      round(ST_Distance(s.location, ST_SetSRID(ST_MakePoint($4,$3),4326)::geography)::numeric)::int END AS distance_m
  FROM stations s LEFT JOIN fleet f ON f.station_id=s.id
  LEFT JOIN inbound i ON i.station_id=s.id LEFT JOIN activity a ON a.station_id=s.id
  WHERE ($1::boolean OR s.is_active=true)
    AND ($2::text IS NULL OR s.name ILIKE '%' || $2 || '%' OR s.address ILIKE '%' || $2 || '%')
    AND ($3::double precision IS NULL OR ST_DWithin(s.location, ST_SetSRID(ST_MakePoint($4,$3),4326)::geography, $5))
`;

export async function listStations({ manager = false, query = null, latitude = null, longitude = null, radius = 5000 } = {}) {
  const result = await pool.query(
    `${stationSelect} ORDER BY distance_m NULLS LAST, s.name`,
    [manager, query || null, latitude, longitude, radius]
  );
  return result.rows;
}

export async function getStation(id, { manager = false } = {}) {
  const result = await pool.query(`${stationSelect} AND s.id=$6 ORDER BY s.name`, [manager, null, null, null, 5000, id]);
  return result.rows[0] || null;
}

export async function getAvailableBicycles(stationId) {
  const result = await pool.query(
    `SELECT id,name,serial_number FROM bicycles
     WHERE station_id=$1 AND ownership_type='platform' AND status='available'
     ORDER BY name,serial_number`, [stationId]
  );
  return result.rows;
}

export async function createStation(input, managerId) {
  const result = await pool.query(
    `INSERT INTO stations (name,address,location,capacity,target_inventory,created_by)
     VALUES ($1,$2,ST_SetSRID(ST_MakePoint($4,$3),4326)::geography,$5,$6,$7) RETURNING id`,
    [input.name, input.address, input.latitude, input.longitude, input.capacity, input.targetInventory, managerId]
  );
  return getStation(result.rows[0].id, { manager: true });
}

export async function updateStation(id, input) {
  const result = await pool.query(
    `UPDATE stations SET name=$2,address=$3,
       location=ST_SetSRID(ST_MakePoint($5,$4),4326)::geography,
       capacity=$6,target_inventory=$7,updated_at=now()
     WHERE id=$1 RETURNING id`,
    [id, input.name, input.address, input.latitude, input.longitude, input.capacity, input.targetInventory]
  );
  return result.rowCount ? getStation(id, { manager: true }) : null;
}

export async function setStationActive(id, active) {
  const result = await pool.query('UPDATE stations SET is_active=$2,updated_at=now() WHERE id=$1 RETURNING id', [id, active]);
  return result.rowCount ? getStation(id, { manager: true }) : null;
}

export async function addPlatformBicycle({ name, serialNumber, stationId }) {
  const result = await pool.query(
    `INSERT INTO bicycles (name,serial_number,ownership_type,station_id,status)
     VALUES ($1,$2,'platform',$3,'available') RETURNING id`,
    [name, serialNumber || null, stationId]
  );
  return result.rows[0];
}

export async function reserveBicycle({ userId, bicycleId, pickupStationId, returnStationId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const stationIds = [...new Set([pickupStationId, returnStationId])].sort();
    const stations = await client.query(
      'SELECT id,is_active,capacity FROM stations WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [stationIds]
    );
    if (stations.rowCount !== stationIds.length || stations.rows.some((station) => !station.is_active)) {
      throw Object.assign(new Error('Pickup and return stations must both be active'), { status: 409 });
    }
    const bikeResult = await client.query(
      `SELECT id FROM bicycles WHERE id=$1 AND ownership_type='platform' AND station_id=$2 AND status='available' FOR UPDATE`,
      [bicycleId, pickupStationId]
    );
    if (!bikeResult.rowCount) throw Object.assign(new Error('That bicycle is no longer available at the selected pickup station'), { status: 409 });
    const destination = stations.rows.find((station) => station.id === returnStationId);
    const occupiedSlots = await client.query("SELECT count(*)::int AS count FROM bicycles WHERE station_id=$1 AND ownership_type='platform'", [returnStationId]);
    if (occupiedSlots.rows[0].count >= destination.capacity && returnStationId !== pickupStationId) {
      throw Object.assign(new Error('The selected return station is currently at capacity'), { status: 409 });
    }
    const booking = await client.query(
      `INSERT INTO bookings (user_id,bicycle_id,pickup_station_id,return_station_id,status)
       VALUES ($1,$2,$3,$4,'reserved') RETURNING id,status,reserved_at`,
      [userId, bicycleId, pickupStationId, returnStationId]
    );
    await client.query("UPDATE bicycles SET status='reserved',updated_at=now() WHERE id=$1", [bicycleId]);
    await client.query('COMMIT');
    return booking.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') throw Object.assign(new Error('This bicycle already has an active reservation'), { status: 409 });
    if (error.code === '23514') throw Object.assign(new Error(error.message), { status: 409 });
    throw error;
  } finally { client.release(); }
}

export async function cancelReservation({ userId, bookingId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id,bicycle_id FROM bookings WHERE id=$1 AND user_id=$2 AND status='reserved' FOR UPDATE`,
      [bookingId, userId]
    );
    if (!result.rowCount) throw Object.assign(new Error('Active reservation not found'), { status: 404 });
    await client.query("UPDATE bookings SET status='cancelled',cancelled_at=now() WHERE id=$1", [bookingId]);
    await client.query("UPDATE bicycles SET status='available',updated_at=now() WHERE id=$1 AND status='reserved'", [result.rows[0].bicycle_id]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}
