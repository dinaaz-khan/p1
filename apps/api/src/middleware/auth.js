import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';

export async function requireAuth(req, res, next) {
  try {
    const token = req.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in required' } });
    const claims = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { issuer: process.env.JWT_ISSUER, audience: process.env.JWT_AUDIENCE });
    const result = await pool.query('SELECT id, phone_e164, email, display_name, role, two_factor_enabled, is_demo FROM users WHERE id=$1 AND is_active=true', [claims.sub]);
    if (!result.rowCount) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Account unavailable' } });
    req.user = result.rows[0];
    if (req.user.is_demo && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      return res.status(403).json({ error: { code: 'DEMO_READ_ONLY', message: 'Judge demo accounts cannot change live platform data.' } });
    }
    next();
  } catch {
    res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid or expired access token' } });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    const isJudgeOverview = req.user?.is_demo &&
      req.user.role === 'manager' &&
      req.method === 'GET' &&
      req.baseUrl === '/api/v1/manager' &&
      req.path === '/demo-overview';
    const allowed = roles.includes(req.user?.role) && (!req.user?.is_demo || isJudgeOverview);
    return allowed
    ? next()
    : res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient access' } });
  };
}
