import '../config/env.js';
import Redis from 'ioredis';

export const redis = new Redis(process.env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 2,
  retryStrategy: (attempt) => attempt > 5 ? null : Math.min(attempt * 200, 2000)
});
// Redis emits connection failures while a local service is stopped; request handlers
// return a structured 503 instead of letting the process treat these as unhandled.
redis.on('error', () => {});
