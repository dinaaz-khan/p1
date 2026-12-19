import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../../db/pool.js';
import { redis } from '../../db/redis.js';
import { logAudit } from '../audit/audit.service.js';
import { sendOtpSms } from './otp-delivery.js';

const OTP_TTL_SECONDS = 300;
const REFRESH_DAYS = 30;
const MAX_MANAGER_FAILURES = 5;
const LOCK_MINUTES = 15;

const normalizePhone = (phone) => phone.replace(/[\s()-]/g, '');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const otpHash = (phone, code) => createHmac('sha256', process.env.OTP_PEPPER).update(`${phone}:${code}`).digest('hex');
const otpMatches = (phone, code, expected) => {
  if (!expected) return false;
  try {
    const actual = otpHash(phone, code);
    if (!/^[a-f0-9]{64}$/i.test(expected) || actual.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
};

function accessToken(user) {
  return jwt.sign({ role: user.role }, process.env.JWT_ACCESS_SECRET, {
    subject: user.id,
    issuer: process.env.JWT_ISSUER,
    audience: process.env.JWT_AUDIENCE,
    expiresIn: '15m'
  });
}

async function issueSession(user, metadata = {}) {
  const rawRefresh = randomUUID() + randomUUID();
  const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86400000);
  await pool.query(
    `INSERT INTO user_sessions (user_id, refresh_token_hash, expires_at, user_agent, ip_hash)
     VALUES ($1,$2,$3,$4,$5)`,
    [user.id, hash(rawRefresh), expiresAt, metadata.userAgent ?? null, metadata.ip ? hash(metadata.ip) : null]
  );
  await pool.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]).catch(() => {});
  return { accessToken: accessToken(user), refreshToken: rawRefresh, refreshExpiresAt: expiresAt, user };
}

export async function requestOtp(inputPhone, purpose) {
  const phone = normalizePhone(inputPhone);
  const existing = await pool.query('SELECT role FROM users WHERE phone_e164=$1', [phone]);
  if (purpose === 'signup' && existing.rowCount) {
    throw Object.assign(new Error('An account already exists for this number. Log in instead.'), { status: 409 });
  }
  if (purpose === 'login' && (!existing.rowCount || existing.rows[0].role !== 'user')) {
    throw Object.assign(new Error('No user account was found for this number. Sign up first or use manager login.'), { status: 404 });
  }
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  await redis.connect().catch(() => {});
  if (redis.status !== 'ready') {
    throw Object.assign(new Error('OTP service is temporarily unavailable'), { status: 503 });
  }
  const key = `otp:${phone}`;
  const attempts = await redis.incr(`${key}:limit`);
  if (attempts === 1) await redis.expire(`${key}:limit`, 3600);
  if (attempts > 5) {
    throw Object.assign(new Error('Too many OTP requests. Try again later.'), { status: 429 });
  }
  await redis.set(key, otpHash(phone, code), 'EX', OTP_TTL_SECONDS);
  if (process.env.NODE_ENV === 'production') {
    try {
      await sendOtpSms(phone, code);
    } catch (error) {
      try {
        await redis.del(key);
      } catch (cleanupError) {
        console.error('Failed to clear an undelivered OTP', cleanupError);
      }
      throw Object.assign(new Error('Could not send a verification code. Check SMS configuration and try again.'), {
        status: 503,
        code: 'SMS_DELIVERY_UNAVAILABLE',
        cause: error
      });
    }
  }
  await pool.query(
    `INSERT INTO otp_records (phone_e164, purpose, status, expires_at)
     VALUES ($1, $2, 'issued', now() + interval '5 minutes')`,
    [phone, purpose]
  ).catch(() => {});

  return process.env.NODE_ENV === 'production'
    ? { phone, expiresIn: OTP_TTL_SECONDS }
    : { phone, expiresIn: OTP_TTL_SECONDS, developmentCode: code };
}

export async function judgeDemoLogin({ email: inputEmail, password }, metadata) {
  const email = process.env.JUDGE_DEMO_EMAIL?.trim().toLowerCase();
  const configuredPassword = process.env.JUDGE_DEMO_PASSWORD;
  const phone = process.env.JUDGE_DEMO_PHONE?.trim();
  const displayName = process.env.JUDGE_DEMO_NAME?.trim() || 'Judge Demo';

  if (
    !email ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !configuredPassword ||
    configuredPassword.length < 20 ||
    !phone ||
    !/^\+[1-9]\d{7,14}$/.test(phone) ||
    !displayName ||
    displayName.length > 100
  ) {
    throw Object.assign(new Error('Judge demo login is not configured.'), {
      status: 503,
      code: 'JUDGE_DEMO_LOGIN_UNAVAILABLE'
    });
  }

  return loginConfiguredDemoUser({
    inputEmail,
    email,
    phone,
    displayName,
    password,
    configuredPassword,
    role: 'user',
    isDemo: false,
    auditAction: 'user.judge_demo_login',
    metadata
  });
}

