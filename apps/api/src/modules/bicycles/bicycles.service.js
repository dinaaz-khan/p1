import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';
import { getPricingDefaults } from '../pricing/pricing.service.js';

const bicycleSelect = `
  SELECT b.id, b.name, b.serial_number, b.brand, b.model, b.bicycle_type, b.description,
    b.condition, b.images, b.age_years, b.is_sample, b.sample_label, b.hourly_price, b.daily_price, b.pickup_location,
    b.availability_schedule, b.rental_conditions, b.ownership_type, b.owner_user_id,
    b.station_id, b.status, b.last_confirmed_location, b.last_confirmed_at,
    b.created_at, b.updated_at,
    s.name AS station_name, s.address AS station_address, s.station_type,
    ST_Y(s.location::geometry)::float8 AS station_latitude,
    ST_X(s.location::geometry)::float8 AS station_longitude,
    u.display_name AS owner_name, u.phone_e164 AS owner_phone,
    l.id AS listing_id, l.status AS listing_status,
    l.latitude AS listing_latitude, l.longitude AS listing_longitude
  FROM bicycles b
  LEFT JOIN stations s ON s.id = b.station_id
  LEFT JOIN users u ON u.id = b.owner_user_id
  LEFT JOIN bicycle_listings l ON l.bicycle_id = b.id
`;

export async function listBicycles({ filters = {}, manager = false } = {}) {
  const { ownershipType, status, bicycleType, stationId, ownerId, q } = filters;
  const conditions = [];
  const params = [];

  if (ownershipType) {
    params.push(ownershipType);
    conditions.push(`b.ownership_type = $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`b.status = $${params.length}`);
  }
  if (bicycleType) {
    params.push(bicycleType);
    conditions.push(`b.bicycle_type = $${params.length}`);
  }
  if (stationId) {
    params.push(stationId);
    conditions.push(`b.station_id = $${params.length}`);
  }
  if (ownerId) {
    params.push(ownerId);
    conditions.push(`b.owner_user_id = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(b.name ILIKE $${params.length} OR b.brand ILIKE $${params.length} OR b.model ILIKE $${params.length} OR COALESCE(s.name,'') ILIKE $${params.length} OR COALESCE(b.pickup_location,'') ILIKE $${params.length})`);
  }

  if (!manager && !ownerId) {
    conditions.push(`b.status = 'available'`);
    conditions.push(`((b.ownership_type = 'platform' AND s.is_active = true) OR (b.ownership_type = 'user' AND l.status IN ('approved', 'active')))`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await pool.query(
    `${bicycleSelect} ${whereClause} ORDER BY b.created_at DESC`,
    params
  );
  return result.rows;
}

export async function discoverBicycles({
  q = null,
  stationId = null,
  bicycleType = null,
  ownershipType = null,
  availability = 'available',
  maxPrice = null,
  latitude = null,
  longitude = null,
  radius = 25000
} = {}) {
  const params = [];
  const conditions = [];
  const pricingDefaults = await getPricingDefaults();

  params.push(pricingDefaults.platformRatePerKm);
  const ratePerKmParam = params.length;
  params.push(pricingDefaults.platformHourlyRate);
  const hourlyRateParam = params.length;
  params.push(pricingDefaults.platformDailyRate);
  const dailyRateParam = params.length;
  params.push(pricingDefaults.platformUnlockFee);
  const unlockFeeParam = params.length;
  params.push(pricingDefaults.currency);
  const currencyParam = params.length;
  const ratePerKmExpression = `CASE WHEN b.ownership_type='platform' THEN $${ratePerKmParam}::numeric ELSE NULL::numeric END`;
  const hourlyRateExpression = `CASE WHEN b.ownership_type='platform' THEN $${hourlyRateParam}::numeric ELSE COALESCE(l.hourly_price, b.hourly_price, $${hourlyRateParam}::numeric) END`;
  const dailyRateExpression = `CASE WHEN b.ownership_type='platform' THEN $${dailyRateParam}::numeric ELSE COALESCE(l.daily_price, b.daily_price, $${dailyRateParam}::numeric) END`;

  if (availability === 'available') {
    conditions.push(`b.status = 'available'`);
  }
  conditions.push(`((b.ownership_type = 'platform' AND s.is_active = true) OR (b.ownership_type = 'user' AND l.status IN ('approved', 'active')))`);

  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(b.name ILIKE $${params.length} OR COALESCE(b.brand,'') ILIKE $${params.length} OR COALESCE(b.model,'') ILIKE $${params.length} OR COALESCE(s.name,'') ILIKE $${params.length} OR COALESCE(l.pickup_location, b.pickup_location, '') ILIKE $${params.length})`);
  }
  if (stationId) {
    params.push(stationId);
    conditions.push(`b.station_id = $${params.length}`);
  }
  if (bicycleType) {
    params.push(bicycleType);
    conditions.push(`b.bicycle_type = $${params.length}`);
  }
  if (ownershipType) {
    params.push(ownershipType);
    conditions.push(`b.ownership_type = $${params.length}`);
  }
  if (maxPrice != null) {
    params.push(maxPrice);
    conditions.push(`COALESCE(${ratePerKmExpression}, ${hourlyRateExpression}) <= $${params.length}`);
  }

  let distanceExpr = 'NULL::int AS distance_m';
  if (latitude != null && longitude != null) {
    params.push(longitude, latitude);
    const lngIdx = params.length - 1;
    const latIdx = params.length;
    params.push(radius);
    const radIdx = params.length;

    const geoPoint = `COALESCE(s.location, l.location)`;
    distanceExpr = `CASE WHEN ${geoPoint} IS NULL THEN NULL ELSE round(ST_Distance(${geoPoint}, ST_SetSRID(ST_MakePoint($${lngIdx}, $${latIdx}), 4326)::geography)::numeric)::int END AS distance_m`;
    conditions.push(`(${geoPoint} IS NULL OR ST_DWithin(${geoPoint}, ST_SetSRID(ST_MakePoint($${lngIdx}, $${latIdx}), 4326)::geography, $${radIdx}))`);
  }

  const sql = `
    SELECT b.id, b.name, b.serial_number, b.brand, b.model, b.bicycle_type, b.description,
      b.condition, b.images, b.age_years, b.is_sample, b.sample_label,
      ${ratePerKmExpression} AS rate_per_km,
      ${hourlyRateExpression} AS hourly_price,
      ${dailyRateExpression} AS daily_price,
      CASE WHEN b.ownership_type='platform' THEN $${unlockFeeParam}::numeric ELSE 0::numeric END AS unlock_fee,
      $${currencyParam}::text AS currency,
      COALESCE(l.pickup_location, b.pickup_location, s.address) AS pickup_location,
      COALESCE(l.availability_schedule, b.availability_schedule) AS availability_schedule,
      COALESCE(l.rental_conditions, b.rental_conditions) AS rental_conditions,
      b.ownership_type, b.station_id, b.status, b.created_at,
      s.name AS station_name, s.address AS station_address, s.station_type,
      s.is_sample AS station_is_sample, s.sample_label AS station_sample_label,
      COALESCE(ST_Y(s.location::geometry)::float8, l.latitude) AS latitude,
      COALESCE(ST_X(s.location::geometry)::float8, l.longitude) AS longitude,
      l.id AS listing_id,
      u.display_name AS owner_name,
      ${distanceExpr}
    FROM bicycles b
    LEFT JOIN stations s ON s.id = b.station_id
    LEFT JOIN bicycle_listings l ON l.bicycle_id = b.id
    LEFT JOIN users u ON u.id = b.owner_user_id
    WHERE ${    conditions.join(' AND ')}
    ORDER BY distance_m NULLS LAST, b.created_at DESC
    LIMIT 100
  `;
  const result = await pool.query(sql, params);
  return result.rows;
}

