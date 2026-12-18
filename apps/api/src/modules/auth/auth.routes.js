import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { logout, managerLogin, refreshSession, requestOtp, verifyOtp } from './auth.service.js';
import { requireAuth } from '../../middleware/auth.js';
import { pool } from '../../db/pool.js';

export const authRouter = Router();
const phone = z.string().trim()
  .regex(/^\+?[1-9][\d\s()-]{7,18}$/)
  .transform((v) => v.replace(/[\s()-]/g, '').replace(/^([^+])/, '+$1'))
  .refine((v) => /^\+[1-9]\d{7,14}$/.test(v), 'Phone number must be valid E.164');
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const refreshCookie = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/v1/auth', maxAge: 30 * 86400000 };
function sendSession(res, session) {
  res.cookie('velocity_refresh', session.refreshToken, refreshCookie);
  res.json({ accessToken: session.accessToken, user: session.user });
}

authRouter.post('/otp/request', authLimiter, asyncRoute(async (req, res) => {
  const parsed = z.object({ phone, purpose: z.enum(['signup', 'login']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter a valid phone number in international format' } });
  res.json(await requestOtp(parsed.data.phone, parsed.data.purpose));
}));

authRouter.post('/otp/verify', authLimiter, asyncRoute(async (req, res) => {
  const parsed = z.object({ phone, code: z.string().regex(/^\d{6}$/), purpose: z.enum(['signup', 'login']), displayName: z.string().trim().min(1).max(100).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Phone, six-digit code, and authentication purpose are required' } });
  if (parsed.data.purpose === 'signup' && !parsed.data.displayName) return res.status(400).json({ error: { code: 'NAME_REQUIRED', message: 'Name is required to create an account' } });
  sendSession(res, await verifyOtp({ ...parsed.data, displayName: parsed.data.displayName ?? '' }, { userAgent: req.get('user-agent') }));
}));

authRouter.post('/manager/login', authLimiter, asyncRoute(async (req, res) => {
  const parsed = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(200) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter a valid manager email and password' } });
  sendSession(res, await managerLogin(parsed.data, { userAgent: req.get('user-agent') }));
}));

authRouter.post('/token/refresh', authLimiter, asyncRoute(async (req, res) => {
  const token = req.cookies.velocity_refresh;
  if (!token) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Refresh session missing' } });
  sendSession(res, await refreshSession(token));
}));

authRouter.post('/logout', asyncRoute(async (req, res) => {
  await logout(req.cookies.velocity_refresh);
  res.clearCookie('velocity_refresh', { ...refreshCookie, maxAge: undefined });
  res.status(204).end();
}));

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
