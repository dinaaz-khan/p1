import test from 'node:test';
import assert from 'node:assert/strict';
import { sendOtpSms } from '../src/modules/auth/otp-delivery.js';

test('production SMS delivery requires an AWS region', async () => {
  const oldRegion = process.env.AWS_REGION;
  const oldDefaultRegion = process.env.AWS_DEFAULT_REGION;
  process.env.AWS_REGION = '';
  process.env.AWS_DEFAULT_REGION = '';

  try {
    await assert.rejects(
      sendOtpSms('+12025550123', '123456'),
      (error) => error.status === 503 && error.code === 'SMS_DELIVERY_UNAVAILABLE' && error.message.includes('AWS_REGION')
    );
  } finally {
    if (oldRegion === undefined) delete process.env.AWS_REGION;
    else process.env.AWS_REGION = oldRegion;
    if (oldDefaultRegion === undefined) delete process.env.AWS_DEFAULT_REGION;
    else process.env.AWS_DEFAULT_REGION = oldDefaultRegion;
  }
});
