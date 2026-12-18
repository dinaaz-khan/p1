import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';

export async function listMaintenanceRecords({ status = null, bicycleId = null } = {}) {
  const params = [];
  const conds = [];
  if (status) {
    params.push(status);
    conds.push(`m.status = $${params.length}`);
  }
  if (bicycleId) {
    params.push(bicycleId);
    conds.push(`m.bicycle_id = $${params.length}`);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const result = await pool.query(
    `SELECT m.*, b.name AS bicycle_name, b.serial_number, b.status AS bicycle_status,
       s.name AS station_name, u.display_name AS reported_by_name
     FROM maintenance_records m
     JOIN bicycles b ON b.id = m.bicycle_id
     LEFT JOIN stations s ON s.id = COALESCE(m.station_id, b.station_id)
     LEFT JOIN users u ON u.id = m.reported_by
     ${where}
     ORDER BY m.created_at DESC
     LIMIT 100`,
    params
  );
  return result.rows;
}

export async function createMaintenanceRecord({ bicycleId, reportId = null, assignedToName = null, issueSummary, workNotes = null, cost = 0, managerId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const bikeRes = await client.query('SELECT id, station_id, status FROM bicycles WHERE id=$1 FOR UPDATE', [bicycleId]);
    if (!bikeRes.rowCount) throw Object.assign(new Error('Bicycle not found'), { status: 404 });
    const bike = bikeRes.rows[0];

    const inserted = await client.query(
      `INSERT INTO maintenance_records (bicycle_id, report_id, station_id, reported_by, assigned_to_name, issue_summary, work_notes, cost, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'scheduled')
       RETURNING *`,
      [bicycleId, reportId, bike.station_id, managerId, assignedToName, issueSummary, workNotes, cost]
    );

    if (!['in_ride', 'reserved'].includes(bike.status)) {
      await client.query(`UPDATE bicycles SET status='under_maintenance', updated_at=now() WHERE id=$1`, [bicycleId]);
    }
    await logAudit({ actorUserId: managerId, action: 'maintenance.created', entityType: 'maintenance_record', entityId: inserted.rows[0].id, metadata: { bicycleId } }, client);
    await client.query('COMMIT');
    return inserted.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function updateMaintenanceRecord({ id, status, assignedToName, workNotes, cost, restoreBicycleAvailable = true, managerId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT * FROM maintenance_records WHERE id=$1 FOR UPDATE', [id]);
    if (!existing.rowCount) throw Object.assign(new Error('Maintenance record not found'), { status: 404 });
    const prev = existing.rows[0];

    const nextStatus = status || prev.status;
    const startedAt = nextStatus === 'in_progress' && !prev.started_at ? 'now()' : 'started_at';
    const completedAt = nextStatus === 'completed' ? 'COALESCE(completed_at, now())' : 'completed_at';

    const updated = await client.query(
      `UPDATE maintenance_records
       SET status=$2,
         assigned_to_name=$3,
         work_notes=$4,
         cost=$5,
         started_at=${startedAt},
         completed_at=${completedAt},
         updated_at=now()
       WHERE id=$1
       RETURNING *`,
      [
        id,
        nextStatus,
        assignedToName !== undefined ? assignedToName : prev.assigned_to_name,
        workNotes !== undefined ? workNotes : prev.work_notes,
        cost !== undefined ? cost : prev.cost
      ]
    );

    if (nextStatus === 'in_progress') {
      await client.query(`UPDATE bicycles SET status='under_maintenance', updated_at=now() WHERE id=$1 AND status NOT IN ('in_ride','reserved')`, [prev.bicycle_id]);
    } else if (nextStatus === 'completed' && restoreBicycleAvailable) {
      await client.query(`UPDATE bicycles SET status='available', updated_at=now() WHERE id=$1 AND status='under_maintenance'`, [prev.bicycle_id]);
    }

    await logAudit({ actorUserId: managerId, action: 'maintenance.updated', entityType: 'maintenance_record', entityId: id, metadata: { status: nextStatus } }, client);
    await client.query('COMMIT');
    return updated.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
