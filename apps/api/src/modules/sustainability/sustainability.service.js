import { pool } from '../../db/pool.js';

export async function getUserSustainability(userId) {
  const summaryRes = await pool.query(`SELECT * FROM calculate_ride_summary($1)`, [userId]);
  const methodologyRes = await pool.query(`SELECT value FROM platform_settings WHERE key = 'sustainability_methodology'`);
  return {
    ...summaryRes.rows[0],
    methodology: methodologyRes.rows[0]?.value || {
      emissionFactorKgPerKm: 0.12,
      assumedReplacementShare: 0.65,
      baselineCarKgPerKm: 0.185,
      note: 'Assumes 65% of short bicycle trips replace motorized urban transport at 0.185 kg CO2/km, yielding 0.12 kg CO2 avoided per km cycled.'
    }
  };
}

export async function getUserRideHistory(userId, { limit = 50, offset = 0 } = {}) {
  const result = await pool.query(`
    SELECT
      r.id, r.booking_id, r.distance_km, r.actual_pickup_time, r.actual_dropoff_time,
      r.duration_minutes, r.fare_amount, r.overdue_minutes, r.qr_verified,
      b.name AS bicycle_name, b.ownership_type,
      COALESCE(p.name, b.pickup_location) AS pickup_station,
      COALESCE(d.name, b.pickup_location) AS dropoff_station,
      g.co2_saved_kg
    FROM rides r
    JOIN bicycles b ON b.id = r.bicycle_id
    LEFT JOIN stations p ON p.id = r.pickup_station_id
    LEFT JOIN stations d ON d.id = r.dropoff_station_id
    LEFT JOIN green_mobility_records g ON g.ride_id = r.id
    WHERE r.user_id = $1 AND r.status = 'completed'
    ORDER BY r.actual_pickup_time DESC
    LIMIT $2 OFFSET $3
  `, [userId, limit, offset]);
  return result.rows;
}
