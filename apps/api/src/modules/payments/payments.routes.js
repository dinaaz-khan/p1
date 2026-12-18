import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import {
  createPaymentOrder,
  getRazorpayConfig,
  listAllPayments,
  listUserPayments,
  refundPayment,
  verifyPaymentSignature
} from './payments.service.js';

export const paymentsRouter = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();

paymentsRouter.use(requireAuth);

paymentsRouter.get('/config', (_req, res) => {
  res.json(getRazorpayConfig());
});

paymentsRouter.get('/mine', requireRole('user'), asyncRoute(async (req, res) => {
  res.json({ payments: await listUserPayments(req.user.id) });
}));

paymentsRouter.post('/orders', requireRole('user'), asyncRoute(async (req, res) => {
  const parsed = z.object({ bookingId: uuid }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid bookingId is required' } });
  res.status(201).json(await createPaymentOrder({ bookingId: parsed.data.bookingId, userId: req.user.id }));
}));

paymentsRouter.post('/verify', requireRole('user'), asyncRoute(async (req, res) => {
  const parsed = z.object({
    razorpayOrderId: z.string().min(1),
    razorpayPaymentId: z.string().min(1),
    razorpaySignature: z.string().min(1)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Payment verification parameters are required' } });
  const payment = await verifyPaymentSignature({ userId: req.user.id, ...parsed.data }, req.app.get('io'));
  res.json({ payment });
}));

paymentsRouter.get('/manager/all', requireRole('manager'), asyncRoute(async (_req, res) => {
  res.json({ payments: await listAllPayments() });
}));

paymentsRouter.post('/:id/refund', requireRole('manager'), asyncRoute(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid payment id' } });
  const parsed = z.object({ reason: z.string().trim().max(300).optional() }).safeParse(req.body);
  const payment = await refundPayment({ paymentId: req.params.id, managerId: req.user.id, reason: parsed.data?.reason }, req.app.get('io'));
  res.json({ payment });
}));
