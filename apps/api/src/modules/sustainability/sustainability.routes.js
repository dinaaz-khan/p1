import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { getUserRideHistory, getUserSustainability } from './sustainability.service.js';
import { getStationSustainability, getSustainabilityStats } from '../manager/manager.service.js';

export const sustainabilityRouter = Router();
export const userSustainabilityRouter = Router();

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const rateLimitStandard = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });

sustainabilityRouter.use(requireAuth, requireRole('manager'));
sustainabilityRouter.get('/', asyncRoute(async (_req, res) => {
  const [stats, stationStats] = await Promise.all([getSustainabilityStats(), getStationSustainability()]);
  res.json({ stats, stationStats });
}));

userSustainabilityRouter.use(requireAuth, requireRole('user'));

userSustainabilityRouter.get('/', asyncRoute(async (req, res) => {
  const stats = await getUserSustainability(req.user.id);
  res.json({ stats });
}));

userSustainabilityRouter.get('/history', rateLimitStandard, asyncRoute(async (req, res) => {
  const parsed = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0)
  }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.json({ rides: await getUserRideHistory(req.user.id, parsed.data) });
}));
