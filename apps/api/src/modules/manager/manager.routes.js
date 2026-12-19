import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { listAuditLogs } from '../audit/audit.service.js';
import {
  getAllBookings,
  getAllReports,
  getAllUsers,
  getManagerOverview,
  getOverdueRides,
  getPlatformSettings,
  getStationSustainability,
  getSustainabilityStats,
  setUserActiveStatus,
  updatePlatformSettings,
  updateReportStatus
} from './manager.service.js';

export const managerRouter = Router();

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();
const rateLimitStandard = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });

managerRouter.use(requireAuth, requireRole('manager'));

managerRouter.get('/demo-overview', asyncRoute(async (_req, res) => {
  res.json({ overview: await getManagerOverview() });
}));

managerRouter.get('/overview', asyncRoute(async (_req, res) => {
  res.json({ overview: await getManagerOverview() });
}));

managerRouter.get('/users', rateLimitStandard, asyncRoute(async (req, res) => {
  const parsed = z.object({
    search: z.string().trim().max(100).optional(),
    role: z.enum(['user', 'manager']).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0)
  }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.json({ users: await getAllUsers(parsed.data) });
}));

managerRouter.patch('/users/:id/status', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid user id' } });
  const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'isActive must be boolean' } });
  res.json({ user: await setUserActiveStatus({ targetUserId: req.params.id, isActive: parsed.data.isActive, managerId: req.user.id }) });
}));

managerRouter.get('/bookings', rateLimitStandard, asyncRoute(async (req, res) => {
  const parsed = z.object({
    status: z.enum(['pending_approval', 'reserved', 'in_ride', 'completed', 'cancelled', 'rejected']).optional(),
    bookingType: z.enum(['platform', 'p2p']).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(100),
    offset: z.coerce.number().int().min(0).default(0)
  }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.json({ bookings: await getAllBookings(parsed.data) });
}));

managerRouter.get('/reports', rateLimitStandard, asyncRoute(async (req, res) => {
  const parsed = z.object({
    status: z.enum(['pending', 'under_review', 'in_progress', 'resolved', 'rejected', 'open', 'closed']).optional(),
    priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(100),
    offset: z.coerce.number().int().min(0).default(0)
  }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.json({ reports: await getAllReports(parsed.data) });
}));

managerRouter.patch('/reports/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid report id' } });
  const parsed = z.object({
    status: z.enum(['pending', 'under_review', 'in_progress', 'resolved', 'rejected', 'open', 'closed']).optional(),
    priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    assignedToName: z.string().trim().max(120).optional().nullable(),
    resolutionNotes: z.string().trim().max(2000).optional().nullable(),
    createMaintenance: z.boolean().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const report = await updateReportStatus({ reportId: req.params.id, managerId: req.user.id, ...parsed.data }, req.app.get('io'));
  res.json({ report });
}));

managerRouter.get('/overdue-rides', asyncRoute(async (_req, res) => {
  res.json({ overdueRides: await getOverdueRides() });
}));

managerRouter.get('/sustainability', asyncRoute(async (_req, res) => {
  const stats = await getSustainabilityStats();
  const stationStats = await getStationSustainability();
  res.json({ stats, stationStats });
}));

managerRouter.get('/settings', asyncRoute(async (_req, res) => {
  res.json(await getPlatformSettings());
}));

managerRouter.put('/settings', asyncRoute(async (req, res) => {
  const parsed = z.object({
    commissionPercent: z.coerce.number().min(0).max(50).optional(),
    platformFeePerBooking: z.coerce.number().min(0).max(100).optional(),
    pricingDefaults: z.object({
      platformRatePerKm: z.coerce.number().min(0).optional(),
      platformHourlyRate: z.coerce.number().min(0),
      platformDailyRate: z.coerce.number().min(0).optional(),
      platformUnlockFee: z.coerce.number().min(0).optional(),
      currency: z.string().trim().min(3).max(5),
      overdueMinutesThreshold: z.coerce.number().int().min(1).max(1440)
    }).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.json(await updatePlatformSettings({ ...parsed.data, managerId: req.user.id }));
}));

managerRouter.get('/audit-logs', asyncRoute(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
  res.json({ logs: await listAuditLogs({ limit }) });
}));
