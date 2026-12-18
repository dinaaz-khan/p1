import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import {
  addPlatformBicycle,
  createStation,
  getAvailableBicycles,
  getSmartAvailability,
  getStation,
  getStationInventory,
  listStations,
  removeBicycleFromStation,
  setStationActive,
  updateStation
} from './stations.service.js';

export const publicStationsRouter = Router();
export const managerStationsRouter = Router();
export const stationBicycleRouter = Router();

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();
const coords = z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) });
const stationFields = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(3).max(300),
  stationType: z.enum(['standard', 'college', 'housing_society', 'railway_station', 'shop', 'community']).default('standard'),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  capacity: z.coerce.number().int().min(1).max(10000),
  targetInventory: z.coerce.number().int().min(0),
  isSample: z.boolean().optional(),
  sampleLabel: z.string().trim().max(120).optional()
}).refine((value) => value.targetInventory <= value.capacity, { message: 'Target inventory cannot exceed station capacity' });

const rateLimitSearch = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });

function parseSearch(query, manager = false) {
  const parsed = z.object({
    q: z.string().trim().max(120).optional(),
    stationType: z.enum(['standard', 'college', 'housing_society', 'railway_station', 'shop', 'community']).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    radius: z.coerce.number().min(100).max(100000).default(25000)
  }).safeParse(query);
  if (!parsed.success) return { error: 'Search coordinates or radius are invalid' };
  const { latitude = null, longitude = null } = parsed.data;
  if ((latitude === null) !== (longitude === null)) return { error: 'Latitude and longitude must be provided together' };
  return { value: { q: parsed.data.q, stationType: parsed.data.stationType, latitude, longitude, radius: parsed.data.radius, manager } };
}

publicStationsRouter.get('/', rateLimitSearch, asyncRoute(async (req, res) => {
  const search = parseSearch(req.query);
  if (search.error) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: search.error } });
  res.json({ stations: await listStations(search.value) });
}));

publicStationsRouter.get('/nearby', rateLimitSearch, asyncRoute(async (req, res) => {
  const parsed = z.object({ ...coords.shape, radius: z.coerce.number().min(100).max(100000).default(10000) }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide valid latitude, longitude and radius' } });
  res.json({ stations: await listStations(parsed.data) });
}));

publicStationsRouter.get('/:id/bicycles', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const station = await getStation(req.params.id);
  if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Active station not found' } });
  res.json({ bicycles: await getAvailableBicycles(req.params.id) });
}));

publicStationsRouter.get('/:id/smart-availability', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  res.json(await getSmartAvailability(req.params.id));
}));

publicStationsRouter.get('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const station = await getStation(req.params.id);
  if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Active station not found' } });
  res.json({ station });
}));

managerStationsRouter.use(requireAuth, requireRole('manager'));

managerStationsRouter.get('/', asyncRoute(async (req, res) => {
  const search = parseSearch(req.query, true);
  if (search.error) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: search.error } });
  res.json({ stations: await listStations(search.value) });
}));

managerStationsRouter.get('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const station = await getStation(req.params.id, { manager: true });
  if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
  res.json({ station });
}));

managerStationsRouter.get('/:id/inventory', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const station = await getStation(req.params.id, { manager: true });
  if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
  res.json({ station, ...(await getStationInventory(req.params.id)) });
}));

managerStationsRouter.post('/', asyncRoute(async (req, res) => {
  const parsed = stationFields.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.status(201).json({ station: await createStation(parsed.data, req.user.id) });
}));

managerStationsRouter.put('/:id', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const parsed = stationFields.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  try {
    const station = await updateStation(req.params.id, parsed.data, req.user.id);
    if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
    res.json({ station });
  } catch (error) {
    if (error.code === '23514') return res.status(409).json({ error: { code: 'CAPACITY_CONFLICT', message: 'Capacity and target must fit the current inventory' } });
    throw error;
  }
}));

managerStationsRouter.patch('/:id/status', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'isActive must be true or false' } });
  const station = await setStationActive(req.params.id, parsed.data.isActive, req.user.id);
  if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
  res.json({ station });
}));

const assignBicycleSchema = z.object({
  name: z.string().trim().min(1).max(120),
  serialNumber: z.string().trim().max(100).optional(),
  brand: z.string().trim().max(100).optional(),
  model: z.string().trim().max(100).optional(),
  bicycleType: z.enum(['road', 'mountain', 'hybrid', 'city', 'electric', 'folding', 'cargo', 'other']).optional(),
  condition: z.enum(['excellent', 'good', 'fair', 'poor']).optional(),
  hourlyPrice: z.coerce.number().min(0).optional(),
  dailyPrice: z.coerce.number().min(0).optional()
});

managerStationsRouter.post('/:id/bicycles', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const parsed = assignBicycleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  try {
    const bicycle = await addPlatformBicycle({ ...parsed.data, stationId: req.params.id }, req.user.id);
    res.status(201).json({ bicycle });
  } catch (error) {
    if (error.code === '23514') return res.status(409).json({ error: { code: 'STATION_CAPACITY_CONFLICT', message: error.message } });
    if (error.code === '23503') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
    if (error.code === '23505') return res.status(409).json({ error: { code: 'DUPLICATE_SERIAL', message: 'That bicycle serial number already exists' } });
    throw error;
  }
}));

managerStationsRouter.delete('/:id/bicycles/:bicycleId', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success || !uuid.safeParse(req.params.bicycleId).success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station or bicycle id' } });
  }
  res.json(await removeBicycleFromStation(req.params.id, req.params.bicycleId, req.user.id));
}));

stationBicycleRouter.use(requireAuth, requireRole('manager'));
stationBicycleRouter.post('/', asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const parsed = assignBicycleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  try {
    const bicycle = await addPlatformBicycle({ ...parsed.data, stationId: req.params.id }, req.user.id);
    res.status(201).json({ bicycle });
  } catch (error) {
    if (error.code === '23514') return res.status(409).json({ error: { code: 'STATION_CAPACITY_CONFLICT', message: error.message } });
    if (error.code === '23503') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
    if (error.code === '23505') return res.status(409).json({ error: { code: 'DUPLICATE_SERIAL', message: 'That bicycle serial number already exists' } });
    throw error;
  }
}));
