import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import '../src/config/env.js';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';

test('judge demo login stays disabled unless explicitly configured', async (t) => {
  const keys = ['JUDGE_DEMO_EMAIL', 'JUDGE_DEMO_PASSWORD', 'JUDGE_DEMO_PHONE', 'JUDGE_DEMO_NAME'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];

  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });

  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/api/v1/auth/judge/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email: 'judge@example.com', password: 'a-long-demo-password-value' })
  });
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.error.code, 'JUDGE_DEMO_LOGIN_UNAVAILABLE');
  assert.equal(body.error.message, 'Judge demo login is not configured.');
});

test('configured judge demo credentials create a user session', async (t) => {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `judge.${suffix}@example.com`;
  const phone = `+1555${suffix.slice(-10)}`;
  const password = 'judge-demo-password-for-tests-2026';
  const keys = {
    JUDGE_DEMO_EMAIL: process.env.JUDGE_DEMO_EMAIL,
    JUDGE_DEMO_PASSWORD: process.env.JUDGE_DEMO_PASSWORD,
    JUDGE_DEMO_PHONE: process.env.JUDGE_DEMO_PHONE,
    JUDGE_DEMO_NAME: process.env.JUDGE_DEMO_NAME
  };
  process.env.JUDGE_DEMO_EMAIL = email;
  process.env.JUDGE_DEMO_PASSWORD = password;
  process.env.JUDGE_DEMO_PHONE = phone;
  process.env.JUDGE_DEMO_NAME = 'Judge Test';

  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await pool.query('DELETE FROM users WHERE phone_e164=$1', [phone]).catch(() => {});
    await new Promise((resolve) => server.close(resolve));
    for (const [key, value] of Object.entries(keys)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await pool.end();
  });

  const { port } = server.address();
  const invalidResponse = await fetch(`http://127.0.0.1:${port}/api/v1/auth/judge/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email, password: `${password}wrong` })
  });
  assert.equal(invalidResponse.status, 401);

  const response = await fetch(`http://127.0.0.1:${port}/api/v1/auth/judge/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email, password })
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.user.email, email);
  assert.equal(body.user.role, 'user');
  assert.ok(body.accessToken);
  assert.ok(response.headers.get('set-cookie')?.includes('velocity_refresh='));
});
