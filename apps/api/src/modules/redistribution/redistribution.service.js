import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';

export async function previewRedistribution() {
  const result = await pool.query(`
    WITH station_inventory AS (
      SELECT
        s.id, s.name, s.address, s.capacity, s.target_inventory, s.location,
        COALESCE(f.available_count, 0)::int AS available_count,
        COALESCE(f.assigned_count, 0)::int AS assigned_count,
        COALESCE(inb.inbound_count, 0)::int AS inbound_count,
        GREATEST(s.target_inventory - (COALESCE(f.available_count, 0) + COALESCE(inb.inbound_count, 0)), 0)::int AS effective_shortage,
        GREATEST(COALESCE(f.available_count, 0) - s.target_inventory, 0)::int AS surplus_count,
        GREATEST(s.capacity - COALESCE(f.assigned_count, 0) - COALESCE(inb.inbound_count, 0), 0)::int AS free_docks
      FROM stations s
      LEFT JOIN (
        SELECT station_id,
          COUNT(*)::int AS assigned_count,
          COUNT(*) FILTER (WHERE status='available')::int AS available_count
        FROM bicycles
        WHERE ownership_type='platform' AND station_id IS NOT NULL
        GROUP BY station_id
      ) f ON f.station_id = s.id
      LEFT JOIN (
        SELECT b.return_station_id AS station_id, COUNT(*)::int AS inbound_count
        FROM bookings b JOIN bicycles bike ON bike.id = b.bicycle_id
        WHERE b.status = 'in_ride' AND bike.ownership_type = 'platform'
        GROUP BY b.return_station_id
      ) inb ON inb.station_id = s.id
      WHERE s.is_active = true
    ),
    pairs AS (
      SELECT
        sf.id AS from_station_id,
        sf.name AS from_station_name,
        st.id AS to_station_id,
        st.name AS to_station_name,
        LEAST(sf.surplus_count, st.effective_shortage, st.free_docks)::int AS transfer_count,
        round(ST_Distance(sf.location, st.location)::numeric)::int AS distance_m,
        sf.surplus_count AS from_surplus,
        st.effective_shortage AS to_shortage
      FROM station_inventory sf
      CROSS JOIN station_inventory st
      WHERE sf.surplus_count > 0
        AND st.effective_shortage > 0
        AND st.free_docks > 0
        AND sf.id <> st.id
        AND ST_Distance(sf.location, st.location) <= 25000
      ORDER BY st.effective_shortage DESC, ST_Distance(sf.location, st.location) ASC
      LIMIT 20
    )
    SELECT
      (SELECT COALESCE(json_agg(json_build_object(
        'station_id', id, 'station_name', name, 'capacity', capacity, 'target_inventory', target_inventory,
        'available_count', available_count, 'assigned_count', assigned_count, 'inbound_count', inbound_count,
        'shortage_count', effective_shortage, 'surplus_count', surplus_count, 'free_docks', free_docks
      ) ORDER BY name), '[]'::json) FROM station_inventory) AS station_inventory,
      (SELECT COALESCE(json_agg(row_to_json(pairs)), '[]'::json) FROM pairs WHERE transfer_count > 0) AS candidate_recommendations
  `);
  return result.rows[0];
}

export async function listRedistributionData() {
  const preview = await previewRedistribution();
  const recsRes = await pool.query(`
    SELECT r.*, sf.name AS from_station_name, st.name AS to_station_name,
      u.display_name AS reviewed_by_name
    FROM redistribution_recommendations r
    JOIN stations sf ON sf.id = r.from_station_id
    JOIN stations st ON st.id = r.to_station_id
    LEFT JOIN users u ON u.id = r.reviewed_by
    ORDER BY r.created_at DESC
    LIMIT 50
  `);
  const transfersRes = await pool.query(`
    SELECT t.*, sf.name AS from_station_name, st.name AS to_station_name,
      u.display_name AS approved_by_name
    FROM bicycle_transfers t
    JOIN stations sf ON sf.id = t.from_station_id
    JOIN stations st ON st.id = t.to_station_id
    LEFT JOIN users u ON u.id = t.approved_by
    ORDER BY t.created_at DESC
    LIMIT 50
  `);
  return {
    ...preview,
    persistedRecommendations: recsRes.rows,
    transfers: transfersRes.rows
  };
}