export async function getBicycle(id) {
  const result = await pool.query(`${bicycleSelect} WHERE b.id = $1`, [id]);
  return result.rows[0] || null;
}

export async function createBicycle(input, userId, role) {
  const isManager = role === 'manager';
  const ownershipType = isManager ? 'platform' : 'user';
  const hourlyPrice = null;
  const dailyPrice = null;

  const result = await pool.query(
    `INSERT INTO bicycles (name, serial_number, brand, model, bicycle_type, description,
      condition, images, age_years, hourly_price, daily_price, pickup_location, availability_schedule,
      rental_conditions, ownership_type, owner_user_id, station_id, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
     RETURNING id`,
    [
      input.name,
      input.serialNumber || null,
      input.brand || null,
      input.model || null,
      input.bicycleType || 'city',
      input.description || null,
      input.condition || 'good',
      JSON.stringify(input.images || []),
      input.ageYears ?? null,
      hourlyPrice,
      dailyPrice,
      input.pickupLocation || null,
      JSON.stringify(input.availabilitySchedule || {}),
      isManager ? input.rentalConditions || null : null,
      ownershipType,
      isManager ? null : userId,
      isManager ? input.stationId || null : null,
      input.status || 'available'
    ]
  );
  const created = await getBicycle(result.rows[0].id);
  await logAudit({
    actorUserId: userId,
    action: 'bicycle.created',
    entityType: 'bicycle',
    entityId: created.id,
    metadata: { ownershipType, stationId: created.station_id }
  });
  return created;
}

