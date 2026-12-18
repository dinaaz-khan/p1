import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../../db/pool.js';
import { redis } from '../../db/redis.js';

const OTP_TTL_SECONDS = 300;
const REFRESH_DAYS = 30;
const normalizePhone = (phone) => phone.replace(/[\s()-]/g, '');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const otpHash = (phone, code) => createHmac('sha256', process.env.OTP_PEPPER).update(`${phone}:${code}`).digest('hex');

function accessToken(user) {
  return jwt.sign({ role: user.role }, process.env.JWT_ACCESS_SECRET, {
    subject: user.id, issuer: process.env.JWT_ISSUER, audience: process.env.JWT_AUDIENCE, expiresIn: '15m'
  });
}

async function issueSession(user, metadata = {}) {
  const rawRefresh = randomUUID() + randomUUID();
  const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86400000);
  await pool.query(
    `INSERT INTO user_sessions (user_id, refresh_token_hash, expires_at, user_agent)
     VALUES ($1,$2,$3,$4)`, [user.id, hash(rawRefresh), expiresAt, metadata.userAgent ?? null]
  );
  return { accessToken: accessToken(user), refreshToken: rawRefresh, refreshExpiresAt: expiresAt, user };
}

export async function requestOtp(inputPhone, purpose) {
  const phone = normalizePhone(inputPhone);
  const existing = await pool.query('SELECT role FROM users WHERE phone_e164=$1', [phone]);
  if (purpose === 'signup' && existing.rowCount) throw Object.assign(new Error('An account already exists for this number. Log in instead.'), { status: 409 });
  if (purpose === 'login' && (!existing.rowCount || existing.rows[0].role !== 'user')) throw Object.assign(new Error('No user account was found for this number. Sign up first or use manager login.'), { status: 404 });
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  await redis.connect().catch(() => {});
  if (redis.status !== 'ready') throw Object.assign(new Error('OTP service is temporarily unavailable'), { status: 503 });
  const key = `otp:${phone}`;
  const attempts = await redis.incr(`${key}:limit`);
  if (attempts === 1) await redis.expire(`${key}:limit`, 3600);
  if (attempts > 5) throw Object.assign(new Error('Too many OTP requests. Try again later.'), { status: 429 });
  await redis.set(key, otpHash(phone, code), 'EX', OTP_TTL_SECONDS);
  // Local demo delivery only. Replace with an SMS provider before public deployment.
  return process.env.NODE_ENV === 'production' ? { phone, expiresIn: OTP_TTL_SECONDS } : { phone, expiresIn: OTP_TTL_SECONDS, developmentCode: code };
}

export async function verifyOtp({ phone: inputPhone, code, displayName, purpose }, metadata) {
  const phone = normalizePhone(inputPhone);
  const key = `otp:${phone}`;
  const failures = Number(await redis.get(`${key}:verify-limit`) || 0);
  if (failures >= 5) throw Object.assign(new Error('Too many verification attempts. Request a new code later.'), { status: 429 });
  const expected = await redis.get(key);
  if (!expected || expected !== otpHash(phone, code)) {
    const attempts = await redis.incr(`${key}:verify-limit`);
    if (attempts === 1) await redis.expire(`${key}:verify-limit`, 900);
    throw Object.assign(new Error(attempts >= 5 ? 'Too many verification attempts. Request a new code later.' : 'Invalid or expired verification code'), { status: attempts >= 5 ? 429 : 401 });
  }
  await redis.del(key, `${key}:verify-limit`);
  let user;
  if (purpose === 'signup') {
    try {
      const result = await pool.query(
        `INSERT INTO users (phone_e164, display_name) VALUES ($1,$2)
         RETURNING id, phone_e164, display_name, role`, [phone, displayName]
      );
      user = result.rows[0];
    } catch (error) {
      if (error.code === '23505') throw Object.assign(new Error('An account already exists for this number. Log in instead.'), { status: 409 });
      throw error;
    }
  } else {
    const result = await pool.query(
      `SELECT id, phone_e164, display_name, role FROM users
       WHERE phone_e164=$1 AND role='user' AND is_active=true`, [phone]
    );
    if (!result.rowCount) throw Object.assign(new Error('No user account was found for this number. Sign up first.'), { status: 404 });
    user = result.rows[0];
  }
  return issueSession(user, metadata);
}

export async function managerLogin({ email: inputEmail, password }, metadata) {
  const email = inputEmail.trim().toLowerCase();
  const result = await pool.query('SELECT * FROM users WHERE lower(email)=$1 AND role=$2 AND is_active=true', [email, 'manager']);
  const user = result.rows[0];
  if (!user?.password_hash || !(await bcrypt.compare(password, user.password_hash))) {
    throw Object.assign(new Error('Invalid manager credentials'), { status: 401 });
  }
  return issueSession({ id: user.id, role: user.role, email: user.email, phone_e164: user.phone_e164, display_name: user.display_name }, metadata);
}

export async function refreshSession(rawToken) {
  const tokenHash = hash(rawToken);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT s.id AS session_id, s.user_id, u.phone_e164, u.email, u.display_name, u.role
       FROM user_sessions s JOIN users u ON u.id=s.user_id
       WHERE s.refresh_token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.is_active=true FOR UPDATE`, [tokenHash]
    );
    if (!found.rowCount) throw Object.assign(new Error('Invalid or expired refresh token'), { status: 401 });
    await client.query('UPDATE user_sessions SET revoked_at=now() WHERE id=$1', [found.rows[0].session_id]);
    const user = { id: found.rows[0].user_id, phone_e164: found.rows[0].phone_e164, email: found.rows[0].email, display_name: found.rows[0].display_name, role: found.rows[0].role };
    const rawRefresh = randomUUID() + randomUUID();
    const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86400000);
    await client.query('INSERT INTO user_sessions (user_id,refresh_token_hash,expires_at) VALUES ($1,$2,$3)', [user.id, hash(rawRefresh), expiresAt]);
    await client.query('COMMIT');
    return { accessToken: accessToken(user), refreshToken: rawRefresh, refreshExpiresAt: expiresAt, user };
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}

export async function logout(rawToken) {
  if (rawToken) await pool.query('UPDATE user_sessions SET revoked_at=now() WHERE refresh_token_hash=$1 AND revoked_at IS NULL', [hash(rawToken)]);
}