export async function judgeManagerDemoLogin({ email: inputEmail, password }, metadata) {
  const email = process.env.JUDGE_MANAGER_DEMO_EMAIL?.trim().toLowerCase();
  const configuredPassword = process.env.JUDGE_MANAGER_DEMO_PASSWORD;
  const phone = process.env.JUDGE_MANAGER_DEMO_PHONE?.trim();
  const displayName = process.env.JUDGE_MANAGER_DEMO_NAME?.trim() || 'Judge Manager Demo';

  if (
    !email ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !configuredPassword ||
    configuredPassword.length < 20 ||
    !phone ||
    !/^\+[1-9]\d{7,14}$/.test(phone) ||
    !displayName ||
    displayName.length > 100
  ) {
    throw Object.assign(new Error('Judge manager demo login is not configured.'), {
      status: 503,
      code: 'JUDGE_DEMO_LOGIN_UNAVAILABLE'
    });
  }

  return loginConfiguredDemoUser({
    inputEmail,
    email,
    phone,
    displayName,
    password,
    configuredPassword,
    role: 'manager',
    isDemo: true,
    auditAction: 'manager.judge_demo_login',
    metadata
  });
}

async function loginConfiguredDemoUser({ inputEmail, email, phone, displayName, password, configuredPassword, role, isDemo, auditAction, metadata }) {
  const supplied = createHash('sha256').update(`${inputEmail.trim().toLowerCase()}\0${password}`).digest();
  const expected = createHash('sha256').update(`${email}\0${configuredPassword}`).digest();
  if (!timingSafeEqual(supplied, expected)) {
    throw Object.assign(new Error('Invalid judge demo credentials.'), { status: 401 });
  }

  const existing = await pool.query(
    `SELECT id, phone_e164, email, display_name, role, is_active, is_demo
     FROM users WHERE lower(email)=$1 OR phone_e164=$2`,
    [email, phone]
  );
  let user;
  if (existing.rowCount) {
    const match = existing.rows[0];
    if (
      existing.rowCount !== 1 ||
      match.phone_e164 !== phone ||
      match.email?.toLowerCase() !== email ||
      match.role !== role ||
      Boolean(match.is_demo) !== isDemo
    ) {
      throw Object.assign(new Error('Judge demo account conflicts with an existing account.'), { status: 409 });
    }
    if (!match.is_active) {
      throw Object.assign(new Error('Judge demo account is inactive.'), { status: 403 });
    }
    user = match;
  } else {
    try {
      const created = await pool.query(
        `INSERT INTO users (phone_e164, display_name, email, role, is_demo)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, phone_e164, email, display_name, role, is_demo`,
        [phone, displayName, email, role, isDemo]
      );
      user = created.rows[0];
    } catch (error) {
      if (error.code === '23505') {
        throw Object.assign(new Error('Judge demo account conflicts with an existing account.'), { status: 409 });
      }
      throw error;
    }
  }

  await logAudit({ actorUserId: user.id, action: auditAction, entityType: 'user', entityId: user.id });
  return issueSession(user, metadata);
}

