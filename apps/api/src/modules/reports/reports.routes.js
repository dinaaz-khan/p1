import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { createReport, listUserReports } from './reports.service.js';

export const reportsRouter = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();

reportsRouter.use(requireAuth, requireRole('user'));

reportsRouter.get('/mine', asyncRoute(async (req, res) => {
  res.json({ reports: await listUserReports(req.user.id) });
}));

reportsRouter.post('/', asyncRoute(async (req, res) => {
  const parsed = z.object({
    bicycleId: uuid.optional().nullable(),
    stationId: uuid.optional().nullable(),
    category: z.enum(['damage', 'unavailable', 'incorrect_availability', 'station_issue', 'safety', 'shortage', 'other']),
    description: z.string().trim().min(5).max(2000),
    photoUrl: z.string().max(1000).optional().nullable()
  }).refine((v) => v.bicycleId || v.stationId, { message: 'Select a bicycle or station for this report' }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const report = await createReport({ userId: req.user.id, ...parsed.data }, req.app.get('io'));
  res.status(201).json({ report });
}));
