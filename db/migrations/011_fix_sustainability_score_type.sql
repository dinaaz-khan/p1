CREATE OR REPLACE FUNCTION calculate_ride_summary(user_id uuid)
RETURNS TABLE (
  total_rides bigint,
  total_distance_km numeric,
  total_co2_saved_kg numeric,
  green_mobility_score integer
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    COUNT(r.id)::bigint AS total_rides,
    COALESCE(SUM(r.distance_km), 0) AS total_distance_km,
    COALESCE(SUM(g.co2_saved_kg), 0) AS total_co2_saved_kg,
    COALESCE(
      LEAST(
        FLOOR(COALESCE(SUM(r.distance_km), 0) * 10) +
        FLOOR(COALESCE(SUM(g.co2_saved_kg), 0) * 100) +
        FLOOR(COUNT(r.id) * 5),
        1000
      ),
      0
    )::integer AS green_mobility_score
  FROM rides r
  LEFT JOIN green_mobility_records g ON g.ride_id = r.id
  WHERE r.user_id = calculate_ride_summary.user_id AND r.status = 'completed';
END;
$$ LANGUAGE plpgsql;
