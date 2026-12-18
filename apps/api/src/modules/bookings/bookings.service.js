import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';
import { createNotification, notifyManagers } from '../notifications/notifications.service.js';
import { calculateFare, estimateRideDistanceKm, getPricingDefaults, resolveBicyclePricing } from '../pricing/pricing.service.js';

const CO2_KG_PER_KM = 0.12;

function generateQrToken() {
  return `VC-${randomBytes(5).toString('hex').toUpperCase()}`;
}

export async function listUserBookings(userId) {
  const result = await pool.query(
    `SELECT b.id, b.booking_type, b.status, b.owner_approval_status, b.reserved_at,
      b.started_at, b.completed_at, b.cancelled_at, b.expected_return_at,
      b.estimated_duration_minutes, b.estimated_distance_km, b.rate_per_km,
      b.estimated_fare, b.fare_amount, b.fare_currency, b.distance_km,
      b.payment_status, b.qr_token, b.qr_verified_at, b.is_overdue,
      b.pickup_notes, b.return_notes, b.bicycle_id, b.listing_id,
      bike.name AS bicycle_name, bike.brand, bike.model, bike.bicycle_type,
      COALESCE(p.name, l.pickup_location, bike.pickup_location) AS pickup_station,
      COALESCE(r.name, l.pickup_location, bike.pickup_location) AS return_station,
      b.pickup_station_id, b.return_station_id,
      u_owner.display_name AS owner_name,
      rp.id AS payment_id, rp.payment_status AS latest_payment_status
     FROM bookings b
     JOIN bicycles bike ON bike.id = b.bicycle_id
     LEFT JOIN stations p ON p.id = b.pickup_station_id
     LEFT JOIN stations r ON r.id = b.return_station_id
     LEFT JOIN bicycle_listings l ON l.id = b.listing_id
     LEFT JOIN users u_owner ON u_owner.id = bike.owner_user_id
     LEFT JOIN LATERAL (
       SELECT id, payment_status FROM rental_payments WHERE booking_id = b.id ORDER BY created_at DESC LIMIT 1
     ) rp ON true
     WHERE b.user_id = $1
     ORDER BY b.reserved_at DESC
     LIMIT 100`,
    [userId]
  );
  return result.rows;
}

export async function getBookingQuote({ userId, bicycleId, durationMinutes }) {
  const bicycleRes = await pool.query(
    `SELECT bike.id, bike.name, bike.ownership_type, bike.owner_user_id, bike.status,
       bike.hourly_price, bike.daily_price, listing.id AS listing_id, listing.status AS listing_status,
       listing.hourly_price AS listing_hourly_price, listing.daily_price AS listing_daily_price
     FROM bicycles bike
     LEFT JOIN bicycle_listings listing ON listing.bicycle_id = bike.id
     WHERE bike.id = $1`,
    [bicycleId]
  );
  if (!bicycleRes.rowCount) throw Object.assign(new Error('Bicycle not found'), { status: 404 });

  const bicycle = bicycleRes.rows[0];
  if (bicycle.status !== 'available') {
    throw Object.assign(new Error('This bicycle is currently not available for booking'), { status: 409 });
  }
  if (bicycle.ownership_type === 'user') {
    if (bicycle.owner_user_id === userId) throw Object.assign(new Error('You cannot book your own bicycle'), { status: 400 });
    if (!bicycle.listing_id || !['approved', 'active'].includes(bicycle.listing_status)) {
      throw Object.assign(new Error('This peer-to-peer bicycle listing is not currently active'), { status: 409 });
    }
  }

  const pricingDefaults = await getPricingDefaults();
  const pricing = resolveBicyclePricing(bicycle, pricingDefaults);
  const estimatedDistanceKm = pricing.ratePerKm != null ? estimateRideDistanceKm(durationMinutes) : null;
  return {
    estimatedFare: calculateFare({ ...pricing, durationMinutes, distanceKm: estimatedDistanceKm }),
    estimatedDistanceKm,
    currency: pricing.currency,
    pricing: {
      ratePerKm: pricing.ratePerKm,
      hourlyRate: pricing.hourlyRate,
      dailyRate: pricing.dailyRate,
      unlockFee: pricing.unlockFee,
      currency: pricing.currency
    }
  };
}

