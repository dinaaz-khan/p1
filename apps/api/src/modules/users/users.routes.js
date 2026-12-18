import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { getUserDashboard } from './users.service.js';

export const usersRouter = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

usersRouter.use(requireAuth, requireRole('user'));

usersRouter.get('/dashboard', asyncRoute(async (req, res) => {
  const parsed = z.object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional()
  }).safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid coordinates' } });
  }
  const { latitude = null, longitude = null } = parsed.data;
  res.json(await getUserDashboard(req.user.id, { latitude, longitude }));
}));
