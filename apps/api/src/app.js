import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeWebOrigin } from './config/web-origin.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { managerStationsRouter, publicStationsRouter, stationBicycleRouter } from './modules/stations/stations.routes.js';
import { bicyclesRouter, managerBicyclesRouter, userBicyclesRouter } from './modules/bicycles/bicycles.routes.js';
import { listingsRouter, managerListingsRouter, userListingsRouter } from './modules/listings/listings.routes.js';
import { bookingRouter } from './modules/bookings/bookings.routes.js';
import { ridesRouter } from './modules/rides/rides.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { maintenanceRouter } from './modules/maintenance/maintenance.routes.js';
import { managerRouter } from './modules/manager/manager.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { redistributionRouter } from './modules/redistribution/redistribution.routes.js';
import { paymentsRouter } from './modules/payments/payments.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { sustainabilityRouter, userSustainabilityRouter } from './modules/sustainability/sustainability.routes.js';
import { uploadsRouter } from './modules/uploads/uploads.routes.js';

const uploadsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../uploads');

export const app = express();
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: normalizeWebOrigin(process.env.WEB_ORIGIN), credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use('/uploads', express.static(uploadsDir));

app.get('/health', (req, res) => {
  const dependencies = req.app.get('dependencies') || { postgres: false, redis: false };
  const ready = dependencies.postgres && dependencies.redis;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'degraded', dependencies });
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', usersRouter);
app.use('/api/v1/stations', publicStationsRouter);
app.use('/api/v1/manager/stations', managerStationsRouter);
app.use('/api/v1/manager/stations/:id/bicycles', stationBicycleRouter);
app.use('/api/v1/manager/bicycles', managerBicyclesRouter);
app.use('/api/v1/bicycles', bicyclesRouter);
app.use('/api/v1/user/bicycles', userBicyclesRouter);
app.use('/api/v1/listings', listingsRouter);
app.use('/api/v1/manager/listings', managerListingsRouter);
app.use('/api/v1/user/listings', userListingsRouter);
app.use('/api/v1/bookings', bookingRouter);
app.use('/api/v1/rides', ridesRouter);
app.use('/api/v1/reports', reportsRouter);
app.use('/api/v1/maintenance', maintenanceRouter);
app.use('/api/v1/manager', managerRouter);
app.use('/api/v1/analytics', analyticsRouter);
app.use('/api/v1/manager/analytics', analyticsRouter);
app.use('/api/v1/redistribution', redistributionRouter);
app.use('/api/v1/manager/redistribution', redistributionRouter);
app.use('/api/v1/payments', paymentsRouter);
app.use('/api/v1/notifications', notificationsRouter);
app.use('/api/v1/sustainability', sustainabilityRouter);
app.use('/api/v1/user/sustainability', userSustainabilityRouter);
app.use('/api/v1/uploads', uploadsRouter);

app.use((error, _req, res, _next) => {
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (error.code === 'SMS_DELIVERY_UNAVAILABLE') {
    console.error(error);
    return res.status(503).json({ error: { code: error.code, message: error.message } });
  }
  if (error.code === 'JUDGE_DEMO_LOGIN_UNAVAILABLE') {
    return res.status(503).json({ error: { code: error.code, message: error.message } });
  }
  if (error.code === '42P01') {
    return res.status(503).json({ error: { code: 'DATABASE_MIGRATION_REQUIRED', message: 'Database setup is incomplete. Run database migrations, then retry.' } });
  }
  if (['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT'].includes(error.code)) {
    return res.status(503).json({ error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'The VeloCity API cannot reach PostgreSQL or Redis. Start the local database services, then retry.' } });
  }
  if (error.code === '23505') return res.status(409).json({ error: { code: 'CONFLICT', message: 'A record with that value already exists' } });
  if (error.code === '23514') return res.status(409).json({ error: { code: 'CONSTRAINT_CONFLICT', message: error.message } });
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: { code: 'FILE_TOO_LARGE', message: 'Uploaded image must be under 5 MB' } });
  if (status >= 500) console.error(error);
  res.status(status).json({ error: { code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR', message: status >= 500 ? 'Something went wrong' : error.message } });
});
