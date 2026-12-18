import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import {
  createMaintenanceRecord,
  listMaintenanceRecords,
  updateMaintenanceRecord
} from './maintenance.service.js';

export const maintenanceRouter = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();

maintenanceRouter.use(requireAuth, requireRole('manager'));

maintenanceRouter.get('/', asyncRoute(async (req, res) => {
  const status = req.query.status || null;
  const bicycleId = uuid.safeParse(req.query.bicycleId).success ? req.query.bicycleId : null;
  res.json({ records: await listMaintenanceRecords({ status, bicycleId }) });
}));

maintenanceRouter.post('/', asyncRoute(async (req, res) => {
  const parsed = z.object({
    bicycleId: uuid,
    reportId: uuid.optional().nullable(),
    assignedToName: z.string().trim().max(120).optional().nullable(),
    issueSummary: z.string().trim().min(3).max(500),
    workNotes: z.string().trim().max(2000).optional().nullable(),
    cost: z.coerce.number().min(0).default(0)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const record = await createMaintenanceRecord({ ...parsed.data, managerId: req.user.id });
  res.status(201).json({ record });
}));

maintenanceRouter.patch('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid maintenance record id' } });
  const parsed = z.object({
    status: z.enum(['scheduled', 'in_progress', 'completed', 'cancelled']).optional(),
    assignedToName: z.string().trim().max(120).optional().nullable(),
    workNotes: z.string().trim().max(2000).optional().nullable(),
    cost: z.coerce.number().min(0).optional(),
    restoreBicycleAvailable: z.boolean().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const record = await updateMaintenanceRecord({ id: req.params.id, ...parsed.data, managerId: req.user.id });
  res.json({ record });
}));
