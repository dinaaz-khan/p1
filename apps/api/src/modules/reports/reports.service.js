import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';
import { createNotification, notifyManagers } from '../notifications/notifications.service.js';

export async function listUserReports(userId) {
  const result = await pool.query(
    `SELECT r.id, r.category, r.description, r.status, r.priority, r.photo_url,
       r.resolution_notes, r.resolved_at, r.created_at, r.updated_at,
       b.id AS bicycle_id, b.name AS bicycle_name,
       s.id AS station_id, s.name AS station_name
     FROM issue_reports r
     LEFT JOIN bicycles b ON b.id = r.bicycle_id
     LEFT JOIN stations s ON s.id = r.station_id
     WHERE r.reporter_user_id = $1
     ORDER BY r.created_at DESC
     LIMIT 100`,
    [userId]
  );
  return result.rows;
}

export async function createReport({ userId, bicycleId = null, stationId = null, category, description, photoUrl = null }, io = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (bicycleId) {
      const b = await client.query('SELECT id, name FROM bicycles WHERE id=$1 FOR UPDATE', [bicycleId]);
      if (!b.rowCount) throw Object.assign(new Error('Bicycle not found'), { status: 404 });
      if (category === 'safety' || category === 'damage') {
        await client.query(
          "UPDATE bicycles SET status='under_maintenance', updated_at=now() WHERE id=$1 AND status NOT IN ('in_ride','reserved')",
          [bicycleId]
        );
      }
    }
    if (stationId) {
      const s = await client.query('SELECT id FROM stations WHERE id=$1', [stationId]);
      if (!s.rowCount) throw Object.assign(new Error('Station not found'), { status: 404 });
    }

    const result = await client.query(
      `INSERT INTO issue_reports (reporter_user_id, bicycle_id, station_id, category, description, photo_url, status)
       VALUES ($1,$2,$3,$4,$5,$6,'pending')
       RETURNING *`,
      [userId, bicycleId || null, stationId || null, category, description, photoUrl || null]
    );
    const report = result.rows[0];

    await notifyManagers({
      type: 'new_report',
      title: `New ${category.replace('_', ' ')} report`,
      message: description.slice(0, 140),
      metadata: { reportId: report.id, bicycleId, stationId },
      io
    }, client);

    await logAudit({
      actorUserId: userId,
      action: 'report.created',
      entityType: 'issue_report',
      entityId: report.id,
      metadata: { category, bicycleId, stationId }
    }, client);

    await client.query('COMMIT');
    return report;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function updateReport({ reportId, managerId, status, priority, assignedToName, resolutionNotes, createMaintenance }, io = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT * FROM issue_reports WHERE id=$1 FOR UPDATE', [reportId]);
    if (!existing.rowCount) throw Object.assign(new Error('Report not found'), { status: 404 });
    const prev = existing.rows[0];

    const nextStatus = status || prev.status;
    const nextPriority = priority || prev.priority;
    const nextAssigned = assignedToName !== undefined ? assignedToName : prev.assigned_to_name;
    const nextNotes = resolutionNotes !== undefined ? resolutionNotes : prev.resolution_notes;
    const resolvedAt = ['resolved', 'closed'].includes(nextStatus) ? 'COALESCE(resolved_at, now())' : 'NULL';

    const updated = await client.query(
      `UPDATE issue_reports
       SET status=$2, priority=$3, assigned_to_name=$4, resolution_notes=$5,
         resolved_at=${resolvedAt}, updated_at=now()
       WHERE id=$1
       RETURNING *`,
      [reportId, nextStatus, nextPriority, nextAssigned || null, nextNotes || null]
    );

    if (createMaintenance && prev.bicycle_id) {
      await client.query(
        `INSERT INTO maintenance_records (bicycle_id, report_id, station_id, reported_by, assigned_to_name, issue_summary, status)
         VALUES ($1,$2,$3,$4,$5,$6,'scheduled')`,
        [prev.bicycle_id, reportId, prev.station_id, prev.reporter_user_id, nextAssigned || null, prev.description.slice(0, 400)]
      );
      await client.query(
        `UPDATE bicycles SET status='under_maintenance', updated_at=now() WHERE id=$1 AND status NOT IN ('in_ride','reserved')`,
        [prev.bicycle_id]
      );
    }

    await createNotification({
      userId: prev.reporter_user_id,
      type: 'report_status',
      title: `Report updated: ${nextStatus.replace('_', ' ')}`,
      message: nextNotes || `Your ${prev.category.replace('_', ' ')} report status is now ${nextStatus.replace('_', ' ')}.`,
      metadata: { reportId, status: nextStatus },
      io
    }, client);

    await logAudit({
      actorUserId: managerId,
      action: 'report.updated',
      entityType: 'issue_report',
      entityId: reportId,
      metadata: { status: nextStatus, priority: nextPriority }
    }, client);

    await client.query('COMMIT');
    return updated.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
