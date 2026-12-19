import { createServer } from 'node:http';
import { Server } from 'socket.io';
import './config/env.js';
import { normalizeWebOrigin } from './config/web-origin.js';
import { app } from './app.js';
import { pool } from './db/pool.js';
import { redis } from './db/redis.js';
import { runMigrations } from './db/migrate.js';
import jwt from 'jsonwebtoken';

for (const key of ['DATABASE_URL', 'REDIS_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'JWT_ISSUER', 'JWT_AUDIENCE', 'OTP_PEPPER']) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}
const server = createServer(app);
const io = new Server(server, { cors: { origin: normalizeWebOrigin(process.env.WEB_ORIGIN), credentials: true } });
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));
    socket.data.claims = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { issuer: process.env.JWT_ISSUER, audience: process.env.JWT_AUDIENCE });
    next();
  } catch { next(new Error('Invalid access token')); }
});
io.on('connection', (socket) => socket.join(`user:${socket.data.claims.sub}`));
app.set('io', io);

const port = Number(process.env.API_PORT || 4000);
const dependencies = { postgres: false, redis: false };
app.set('dependencies', dependencies);
redis.on('ready', () => { dependencies.redis = true; });
redis.on('end', () => { dependencies.redis = false; });
redis.connect().then(() => { dependencies.redis = redis.status === 'ready'; }).catch((error) => {
  console.error(`Redis unavailable: ${error.message}`);
});

async function start() {
  try {
    await runMigrations();
    await pool.query('SELECT 1');
    dependencies.postgres = true;
  } catch (error) {
    console.error(`PostgreSQL unavailable or migrations failed: ${error.message}`);
  }
  server.listen(port, () => console.log(`VeloCity API listening on http://localhost:${port}`));
}

await start();

async function shutdown() {
  server.close();
  await Promise.allSettled([pool.end(), redis.quit()]);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