export async function verifyOtp({ phone: inputPhone, code, displayName, email = null, purpose }, metadata) {
  const phone = normalizePhone(inputPhone);
  const key = `otp:${phone}`;
  await redis.connect().catch(() => {});
  if (redis.status !== 'ready') {
    throw Object.assign(new Error('OTP service is temporarily unavailable'), { status: 503 });
  }
  const failures = Number(await redis.get(`${key}:verify-limit`) || 0);
  if (failures >= 5) {
    throw Object.assign(new Error('Too many verification attempts. Request a new code later.'), { status: 429 });
  }
  const expected = await redis.get(key);
  if (!otpMatches(phone, code, expected)) {
    const attempts = await redis.incr(`${key}:verify-limit`);
    if (attempts === 1) await redis.expire(`${key}:verify-limit`, 900);
    await pool.query(
      `UPDATE otp_records SET status='failed' WHERE id=(SELECT id FROM otp_records WHERE phone_e164=$1 AND status='issued' ORDER BY created_at DESC LIMIT 1)`,
      [phone]
    ).catch(() => {});
    throw Object.assign(
      new Error(attempts >= 5 ? 'Too many verification attempts. Request a new code later.' : 'Invalid or expired verification code'),
      { status: attempts >= 5 ? 429 : 401 }
    );
  }
  await redis.del(key, `${key}:verify-limit`);
  await pool.query(
    `UPDATE otp_records SET status='verified', verified_at=now() WHERE id=(SELECT id FROM otp_records WHERE phone_e164=$1 AND status='issued' ORDER BY created_at DESC LIMIT 1)`,
    [phone]
  ).catch(() => {});

  let user;
  if (purpose === 'signup') {
    const normalizedEmail = email?.trim().toLowerCase() || null;
    if (!displayName || displayName.trim().length < 2 || displayName.trim().length > 100 || !normalizedEmail) {
      throw Object.assign(new Error('Name and email are required to create an account.'), { status: 400 });
    }
    try {
      const result = await pool.query(
        `INSERT INTO users (phone_e164, display_name, email) VALUES ($1,$2,$3)
         RETURNING id, phone_e164, email, display_name, role`,
        [phone, displayName, normalizedEmail]
      );
      user = result.rows[0];
      await logAudit({ actorUserId: user.id, action: 'user.signup', entityType: 'user', entityId: user.id, metadata: { phone } });
    } catch (error) {
      if (error.code === '23505') {
        const msg = error.detail?.includes('email')
          ? 'That email address is already linked to another account.'
          : 'An account already exists for this number. Log in instead.';
        throw Object.assign(new Error(msg), { status: 409 });
      }
      throw error;
    }
  } else {
    const result = await pool.query(
      `SELECT id, phone_e164, email, display_name, role FROM users
       WHERE phone_e164=$1 AND role='user' AND is_active=true`,
      [phone]
    );
    if (!result.rowCount) {
      throw Object.assign(new Error('No user account was found for this number. Sign up first.'), { status: 404 });
    }
    user = result.rows[0];
    await logAudit({ actorUserId: user.id, action: 'user.login', entityType: 'user', entityId: user.id });
  }
  return issueSession(user, metadata);
}

export async function managerLogin({ email: inputEmail, password }, metadata) {
  const email = inputEmail.trim().toLowerCase();
  const result = await pool.query('SELECT * FROM users WHERE lower(email)=$1 AND role=$2 AND is_demo=false', [email, 'manager']);
  const user = result.rows[0];

  if (!user || !user.is_active) {
    await logAudit({ action: 'manager.login_failed', entityType: 'user', metadata: { email, reason: 'unknown_or_inactive' } });
    throw Object.assign(new Error('Invalid manager credentials'), { status: 401 });
  }

  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw Object.assign(new Error('Account temporarily locked due to repeated failed attempts. Try again later.'), { status: 423 });
  }

  const valid = user.password_hash ? await bcrypt.compare(password, user.password_hash) : false;
  if (!valid) {
    const nextFailures = (user.failed_login_attempts || 0) + 1;
    const shouldLock = nextFailures >= MAX_MANAGER_FAILURES;
    await pool.query(
      `UPDATE users SET failed_login_attempts = $2,
        locked_until = CASE WHEN $3 THEN now() + ($4 || ' minutes')::interval ELSE NULL END
       WHERE id = $1`,
      [user.id, nextFailures, shouldLock, LOCK_MINUTES]
    );
    await logAudit({
      actorUserId: user.id,
      action: shouldLock ? 'manager.account_locked' : 'manager.login_failed',
      entityType: 'user',
      entityId: user.id,
      metadata: { attempts: nextFailures }
    });
    throw Object.assign(
      new Error(shouldLock ? `Too many failed login attempts. Locked for ${LOCK_MINUTES} minutes.` : 'Invalid manager credentials'),
      { status: shouldLock ? 423 : 401 }
    );
  }

  await pool.query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1', [user.id]);

  if (user.two_factor_enabled) {
    await redis.connect().catch(() => {});
    if (redis.status !== 'ready') {
      throw Object.assign(new Error('Two-factor service is temporarily unavailable'), { status: 503 });
    }
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    const challengeToken = randomUUID();
    await redis.set(`2fa:${challengeToken}`, JSON.stringify({ userId: user.id, hash: otpHash(user.phone_e164, code) }), 'EX', OTP_TTL_SECONDS);
    if (process.env.NODE_ENV === 'production') {
      try {
        await sendOtpSms(user.phone_e164, code);
      } catch (error) {
        await redis.del(`2fa:${challengeToken}`).catch(() => {});
        throw Object.assign(new Error('Could not send a two-factor verification code. Check SMS configuration and try again.'), {
          status: 503,
          code: 'SMS_DELIVERY_UNAVAILABLE',
          cause: error
        });
      }
    }
    await pool.query(
      `INSERT INTO otp_records (phone_e164, purpose, status, expires_at) VALUES ($1, 'manager_2fa', 'issued', now() + interval '5 minutes')`,
      [user.phone_e164]
    ).catch(() => {});
    return {
      requiresTwoFactor: true,
      challengeToken,
      expiresIn: OTP_TTL_SECONDS,
      ...(process.env.NODE_ENV === 'production' ? {} : { developmentCode: code })
    };
  }

  await logAudit({ actorUserId: user.id, action: 'manager.login_success', entityType: 'user', entityId: user.id });
  return issueSession({
    id: user.id,
    role: user.role,
    email: user.email,
    phone_e164: user.phone_e164,
    display_name: user.display_name,
    two_factor_enabled: user.two_factor_enabled,
    is_demo: user.is_demo
  }, metadata);
}

