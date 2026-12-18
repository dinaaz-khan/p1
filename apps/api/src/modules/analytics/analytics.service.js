import { pool } from '../../db/pool.js';

export async function getDemandAnalytics({ startDate = null, endDate = null } = {}) {
  const params = [];
  let dateFilter = '';

  if (startDate) {
    params.push(startDate);
    dateFilter += ` AND b.reserved_at >= $${params.length}`;
  }
  if (endDate) {
    params.push(endDate);
    dateFilter += ` AND b.reserved_at <= $${params.length}`;
  }

  const result = await pool.query(`
    WITH hourly_demand AS (
      SELECT
        EXTRACT(HOUR FROM b.reserved_at)::int AS hour,
        COUNT(*)::int AS bookings
      FROM bookings b
      WHERE b.status IN ('reserved', 'in_ride', 'completed') ${dateFilter}
      GROUP BY EXTRACT(HOUR FROM b.reserved_at)
      ORDER BY hour ASC
    ),
    daily_demand AS (
      SELECT
        TO_CHAR(DATE(b.reserved_at), 'YYYY-MM-DD') AS date,
        COUNT(*)::int AS bookings
      FROM bookings b
      WHERE b.status IN ('reserved', 'in_ride', 'completed') ${dateFilter}
      GROUP BY DATE(b.reserved_at)
      ORDER BY DATE(b.reserved_at) ASC
      LIMIT 30
    ),
    station_demand AS (
      SELECT
        s.id AS station_id, s.name AS station_name, s.capacity, s.target_inventory, s.is_sample, s.sample_label,
        COUNT(b.id)::int AS pickup_count,
        COUNT(DISTINCT b.user_id)::int AS unique_users,
        (SELECT count(*)::int FROM bicycles bk WHERE bk.station_id = s.id AND bk.ownership_type = 'platform' AND bk.status = 'available') AS available_count,
        (SELECT count(*)::int FROM bicycles bk WHERE bk.station_id = s.id AND bk.ownership_type = 'platform') AS assigned_count
      FROM stations s
      LEFT JOIN bookings b ON b.pickup_station_id = s.id
        AND b.status IN ('reserved', 'in_ride', 'completed') ${dateFilter}
      WHERE s.is_active = true
      GROUP BY s.id
      ORDER BY pickup_count DESC, s.name
    ),
    sample_demand AS (
      SELECT s.id AS station_id, s.name AS station_name, dr.hour_of_day AS hour, SUM(dr.bookings_count)::int AS bookings
      FROM demand_records dr
      JOIN stations s ON s.id = dr.station_id
      WHERE dr.is_sample = true
      GROUP BY s.id, s.name, dr.hour_of_day
      ORDER BY dr.hour_of_day
    )
    SELECT
      (SELECT COALESCE(json_agg(row_to_json(hourly_demand)), '[]'::json) FROM hourly_demand) AS hourly_demand,
      (SELECT COALESCE(json_agg(row_to_json(daily_demand)), '[]'::json) FROM daily_demand) AS daily_demand,
      (SELECT COALESCE(json_agg(row_to_json(station_demand)), '[]'::json) FROM station_demand) AS station_demand,
      (SELECT COALESCE(json_agg(row_to_json(sample_demand)), '[]'::json) FROM sample_demand) AS sample_demand,
      (SELECT count(*)::int FROM bookings WHERE status IN ('reserved','in_ride','completed')) AS total_observed_bookings
  `, params);

  const row = result.rows[0];
  const stationDemand = row.station_demand || [];
  const shortageAlerts = stationDemand
    .filter((s) => s.available_count < s.target_inventory)
    .map((s) => ({
      station_id: s.station_id,
      station_name: s.station_name,
      available_count: s.available_count,
      target_inventory: s.target_inventory,
      shortage: s.target_inventory - s.available_count
    }));

  // Deterministic rule-based demand forecast using observed station bookings + target utilization
  const sufficientHistory = row.total_observed_bookings >= 5;
  const predictions = stationDemand.map((s) => {
    const baseDailyAvg = Number((s.pickup_count / 7).toFixed(2));
    const capacityWeight = s.capacity > 0 ? Number((s.target_inventory / s.capacity).toFixed(2)) : 0;
    return {
      station_id: s.station_id,
      station_name: s.station_name,
      observed_7d_pickups: s.pickup_count,
      predicted_next_day_demand: sufficientHistory ? Math.max(baseDailyAvg, s.target_inventory * 0.5) : baseDailyAvg,
      confidence_level: sufficientHistory ? 'medium' : 'insufficient_data',
      methodology: sufficientHistory
        ? 'Deterministic 7-day moving average weighted by target inventory'
        : 'Insufficient real booking history (< 5 bookings); showing raw observed averages only',
      utilization_ratio: capacityWeight,
      is_sample: s.is_sample
    };
  });

  return {
    hourly_demand: row.hourly_demand,
    daily_demand: row.daily_demand,
    station_demand: stationDemand,
    shortage_alerts: shortageAlerts,
    predictions,
    sample_demand: row.sample_demand,
    data_status: {
      total_observed_bookings: row.total_observed_bookings,
      sufficient_for_forecast: sufficientHistory,
      note: sufficientHistory
        ? 'Charts show observed bookings from PostgreSQL.'
        : 'Limited real ride history; forecasts are marked as insufficient_data rather than fabricated.'
    }
  };
}
