import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';
import { getPricingDefaults } from '../pricing/pricing.service.js';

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
  SELECT s.id, s.name, s.address, s.station_type, ST_Y(s.location::geometry)::float8 AS latitude,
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
    AND ($2::text IS NULL OR s.name ILIKE '%' || $2 || '%' OR s.address ILIKE '%' || $2 || '%' OR s.station_type ILIKE '%' || $2 || '%')
    AND ($3::double precision IS NULL OR ST_DWithin(s.location, ST_SetSRID(ST_MakePoint($4,$3),4326)::geography, $5))
`;

export async function listStations({ manager = false, query = null, stationType = null, latitude = null, longitude = null, radius = 5000 } = {}) {
  const result = await pool.query(
    `SELECT * FROM (${stationSelect}) st
     WHERE ($6::text IS NULL OR st.station_type = $6)
     ORDER BY st.distance_m NULLS LAST, st.name`,
    [manager, query || null, latitude, longitude, radius, stationType || null]
  );
  return result.rows;
}

export async function getStation(id, { manager = false } = {}) {
  const result = await pool.query(`${stationSelect} AND s.id=$6 ORDER BY s.name`, [manager, null, null, null, 5000, id]);
  return result.rows[0] || null;
}

export async function getAvailableBicycles(stationId) {
  const result = await pool.query(
    `SELECT id, name, serial_number, brand, model, bicycle_type, condition, images,
      age_years, is_sample, sample_label, description, rental_conditions
     FROM bicycles
     WHERE station_id=$1 AND ownership_type='platform' AND status='available'
     ORDER BY name, serial_number`,
    [stationId]
  );
  const pricingDefaults = await getPricingDefaults();
  return result.rows.map((bicycle) => ({
    ...bicycle,
    rate_per_km: pricingDefaults.platformRatePerKm,
    hourly_price: pricingDefaults.platformHourlyRate,
    daily_price: pricingDefaults.platformDailyRate,
    unlock_fee: pricingDefaults.platformUnlockFee,
    currency: pricingDefaults.currency
  }));
}

export async function getStationInventory(stationId) {
  const bicyclesRes = await pool.query(
    `SELECT id, name, serial_number, brand, model, bicycle_type, condition, status, hourly_price, daily_price, updated_at
     FROM bicycles
     WHERE station_id=$1 AND ownership_type='platform'
     ORDER BY status, name`,
    [stationId]
  );
  const inboundRes = await pool.query(
    `SELECT b.id AS booking_id, b.started_at, b.expected_return_at, bike.id AS bicycle_id, bike.name AS bicycle_name,
       u.display_name AS rider_name
     FROM bookings b
     JOIN bicycles bike ON bike.id = b.bicycle_id
     JOIN users u ON u.id = b.user_id
     WHERE b.return_station_id = $1 AND b.status = 'in_ride' AND bike.ownership_type = 'platform'
     ORDER BY b.expected_return_at ASC NULLS LAST`,
    [stationId]
  );
  return { bicycles: bicyclesRes.rows, inboundRides: inboundRes.rows };
}

export async function createStation(input, managerId) {
  const result = await pool.query(
    `INSERT INTO stations (name, address, station_type, location, capacity, target_inventory, is_sample, sample_label, created_by)
     VALUES ($1,$2,$3,ST_SetSRID(ST_MakePoint($5,$4),4326)::geography,$6,$7,$8,$9,$10) RETURNING id`,
    [
      input.name,
      input.address,
      input.stationType || 'standard',
      input.latitude,
      input.longitude,
      input.capacity,
      input.targetInventory,
      Boolean(input.isSample),
      input.isSample ? (input.sampleLabel || 'Demonstration station') : null,
      managerId
    ]
  );
  const station = await getStation(result.rows[0].id, { manager: true });
  await logAudit({ actorUserId: managerId, action: 'station.created', entityType: 'station', entityId: station.id, metadata: { name: station.name } });
  return station;
}

export async function updateStation(id, input, managerId = null) {
  const result = await pool.query(
    `UPDATE stations SET name=$2, address=$3, station_type=$4,
       location=ST_SetSRID(ST_MakePoint($6,$5),4326)::geography,
       capacity=$7, target_inventory=$8, updated_at=now()
     WHERE id=$1 RETURNING id`,
    [id, input.name, input.address, input.stationType || 'standard', input.latitude, input.longitude, input.capacity, input.targetInventory]
  );
  if (!result.rowCount) return null;
  await logAudit({ actorUserId: managerId, action: 'station.updated', entityType: 'station', entityId: id });
  return getStation(id, { manager: true });
}

export async function setStationActive(id, active, managerId = null) {
  const result = await pool.query('UPDATE stations SET is_active=$2, updated_at=now() WHERE id=$1 RETURNING id', [id, active]);
  if (!result.rowCount) return null;
  await logAudit({ actorUserId: managerId, action: active ? 'station.activated' : 'station.deactivated', entityType: 'station', entityId: id });
  return getStation(id, { manager: true });
}

export async function addPlatformBicycle({ name, serialNumber, brand, model, bicycleType, condition, hourlyPrice, dailyPrice, stationId }, managerId = null) {
  const result = await pool.query(
    `INSERT INTO bicycles (name, serial_number, brand, model, bicycle_type, condition, hourly_price, daily_price, ownership_type, station_id, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'platform',$9,'available') RETURNING id`,
    [
      name,
      serialNumber || null,
      brand || null,
      model || null,
      bicycleType || 'city',
      condition || 'good',
      hourlyPrice ?? 2.5,
      dailyPrice ?? 18.0,
      stationId
    ]
  );
  await logAudit({ actorUserId: managerId, action: 'station.bicycle_assigned', entityType: 'bicycle', entityId: result.rows[0].id, metadata: { stationId } });
  return result.rows[0];
}

export async function removeBicycleFromStation(stationId, bicycleId, managerId = null) {
  const existing = await pool.query(
    `SELECT id, status FROM bicycles WHERE id=$1 AND station_id=$2 AND ownership_type='platform'`,
    [bicycleId, stationId]
  );
  if (!existing.rowCount) {
    throw Object.assign(new Error('Platform bicycle not found at this station'), { status: 404 });
  }
  if (['reserved', 'in_ride'].includes(existing.rows[0].status)) {
    throw Object.assign(new Error('Cannot remove a bicycle that is currently reserved or in a ride'), { status: 409 });
  }
  await pool.query(`UPDATE bicycles SET station_id = NULL, status = 'unavailable', updated_at = now() WHERE id = $1`, [bicycleId]);
  await logAudit({ actorUserId: managerId, action: 'station.bicycle_removed', entityType: 'bicycle', entityId: bicycleId, metadata: { stationId } });
  return { id: bicycleId, stationId };
}

/**
 * Smart Availability Engine:
 * 1. Returns current confirmed available bicycles at the target station.
 * 2. Checks active in-ride bookings whose expected return station is this station and expected_return_at <= 10 min.
 *    Expected returns are explicitly marked unconfirmed estimates.
 * 3. Finds nearby active stations with confirmed available bicycles ordered by PostGIS distance.
 */
export async function getSmartAvailability(stationId) {
  const station = await getStation(stationId, { manager: false });
  if (!station) throw Object.assign(new Error('Active station not found'), { status: 404 });

  const returningRes = await pool.query(
    `SELECT b.id AS booking_id, b.bicycle_id, bike.name AS bicycle_name,
       b.started_at, b.estimated_duration_minutes, b.expected_return_at,
       GREATEST(1, CEIL(EXTRACT(EPOCH FROM (b.expected_return_at - now())) / 60))::int AS estimated_minutes_remaining
     FROM bookings b
     JOIN bicycles bike ON bike.id = b.bicycle_id
     WHERE b.status = 'in_ride'
       AND bike.ownership_type = 'platform'
       AND b.return_station_id = $1
       AND b.expected_return_at IS NOT NULL
     ORDER BY b.expected_return_at ASC`,
    [stationId]
  );

  const withinTenMin = returningRes.rows.filter(
    (r) => r.estimated_minutes_remaining >= 1 && r.estimated_minutes_remaining <= 10
  );

  const nearbyRes = await pool.query(
    `SELECT s.id, s.name, s.address, s.station_type, s.capacity, s.is_sample, s.sample_label,
       ST_Y(s.location::geometry)::float8 AS latitude,
       ST_X(s.location::geometry)::float8 AS longitude,
       count(b.id) FILTER (WHERE b.status = 'available')::int AS available_count,
       round(ST_Distance(s.location, (SELECT location FROM stations WHERE id = $1))::numeric)::int AS distance_m
     FROM stations s
     LEFT JOIN bicycles b ON b.station_id = s.id AND b.ownership_type = 'platform'
     WHERE s.id <> $1 AND s.is_active = true
       AND ST_DWithin(s.location, (SELECT location FROM stations WHERE id = $1), 10000)
     GROUP BY s.id
     HAVING count(b.id) FILTER (WHERE b.status = 'available') > 0
     ORDER BY distance_m ASC
     LIMIT 5`,
    [stationId]
  );

  const histRes = await pool.query(
    `SELECT count(*)::int AS completed_count
     FROM rides WHERE dropoff_station_id = $1 AND status = 'completed'`,
    [stationId]
  );

  const earliestMinutes = withinTenMin.length ? withinTenMin[0].estimated_minutes_remaining : null;

  return {
    station: {
      id: station.id,
      name: station.name,
      availableCount: station.available_count,
      capacity: station.capacity,
      reservedCount: station.reserved_count
    },
    expectedAvailability: {
      withinTenMinutesCount: withinTenMin.length,
      earliestMinutes,
      isConfirmed: false,
      disclaimer: 'Expected return times are unconfirmed estimates based on active ride durations. Bicycles cannot be reserved until physically returned.',
      returningRides: returningRes.rows.map((r) => ({
        ...r,
        within_ten_minutes: r.estimated_minutes_remaining <= 10,
        is_confirmed: false
      })),
      historicalCompletedReturns: histRes.rows[0].completed_count,
      estimateStatus: withinTenMin.length
        ? 'expected_within_10_min'
        : returningRes.rows.length
          ? 'expected_later'
          : histRes.rows[0].completed_count < 3
            ? 'insufficient_data'
            : 'none_scheduled'
    },
    alternativeStations: nearbyRes.rows
  };
}
