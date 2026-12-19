import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import '../src/config/env.js';
import { normalizeWebOrigin } from '../src/config/web-origin.js';

test('normalizes trailing slashes from the configured web origin', () => {
  assert.equal(normalizeWebOrigin('https://vc-eta-plum.vercel.app/'), 'https://vc-eta-plum.vercel.app');
  assert.equal(normalizeWebOrigin('https://vc-eta-plum.vercel.app'), 'https://vc-eta-plum.vercel.app');
  assert.equal(normalizeWebOrigin(undefined), undefined);
});

test('HTTP CORS accepts the browser origin when WEB_ORIGIN ends with a slash', async (t) => {
  process.env.WEB_ORIGIN = 'https://vc-eta-plum.vercel.app/';
  const { app } = await import('../src/app.js');
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/health`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://vc-eta-plum.vercel.app',
      'Access-Control-Request-Method': 'GET',
      Connection: 'close'
    }
  });

  assert.equal(response.headers.get('access-control-allow-origin'), 'https://vc-eta-plum.vercel.app');
});
