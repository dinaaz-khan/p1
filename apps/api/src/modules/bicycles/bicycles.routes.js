import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import {
  createBicycle,
  deleteBicycle,
  discoverBicycles,
  getBicycle,
  getBicycleHistory,
  getLastUser,
  listBicycles,
  listFleetUsageSummary,
  updateBicycle
} from './bicycles.service.js';

export const bicyclesRouter = Router();
export const managerBicyclesRouter = Router();
export const userBicyclesRouter = Router();

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();
const rateLimitStandard = rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: true, legacyHeaders: false });

const bicycleFields = z.object({
  name: z.string().trim().min(1).max(120),
  serialNumber: z.string().trim().max(100).optional(),
  brand: z.string().trim().max(100).optional(),
  model: z.string().trim().max(100).optional(),
  bicycleType: z.enum(['road', 'mountain', 'hybrid', 'city', 'electric', 'folding', 'cargo', 'other']).optional(),
  description: z.string().trim().max(2000).optional(),
  condition: z.enum(['excellent', 'good', 'fair', 'poor']).optional(),
  images: z.array(z.string().min(1).max(1000)).max(6).optional(),
  ageYears: z.coerce.number().int().min(0).max(100).optional().nullable(),
  hourlyPrice: z.coerce.number().min(0).optional().nullable(),
  dailyPrice: z.coerce.number().min(0).optional().nullable(),
  pickupLocation: z.string().trim().min(3).max(500).optional(),
  availabilitySchedule: z.record(z.any()).optional(),
  rentalConditions: z.string().trim().max(2000).optional(),
  stationId: uuid.optional().nullable(),
  status: z.enum(['available', 'reserved', 'in_ride', 'under_maintenance', 'unavailable', 'stolen']).optional()
});
const userBicycleFields = bicycleFields.omit({ hourlyPrice: true, dailyPrice: true, rentalConditions: true });

// Public / user discovery routes
bicyclesRouter.get('/', rateLimitStandard, asyncRoute(async (req, res) => {
  const parsed = z.object({
    q: z.string().trim().max(120).optional(),
    stationId: uuid.optional(),
    bicycleType: z.enum(['road', 'mountain', 'hybrid', 'city', 'electric', 'folding', 'cargo', 'other']).optional(),
    ownershipType: z.enum(['platform', 'user']).optional(),
    availability: z.enum(['available', 'all']).default('available'),
    maxPrice: z.coerce.number().min(0).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    radius: z.coerce.number().min(100).max(100000).default(25000)
  }).safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  }
  const { latitude = null, longitude = null, ...rest } = parsed.data;
  if ((latitude === null) !== (longitude === null)) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Latitude and longitude must be provided together' } });
  }
  res.json({ bicycles: await discoverBicycles({ ...rest, latitude, longitude }) });
}));

bicyclesRouter.get('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  const bicycle = await getBicycle(req.params.id);
  if (!bicycle) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Bicycle not found' } });
  res.json({ bicycle });
}));

// Manager fleet routes
managerBicyclesRouter.use(requireAuth, requireRole('manager'));

managerBicyclesRouter.get('/', rateLimitStandard, asyncRoute(async (req, res) => {
  const filters = {
    ownershipType: req.query.ownershipType,
    status: req.query.status,
    bicycleType: req.query.bicycleType,
    stationId: req.query.stationId,
    q: req.query.q
  };
  res.json({ bicycles: await listBicycles({ filters, manager: true }) });
}));

managerBicyclesRouter.get('/usage-summary', rateLimitStandard, asyncRoute(async (_req, res) => {
  res.json({ usage: await listFleetUsageSummary() });
}));

managerBicyclesRouter.get('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  const bicycle = await getBicycle(req.params.id);
  if (!bicycle) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Bicycle not found' } });
  res.json({ bicycle });
}));

managerBicyclesRouter.post('/', asyncRoute(async (req, res) => {
  const parsed = bicycleFields.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.status(201).json({ bicycle: await createBicycle(parsed.data, req.user.id, 'manager') });
}));

const managerUpdateHandler = asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  const parsed = bicycleFields.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const bicycle = await updateBicycle(req.params.id, parsed.data, req.user.id, 'manager');
  res.json({ bicycle });
});

managerBicyclesRouter.put('/:id', managerUpdateHandler);
managerBicyclesRouter.patch('/:id', managerUpdateHandler);

managerBicyclesRouter.delete('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  const result = await deleteBicycle(req.params.id, req.user.id, 'manager');
  res.json(result);
}));

managerBicyclesRouter.get('/:id/history', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  res.json({ history: await getBicycleHistory(req.params.id) });
}));

managerBicyclesRouter.get('/:id/last-user', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  const lastUser = await getLastUser(req.params.id);
  if (!lastUser) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'No usage history found' } });
  res.json({ lastUser });
}));

// User personal bicycle routes
userBicyclesRouter.use(requireAuth, requireRole('user'));

userBicyclesRouter.get('/', rateLimitStandard, asyncRoute(async (req, res) => {
  res.json({ bicycles: await listBicycles({ filters: { ownerId: req.user.id }, manager: false }) });
}));

userBicyclesRouter.get('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  const bicycle = await getBicycle(req.params.id);
  if (!bicycle) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Bicycle not found' } });
  if (bicycle.owner_user_id !== req.user.id) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only view your own bicycles' } });
  res.json({ bicycle });
}));

userBicyclesRouter.post('/', asyncRoute(async (req, res) => {
  const parsed = userBicycleFields.refine(
    (data) => !data.stationId,
    { message: 'User-owned bicycles cannot be assigned to platform stations' }
  ).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.status(201).json({ bicycle: await createBicycle(parsed.data, req.user.id, 'user') });
}));

const userUpdateHandler = asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  const parsed = userBicycleFields.partial().refine(
    (data) => !data.stationId,
    { message: 'User-owned bicycles cannot be assigned to platform stations' }
  ).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const bicycle = await updateBicycle(req.params.id, parsed.data, req.user.id, 'user');
  res.json({ bicycle });
});

userBicyclesRouter.put('/:id', userUpdateHandler);
userBicyclesRouter.patch('/:id', userUpdateHandler);

userBicyclesRouter.delete('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  const result = await deleteBicycle(req.params.id, req.user.id, 'user');
  res.json(result);
}));

userBicyclesRouter.get('/:id/history', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bicycle id' } });
  const bicycle = await getBicycle(req.params.id);
  if (!bicycle) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Bicycle not found' } });
  if (bicycle.owner_user_id !== req.user.id) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only view your own bicycle history' } });
  res.json({ history: await getBicycleHistory(req.params.id) });
}));
