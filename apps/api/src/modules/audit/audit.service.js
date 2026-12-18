import { pool } from '../../db/pool.js';

/**
 * Record a security or business audit event in audit_logs.
 */
export async function logAudit({ actorUserId = null, action, entityType = null, entityId = null, metadata = {} }, client = pool) {
  try {
    await client.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, $4, $5)`,
      [actorUserId, action, entityType, entityId, JSON.stringify(metadata || {})]
    );
  } catch (error) {
    console.error('Audit log error:', error.message);
  }
}

export async function listAuditLogs({ limit = 100, offset = 0, action = null } = {}) {
  const params = [];
  let where = '';
  if (action) {
    params.push(action);
    where = 'WHERE a.action = $1';
  }
  params.push(limit, offset);
  const result = await pool.query(
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at,
       u.display_name AS actor_name, u.role AS actor_role
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_user_id
     ${where}
     ORDER BY a.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return result.rows;
}