export async function verifyManagerTwoFactor({ challengeToken, code }, metadata) {
  await redis.connect().catch(() => {});
  if (redis.status !== 'ready') throw Object.assign(new Error('Two-factor service unavailable'), { status: 503 });
  const raw = await redis.get(`2fa:${challengeToken}`);
  if (!raw) throw Object.assign(new Error('Two-factor challenge expired or invalid'), { status: 401 });
  const parsed = JSON.parse(raw);
  const userRes = await pool.query('SELECT id, phone_e164, email, display_name, role, two_factor_enabled, is_demo FROM users WHERE id=$1 AND role=$2 AND is_active=true AND is_demo=false', [parsed.userId, 'manager']);
  const user = userRes.rows[0];
  if (!user || !otpMatches(user.phone_e164, code, parsed.hash)) {
    throw Object.assign(new Error('Invalid verification code'), { status: 401 });
  }
  await redis.del(`2fa:${challengeToken}`);
  await logAudit({ actorUserId: user.id, action: 'manager.login_2fa_success', entityType: 'user', entityId: user.id });
  return issueSession(user, metadata);
}

export async function refreshSession(rawToken) {
  const tokenHash = hash(rawToken);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT s.id AS session_id, s.user_id, u.phone_e164, u.email, u.display_name, u.role, u.two_factor_enabled, u.is_demo
       FROM user_sessions s JOIN users u ON u.id=s.user_id
       WHERE s.refresh_token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.is_active=true FOR UPDATE`,
      [tokenHash]
    );
    if (!found.rowCount) throw Object.assign(new Error('Invalid or expired refresh token'), { status: 401 });
    await client.query('UPDATE user_sessions SET revoked_at=now() WHERE id=$1', [found.rows[0].session_id]);
    const user = {
      id: found.rows[0].user_id,
      phone_e164: found.rows[0].phone_e164,
      email: found.rows[0].email,
      display_name: found.rows[0].display_name,
      role: found.rows[0].role,
      two_factor_enabled: found.rows[0].two_factor_enabled,
      is_demo: found.rows[0].is_demo
    };
    const rawRefresh = randomUUID() + randomUUID();
    const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86400000);
    await client.query('INSERT INTO user_sessions (user_id,refresh_token_hash,expires_at) VALUES ($1,$2,$3)', [user.id, hash(rawRefresh), expiresAt]);
    await client.query('COMMIT');
    return { accessToken: accessToken(user), refreshToken: rawRefresh, refreshExpiresAt: expiresAt, user };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function logout(rawToken) {
  if (rawToken) {
    const res = await pool.query('UPDATE user_sessions SET revoked_at=now() WHERE refresh_token_hash=$1 AND revoked_at IS NULL RETURNING user_id', [hash(rawToken)]);
    if (res.rowCount) {
      await logAudit({ actorUserId: res.rows[0].user_id, action: 'user.logout', entityType: 'session' });
    }
  }
}

export async function listUserSessions(userId) {
  const result = await pool.query(
    `SELECT id, user_agent, expires_at, revoked_at, created_at
     FROM user_sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`,
    [userId]
  );
  return result.rows;
}

export async function revokeAllUserSessions(userId) {
  await pool.query('UPDATE user_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [userId]);
  await logAudit({ actorUserId: userId, action: 'user.sessions_revoked_all', entityType: 'user', entityId: userId });
}
