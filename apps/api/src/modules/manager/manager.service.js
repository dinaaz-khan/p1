import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';
import { updateReport } from '../reports/reports.service.js';

export async function getManagerOverview() {
  const result = await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM bicycles WHERE ownership_type='platform') AS total_bicycles,
      (SELECT COUNT(*)::int FROM bicycles WHERE ownership_type='platform' AND status='available') AS available_bicycles,
      (SELECT COUNT(*)::int FROM bicycles WHERE ownership_type='platform' AND status='reserved') AS reserved_bicycles,
      (SELECT COUNT(*)::int FROM bicycles WHERE ownership_type='platform' AND status='in_ride') AS in_ride_bicycles,
      (SELECT COUNT(*)::int FROM bicycles WHERE ownership_type='platform' AND status='under_maintenance') AS maintenance_bicycles,
      (SELECT COUNT(*)::int FROM stations WHERE is_active=true) AS total_stations,
      (SELECT COUNT(*)::int FROM bookings WHERE status IN ('pending_approval','reserved','in_ride')) AS active_bookings,
      (SELECT COUNT(*)::int FROM issue_reports WHERE status IN ('pending','open','under_review')) AS pending_reports,
      (SELECT COUNT(*)::int FROM bicycle_listings WHERE status='pending') AS pending_listings,
      (SELECT COUNT(*)::int FROM users WHERE role='user' AND is_active=true) AS active_users,
      (SELECT COUNT(*)::int FROM bookings WHERE status='in_ride' AND (expected_return_at < now() OR (expected_return_at IS NULL AND started_at < now() - interval '2 hours'))) AS overdue_rides,
      (SELECT COUNT(*)::int FROM redistribution_recommendations WHERE status='pending') AS pending_redistributions
  `);
  return result.rows[0];
}

export async function getAllUsers({ search = null, role = null, limit = 50, offset = 0 } = {}) {
  const conditions = [];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(u.display_name ILIKE $${params.length} OR u.phone_e164 ILIKE $${params.length} OR COALESCE(u.email,'') ILIKE $${params.length})`);
  }
  if (role) {
    params.push(role);
    conditions.push(`u.role = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit, offset);
  const result = await pool.query(
    `SELECT u.id, u.phone_e164, u.email, u.display_name, u.role, u.is_active, u.last_login_at, u.created_at,
       (SELECT count(*)::int FROM bookings b WHERE b.user_id = u.id) AS total_bookings,
       (SELECT count(*)::int FROM bicycle_listings l WHERE l.owner_user_id = u.id) AS total_listings
     FROM users u
     ${whereClause}
     ORDER BY u.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return result.rows;
}

export async function setUserActiveStatus({ targetUserId, isActive, managerId }) {
  if (targetUserId === managerId) {
    throw Object.assign(new Error('You cannot deactivate your own manager account'), { status: 400 });
  }
  const result = await pool.query(
    `UPDATE users SET is_active=$2, updated_at=now() WHERE id=$1 RETURNING id, phone_e164, email, display_name, role, is_active`,
    [targetUserId, isActive]
  );
  if (!result.rowCount) throw Object.assign(new Error('User not found'), { status: 404 });
  if (!isActive) {
    await pool.query('UPDATE user_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [targetUserId]);
  }
  await logAudit({ actorUserId: managerId, action: isActive ? 'manager.user_activated' : 'manager.user_deactivated', entityType: 'user', entityId: targetUserId });
  return result.rows[0];
}

export async function getAllBookings({ status = null, bookingType = null, limit = 100, offset = 0 } = {}) {
  const conditions = [];
  const params = [];

  if (status) {
    params.push(status);
    conditions.push(`b.status = $${params.length}`);
  }
  if (bookingType) {
    params.push(bookingType);
    conditions.push(`b.booking_type = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit, offset);
  const result = await pool.query(
    `SELECT b.id, b.booking_type, b.status, b.owner_approval_status, b.reserved_at, b.started_at, b.completed_at, b.cancelled_at,
      b.expected_return_at, b.estimated_fare, b.fare_amount, b.distance_km, b.payment_status, b.is_overdue,
      u.id AS user_id, u.display_name AS user_name, u.phone_e164 AS user_phone,
      bike.id AS bicycle_id, bike.name AS bicycle_name, bike.serial_number, bike.ownership_type,
      COALESCE(p.name, l.pickup_location, bike.pickup_location) AS pickup_station,
      COALESCE(r.name, l.pickup_location, bike.pickup_location) AS return_station
     FROM bookings b
     JOIN users u ON u.id = b.user_id
     JOIN bicycles bike ON bike.id = b.bicycle_id
     LEFT JOIN stations p ON p.id = b.pickup_station_id
     LEFT JOIN stations r ON r.id = b.return_station_id
     LEFT JOIN bicycle_listings l ON l.id = b.listing_id
     ${whereClause}
     ORDER BY b.reserved_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return result.rows;
}

export async function getAllReports({ status = null, priority = null, limit = 100, offset = 0 } = {}) {
  const conditions = [];
  const params = [];

  if (status) {
    params.push(status);
    conditions.push(`r.status = $${params.length}`);
  }
  if (priority) {
    params.push(priority);
    conditions.push(`r.priority = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit, offset);
  const result = await pool.query(
    `SELECT r.id, r.category, r.description, r.status, r.priority, r.assigned_to_name,
      r.resolution_notes, r.photo_url, r.resolved_at, r.created_at, r.updated_at,
      u.display_name AS reporter_name, u.phone_e164 AS reporter_phone,
      b.id AS bicycle_id, b.name AS bicycle_name, b.serial_number,
      s.id AS station_id, s.name AS station_name
     FROM issue_reports r
     JOIN users u ON u.id = r.reporter_user_id
     LEFT JOIN bicycles b ON b.id = r.bicycle_id
     LEFT JOIN stations s ON s.id = r.station_id
     ${whereClause}
     ORDER BY CASE r.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END, r.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return result.rows;
}

export async function updateReportStatus({ reportId, managerId, status, priority, assignedToName, resolutionNotes, createMaintenance }, io = null) {
  return updateReport({ reportId, managerId, status, priority, assignedToName, resolutionNotes, createMaintenance }, io);
}

export async function getOverdueRides() {
  const result = await pool.query(`
    SELECT b.id, b.booking_type, b.status, b.started_at, b.expected_return_at,
      GREATEST(0, CEIL(EXTRACT(EPOCH FROM (now() - COALESCE(b.expected_return_at, b.started_at + interval '2 hours'))) / 60))::int AS overdue_minutes,
      u.id AS user_id, u.display_name AS user_name, u.phone_e164 AS user_phone,
      bike.id AS bicycle_id, bike.name AS bicycle_name, bike.serial_number,
      COALESCE(p.name, bike.pickup_location) AS pickup_station,
      COALESCE(r.name, bike.pickup_location) AS return_station
     FROM bookings b
     JOIN users u ON u.id = b.user_id
     JOIN bicycles bike ON bike.id = b.bicycle_id
     LEFT JOIN stations p ON p.id = b.pickup_station_id
     LEFT JOIN stations r ON r.id = b.return_station_id
     WHERE b.status = 'in_ride'
       AND (b.expected_return_at < now() OR (b.expected_return_at IS NULL AND b.started_at < now() - interval '2 hours'))
     ORDER BY b.started_at ASC
  `);
  return result.rows;
}

export async function getSustainabilityStats() {
  const result = await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM rides WHERE status = 'completed') AS total_rides,
      (SELECT COALESCE(SUM(distance_km), 0)::numeric(10,2) FROM rides WHERE status = 'completed') AS total_distance_km,
      (SELECT COALESCE(SUM(co2_saved_kg), 0)::numeric(10,2) FROM green_mobility_records) AS total_co2_saved_kg,
      (SELECT COUNT(DISTINCT user_id)::int FROM rides WHERE status = 'completed') AS unique_users
  `);
  const methodologyRes = await pool.query(`SELECT value FROM platform_settings WHERE key = 'sustainability_methodology'`);
  return {
    ...result.rows[0],
    methodology: methodologyRes.rows[0]?.value || {
      emissionFactorKgPerKm: 0.12,
      assumedReplacementShare: 0.65,
      baselineCarKgPerKm: 0.185,
      note: 'Assumes 65% of short bicycle trips replace motorized urban transport at 0.185 kg CO2/km, yielding 0.12 kg CO2 avoided per km cycled.'
    }
  };
}

export async function getStationSustainability() {
  const result = await pool.query(`
    SELECT
      s.id, s.name, s.address, s.station_type, s.is_sample, s.sample_label,
      COUNT(DISTINCT r.user_id)::int AS unique_users,
      COUNT(r.id)::int AS total_pickups,
      COALESCE(SUM(r.distance_km), 0)::numeric(10,2) AS total_distance_km,
      COALESCE(SUM(g.co2_saved_kg), 0)::numeric(10,2) AS total_co2_saved_kg
    FROM stations s
    LEFT JOIN rides r ON r.pickup_station_id = s.id AND r.status = 'completed'
    LEFT JOIN green_mobility_records g ON g.ride_id = r.id
    WHERE s.is_active = true
    GROUP BY s.id
    ORDER BY total_pickups DESC NULLS LAST, s.name
  `);
  return result.rows;
}

export async function getPlatformSettings() {
  const commRes = await pool.query('SELECT * FROM commission_config WHERE is_active = true ORDER BY effective_from DESC LIMIT 1');
  const settingsRes = await pool.query('SELECT key, value, updated_at FROM platform_settings');
  const settingsMap = {};
  for (const row of settingsRes.rows) settingsMap[row.key] = row.value;
  return {
    commission: commRes.rows[0] || { commission_percent: 15, platform_fee_per_booking: 0 },
    settings: settingsMap
  };
}

export async function updatePlatformSettings({ commissionPercent, platformFeePerBooking, pricingDefaults, managerId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (commissionPercent !== undefined || platformFeePerBooking !== undefined) {
      await client.query('UPDATE commission_config SET is_active = false WHERE is_active = true');
      await client.query(
        'INSERT INTO commission_config (commission_percent, platform_fee_per_booking, is_active) VALUES ($1, $2, true)',
        [commissionPercent ?? 15, platformFeePerBooking ?? 0]
      );
    }
    if (pricingDefaults) {
      const currentPricingRes = await client.query("SELECT value FROM platform_settings WHERE key = 'pricing_defaults'");
      const currentPricing = currentPricingRes.rows[0]?.value || {};
      await client.query(
        `INSERT INTO platform_settings (key, value, updated_by, updated_at)
         VALUES ('pricing_defaults', $1, $2, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [JSON.stringify({ ...currentPricing, ...pricingDefaults }), managerId]
      );
    }
    await logAudit({ actorUserId: managerId, action: 'manager.settings_updated', entityType: 'platform_settings' }, client);
    await client.query('COMMIT');
    return getPlatformSettings();
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
