import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import '../src/config/env.js';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';

test('judge manager demo credentials grant only aggregate read access', async (t) => {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `manager-judge.${suffix}@example.com`;
  const phone = `+1444${suffix.slice(-10)}`;
  const password = 'manager-judge-demo-password-for-tests-2026';
  const keys = {
    JUDGE_MANAGER_DEMO_EMAIL: process.env.JUDGE_MANAGER_DEMO_EMAIL,
    JUDGE_MANAGER_DEMO_PASSWORD: process.env.JUDGE_MANAGER_DEMO_PASSWORD,
    JUDGE_MANAGER_DEMO_PHONE: process.env.JUDGE_MANAGER_DEMO_PHONE,
    JUDGE_MANAGER_DEMO_NAME: process.env.JUDGE_MANAGER_DEMO_NAME
  };
  process.env.JUDGE_MANAGER_DEMO_EMAIL = email;
  process.env.JUDGE_MANAGER_DEMO_PASSWORD = password;
  process.env.JUDGE_MANAGER_DEMO_PHONE = phone;
  process.env.JUDGE_MANAGER_DEMO_NAME = 'Judge Manager Test';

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
  for (const key of Object.keys(keys)) delete process.env[key];
  const disabledLogin = await fetch(`http://127.0.0.1:${port}/api/v1/auth/judge/manager-demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(disabledLogin.status, 503);
  process.env.JUDGE_MANAGER_DEMO_EMAIL = email;
  process.env.JUDGE_MANAGER_DEMO_PASSWORD = password;
  process.env.JUDGE_MANAGER_DEMO_PHONE = phone;
  process.env.JUDGE_MANAGER_DEMO_NAME = 'Judge Manager Test';

  const invalidLogin = await fetch(`http://127.0.0.1:${port}/api/v1/auth/judge/manager-demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email, password: `${password}wrong` })
  });
  assert.equal(invalidLogin.status, 401);

  const login = await fetch(`http://127.0.0.1:${port}/api/v1/auth/judge/manager-demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email, password })
  });
  const session = await login.json();
  assert.equal(login.status, 200);
  assert.equal(session.user.role, 'manager');
  assert.equal(session.user.is_demo, true);
  assert.ok(session.accessToken);

  const refresh = await fetch(`http://127.0.0.1:${port}/api/v1/auth/token/refresh`, {
    method: 'POST',
    headers: { Cookie: login.headers.get('set-cookie').split(';')[0], Connection: 'close' }
  });
  const refreshedSession = await refresh.json();
  assert.equal(refresh.status, 200);
  assert.equal(refreshedSession.user.is_demo, true);

  const authHeaders = { Authorization: `Bearer ${refreshedSession.accessToken}`, Connection: 'close' };
  const overview = await fetch(`http://127.0.0.1:${port}/api/v1/manager/demo-overview`, { headers: authHeaders });
  assert.equal(overview.status, 200);
  assert.ok((await overview.json()).overview);

  const personalData = await fetch(`http://127.0.0.1:${port}/api/v1/manager/users`, { headers: authHeaders });
  assert.equal(personalData.status, 403);
  const normalOverview = await fetch(`http://127.0.0.1:${port}/api/v1/manager/overview`, { headers: authHeaders });
  assert.equal(normalOverview.status, 403);
  const writeAttempt = await fetch(`http://127.0.0.1:${port}/api/v1/manager/settings`, {
    method: 'PUT',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  assert.equal(writeAttempt.status, 403);
});