export async function generateRedistributionRecommendations(managerId) {
  const preview = await previewRedistribution();
  const candidates = preview.candidate_recommendations || [];
  const created = [];

  for (const c of candidates) {
    // Avoid duplicating an identical pending recommendation
    const exists = await pool.query(
      `SELECT id FROM redistribution_recommendations
       WHERE from_station_id = $1 AND to_station_id = $2 AND status = 'pending'`,
      [c.from_station_id, c.to_station_id]
    );
    if (exists.rowCount) continue;

    const rationale = `${c.from_station_name} has ${c.from_surplus} surplus available bicycles; ${c.to_station_name} is ${c.to_shortage} below target (distance ${(c.distance_m / 1000).toFixed(2)} km).`;
    const res = await pool.query(
      `INSERT INTO redistribution_recommendations
        (from_station_id, to_station_id, recommended_count, distance_m, from_surplus, to_shortage, rationale, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pending')
       RETURNING *`,
      [c.from_station_id, c.to_station_id, c.transfer_count, c.distance_m, c.from_surplus, c.to_shortage, rationale]
    );
    created.push(res.rows[0]);
  }

  await logAudit({
    actorUserId: managerId,
    action: 'redistribution.generated',
    entityType: 'redistribution_recommendation',
    metadata: { count: created.length }
  });
  return { createdCount: created.length, recommendations: created };
}

