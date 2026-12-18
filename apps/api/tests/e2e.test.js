import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import '../src/config/env.js';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { redis } from '../src/db/redis.js';

let server;
let baseUrl;
const createdUserIds = [];
const createdStationIds = [];
const createdBikeIds = [];

async function apiReq(path, { method = 'GET', token = null, cookie = null, body = undefined } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const setCookie = res.headers.get('set-cookie');
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json, setCookie };
}

test.before(async () => {
  await redis.connect().catch(() => {});
  app.set('dependencies', { postgres: true, redis: redis.status === 'ready' });
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  // Clean up test data in safe foreign-key order
  if (createdBikeIds.length) {
    await pool.query('DELETE FROM bookings WHERE bicycle_id = ANY($1::uuid[])', [createdBikeIds]).catch(() => {});
    await pool.query('DELETE FROM maintenance_records WHERE bicycle_id = ANY($1::uuid[])', [createdBikeIds]).catch(() => {});
    await pool.query('DELETE FROM bicycle_listings WHERE bicycle_id = ANY($1::uuid[])', [createdBikeIds]).catch(() => {});
    await pool.query('DELETE FROM bicycles WHERE id = ANY($1::uuid[])', [createdBikeIds]).catch(() => {});
  }
  if (createdStationIds.length) {
    await pool.query('DELETE FROM bicycle_transfers WHERE from_station_id = ANY($1::uuid[]) OR to_station_id = ANY($1::uuid[])', [createdStationIds]).catch(() => {});
    await pool.query('DELETE FROM redistribution_recommendations WHERE from_station_id = ANY($1::uuid[]) OR to_station_id = ANY($1::uuid[])', [createdStationIds]).catch(() => {});
    await pool.query('DELETE FROM stations WHERE id = ANY($1::uuid[])', [createdStationIds]).catch(() => {});
  }
  if (createdUserIds.length) {
    await pool.query('DELETE FROM issue_reports WHERE reporter_user_id = ANY($1::uuid[])', [createdUserIds]).catch(() => {});
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds]).catch(() => {});
  }
  await new Promise((resolve) => server.close(resolve));
  await Promise.allSettled([pool.end(), redis.quit()]);
});