export async function updateBicycle(id, input, userId, role) {
  const isManager = role === 'manager';
  const existingRes = await pool.query('SELECT id, ownership_type, owner_user_id, status FROM bicycles WHERE id = $1', [id]);
  if (!existingRes.rowCount) throw Object.assign(new Error('Bicycle not found'), { status: 404 });
  const existing = existingRes.rows[0];

  if (isManager && existing.ownership_type !== 'platform') {
    throw Object.assign(new Error('Managers cannot directly modify user-owned personal bicycles'), { status: 403 });
  }
  if (!isManager && (existing.ownership_type !== 'user' || existing.owner_user_id !== userId)) {
    throw Object.assign(new Error('You can only edit your own bicycles'), { status: 403 });
  }
  if (['reserved', 'in_ride'].includes(existing.status) && input.status && input.status !== existing.status) {
    throw Object.assign(new Error('Cannot change status while bicycle is reserved or in an active ride'), { status: 409 });
  }

  const updates = [];
  const params = [];
  const addField = (col, val) => {
    params.push(val);
    updates.push(`${col} = $${params.length}`);
  };

  if (input.name !== undefined) addField('name', input.name);
  if (input.serialNumber !== undefined) addField('serial_number', input.serialNumber || null);
  if (input.brand !== undefined) addField('brand', input.brand || null);
  if (input.model !== undefined) addField('model', input.model || null);
  if (input.bicycleType !== undefined) addField('bicycle_type', input.bicycleType || null);
  if (input.description !== undefined) addField('description', input.description || null);
  if (input.condition !== undefined) addField('condition', input.condition);
  if (input.images !== undefined) addField('images', JSON.stringify(input.images));
  if (input.ageYears !== undefined) addField('age_years', input.ageYears);
  if (input.hourlyPrice !== undefined) addField('hourly_price', input.hourlyPrice);
  if (input.dailyPrice !== undefined) addField('daily_price', input.dailyPrice);
  if (input.pickupLocation !== undefined) addField('pickup_location', input.pickupLocation || null);
  if (input.availabilitySchedule !== undefined) addField('availability_schedule', JSON.stringify(input.availabilitySchedule));
  if (input.rentalConditions !== undefined) addField('rental_conditions', input.rentalConditions || null);
  if (input.status !== undefined) addField('status', input.status);
  if (input.stationId !== undefined && isManager) addField('station_id', input.stationId || null);

  if (updates.length === 0) return getBicycle(id);

  updates.push('updated_at = now()');
  params.push(id);
  const idIdx = params.length;

  await pool.query(`UPDATE bicycles SET ${updates.join(', ')} WHERE id = $${idIdx}`, params);
  await logAudit({
    actorUserId: userId,
    action: 'bicycle.updated',
    entityType: 'bicycle',
    entityId: id,
    metadata: { fields: Object.keys(input) }
  });
  return getBicycle(id);
}

export async function deleteBicycle(id, userId, role) {
  const isManager = role === 'manager';
  const existingRes = await pool.query('SELECT id, ownership_type, owner_user_id, status FROM bicycles WHERE id = $1', [id]);
  if (!existingRes.rowCount) throw Object.assign(new Error('Bicycle not found'), { status: 404 });
  const existing = existingRes.rows[0];

  if (isManager && existing.ownership_type !== 'platform') {
    throw Object.assign(new Error('Managers cannot delete user-owned bicycles'), { status: 403 });
  }
  if (!isManager && (existing.ownership_type !== 'user' || existing.owner_user_id !== userId)) {
    throw Object.assign(new Error('You can only delete your own bicycles'), { status: 403 });
  }
  if (['reserved', 'in_ride'].includes(existing.status)) {
    throw Object.assign(new Error('Cannot delete a bicycle with an active booking or ride'), { status: 409 });
  }

  const bookingCheck = await pool.query('SELECT 1 FROM bookings WHERE bicycle_id = $1 LIMIT 1', [id]);
  if (bookingCheck.rowCount) {
    // Preserve referential integrity for historical bookings by deactivating instead of hard-deleting
    await pool.query(`UPDATE bicycles SET status = 'unavailable', station_id = NULL, updated_at = now() WHERE id = $1`, [id]);
    await logAudit({ actorUserId: userId, action: 'bicycle.deactivated', entityType: 'bicycle', entityId: id });
    return { id, deactivated: true };
  }

  await pool.query('DELETE FROM bicycles WHERE id = $1', [id]);
  await logAudit({ actorUserId: userId, action: 'bicycle.deleted', entityType: 'bicycle', entityId: id });
  return { id, deactivated: false };
}

