import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import {
  approveListing,
  createListing,
  deleteListing,
  getListing,
  getOwnerEarnings,
  listListings,
  listOwnerRentalRequests,
  updateListing
} from './listings.service.js';

export const listingsRouter = Router();
export const managerListingsRouter = Router();
export const userListingsRouter = Router();

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();
const rateLimitStandard = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });

// Public listings (discovery)
listingsRouter.get('/', rateLimitStandard, asyncRoute(async (req, res) => {
  const filters = { status: req.query.status };
  res.json({ listings: await listListings({ filters, manager: false }) });
}));

listingsRouter.get('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid listing id' } });
  const listing = await getListing(req.params.id);
  if (!listing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Listing not found' } });
  res.json({ listing });
}));

// Manager listings routes
managerListingsRouter.use(requireAuth, requireRole('manager'));

managerListingsRouter.get('/', rateLimitStandard, asyncRoute(async (req, res) => {
  const filters = { status: req.query.status };
  res.json({ listings: await listListings({ filters, manager: true }) });
}));

managerListingsRouter.get('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid listing id' } });
  const listing = await getListing(req.params.id);
  if (!listing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Listing not found' } });
  res.json({ listing });
}));

managerListingsRouter.post('/:id/approve', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid listing id' } });
  const parsed = z.object({ reject: z.boolean().optional(), rejectionReason: z.string().trim().max(500).optional().nullable() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const reason = parsed.data.reject ? (parsed.data.rejectionReason || 'Rejected by platform manager') : null;
  const listing = await approveListing(req.params.id, req.user.id, reason, req.app.get('io'));
  res.json({ listing });
}));

managerListingsRouter.delete('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid listing id' } });
  await deleteListing(req.params.id, req.user.id, 'manager');
  res.status(204).end();
}));

// User listings routes
userListingsRouter.use(requireAuth, requireRole('user'));

userListingsRouter.get('/', rateLimitStandard, asyncRoute(async (req, res) => {
  res.json({ listings: await listListings({ filters: { ownerId: req.user.id }, manager: false }) });
}));

userListingsRouter.get('/earnings', asyncRoute(async (req, res) => {
  res.json({ earnings: await getOwnerEarnings(req.user.id) });
}));

userListingsRouter.get('/requests', asyncRoute(async (req, res) => {
  res.json({ requests: await listOwnerRentalRequests(req.user.id) });
}));

userListingsRouter.post('/', asyncRoute(async (req, res) => {
  const parsed = z.object({
    bicycleId: uuid,
    hourlyPrice: z.coerce.number().min(0).optional(),
    dailyPrice: z.coerce.number().min(0).optional(),
    pickupLocation: z.string().trim().min(3).max(500).optional(),
    availabilitySchedule: z.record(z.any()).optional(),
    rentalConditions: z.string().trim().max(2000).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const { bicycleId, ...overrides } = parsed.data;
  res.status(201).json({ listing: await createListing(bicycleId, req.user.id, overrides, req.app.get('io')) });
}));

const updateListingHandler = asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid listing id' } });
  const parsed = z.object({
    hourlyPrice: z.coerce.number().min(0).optional(),
    dailyPrice: z.coerce.number().min(0).optional(),
    pickupLocation: z.string().trim().min(3).max(500).optional(),
    availabilitySchedule: z.record(z.any()).optional(),
    rentalConditions: z.string().trim().max(2000).optional(),
    status: z.enum(['active', 'paused']).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
    longitude: z.coerce.number().min(-180).max(180).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const listing = await updateListing(req.params.id, parsed.data, req.user.id, 'user');
  res.json({ listing });
});

userListingsRouter.put('/:id', updateListingHandler);
userListingsRouter.patch('/:id', updateListingHandler);

userListingsRouter.delete('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid listing id' } });
  await deleteListing(req.params.id, req.user.id, 'user');
  res.status(204).end();
}));
