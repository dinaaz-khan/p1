import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  listUserSessions,
  judgeDemoLogin,
  judgeManagerDemoLogin,
  logout,
  managerLogin,
  refreshSession,
  requestOtp,
  revokeAllUserSessions,
  verifyManagerTwoFactor,
  verifyOtp
} from './auth.service.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';

export const authRouter = Router();
const phone = z.string().trim()
  .regex(/^\+?[1-9][\d\s()-]{7,18}$/)
  .transform((v) => v.replace(/[\s()-]/g, '').replace(/^([^+])/, '+$1'))
  .refine((v) => /^\+[1-9]\d{7,14}$/.test(v), 'Phone number must be valid E.164');
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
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
  const parsed = z.object({
    phone,
    code: z.string().regex(/^\d{6}$/),
    purpose: z.enum(['signup', 'login']),
    displayName: z.string().trim().min(2).max(100).optional(),
    email: z.union([z.string().trim().email().max(254), z.literal('')]).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Phone, six-digit code, and authentication purpose are required' } });
  if (parsed.data.purpose === 'signup' && !parsed.data.displayName) {
    return res.status(400).json({ error: { code: 'NAME_REQUIRED', message: 'Name is required to create an account' } });
  }
  if (parsed.data.purpose === 'signup' && (!parsed.data.email || parsed.data.email.length === 0)) {
    return res.status(400).json({ error: { code: 'EMAIL_REQUIRED', message: 'Email is required to create an account' } });
  }
  sendSession(
    res,
    await verifyOtp(
      { ...parsed.data, displayName: parsed.data.displayName ?? '', email: parsed.data.email || null },
      { userAgent: req.get('user-agent'), ip: req.ip }
    )
  );
}));

authRouter.post('/judge/demo-login', authLimiter, asyncRoute(async (req, res) => {
  const parsed = z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(200)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter the judge demo email and password' } });
  sendSession(res, await judgeDemoLogin(parsed.data, { userAgent: req.get('user-agent'), ip: req.ip }));
}));

authRouter.post('/judge/manager-demo-login', authLimiter, asyncRoute(async (req, res) => {
  const parsed = z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(200)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter the judge manager demo email and password' } });
  sendSession(res, await judgeManagerDemoLogin(parsed.data, { userAgent: req.get('user-agent'), ip: req.ip }));
}));

authRouter.post('/manager/login', authLimiter, asyncRoute(async (req, res) => {
  const parsed = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(200) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter a valid manager email and password' } });
  const result = await managerLogin(parsed.data, { userAgent: req.get('user-agent'), ip: req.ip });
  if (result.requiresTwoFactor) return res.json(result);
  sendSession(res, result);
}));

authRouter.post('/manager/2fa/verify', authLimiter, asyncRoute(async (req, res) => {
  const parsed = z.object({ challengeToken: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid challenge token and 6-digit code are required' } });
  sendSession(res, await verifyManagerTwoFactor(parsed.data, { userAgent: req.get('user-agent'), ip: req.ip }));
}));

authRouter.patch('/manager/2fa', requireAuth, requireRole('manager'), asyncRoute(async (req, res) => {
  const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'enabled must be true or false' } });
  const result = await pool.query(
    'UPDATE users SET two_factor_enabled=$2, updated_at=now() WHERE id=$1 RETURNING id, phone_e164, email, display_name, role, two_factor_enabled',
    [req.user.id, parsed.data.enabled]
  );
  await logAudit({ actorUserId: req.user.id, action: 'manager.2fa_toggled', entityType: 'user', entityId: req.user.id, metadata: { enabled: parsed.data.enabled } });
  res.json({ user: result.rows[0] });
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

authRouter.get('/sessions', requireAuth, asyncRoute(async (req, res) => {
  res.json({ sessions: await listUserSessions(req.user.id) });
}));

authRouter.post('/sessions/revoke-all', requireAuth, asyncRoute(async (req, res) => {
  await revokeAllUserSessions(req.user.id);
  res.clearCookie('velocity_refresh', { ...refreshCookie, maxAge: undefined });
  res.status(204).end();
}));

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

authRouter.patch('/me', requireAuth, asyncRoute(async (req, res) => {
  const parsed = z.object({
    displayName: z.string().trim().min(1).max(100),
    email: z.union([z.string().trim().email().max(254), z.literal('')]).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter a name and a valid email address' } });
  const email = parsed.data.email?.toLowerCase() || null;
  const result = await pool.query(
    'UPDATE users SET display_name=$2,email=$3,updated_at=now() WHERE id=$1 AND is_active=true RETURNING id,phone_e164,email,display_name,role,two_factor_enabled',
    [req.user.id, parsed.data.displayName, email]
  );
  if (!result.rowCount) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Account not found' } });
  await logAudit({ actorUserId: req.user.id, action: 'user.profile_updated', entityType: 'user', entityId: req.user.id });
  res.json({ user: result.rows[0] });
}));