export async function approveRecommendation({ id, managerId, assignedToName = null, notes = null }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const recRes = await client.query('SELECT * FROM redistribution_recommendations WHERE id=$1 FOR UPDATE', [id]);
    if (!recRes.rowCount) throw Object.assign(new Error('Recommendation not found'), { status: 404 });
    const rec = recRes.rows[0];
    if (rec.status !== 'pending') throw Object.assign(new Error('Recommendation has already been reviewed'), { status: 409 });

    // Select eligible platform-owned available bicycles at source station (never user-owned!)
    const bikesRes = await client.query(
      `SELECT id FROM bicycles
       WHERE station_id = $1 AND ownership_type = 'platform' AND status = 'available'
       ORDER BY updated_at ASC
       LIMIT $2
       FOR UPDATE`,
      [rec.from_station_id, rec.recommended_count]
    );
    if (!bikesRes.rowCount) {
      throw Object.assign(new Error('No available platform bicycles remain at the source station'), { status: 409 });
    }
    const bicycleIds = bikesRes.rows.map((r) => r.id);

    await client.query(
      `UPDATE redistribution_recommendations SET status='approved', reviewed_by=$2, reviewed_at=now() WHERE id=$1`,
      [id, managerId]
    );

    const transferRes = await client.query(
      `INSERT INTO bicycle_transfers
        (recommendation_id, from_station_id, to_station_id, bicycle_ids, bicycle_count, assigned_to_name, status, approved_by, notes)
       VALUES ($1,$2,$3,$4,$5,$6,'assigned',$7,$8)
       RETURNING *`,
      [id, rec.from_station_id, rec.to_station_id, JSON.stringify(bicycleIds), bicycleIds.length, assignedToName, managerId, notes]
    );

    await logAudit({
      actorUserId: managerId,
      action: 'redistribution.approved',
      entityType: 'bicycle_transfer',
      entityId: transferRes.rows[0].id,
      metadata: { recommendationId: id, bicycleCount: bicycleIds.length }
    }, client);

    await client.query('COMMIT');
    return transferRes.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function rejectRecommendation({ id, managerId, rejectionReason = null }) {
  const res = await pool.query(
    `UPDATE redistribution_recommendations
     SET status='rejected', reviewed_by=$2, reviewed_at=now(), rejection_reason=$3
     WHERE id=$1 AND status='pending'
     RETURNING *`,
    [id, managerId, rejectionReason || 'Rejected by manager']
  );
  if (!res.rowCount) throw Object.assign(new Error('Pending recommendation not found'), { status: 404 });
  await logAudit({ actorUserId: managerId, action: 'redistribution.rejected', entityType: 'redistribution_recommendation', entityId: id });
  return res.rows[0];
}

export async function startTransfer({ transferId, managerId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const trRes = await client.query('SELECT * FROM bicycle_transfers WHERE id=$1 FOR UPDATE', [transferId]);
    if (!trRes.rowCount) throw Object.assign(new Error('Transfer not found'), { status: 404 });
    const tr = trRes.rows[0];
    if (tr.status !== 'assigned') throw Object.assign(new Error('Transfer must be in assigned state to start transit'), { status: 409 });

    const bicycleIds = Array.isArray(tr.bicycle_ids) ? tr.bicycle_ids : [];
    const moved = await client.query(
      `UPDATE bicycles SET station_id=NULL, status='unavailable', updated_at=now()
       WHERE id = ANY($1::uuid[]) AND ownership_type='platform' AND status='available' AND station_id=$2
       RETURNING id`,
      [bicycleIds, tr.from_station_id]
    );
    if (!moved.rowCount) {
      throw Object.assign(new Error('Selected bicycles are no longer available at the source station'), { status: 409 });
    }
    const actualIds = moved.rows.map((r) => r.id);

    const updated = await client.query(
      `UPDATE bicycle_transfers SET status='in_transit', bicycle_ids=$2, bicycle_count=$3, started_at=now(), updated_at=now()
       WHERE id=$1 RETURNING *`,
      [transferId, JSON.stringify(actualIds), actualIds.length]
    );
    await logAudit({ actorUserId: managerId, action: 'transfer.in_transit', entityType: 'bicycle_transfer', entityId: transferId, metadata: { count: actualIds.length } }, client);
    await client.query('COMMIT');
    return updated.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function completeTransfer({ transferId, managerId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const trRes = await client.query('SELECT * FROM bicycle_transfers WHERE id=$1 FOR UPDATE', [transferId]);
    if (!trRes.rowCount) throw Object.assign(new Error('Transfer not found'), { status: 404 });
    const tr = trRes.rows[0];
    if (!['assigned', 'in_transit'].includes(tr.status)) {
      throw Object.assign(new Error('Transfer cannot be completed from its current status'), { status: 409 });
    }

    const destRes = await client.query('SELECT id, name, capacity, is_active FROM stations WHERE id=$1 FOR UPDATE', [tr.to_station_id]);
    if (!destRes.rowCount || !destRes.rows[0].is_active) {
      throw Object.assign(new Error('Destination station is not active'), { status: 409 });
    }
    const dest = destRes.rows[0];

    const assignedRes = await client.query(
      `SELECT count(*)::int AS n FROM bicycles WHERE station_id=$1 AND ownership_type='platform'`,
      [tr.to_station_id]
    );
    const bicycleIds = Array.isArray(tr.bicycle_ids) ? tr.bicycle_ids : [];
    if (assignedRes.rows[0].n + bicycleIds.length > dest.capacity) {
      throw Object.assign(new Error(`Destination station "${dest.name}" lacks sufficient free dock capacity`), { status: 409 });
    }

    for (const bikeId of bicycleIds) {
      await client.query(
        `UPDATE bicycles SET station_id=$2, status='available', last_confirmed_location=$3, last_confirmed_at=now(), updated_at=now()
         WHERE id=$1 AND ownership_type='platform'`,
        [bikeId, tr.to_station_id, dest.name]
      );
    }

    const updated = await client.query(
      `UPDATE bicycle_transfers SET status='completed', completed_at=now(), updated_at=now() WHERE id=$1 RETURNING *`,
      [transferId]
    );
    if (tr.recommendation_id) {
      await client.query(`UPDATE redistribution_recommendations SET status='completed' WHERE id=$1`, [tr.recommendation_id]);
    }
    await logAudit({ actorUserId: managerId, action: 'transfer.completed', entityType: 'bicycle_transfer', entityId: transferId, metadata: { count: bicycleIds.length } }, client);
    await client.query('COMMIT');
    return updated.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
