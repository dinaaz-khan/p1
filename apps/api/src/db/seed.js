import '../config/env.js';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

const phone = process.env.MANAGER_BOOTSTRAP_PHONE;
const email = process.env.MANAGER_BOOTSTRAP_EMAIL?.trim().toLowerCase();
const password = process.env.MANAGER_BOOTSTRAP_PASSWORD;
if (!phone || !email || !password || password === 'change-this-before-use') {
  console.error('Set MANAGER_BOOTSTRAP_PHONE, MANAGER_BOOTSTRAP_EMAIL, and a unique MANAGER_BOOTSTRAP_PASSWORD before seeding.');
  process.exitCode = 1;
} else {
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    await pool.query(
      `INSERT INTO users (phone_e164, email, display_name, role, password_hash)
       VALUES ($1, $2, 'VeloCity Manager', 'manager', $3)
       ON CONFLICT (phone_e164) DO UPDATE SET email=EXCLUDED.email, role='manager', password_hash=EXCLUDED.password_hash`,
      [phone, email, passwordHash]
    );
    console.log(`Manager provisioned for ${email}.`);
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  } finally { await pool.end(); }
}
