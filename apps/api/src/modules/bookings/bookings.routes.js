import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { pool } from '../../db/pool.js';
import {
  cancelReservation,
  completeRide,
  createBooking,
  getBookingQuote,
  getBookingQr,
  listUserBookings,
  respondToP2PRequest,
  startRide
} from './bookings.service.js';
import { createReport, listUserReports } from '../reports/reports.service.js';

export const bookingRouter = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();

bookingRouter.get('/mine', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  res.json({ bookings: await listUserBookings(req.user.id) });
}));

bookingRouter.post('/quote', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  const parsed = z.object({
    bicycleId: uuid,
    estimatedDurationMinutes: z.coerce.number().int().min(15).max(10080).default(60)
  }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  }
  res.json(await getBookingQuote({
    userId: req.user.id,
    bicycleId: parsed.data.bicycleId,
    durationMinutes: parsed.data.estimatedDurationMinutes
  }));
}));

bookingRouter.post('/', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  const parsed = z.object({
    bicycleId: uuid,
    pickupStationId: uuid.optional().nullable(),
    returnStationId: uuid.optional().nullable(),
    estimatedDurationMinutes: z.coerce.number().int().min(15).max(10080).default(60),
    pickupNotes: z.string().trim().max(500).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  }
  const booking = await createBooking({ userId: req.user.id, ...parsed.data }, req.app.get('io'));
  res.status(201).json({ booking });
}));

bookingRouter.post('/:id/respond', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid booking id' } });
  const parsed = z.object({ accept: z.boolean(), rejectionReason: z.string().trim().max(500).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.json(await respondToP2PRequest({ bookingId: req.params.id, ownerUserId: req.user.id, ...parsed.data }, req.app.get('io')));
}));

bookingRouter.get('/:id/qr', requireAuth, asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid booking id' } });
  res.json(await getBookingQr({ bookingId: req.params.id, userId: req.user.id, role: req.user.role }));
}));

bookingRouter.post('/:id/cancel', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid booking id' } });
  await cancelReservation({ userId: req.user.id, bookingId: req.params.id }, req.app.get('io'));
  res.status(204).end();
}));

bookingRouter.post('/:id/start', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid booking id' } });
  const parsed = z.object({ qrToken: z.string().trim().min(3).max(60) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter the QR unlock code to start the ride' } });
  res.json(await startRide({ bookingId: req.params.id, userId: req.user.id, qrToken: parsed.data.qrToken }, req.app.get('io')));
}));

bookingRouter.post('/:id/return', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid booking id' } });
  const parsed = z.object({
    stationId: uuid.optional().nullable(),
    distanceKm: z.coerce.number().min(0.1).max(200).optional(),
    needsMaintenance: z.boolean().optional(),
    returnNotes: z.string().trim().max(500).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  res.json(await completeRide({ bookingId: req.params.id, userId: req.user.id, ...parsed.data }, req.app.get('io')));
}));

// Backward-compatible report routes under /api/v1/bookings/reports
bookingRouter.get('/reports/mine', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  res.json({ reports: await listUserReports(req.user.id) });
}));

bookingRouter.post('/reports', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  const parsed = z.object({
    bicycleId: uuid.optional().nullable(),
    stationId: uuid.optional().nullable(),
    category: z.enum(['damage', 'unavailable', 'incorrect_availability', 'station_issue', 'safety', 'shortage', 'other']),
    description: z.string().trim().min(5).max(2000),
    photoUrl: z.string().max(1000).optional().nullable()
  }).refine((v) => v.bicycleId || v.stationId, { message: 'Select a station or bicycle' }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0].message } });
  const report = await createReport({ userId: req.user.id, ...parsed.data }, req.app.get('io'));
  res.status(201).json({ report });
}));

// Dedicated ride history check
bookingRouter.get('/rides/mine', requireAuth, requireRole('user'), asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT r.*, b.fare_currency, bike.name AS bicycle_name, p.name AS pickup_station, d.name AS dropoff_station,
       g.co2_saved_kg
     FROM rides r
     JOIN bookings b ON b.id = r.booking_id
     JOIN bicycles bike ON bike.id = r.bicycle_id
     LEFT JOIN stations p ON p.id = r.pickup_station_id
     LEFT JOIN stations d ON d.id = r.dropoff_station_id
     LEFT JOIN green_mobility_records g ON g.ride_id = r.id
     WHERE r.user_id = $1
     ORDER BY r.created_at DESC
     LIMIT 100`,
    [req.user.id]
  );
  res.json({ rides: result.rows });
}));