export async function createBooking(
  { userId, bicycleId, pickupStationId = null, returnStationId = null, estimatedDurationMinutes = 60, pickupNotes = null },
  io = null
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const bikeRes = await client.query(
      `SELECT id, name, ownership_type, owner_user_id, station_id, status, hourly_price, daily_price, pickup_location
       FROM bicycles WHERE id = $1 FOR UPDATE`,
      [bicycleId]
    );
    if (!bikeRes.rowCount) {
      throw Object.assign(new Error('Bicycle not found'), { status: 404 });
    }
    const bike = bikeRes.rows[0];

    if (bike.status !== 'available') {
      throw Object.assign(new Error('This bicycle is currently not available for booking'), { status: 409 });
    }

    if (bike.ownership_type === 'platform') {
      const effectivePickup = pickupStationId || bike.station_id;
      const effectiveReturn = returnStationId || effectivePickup;
      if (!effectivePickup || !effectiveReturn) {
        throw Object.assign(new Error('Pickup and return stations are required for platform bicycles'), { status: 400 });
      }
      const stationIds = [...new Set([effectivePickup, effectiveReturn])].sort();
      const stationsRes = await client.query(
        'SELECT id, name, is_active, capacity FROM stations WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
        [stationIds]
      );
      if (stationsRes.rowCount !== stationIds.length || stationsRes.rows.some((s) => !s.is_active)) {
        throw Object.assign(new Error('Pickup and return stations must both be active'), { status: 409 });
      }
      if (bike.station_id !== effectivePickup) {
        throw Object.assign(new Error('That bicycle is no longer at the selected pickup station'), { status: 409 });
      }
      if (effectiveReturn !== effectivePickup) {
        const destination = stationsRes.rows.find((s) => s.id === effectiveReturn);
        const occupied = await client.query(
          "SELECT count(*)::int AS count FROM bicycles WHERE station_id=$1 AND ownership_type='platform'",
          [effectiveReturn]
        );
        if (occupied.rows[0].count >= destination.capacity) {
          throw Object.assign(new Error('The selected return station is currently at capacity'), { status: 409 });
        }
      }

      const pricingDefaults = await getPricingDefaults(client);
      const pricing = resolveBicyclePricing(bike, pricingDefaults);
      const estimatedDistanceKm = pricing.ratePerKm != null ? estimateRideDistanceKm(estimatedDurationMinutes) : null;
      const estimatedFare = calculateFare({
        ...pricing,
        durationMinutes: estimatedDurationMinutes,
        distanceKm: estimatedDistanceKm
      });
      const qrToken = generateQrToken();

      const bookingRes = await client.query(
        `INSERT INTO bookings (
          user_id, bicycle_id, pickup_station_id, return_station_id,
          booking_type, owner_approval_status, status, estimated_duration_minutes,
          estimated_distance_km, estimated_fare, fare_currency, hourly_rate, daily_rate, rate_per_km, unlock_fee,
          qr_token, pickup_notes, payment_status
        ) VALUES ($1,$2,$3,$4,'platform','not_required','reserved',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'pending')
        RETURNING *`,
        [
          userId, bicycleId, effectivePickup, effectiveReturn, estimatedDurationMinutes, estimatedDistanceKm, estimatedFare,
          pricing.currency, pricing.hourlyRate, pricing.dailyRate, pricing.ratePerKm, pricing.unlockFee, qrToken, pickupNotes
        ]
      );
      await client.query(`UPDATE bicycles SET status='reserved', updated_at=now() WHERE id=$1`, [bicycleId]);

      await createNotification({
        userId,
        type: 'booking_confirmed',
        title: 'Bicycle reserved',
        message: `Your reservation for ${bike.name} is confirmed. Use QR code ${qrToken} to unlock and start your ride.`,
        metadata: { bookingId: bookingRes.rows[0].id, bicycleId },
        io
      }, client);

      await logAudit({
        actorUserId: userId,
        action: 'booking.created_platform',
        entityType: 'booking',
        entityId: bookingRes.rows[0].id,
        metadata: { bicycleId, pickupStationId: effectivePickup, returnStationId: effectiveReturn }
      }, client);

      await client.query('COMMIT');
      return bookingRes.rows[0];
    }

    // Peer-to-peer booking flow
    if (bike.owner_user_id === userId) {
      throw Object.assign(new Error('You cannot book your own bicycle'), { status: 400 });
    }
    const listingRes = await client.query(
      `SELECT id, status, hourly_price, daily_price, pickup_location, owner_user_id
       FROM bicycle_listings WHERE bicycle_id = $1 FOR UPDATE`,
      [bicycleId]
    );
    if (!listingRes.rowCount || !['approved', 'active'].includes(listingRes.rows[0].status)) {
      throw Object.assign(new Error('This peer-to-peer bicycle listing is not currently active'), { status: 409 });
    }
    const listing = listingRes.rows[0];
    const pricingDefaults = await getPricingDefaults(client);
    const pricing = resolveBicyclePricing({
      ...bike,
      listing_hourly_price: listing.hourly_price,
      listing_daily_price: listing.daily_price
    }, pricingDefaults);
    const estimatedFare = calculateFare({ ...pricing, durationMinutes: estimatedDurationMinutes });

    const bookingRes = await client.query(
      `INSERT INTO bookings (
        user_id, bicycle_id, listing_id, booking_type, owner_approval_status,
        status, estimated_duration_minutes, estimated_fare, fare_currency,
        hourly_rate, daily_rate, unlock_fee, pickup_notes, payment_status
      ) VALUES ($1,$2,$3,'p2p','pending','pending_approval',$4,$5,$6,$7,$8,$9,$10,'pending')
      RETURNING *`,
      [
        userId, bicycleId, listing.id, estimatedDurationMinutes, estimatedFare,
        pricing.currency, pricing.hourlyRate, pricing.dailyRate, pricing.unlockFee, pickupNotes
      ]
    );
    await client.query(`UPDATE bicycles SET status='reserved', updated_at=now() WHERE id=$1`, [bicycleId]);

    await createNotification({
      userId: listing.owner_user_id,
      type: 'rental_request',
      title: 'New peer-to-peer rental request',
      message: `Someone requested to rent "${bike.name}" for ${estimatedDurationMinutes} minutes.`,
      metadata: { bookingId: bookingRes.rows[0].id, listingId: listing.id },
      io
    }, client);

    await logAudit({
      actorUserId: userId,
      action: 'booking.created_p2p',
      entityType: 'booking',
      entityId: bookingRes.rows[0].id,
      metadata: { bicycleId, listingId: listing.id }
    }, client);

    await client.query('COMMIT');
    return bookingRes.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') {
      throw Object.assign(new Error('This bicycle already has an active reservation'), { status: 409 });
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function respondToP2PRequest({ bookingId, ownerUserId, accept, rejectionReason = null }, io = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const bookingRes = await client.query(
      `SELECT b.id, b.user_id, b.bicycle_id, b.status, b.booking_type, bike.name AS bicycle_name, bike.owner_user_id
       FROM bookings b
       JOIN bicycles bike ON bike.id = b.bicycle_id
       WHERE b.id = $1 FOR UPDATE`,
      [bookingId]
    );
    if (!bookingRes.rowCount) throw Object.assign(new Error('Booking not found'), { status: 404 });
    const booking = bookingRes.rows[0];
    if (booking.booking_type !== 'p2p' || booking.owner_user_id !== ownerUserId) {
      throw Object.assign(new Error('You can only respond to requests for your own bicycle'), { status: 403 });
    }
    if (booking.status !== 'pending_approval') {
      throw Object.assign(new Error('This rental request has already been processed'), { status: 409 });
    }

    if (accept) {
      const qrToken = generateQrToken();
      await client.query(
        `UPDATE bookings SET status='reserved', owner_approval_status='accepted', qr_token=$2 WHERE id=$1`,
        [bookingId, qrToken]
      );
      await createNotification({
        userId: booking.user_id,
        type: 'booking_request_accepted',
        title: 'Rental request accepted!',
        message: `Owner accepted your request for ${booking.bicycle_name}. Unlock code: ${qrToken}`,
        metadata: { bookingId },
        io
      }, client);
      await logAudit({ actorUserId: ownerUserId, action: 'booking.p2p_accepted', entityType: 'booking', entityId: bookingId }, client);
      await client.query('COMMIT');
      return { id: bookingId, status: 'reserved', qrToken };
    } else {
      await client.query(
        `UPDATE bookings SET status='rejected', owner_approval_status='rejected', cancelled_at=now(), return_notes=$2 WHERE id=$1`,
        [bookingId, rejectionReason || 'Declined by owner']
      );
      await client.query(`UPDATE bicycles SET status='available', updated_at=now() WHERE id=$1 AND status='reserved'`, [booking.bicycle_id]);
      await createNotification({
        userId: booking.user_id,
        type: 'booking_rejected',
        title: 'Rental request declined',
        message: rejectionReason ? `Owner declined request for ${booking.bicycle_name}: ${rejectionReason}` : `Owner declined request for ${booking.bicycle_name}.`,
        metadata: { bookingId },
        io
      }, client);
      await logAudit({ actorUserId: ownerUserId, action: 'booking.p2p_rejected', entityType: 'booking', entityId: bookingId }, client);
      await client.query('COMMIT');
      return { id: bookingId, status: 'rejected' };
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function getBookingQr({ bookingId, userId, role }) {
  const res = await pool.query(
    `SELECT b.id, b.user_id, b.qr_token, b.status, bike.name AS bicycle_name, bike.owner_user_id
     FROM bookings b JOIN bicycles bike ON bike.id = b.bicycle_id
     WHERE b.id = $1`,
    [bookingId]
  );
  if (!res.rowCount) throw Object.assign(new Error('Booking not found'), { status: 404 });
  const row = res.rows[0];
  if (role !== 'manager' && row.user_id !== userId && row.owner_user_id !== userId) {
    throw Object.assign(new Error('Access denied'), { status: 403 });
  }
  if (!row.qr_token) {
    throw Object.assign(new Error('QR unlock code is not issued yet for this booking'), { status: 409 });
  }
  const payload = JSON.stringify({ bookingId: row.id, token: row.qr_token, bicycle: row.bicycle_name });
  const qrDataUrl = await QRCode.toDataURL(payload, { width: 240, margin: 1 });
  return {
    bookingId: row.id,
    qrToken: row.qr_token,
    qrDataUrl,
    simulated: true,
    note: 'Prototype QR verification: enter or scan this token to unlock and start your ride.'
  };
}

export async function startRide({ bookingId, userId, qrToken = null }, io = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const bookingRes = await client.query(
      `SELECT id, bicycle_id, qr_token, estimated_duration_minutes, status
       FROM bookings WHERE id=$1 AND user_id=$2 AND status='reserved' FOR UPDATE`,
      [bookingId, userId]
    );
    if (!bookingRes.rowCount) {
      throw Object.assign(new Error('Active reservation not found'), { status: 404 });
    }
    const booking = bookingRes.rows[0];
    if (booking.qr_token && qrToken && qrToken.trim().toUpperCase() !== booking.qr_token.toUpperCase()) {
      throw Object.assign(new Error('Invalid QR unlock code. Check your booking QR code and try again.'), { status: 400 });
    }
    if (booking.qr_token && !qrToken) {
      throw Object.assign(new Error('QR code verification is required to unlock the bicycle'), { status: 400 });
    }

    const updated = await client.query(
      `UPDATE bookings
       SET status='in_ride', started_at=now(), qr_verified_at=now(),
         expected_return_at = now() + ($2 || ' minutes')::interval
       WHERE id=$1
       RETURNING id, status, started_at, expected_return_at`,
      [bookingId, booking.estimated_duration_minutes]
    );
    await client.query(`UPDATE bicycles SET status='in_ride', station_id=NULL, updated_at=now() WHERE id=$1`, [booking.bicycle_id]);
    await logAudit({ actorUserId: userId, action: 'ride.started', entityType: 'booking', entityId: bookingId, metadata: { qrVerified: true } }, client);
    await client.query('COMMIT');
    if (io) io.to(`user:${userId}`).emit('booking:updated', { bookingId, status: 'in_ride' });
    return updated.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function completeRide({ bookingId, userId, stationId = null, distanceKm = null, needsMaintenance = false, returnNotes = null }, io = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const bookingRes = await client.query(
      `SELECT b.*, bike.name AS bicycle_name, bike.ownership_type, bike.owner_user_id,
        bike.hourly_price, bike.daily_price, bike.pickup_location AS bike_pickup_location,
        l.hourly_price AS listing_hourly_price, l.daily_price AS listing_daily_price, l.pickup_location AS listing_pickup_location
       FROM bookings b
       JOIN bicycles bike ON bike.id = b.bicycle_id
       LEFT JOIN bicycle_listings l ON l.id = b.listing_id
        WHERE b.id=$1 AND b.user_id=$2 AND b.status='in_ride' FOR UPDATE OF b, bike`,
      [bookingId, userId]
    );
    if (!bookingRes.rowCount) {
      throw Object.assign(new Error('Active ride not found'), { status: 404 });
    }
    const booking = bookingRes.rows[0];

    let dropoffStationId = null;
    let dropoffLabel = booking.listing_pickup_location || booking.bike_pickup_location || 'Owner handover point';
    let stationDistKm = null;

    if (booking.booking_type === 'platform') {
      if (!stationId) {
        throw Object.assign(new Error('Select a valid return station'), { status: 400 });
      }
      const stationRes = await client.query('SELECT id, name, is_active, capacity FROM stations WHERE id=$1 FOR UPDATE', [stationId]);
      if (!stationRes.rowCount || !stationRes.rows[0].is_active) {
        throw Object.assign(new Error('Return station is unavailable'), { status: 409 });
      }
      const countRes = await client.query(
        "SELECT count(*)::int AS n FROM bicycles WHERE station_id=$1 AND ownership_type='platform'",
        [stationId]
      );
      if (countRes.rows[0].n >= stationRes.rows[0].capacity) {
        throw Object.assign(new Error('Return station is at capacity'), { status: 409 });
      }
      dropoffStationId = stationId;
      dropoffLabel = stationRes.rows[0].name;

      if (booking.pickup_station_id && booking.pickup_station_id !== stationId) {
        const distRes = await client.query(
          `SELECT round((ST_Distance(p.location, r.location) / 1000.0 * 1.25)::numeric, 2) AS km
           FROM stations p, stations r WHERE p.id = $1 AND r.id = $2`,
          [booking.pickup_station_id, stationId]
        );
        stationDistKm = Number(distRes.rows[0]?.km || 0);
      }
    }

    const durationRes = await client.query(
      `SELECT GREATEST(1, CEIL(EXTRACT(EPOCH FROM (now() - $1::timestamptz)) / 60))::int AS minutes`,
      [booking.started_at]
    );
    const durationMinutes = durationRes.rows[0].minutes;
    const overdueMinutes = Math.max(0, durationMinutes - (booking.estimated_duration_minutes || 60));
    const computedDistanceKm = distanceKm != null && distanceKm > 0
      ? Number(Number(distanceKm).toFixed(2))
      : stationDistKm && stationDistKm > 0
        ? stationDistKm
        : Number(Math.max(0.8, durationMinutes * 0.22).toFixed(2));

    const pricingDefaults = await getPricingDefaults(client);
    const fallbackPricing = resolveBicyclePricing({
      ownership_type: booking.ownership_type,
      hourly_price: booking.hourly_price,
      daily_price: booking.daily_price,
      listing_hourly_price: booking.listing_hourly_price,
      listing_daily_price: booking.listing_daily_price
    }, pricingDefaults);
    const hourlyRate = Number(booking.hourly_rate ?? fallbackPricing.hourlyRate);
    const dailyRate = Number(booking.daily_rate ?? fallbackPricing.dailyRate);
    const unlockFee = Number(booking.unlock_fee ?? fallbackPricing.unlockFee);
    const fareCurrency = booking.fare_currency || pricingDefaults.currency;
    const ratePerKm = booking.rate_per_km == null ? null : Number(booking.rate_per_km);
    const baseFare = calculateFare({
      ratePerKm,
      distanceKm: ratePerKm == null ? null : computedDistanceKm,
      hourlyRate,
      dailyRate,
      unlockFee,
      durationMinutes
    });
    const overdueFee = ratePerKm == null && overdueMinutes > pricingDefaults.overdueMinutesThreshold
      ? Number(((overdueMinutes / 60) * hourlyRate * 0.5).toFixed(2))
      : 0;
    const fareAmount = Number((baseFare + overdueFee).toFixed(2));

    await client.query(
      `UPDATE bookings
       SET status='completed', completed_at=now(), return_station_id=$2,
         distance_km=$3, fare_amount=$4, is_overdue=$5, return_notes=$6
       WHERE id=$1`,
      [bookingId, dropoffStationId, computedDistanceKm, fareAmount, overdueMinutes > pricingDefaults.overdueMinutesThreshold, returnNotes]
    );

    const nextBikeStatus = needsMaintenance ? 'under_maintenance' : 'available';
    await client.query(
      `UPDATE bicycles
       SET status=$2, station_id=$3, last_confirmed_location=$4, last_confirmed_at=now(), updated_at=now()
       WHERE id=$1`,
      [booking.bicycle_id, nextBikeStatus, dropoffStationId, dropoffLabel]
    );

    const rideRes = await client.query(
      `INSERT INTO rides (
        booking_id, bicycle_id, user_id, pickup_station_id, dropoff_station_id,
        actual_pickup_time, actual_dropoff_time, distance_km, duration_minutes,
        fare_amount, qr_verified, overdue_minutes, notes, status
      ) VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8,$9,$10,$11,$12,'completed')
      RETURNING *`,
      [
        bookingId,
        booking.bicycle_id,
        userId,
        booking.pickup_station_id,
        dropoffStationId,
        booking.started_at,
        computedDistanceKm,
        durationMinutes,
        fareAmount,
        Boolean(booking.qr_verified_at),
        overdueMinutes,
        returnNotes
      ]
    );
    const ride = rideRes.rows[0];

    const co2SavedKg = Number((computedDistanceKm * CO2_KG_PER_KM).toFixed(2));
    await client.query(
      `INSERT INTO green_mobility_records (user_id, bicycle_id, ride_id, distance_km, co2_saved_kg)
       VALUES ($1,$2,$3,$4,$5)`,
      [userId, booking.bicycle_id, ride.id, computedDistanceKm, co2SavedKg]
    );

    if (booking.pickup_station_id) {
      await client.query(
        `INSERT INTO demand_records (station_id, record_date, hour_of_day, bookings_count, completions_count)
         VALUES ($1, CURRENT_DATE, EXTRACT(HOUR FROM now())::int, 0, 1)
         ON CONFLICT (station_id, record_date, hour_of_day, is_sample)
         DO UPDATE SET completions_count = demand_records.completions_count + 1`,
        [booking.pickup_station_id]
      ).catch(() => {});
    }

    if (booking.booking_type === 'p2p' && booking.listing_id) {
      const commRes = await client.query(
        'SELECT commission_percent FROM commission_config WHERE is_active = true ORDER BY effective_from DESC LIMIT 1'
      );
      const commissionPercent = Number(commRes.rows[0]?.commission_percent ?? 15.0);
      const commissionAmount = Number(((fareAmount * commissionPercent) / 100).toFixed(2));
      const netAmount = Number((fareAmount - commissionAmount).toFixed(2));

      await client.query(
        `INSERT INTO owner_earnings (owner_user_id, booking_id, listing_id, gross_amount, commission_amount, net_amount, commission_percent, currency, status, available_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'available',now())`,
        [booking.owner_user_id, bookingId, booking.listing_id, fareAmount, commissionAmount, netAmount, commissionPercent, fareCurrency]
      );
      await client.query(
        `UPDATE bicycle_listings SET total_rentals = total_rentals + 1, total_earnings = total_earnings + $2, updated_at = now() WHERE id = $1`,
        [booking.listing_id, netAmount]
      );
    }

    if (needsMaintenance) {
      await client.query(
        `INSERT INTO maintenance_records (bicycle_id, station_id, reported_by, issue_summary, status)
         VALUES ($1,$2,$3,$4,'scheduled')`,
        [booking.bicycle_id, dropoffStationId, userId, returnNotes || 'Flagged for maintenance upon ride return']
      );
      await notifyManagers({
        type: 'maintenance_alert',
        title: 'Bicycle flagged for maintenance on return',
        message: `${booking.bicycle_name} was marked under maintenance upon return at ${dropoffLabel}.`,
        metadata: { bicycleId: booking.bicycle_id, bookingId },
        io
      }, client);
    }

    await createNotification({
      userId,
      type: 'ride_completed',
      title: 'Ride completed',
      message: `You rode ${computedDistanceKm} km in ${durationMinutes} min and avoided an estimated ${co2SavedKg} kg CO2. Fare: ${fareCurrency} ${fareAmount.toFixed(2)}.`,
      metadata: { bookingId, rideId: ride.id, co2SavedKg, fareAmount },
      io
    }, client);

    await logAudit({
      actorUserId: userId,
      action: 'ride.completed',
      entityType: 'ride',
      entityId: ride.id,
      metadata: { bookingId, distanceKm: computedDistanceKm, durationMinutes, fareAmount }
    }, client);

    await client.query('COMMIT');
    return { status: 'completed', ride, fareAmount, fareCurrency, distanceKm: computedDistanceKm, durationMinutes, co2SavedKg };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function cancelReservation({ userId, bookingId }, io = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id, bicycle_id, status FROM bookings
       WHERE id=$1 AND user_id=$2 AND status IN ('reserved','pending_approval') FOR UPDATE`,
      [bookingId, userId]
    );
    if (!result.rowCount) throw Object.assign(new Error('Active reservation not found'), { status: 404 });

    await client.query(`UPDATE bookings SET status='cancelled', cancelled_at=now() WHERE id=$1`, [bookingId]);
    await client.query(`UPDATE bicycles SET status='available', updated_at=now() WHERE id=$1 AND status='reserved'`, [result.rows[0].bicycle_id]);

    await createNotification({
      userId,
      type: 'booking_cancelled',
      title: 'Booking cancelled',
      message: 'Your reservation has been cancelled and the bicycle is released.',
      metadata: { bookingId },
      io
    }, client);

    await logAudit({ actorUserId: userId, action: 'booking.cancelled', entityType: 'booking', entityId: bookingId }, client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
