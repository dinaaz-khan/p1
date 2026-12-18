import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import {
  approveRecommendation,
  completeTransfer,
  generateRedistributionRecommendations,
  listRedistributionData,
  rejectRecommendation,
  startTransfer
} from './redistribution.service.js';

export const redistributionRouter = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();

redistributionRouter.use(requireAuth, requireRole('manager'));

redistributionRouter.get('/', asyncRoute(async (_req, res) => {
  res.json(await listRedistributionData());
}));

redistributionRouter.post('/generate', asyncRoute(async (req, res) => {
  res.status(201).json(await generateRedistributionRecommendations(req.user.id));
}));

redistributionRouter.post('/:id/approve', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid recommendation id' } });
  const parsed = z.object({
    assignedToName: z.string().trim().max(120).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable()
  }).safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.status(201).json({ transfer: await approveRecommendation({ id: req.params.id, managerId: req.user.id, ...parsed.data }) });
}));

redistributionRouter.post('/:id/reject', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid recommendation id' } });
  const parsed = z.object({ rejectionReason: z.string().trim().max(500).optional().nullable() }).safeParse(req.body || {});
  res.json({ recommendation: await rejectRecommendation({ id: req.params.id, managerId: req.user.id, rejectionReason: parsed.data?.rejectionReason }) });
}));

redistributionRouter.post('/transfers/:id/start', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid transfer id' } });
  res.json({ transfer: await startTransfer({ transferId: req.params.id, managerId: req.user.id }) });
}));

redistributionRouter.post('/transfers/:id/complete', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid transfer id' } });
  res.json({ transfer: await completeTransfer({ transferId: req.params.id, managerId: req.user.id }) });
}));
