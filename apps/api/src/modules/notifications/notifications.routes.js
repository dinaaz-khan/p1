import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from './notifications.service.js';

export const notificationsRouter = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();

notificationsRouter.use(requireAuth);

notificationsRouter.get('/', asyncRoute(async (req, res) => {
  const unreadOnly = req.query.unreadOnly === 'true';
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  res.json(await listUserNotifications(req.user.id, { limit, unreadOnly }));
}));

notificationsRouter.post('/:id/read', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid notification id' } });
  }
  const updated = await markNotificationRead(req.params.id, req.user.id);
  if (!updated) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Notification not found' } });
  res.json({ notification: updated });
}));

notificationsRouter.post('/read-all', asyncRoute(async (req, res) => {
  await markAllNotificationsRead(req.user.id);
  res.status(204).end();
}));
