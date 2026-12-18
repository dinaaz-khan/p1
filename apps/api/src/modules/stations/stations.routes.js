import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { addPlatformBicycle, cancelReservation, createStation, getAvailableBicycles, getStation, listStations, reserveBicycle, setStationActive, updateStation } from './stations.service.js';

export const publicStationsRouter = Router();
export const managerStationsRouter = Router();
export const bookingRouter = Router();
const asyncRoute = (fn) => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const uuid = z.string().uuid();
const coords = z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) });
const stationFields = z.object({
  name: z.string().trim().min(2).max(120), address: z.string().trim().min(3).max(300),
  latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180),
  capacity: z.coerce.number().int().min(1).max(10000),
  targetInventory: z.coerce.number().int().min(0)
}).refine((value) => value.targetInventory <= value.capacity, { message: 'Target inventory cannot exceed station capacity' });
const rateLimitSearch = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });

function parseSearch(query, manager = false) {
  const parsed = z.object({
    q: z.string().trim().max(120).optional(), latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(), radius: z.coerce.number().min(100).max(50000).default(5000)
  }).safeParse(query);
  if (!parsed.success) return { error: 'Search coordinates or radius are invalid' };
  const { latitude = null, longitude = null } = parsed.data;
  if ((latitude === null) !== (longitude === null)) return { error: 'Latitude and longitude must be provided together' };
  return { value: { ...parsed.data, latitude, longitude, manager } };
}

