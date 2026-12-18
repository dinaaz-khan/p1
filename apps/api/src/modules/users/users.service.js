import { pool } from '../../db/pool.js';

export async function getUserDashboard(userId, { latitude = null, longitude = null } = {}) {
  const hasCoords = latitude != null && longitude != null;

  const summaryRes = await pool.query(
    `SELECT
      (SELECT count(*)::int FROM bookings WHERE user_id = $1 AND status IN ('pending_approval','reserved','in_ride')) AS active_bookings,
      (SELECT count(*)::int FROM bicycle_listings WHERE owner_user_id = $1) AS my_listings,
      (SELECT count(*)::int FROM bicycle_listings WHERE owner_user_id = $1 AND status IN ('approved','active')) AS active_listings,
      (SELECT count(*)::int FROM rides WHERE user_id = $1 AND status = 'completed') AS completed_rides,
      (SELECT count(*)::int FROM issue_reports WHERE reporter_user_id = $1) AS my_reports,
      (SELECT COALESCE(SUM(total_earnings), 0)::numeric(10,2) FROM bicycle_listings WHERE owner_user_id = $1) AS total_earnings`,
    [userId]
  );

  const nearbyBikesRes = hasCoords
    ? await pool.query(
        `SELECT count(*)::int AS count
         FROM bicycles b
         JOIN stations s ON s.id = b.station_id
         WHERE b.ownership_type = 'platform' AND b.status = 'available' AND s.is_active = true
           AND ST_DWithin(s.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, 5000)`,
        [latitude, longitude]
      )
    : await pool.query(
        `SELECT count(*)::int AS count
         FROM bicycles b
         LEFT JOIN stations s ON s.id = b.station_id
         WHERE b.status = 'available' AND (b.ownership_type = 'user' OR s.is_active = true)`
      );

  const stationsRes = await pool.query(
    `SELECT s.id, s.name, s.address, s.station_type, s.capacity, s.is_active, s.is_sample, s.sample_label,
       ST_Y(s.location::geometry)::float8 AS latitude,
       ST_X(s.location::geometry)::float8 AS longitude,
       count(b.id) FILTER (WHERE b.status = 'available')::int AS available_bicycles,
       count(b.id)::int AS assigned_bicycles,
       CASE WHEN $1::double precision IS NULL THEN NULL ELSE
         round(ST_Distance(s.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography)::numeric)::int
       END AS distance_m
     FROM stations s
     LEFT JOIN bicycles b ON b.station_id = s.id AND b.ownership_type = 'platform'
     WHERE s.is_active = true
     GROUP BY s.id
     ORDER BY distance_m NULLS LAST, available_bicycles DESC, s.name
     LIMIT 6`,
    [latitude, longitude]
  );

  const activityRes = await pool.query(
    `SELECT * FROM (
      SELECT 'booking' AS kind, b.id, b.status AS status, bike.name AS title,
        COALESCE(p.name, bike.pickup_location, 'Peer-to-peer') AS subtitle,
        b.reserved_at AS occurred_at
      FROM bookings b
      JOIN bicycles bike ON bike.id = b.bicycle_id
      LEFT JOIN stations p ON p.id = b.pickup_station_id
      WHERE b.user_id = $1
      UNION ALL
      SELECT 'listing' AS kind, l.id, l.status AS status, bike.name AS title,
        l.pickup_location AS subtitle,
        l.updated_at AS occurred_at
      FROM bicycle_listings l
      JOIN bicycles bike ON bike.id = l.bicycle_id
      WHERE l.owner_user_id = $1
      UNION ALL
      SELECT 'report' AS kind, r.id, r.status AS status, r.category AS title,
        left(r.description, 80) AS subtitle,
        r.updated_at AS occurred_at
      FROM issue_reports r
      WHERE r.reporter_user_id = $1
    ) items
    ORDER BY occurred_at DESC
    LIMIT 10`,
    [userId]
  );

  return {
    summary: {
      ...summaryRes.rows[0],
      nearby_available_bicycles: nearbyBikesRes.rows[0].count
    },
    nearbyStations: stationsRes.rows,
    recentActivity: activityRes.rows
  };
}
