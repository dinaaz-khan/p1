import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { getUserRideHistory } from '../sustainability/sustainability.service.js';

export const ridesRouter = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

ridesRouter.use(requireAuth, requireRole('user'));

ridesRouter.get('/mine', asyncRoute(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  res.json({ rides: await getUserRideHistory(req.user.id, { limit, offset }) });
}));
