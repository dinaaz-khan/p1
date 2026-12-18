import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { authRouter } from './modules/auth/auth.routes.js';
import { bookingRouter, managerStationsRouter, publicStationsRouter } from './modules/stations/stations.routes.js';

export const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.get('/health', (req, res) => {
  const dependencies = req.app.get('dependencies') || { postgres: false, redis: false };
  const ready = dependencies.postgres && dependencies.redis;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'degraded', dependencies });
});
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/stations', publicStationsRouter);
app.use('/api/v1/manager/stations', managerStationsRouter);
app.use('/api/v1/bookings', bookingRouter);
app.use((error, _req, res, _next) => {
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (['ECONNREFUSED','ECONNRESET','ENOTFOUND','ETIMEDOUT'].includes(error.code)) {
    return res.status(503).json({ error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'The VeloCity API cannot reach PostgreSQL or Redis. Start the local database services, then retry.' } });
  }
  if (error.code === '23505') return res.status(409).json({ error: { code: 'CONFLICT', message: 'A record with that value already exists' } });
  if (error.code === '23514') return res.status(409).json({ error: { code: 'CONSTRAINT_CONFLICT', message: error.message } });
  if (status >= 500) console.error(error);
  res.status(status).json({ error: { code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR', message: status >= 500 ? 'Something went wrong' : error.message } });
});