export async function getBicycleHistory(id) {
  const bookingsRes = await pool.query(
    `SELECT b.id AS booking_id, b.status, b.booking_type, b.reserved_at, b.started_at, b.completed_at, b.cancelled_at,
      b.estimated_fare, b.fare_amount, b.distance_km,
      r.id AS ride_id, r.duration_minutes, r.actual_pickup_time, r.actual_dropoff_time,
      u.id AS user_id, u.display_name AS user_name, u.phone_e164 AS user_phone,
      p.name AS pickup_station, st_ret.name AS return_station
     FROM bookings b
     JOIN users u ON u.id = b.user_id
     LEFT JOIN rides r ON r.booking_id = b.id
     LEFT JOIN stations p ON p.id = b.pickup_station_id
     LEFT JOIN stations st_ret ON st_ret.id = COALESCE(r.dropoff_station_id, b.return_station_id)
     WHERE b.bicycle_id = $1
     ORDER BY b.reserved_at DESC
     LIMIT 50`,
    [id]
  );
  const maintenanceRes = await pool.query(
    `SELECT m.id, m.issue_summary, m.work_notes, m.assigned_to_name, m.cost, m.status, m.started_at, m.completed_at, m.created_at
     FROM maintenance_records m
     WHERE m.bicycle_id = $1
     ORDER BY m.created_at DESC
     LIMIT 25`,
    [id]
  );
  return {
    rides: bookingsRes.rows,
    maintenance: maintenanceRes.rows
  };
}

export async function getLastUser(id) {
  const result = await pool.query(
    `SELECT b.id AS booking_id, b.status AS booking_status, b.reserved_at, b.started_at, b.completed_at,
      r.id AS ride_id, r.duration_minutes, r.distance_km, r.actual_pickup_time, r.actual_dropoff_time,
      u.id AS user_id, u.display_name AS user_name, u.phone_e164 AS user_phone,
      p.name AS pickup_station, COALESCE(st_ret.name, bike.pickup_location) AS dropoff_station,
      bike.id AS bicycle_id, bike.name AS bicycle_name, bike.serial_number, bike.status AS bicycle_status,
      COALESCE(bike.last_confirmed_location, st_cur.name, st_ret.name, bike.pickup_location) AS last_confirmed_location,
      bike.last_confirmed_at
     FROM bicycles bike
     LEFT JOIN bookings b ON b.bicycle_id = bike.id AND b.status IN ('in_ride', 'reserved', 'completed')
     LEFT JOIN rides r ON r.booking_id = b.id
     LEFT JOIN users u ON u.id = b.user_id
     LEFT JOIN stations p ON p.id = b.pickup_station_id
     LEFT JOIN stations st_ret ON st_ret.id = COALESCE(r.dropoff_station_id, b.return_station_id)
     LEFT JOIN stations st_cur ON st_cur.id = bike.station_id
     WHERE bike.id = $1
     ORDER BY COALESCE(b.completed_at, b.started_at, b.reserved_at) DESC NULLS LAST
     LIMIT 1`,
    [id]
  );
  return result.rows[0] || null;
}

export async function listFleetUsageSummary() {
  const result = await pool.query(`
    SELECT bike.id AS bicycle_id, bike.name AS bicycle_name, bike.serial_number, bike.ownership_type,
      bike.status AS current_status, bike.last_confirmed_location, bike.last_confirmed_at,
      cur_s.name AS current_station_name,
      last_b.booking_id AS last_booking_id,
      last_b.ride_id AS last_ride_id,
      last_b.user_id AS last_user_id,
      last_b.user_name AS last_user_name,
      last_b.user_phone AS last_user_phone,
      last_b.booking_status AS last_booking_status,
      last_b.pickup_station,
      last_b.dropoff_station,
      last_b.started_at AS ride_start_time,
      last_b.completed_at AS ride_completion_time,
      last_b.duration_minutes AS ride_duration_minutes,
      last_b.is_overdue,
      (SELECT count(*)::int FROM bookings bk WHERE bk.bicycle_id = bike.id AND bk.status = 'completed') AS total_rides
    FROM bicycles bike
    LEFT JOIN stations cur_s ON cur_s.id = bike.station_id
    LEFT JOIN LATERAL (
      SELECT b.id AS booking_id, r.id AS ride_id, b.user_id, u.display_name AS user_name, u.phone_e164 AS user_phone,
        b.status AS booking_status, b.started_at, b.completed_at, b.is_overdue,
        r.duration_minutes, p.name AS pickup_station, COALESCE(d.name, bike.pickup_location) AS dropoff_station
      FROM bookings b
      JOIN users u ON u.id = b.user_id
      LEFT JOIN rides r ON r.booking_id = b.id
      LEFT JOIN stations p ON p.id = b.pickup_station_id
      LEFT JOIN stations d ON d.id = COALESCE(r.dropoff_station_id, b.return_station_id)
      WHERE b.bicycle_id = bike.id AND b.status IN ('in_ride', 'reserved', 'completed')
      ORDER BY COALESCE(b.completed_at, b.started_at, b.reserved_at) DESC
      LIMIT 1
    ) last_b ON true
    ORDER BY (last_b.booking_status = 'in_ride') DESC, bike.updated_at DESC
  `);
  return result.rows;
}