publicStationsRouter.get('/', rateLimitSearch, asyncRoute(async (req,res) => {
  const search = parseSearch(req.query);
  if (search.error) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: search.error } });
  res.json({ stations: await listStations(search.value) });
}));
publicStationsRouter.get('/nearby', rateLimitSearch, asyncRoute(async (req,res) => {
  const parsed = z.object({ ...coords.shape, radius: z.coerce.number().min(100).max(50000).default(5000) }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide valid latitude, longitude and radius' } });
  res.json({ stations: await listStations(parsed.data) });
}));
publicStationsRouter.get('/:id/bicycles', asyncRoute(async (req,res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const station = await getStation(req.params.id);
  if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Active station not found' } });
  res.json({ bicycles: await getAvailableBicycles(req.params.id) });
}));
publicStationsRouter.get('/:id', asyncRoute(async (req,res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const station = await getStation(req.params.id);
  if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Active station not found' } });
  res.json({ station });
}));

managerStationsRouter.use(requireAuth, requireRole('manager'));
managerStationsRouter.get('/', asyncRoute(async (req,res) => {
  const search = parseSearch(req.query, true);
  if (search.error) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: search.error } });
  res.json({ stations: await listStations(search.value) });
}));
managerStationsRouter.get('/:id', asyncRoute(async (req,res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const station = await getStation(req.params.id, { manager: true });
  if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
  res.json({ station });
}));
managerStationsRouter.post('/', asyncRoute(async (req,res) => {
  const parsed = stationFields.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.status(201).json({ station: await createStation(parsed.data, req.user.id) });
}));
managerStationsRouter.put('/:id', asyncRoute(async (req,res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const parsed = stationFields.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  try {
    const station = await updateStation(req.params.id, parsed.data);
    if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
    res.json({ station });
  } catch (error) {
    if (error.code === '23514') return res.status(409).json({ error: { code: 'CAPACITY_CONFLICT', message: 'Capacity and target must fit the current inventory' } });
    throw error;
  }
}));
managerStationsRouter.patch('/:id/status', asyncRoute(async (req,res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'isActive must be true or false' } });
  const station = await setStationActive(req.params.id, parsed.data.isActive);
  if (!station) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
  res.json({ station });
}));
managerStationsRouter.post('/:id/bicycles', asyncRoute(async (req,res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid station id' } });
  const parsed = z.object({ name: z.string().trim().min(1).max(120), serialNumber: z.string().trim().max(100).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  try {
    const bicycle = await addPlatformBicycle({ ...parsed.data, stationId: req.params.id });
    res.status(201).json({ bicycle });
  } catch (error) {
    if (error.code === '23514') return res.status(409).json({ error: { code: 'STATION_CAPACITY_CONFLICT', message: error.message } });
    if (error.code === '23503') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Station not found' } });
    if (error.code === '23505') return res.status(409).json({ error: { code: 'DUPLICATE_SERIAL', message: 'That bicycle serial number already exists' } });
    throw error;
  }
}));

bookingRouter.post('/', requireAuth, requireRole('user'), asyncRoute(async (req,res) => {
  const parsed = z.object({ bicycleId: uuid, pickupStationId: uuid, returnStationId: uuid }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Select a valid bicycle, pickup station and return station' } });
  res.status(201).json({ booking: await reserveBicycle({ userId: req.user.id, ...parsed.data }) });
}));
bookingRouter.post('/:id/cancel', requireAuth, requireRole('user'), asyncRoute(async (req,res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid booking id' } });
  await cancelReservation({ userId: req.user.id, bookingId: req.params.id });
  res.status(204).end();
}));

bookingRouter.get('/mine', requireAuth, requireRole('user'), asyncRoute(async (req,res) => {
  const result = await (await import('../../db/pool.js')).pool.query(
    `SELECT b.id,b.status,b.reserved_at,b.started_at,b.completed_at,b.bicycle_id,
      bike.name AS bicycle_name,p.name AS pickup_station,r.name AS return_station
     FROM bookings b JOIN bicycles bike ON bike.id=b.bicycle_id
     LEFT JOIN stations p ON p.id=b.pickup_station_id LEFT JOIN stations r ON r.id=b.return_station_id
     WHERE b.user_id=$1 ORDER BY b.reserved_at DESC LIMIT 100`, [req.user.id]);
  res.json({ bookings: result.rows });
}));
bookingRouter.post('/:id/start', requireAuth, requireRole('user'), asyncRoute(async (req,res) => {
  const client = await (await import('../../db/pool.js')).pool.connect();
  try {
    await client.query('BEGIN');
    const booking = await client.query("SELECT id,bicycle_id FROM bookings WHERE id=$1 AND user_id=$2 AND status='reserved' FOR UPDATE", [req.params.id,req.user.id]);
    if (!booking.rowCount) throw Object.assign(new Error('Active reservation not found'),{status:404});
    await client.query("UPDATE bookings SET status='in_ride',started_at=now() WHERE id=$1",[req.params.id]);
    await client.query("UPDATE bicycles SET status='in_ride',station_id=NULL,updated_at=now() WHERE id=$1",[booking.rows[0].bicycle_id]);
    await client.query('COMMIT'); res.json({status:'in_ride'});
  } catch(e) { await client.query('ROLLBACK').catch(()=>{}); throw e; } finally { client.release(); }
}));
bookingRouter.post('/:id/return', requireAuth, requireRole('user'), asyncRoute(async (req,res) => {
  const parsed=z.object({stationId:uuid}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Select a valid return station'}});
  const client=await (await import('../../db/pool.js')).pool.connect();
  try {
    await client.query('BEGIN');
    const booking=await client.query("SELECT b.id,b.bicycle_id,b.return_station_id FROM bookings b WHERE b.id=$1 AND b.user_id=$2 AND b.status='in_ride' FOR UPDATE",[req.params.id,req.user.id]);
    if(!booking.rowCount) throw Object.assign(new Error('Active ride not found'),{status:404});
    const station=await client.query('SELECT id,is_active,capacity FROM stations WHERE id=$1 FOR UPDATE',[parsed.data.stationId]);
    if(!station.rowCount||!station.rows[0].is_active) throw Object.assign(new Error('Return station is unavailable'),{status:409});
    const count=await client.query("SELECT count(*)::int AS n FROM bicycles WHERE station_id=$1 AND ownership_type='platform'",[parsed.data.stationId]);
    if(count.rows[0].n>=station.rows[0].capacity) throw Object.assign(new Error('Return station is at capacity'),{status:409});
    await client.query("UPDATE bookings SET status='completed',completed_at=now(),return_station_id=$2 WHERE id=$1",[req.params.id,parsed.data.stationId]);
    await client.query("UPDATE bicycles SET status='available',station_id=$2,updated_at=now() WHERE id=$1",[booking.rows[0].bicycle_id,parsed.data.stationId]);
    await client.query('COMMIT'); res.json({status:'completed'});
  } catch(e) { await client.query('ROLLBACK').catch(()=>{}); throw e; } finally { client.release(); }
}));

bookingRouter.get('/reports/mine',requireAuth,requireRole('user'),asyncRoute(async(req,res)=>{
 const {pool}=await import('../../db/pool.js'); const result=await pool.query('SELECT id,category,description,status,created_at FROM issue_reports WHERE reporter_user_id=$1 ORDER BY created_at DESC',[req.user.id]); res.json({reports:result.rows});
}));
bookingRouter.post('/reports',requireAuth,requireRole('user'),asyncRoute(async(req,res)=>{
 const parsed=z.object({bicycleId:uuid.optional(),stationId:uuid.optional(),category:z.enum(['damage','safety','shortage','other']),description:z.string().trim().min(5).max(2000)}).refine(v=>v.bicycleId||v.stationId).safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',message:parsed.error.issues[0].message}});
 const {pool}=await import('../../db/pool.js'); const {bicycleId,stationId,category,description}=parsed.data;
 const client=await pool.connect(); try { await client.query('BEGIN');
   if(bicycleId){const b=await client.query('SELECT id FROM bicycles WHERE id=$1 FOR UPDATE',[bicycleId]);if(!b.rowCount)throw Object.assign(new Error('Bicycle not found'),{status:404});if(category==='safety'||category==='damage')await client.query("UPDATE bicycles SET status='under_maintenance',updated_at=now() WHERE id=$1 AND status<>'in_ride'",[bicycleId]);}
   const result=await client.query('INSERT INTO issue_reports(reporter_user_id,bicycle_id,station_id,category,description) VALUES($1,$2,$3,$4,$5) RETURNING id,category,description,status,created_at',[req.user.id,bicycleId||null,stationId||null,category,description]); await client.query('COMMIT');res.status(201).json({report:result.rows[0]});
 } catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
}));
