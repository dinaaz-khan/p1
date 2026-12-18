import { pool } from '../../db/pool.js';

/**
 * Persist a notification and push it via Socket.IO if available.
 */
export async function createNotification({ userId, type, title, message, metadata = {}, io = null }, client = pool) {
  const result = await client.query(
    `INSERT INTO notifications (user_id, type, title, message, metadata)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, user_id, type, title, message, metadata, read_at, created_at`,
    [userId, type, title, message, JSON.stringify(metadata || {})]
  );
  const notification = result.rows[0];
  if (io) {
    io.to(`user:${userId}`).emit('notification:new', notification);
  }
  return notification;
}

/**
 * Notify all active managers of an operational event.
 */
export async function notifyManagers({ type, title, message, metadata = {}, io = null }, client = pool) {
  const managers = await client.query(`SELECT id FROM users WHERE role = 'manager' AND is_active = true`);
  const created = [];
  for (const manager of managers.rows) {
    created.push(await createNotification({ userId: manager.id, type, title, message, metadata, io }, client));
  }
  return created;
}

export async function listUserNotifications(userId, { limit = 50, unreadOnly = false } = {}) {
  const result = await pool.query(
    `SELECT id, type, title, message, metadata, read_at, created_at
     FROM notifications
     WHERE user_id = $1 ${unreadOnly ? 'AND read_at IS NULL' : ''}
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, limit]
  );
  const unreadRes = await pool.query(
    'SELECT count(*)::int AS unread_count FROM notifications WHERE user_id = $1 AND read_at IS NULL',
    [userId]
  );
  return {
    notifications: result.rows,
    unreadCount: unreadRes.rows[0].unread_count
  };
}

export async function markNotificationRead(id, userId) {
  const result = await pool.query(
    `UPDATE notifications SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND user_id = $2
     RETURNING id, read_at`,
    [id, userId]
  );
  return result.rows[0] || null;
}

export async function markAllNotificationsRead(userId) {
  await pool.query(
    'UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL',
    [userId]
  );
}