test('Complete end-to-end VeloCity platform workflows & security assertions', async () => {
  const suffix = String(Math.floor(100000 + Math.random() * 899999));
  const phoneA = `+15551${suffix}`;
  const phoneB = `+15552${suffix}`;

  // 1. Security: protected routes reject missing/invalid JWT
  const unauth = await apiReq('/users/dashboard');
  assert.equal(unauth.status, 401);
  const badJwt = await apiReq('/users/dashboard', { token: 'invalid.jwt.token' });
  assert.equal(badJwt.status, 401);

  // 2. User A Signup with OTP + optional email
  const otpReqA = await apiReq('/auth/otp/request', { method: 'POST', body: { phone: phoneA, purpose: 'signup' } });
  assert.equal(otpReqA.status, 200);
  assert.ok(otpReqA.json.developmentCode);

  const badOtp = await apiReq('/auth/otp/verify', {
    method: 'POST',
    body: { phone: phoneA, code: '000000', purpose: 'signup', displayName: 'Rider A' }
  });
  // Only fails unless random code literally happened to be 000000
  if (otpReqA.json.developmentCode !== '000000') {
    assert.equal(badOtp.status, 401);
  }

  const verifyA = await apiReq('/auth/otp/verify', {
    method: 'POST',
    body: { phone: phoneA, code: otpReqA.json.developmentCode, purpose: 'signup', displayName: 'Rider Alice', email: `alice.${suffix}@example.com` }
  });
  assert.equal(verifyA.status, 200);
  const tokenA = verifyA.json.accessToken;
  const userAId = verifyA.json.user.id;
  createdUserIds.push(userAId);
  assert.ok(verifyA.setCookie);

  // User B Signup
  const otpReqB = await apiReq('/auth/otp/request', { method: 'POST', body: { phone: phoneB, purpose: 'signup' } });
  assert.equal(otpReqB.status, 200);
  const verifyB = await apiReq('/auth/otp/verify', {
    method: 'POST',
    body: { phone: phoneB, code: otpReqB.json.developmentCode, purpose: 'signup', displayName: 'Owner Bob' }
  });
  assert.equal(verifyB.status, 200);
  const tokenB = verifyB.json.accessToken;
  const userBId = verifyB.json.user.id;
  createdUserIds.push(userBId);

  // 3. Security: normal user cannot access manager endpoints
  const userForbidden = await apiReq('/manager/overview', { token: tokenA });
  assert.equal(userForbidden.status, 403);

  // 4. Manager login (invalid password rejected, valid accepted)
  const badMgr = await apiReq('/auth/manager/login', {
    method: 'POST',
    body: { email: process.env.MANAGER_BOOTSTRAP_EMAIL, password: 'wrong-password-123' }
  });
  assert.equal(badMgr.status, 401);

  const mgrLogin = await apiReq('/auth/manager/login', {
    method: 'POST',
    body: { email: process.env.MANAGER_BOOTSTRAP_EMAIL, password: process.env.MANAGER_BOOTSTRAP_PASSWORD }
  });
  assert.equal(mgrLogin.status, 200);
  const mgrToken = mgrLogin.json.accessToken;
  assert.equal(mgrLogin.json.user.role, 'manager');

  // 5. Station Management: create Station A (surplus) and Station B (empty/shortage) ~1.2 km apart
  const stARes = await apiReq('/manager/stations', {
    method: 'POST',
    token: mgrToken,
    body: {
      name: `Test Hub A ${suffix}`,
      address: '100 Main St',
      stationType: 'college',
      latitude: 12.9716,
      longitude: 77.5946,
      capacity: 10,
      targetInventory: 1
    }
  });
  assert.equal(stARes.status, 201);
  const stationA = stARes.json.station;
  createdStationIds.push(stationA.id);

  const stBRes = await apiReq('/manager/stations', {
    method: 'POST',
    token: mgrToken,
    body: {
      name: `Test Hub B ${suffix}`,
      address: '200 Park Ave',
      stationType: 'railway_station',
      latitude: 12.9816,
      longitude: 77.5946,
      capacity: 10,
      targetInventory: 2
    }
  });
  assert.equal(stBRes.status, 201);
  const stationB = stBRes.json.station;
  createdStationIds.push(stationB.id);

  // Add 3 platform bicycles to Station A
  const platformBikes = [];
  for (let i = 1; i <= 3; i++) {
    const bRes = await apiReq('/manager/bicycles', {
      method: 'POST',
      token: mgrToken,
      body: {
        name: `Platform Bike ${i}-${suffix}`,
        serialNumber: `SN-${suffix}-${i}`,
        brand: 'VeloCity',
        bicycleType: 'city',
        condition: 'good',
        stationId: stationA.id
      }
    });
    assert.equal(bRes.status, 201);
    platformBikes.push(bRes.json.bicycle);
    createdBikeIds.push(bRes.json.bicycle.id);
  }

  // Edit bicycle (verifying fixed PUT & SQL param binding)
  const editBikeRes = await apiReq(`/manager/bicycles/${platformBikes[0].id}`, {
    method: 'PUT',
    token: mgrToken,
    body: { condition: 'excellent', model: 'Pro-2026' }
  });
  assert.equal(editBikeRes.status, 200);
  assert.equal(editBikeRes.json.bicycle.condition, 'excellent');

  // 6. Smart Availability when Station B has 0 bikes -> returns Station A as alternative
  const smartBEmpty = await apiReq(`/stations/${stationB.id}/smart-availability`);
  assert.equal(smartBEmpty.status, 200);
  assert.equal(smartBEmpty.json.station.availableCount, 0);
  assert.ok(smartBEmpty.json.alternativeStations.some((s) => s.id === stationA.id));

  // 7. Platform Booking, Double-Booking Prevention, Cancel, QR Unlock, Ride Return (to Station B), Smart Availability <10 min
  const bike1 = platformBikes[0];
  const platformDiscovery = await apiReq('/bicycles?ownershipType=platform');
  assert.equal(platformDiscovery.status, 200);
  const discoveredBike = platformDiscovery.json.bicycles.find((bike) => bike.id === bike1.id);
  assert.ok(discoveredBike);
  assert.equal(discoveredBike.currency, 'INR');
  assert.equal(Number(discoveredBike.rate_per_km), 3);
  const platformQuote = await apiReq('/bookings/quote', {
    method: 'POST',
    token: tokenA,
    body: { bicycleId: bike1.id, estimatedDurationMinutes: 30 }
  });
  assert.equal(platformQuote.status, 200);
  assert.equal(Number(platformQuote.json.pricing.ratePerKm), 3);
  assert.equal(platformQuote.json.estimatedDistanceKm, 6.6);
  assert.equal(
    platformQuote.json.estimatedFare,
    Number((platformQuote.json.estimatedDistanceKm * 3 + platformQuote.json.pricing.unlockFee).toFixed(2))
  );
  const book1 = await apiReq('/bookings', {
    method: 'POST',
    token: tokenA,
    body: { bicycleId: bike1.id, pickupStationId: stationA.id, returnStationId: stationB.id, estimatedDurationMinutes: 30 }
  });
  assert.equal(book1.status, 201);
  assert.equal(Number(book1.json.booking.estimated_fare), platformQuote.json.estimatedFare);
  assert.equal(Number(book1.json.booking.rate_per_km), 3);
  assert.equal(Number(book1.json.booking.estimated_distance_km), platformQuote.json.estimatedDistanceKm);
  assert.equal(book1.json.booking.fare_currency, platformQuote.json.currency);

  // Double booking attempt by User B must fail with 409
  const doubleBook = await apiReq('/bookings', {
    method: 'POST',
    token: tokenB,
    body: { bicycleId: bike1.id, pickupStationId: stationA.id, returnStationId: stationB.id }
  });
  assert.equal(doubleBook.status, 409);

  // Cancel booking, then re-book with 8 min remaining window to test Smart Availability 10-min return!
  const cancelRes = await apiReq(`/bookings/${book1.json.booking.id}/cancel`, { method: 'POST', token: tokenA });
  assert.equal(cancelRes.status, 204);

  const book2 = await apiReq('/bookings', {
    method: 'POST',
    token: tokenA,
    body: { bicycleId: bike1.id, pickupStationId: stationA.id, returnStationId: stationB.id, estimatedDurationMinutes: 15 }
  });
  assert.equal(book2.status, 201);
  const qrRes = await apiReq(`/bookings/${book2.json.booking.id}/qr`, { token: tokenA });
  assert.equal(qrRes.status, 200);
  assert.ok(qrRes.json.qrDataUrl.startsWith('data:image/png;base64,'));

  // Invalid QR rejected
  const badQrStart = await apiReq(`/bookings/${book2.json.booking.id}/start`, {
    method: 'POST',
    token: tokenA,
    body: { qrToken: 'WRONG-TOKEN' }
  });
  assert.equal(badQrStart.status, 400);

  // Valid QR starts ride
  const startRes = await apiReq(`/bookings/${book2.json.booking.id}/start`, {
    method: 'POST',
    token: tokenA,
    body: { qrToken: qrRes.json.qrToken }
  });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.json.status, 'in_ride');

  // Force expected_return_at to 7 min from now to verify Smart Availability 10-min window deterministically
  await pool.query("UPDATE bookings SET expected_return_at = now() + interval '7 minutes' WHERE id = $1", [book2.json.booking.id]);
  const smartBIncoming = await apiReq(`/stations/${stationB.id}/smart-availability`);
  assert.equal(smartBIncoming.status, 200);
  assert.equal(smartBIncoming.json.expectedAvailability.withinTenMinutesCount, 1);
  assert.equal(smartBIncoming.json.expectedAvailability.isConfirmed, false);

  // Complete ride at Station B
  const returnRes = await apiReq(`/bookings/${book2.json.booking.id}/return`, {
    method: 'POST',
    token: tokenA,
    body: { stationId: stationB.id }
  });
  assert.equal(returnRes.status, 200);
  assert.equal(returnRes.json.status, 'completed');
  assert.ok(returnRes.json.distanceKm > 0);
  assert.equal(returnRes.json.fareAmount, Number((returnRes.json.distanceKm * 3 + platformQuote.json.pricing.unlockFee).toFixed(2)));
  assert.ok(returnRes.json.co2SavedKg > 0);

  // Verify Manager Last User Tracking
  const lastUserRes = await apiReq(`/manager/bicycles/${bike1.id}/last-user`, { token: mgrToken });
  assert.equal(lastUserRes.status, 200);
  assert.equal(lastUserRes.json.lastUser.user_id, userAId);

  // 8. Peer-to-Peer Workflow: User B creates personal bike -> lists -> Manager approves -> User A books -> User B accepts -> ride completes -> earnings recorded
  const userBikeRes = await apiReq('/user/bicycles', {
    method: 'POST',
    token: tokenB,
    body: {
      name: `Bob Personal Roadie ${suffix}`,
      brand: 'Trek',
      bicycleType: 'road',
      condition: 'excellent',
      ageYears: 4,
      pickupLocation: '42 Green Lane'
    }
  });
  assert.equal(userBikeRes.status, 201);
  const p2pBike = userBikeRes.json.bicycle;
  assert.equal(p2pBike.age_years, 4);
  assert.equal(p2pBike.hourly_price, null);
  assert.equal(p2pBike.daily_price, null);
  createdBikeIds.push(p2pBike.id);

  // Security: User A cannot edit User B's bicycle
  const hijackBike = await apiReq(`/user/bicycles/${p2pBike.id}`, {
    method: 'PUT',
    token: tokenA,
    body: { name: 'Stolen Name' }
  });
  assert.equal(hijackBike.status, 403);

  const createListingRes = await apiReq('/user/listings', {
    method: 'POST',
    token: tokenB,
    body: { bicycleId: p2pBike.id }
  });
  assert.equal(createListingRes.status, 201);
  assert.equal(createListingRes.json.listing.status, 'pending');

  const approveRes = await apiReq(`/manager/listings/${createListingRes.json.listing.id}/approve`, {
    method: 'POST',
    token: mgrToken,
    body: { reject: false }
  });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.json.listing.status, 'approved');
  assert.equal(approveRes.json.listing.currency, 'INR');

  // Discovery sees both platform and P2P bikes
  const discoverRes = await apiReq('/bicycles');
  assert.equal(discoverRes.status, 200);
  assert.ok(discoverRes.json.bicycles.some((b) => b.id === p2pBike.id));

  // User A books P2P bike -> pending_approval -> User B accepts -> QR -> start -> return
  const p2pQuote = await apiReq('/bookings/quote', {
    method: 'POST',
    token: tokenA,
    body: { bicycleId: p2pBike.id, estimatedDurationMinutes: 60 }
  });
  assert.equal(p2pQuote.status, 200);
  const p2pBook = await apiReq('/bookings', {
    method: 'POST',
    token: tokenA,
    body: { bicycleId: p2pBike.id, estimatedDurationMinutes: 60 }
  });
  assert.equal(p2pBook.status, 201);
  assert.equal(p2pBook.json.booking.status, 'pending_approval');
  assert.equal(Number(p2pBook.json.booking.estimated_fare), p2pQuote.json.estimatedFare);
  assert.equal(p2pBook.json.booking.fare_currency, p2pQuote.json.currency);

  const acceptP2P = await apiReq(`/bookings/${p2pBook.json.booking.id}/respond`, {
    method: 'POST',
    token: tokenB,
    body: { accept: true }
  });
  assert.equal(acceptP2P.status, 200);
  assert.equal(acceptP2P.json.status, 'reserved');

  const startP2P = await apiReq(`/bookings/${p2pBook.json.booking.id}/start`, {
    method: 'POST',
    token: tokenA,
    body: { qrToken: acceptP2P.json.qrToken }
  });
  assert.equal(startP2P.status, 200);

  const returnP2P = await apiReq(`/bookings/${p2pBook.json.booking.id}/return`, {
    method: 'POST',
    token: tokenA,
    body: { distanceKm: 5.5 }
  });
  assert.equal(returnP2P.status, 200);

  const earningsRes = await apiReq('/user/listings/earnings', { token: tokenB });
  assert.equal(earningsRes.status, 200);
  assert.ok(Number(earningsRes.json.earnings.total_earnings) > 0);

  // 9. Reporting & Maintenance Workflow
  const reportRes = await apiReq('/reports', {
    method: 'POST',
    token: tokenA,
    body: { bicycleId: platformBikes[1].id, stationId: stationA.id, category: 'damage', description: 'Front tire is flat' }
  });
  assert.equal(reportRes.status, 201);

  const updateReport = await apiReq(`/manager/reports/${reportRes.json.report.id}`, {
    method: 'PATCH',
    token: mgrToken,
    body: { status: 'in_progress', priority: 'high', assignedToName: 'Tech Sam', createMaintenance: true }
  });
  assert.equal(updateReport.status, 200);

  const maintList = await apiReq(`/maintenance?bicycleId=${platformBikes[1].id}`, { token: mgrToken });
  assert.equal(maintList.status, 200);
  assert.ok(maintList.json.records.length >= 1);

  const completeMaint = await apiReq(`/maintenance/${maintList.json.records[0].id}`, {
    method: 'PATCH',
    token: mgrToken,
    body: { status: 'completed', workNotes: 'Tube replaced', restoreBicycleAvailable: true }
  });
  assert.equal(completeMaint.status, 200);

  // 10. Redistribution Workflow (move 1 surplus bike from Station A to shortage Station B)
  // First make Station B targetInventory=3 while it has 1 bike, Station A targetInventory=1 while it has 2 bikes
  const genRedist = await apiReq('/redistribution/generate', { method: 'POST', token: mgrToken });
  assert.equal(genRedist.status, 201);
  const redistData = await apiReq('/redistribution', { token: mgrToken });
  const rec = redistData.json.persistedRecommendations.find(
    (r) => r.from_station_id === stationA.id && r.to_station_id === stationB.id && r.status === 'pending'
  );
  assert.ok(rec, 'Expected redistribution recommendation from Station A to Station B');

  const approveRec = await apiReq(`/redistribution/${rec.id}/approve`, { method: 'POST', token: mgrToken, body: {} });
  assert.equal(approveRec.status, 201);
  const transferId = approveRec.json.transfer.id;

  const startTr = await apiReq(`/redistribution/transfers/${transferId}/start`, { method: 'POST', token: mgrToken });
  assert.equal(startTr.status, 200);
  assert.equal(startTr.json.transfer.status, 'in_transit');

  const compTr = await apiReq(`/redistribution/transfers/${transferId}/complete`, { method: 'POST', token: mgrToken });
  assert.equal(compTr.status, 200);
  assert.equal(compTr.json.transfer.status, 'completed');

  // 11. Sustainability & Dashboard Check
  const sustA = await apiReq('/user/sustainability', { token: tokenA });
  assert.equal(sustA.status, 200);
  assert.ok(Number(sustA.json.stats.total_rides) >= 2);
  assert.ok(Number(sustA.json.stats.green_mobility_score) > 0);

  const dashA = await apiReq('/users/dashboard', { token: tokenA });
  assert.equal(dashA.status, 200);
  assert.ok(dashA.json.summary.completed_rides >= 2);

  // 12. Payment Verification rejects unconfigured or invalid signature cleanly
  const payVerifyInvalid = await apiReq('/payments/verify', {
    method: 'POST',
    token: tokenA,
    body: { razorpayOrderId: 'order_123', razorpayPaymentId: 'pay_123', razorpaySignature: 'bad_sig' }
  });
  assert.ok([400, 503].includes(payVerifyInvalid.status));

  // 13. Logout revokes refresh session
  const logoutRes = await apiReq('/auth/logout', { method: 'POST', cookie: verifyA.setCookie });
  assert.equal(logoutRes.status, 204);
});
