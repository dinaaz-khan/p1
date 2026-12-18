import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';

export async function requireAuth(req, res, next) {
  try {
    const token = req.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in required' } });
    const claims = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { issuer: process.env.JWT_ISSUER, audience: process.env.JWT_AUDIENCE });
    const result = await pool.query('SELECT id, phone_e164, email, display_name, role, two_factor_enabled FROM users WHERE id=$1 AND is_active=true', [claims.sub]);
    if (!result.rowCount) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Account unavailable' } });
    req.user = result.rows[0];
    next();
  } catch {
    res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid or expired access token' } });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => roles.includes(req.user?.role)
    ? next()
    : res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient access' } });
}
