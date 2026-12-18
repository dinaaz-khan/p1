import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { getDemandAnalytics } from './analytics.service.js';
import { getSmartAvailability } from '../stations/stations.service.js';
import { previewRedistribution } from '../redistribution/redistribution.service.js';

export const analyticsRouter = Router();

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const rateLimitStandard = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });

analyticsRouter.use(requireAuth, requireRole('manager'));

analyticsRouter.get('/demand', rateLimitStandard, asyncRoute(async (req, res) => {
  const parsed = z.object({
    startDate: z.string().optional(),
    endDate: z.string().optional()
  }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.json(await getDemandAnalytics(parsed.data));
}));

analyticsRouter.get('/redistribution', rateLimitStandard, asyncRoute(async (_req, res) => {
  res.json(await previewRedistribution());
}));

analyticsRouter.get('/stations/:id/expected-availability', asyncRoute(async (req, res) => {
  res.json(await getSmartAvailability(req.params.id));
}));
