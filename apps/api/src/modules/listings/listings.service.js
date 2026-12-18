import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';
import { createNotification, notifyManagers } from '../notifications/notifications.service.js';
import { getPricingDefaults } from '../pricing/pricing.service.js';

const listingSelect = `
  SELECT l.id, l.status, l.hourly_price, l.daily_price, l.pickup_location,
    l.latitude, l.longitude, l.availability_schedule, l.rental_conditions,
    l.total_earnings, l.total_rentals, l.reviewed_at, l.rejection_reason,
    l.created_at, l.updated_at,
    b.id AS bicycle_id, b.name AS bicycle_name, b.brand, b.model, b.bicycle_type,
    b.description, b.condition, b.images, b.age_years, b.serial_number, b.status AS bicycle_status,
    l.owner_user_id, u.display_name AS owner_name, u.phone_e164 AS owner_phone
  FROM bicycle_listings l
  JOIN bicycles b ON b.id = l.bicycle_id
  JOIN users u ON u.id = l.owner_user_id
`;

export async function listListings({ filters = {}, manager = false } = {}) {
  const { status, ownerId } = filters;
  const conditions = [];
  const params = [];

  if (status) {
    params.push(status);
    conditions.push(`l.status = $${params.length}`);
  }
  if (ownerId) {
    params.push(ownerId);
    conditions.push(`l.owner_user_id = $${params.length}`);
  }

  // Public discovery only sees approved/active listings unless manager or owner viewing their own
  if (!manager && !ownerId) {
    conditions.push(`l.status IN ('approved', 'active')`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await pool.query(`${listingSelect} ${whereClause} ORDER BY l.created_at DESC`, params);
  const pricingDefaults = await getPricingDefaults();
  return result.rows.map((listing) => ({
    ...listing,
    hourly_price: listing.hourly_price ?? pricingDefaults.platformHourlyRate,
    daily_price: listing.daily_price ?? pricingDefaults.platformDailyRate,
    currency: pricingDefaults.currency
  }));
}

export async function getListing(id) {
  const result = await pool.query(`${listingSelect} WHERE l.id = $1`, [id]);
  if (!result.rows[0]) return null;
  const pricingDefaults = await getPricingDefaults();
  return {
    ...result.rows[0],
    hourly_price: result.rows[0].hourly_price ?? pricingDefaults.platformHourlyRate,
    daily_price: result.rows[0].daily_price ?? pricingDefaults.platformDailyRate,
    currency: pricingDefaults.currency
  };
}

export async function createListing(bicycleId, userId, overrides = {}, io = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const bikeResult = await client.query(
      `SELECT id, name, ownership_type, owner_user_id, hourly_price, daily_price, pickup_location, availability_schedule, rental_conditions
       FROM bicycles WHERE id = $1 FOR UPDATE`,
      [bicycleId]
    );
    if (!bikeResult.rowCount) throw Object.assign(new Error('Bicycle not found'), { status: 404 });
    const bike = bikeResult.rows[0];
    if (bike.ownership_type !== 'user' || bike.owner_user_id !== userId) {
      throw Object.assign(new Error('You can only list your own bicycles'), { status: 403 });
    }

    const existing = await client.query('SELECT id FROM bicycle_listings WHERE bicycle_id = $1', [bicycleId]);
    if (existing.rowCount) throw Object.assign(new Error('This bicycle already has a listing'), { status: 409 });

    const pickupLocation = overrides.pickupLocation || bike.pickup_location;
    if (!pickupLocation || pickupLocation.trim().length < 3) {
      throw Object.assign(new Error('A valid pickup location is required to list this bicycle'), { status: 400 });
    }

    const hourlyPrice = null;
    const dailyPrice = null;
    const hasCoords = overrides.latitude != null && overrides.longitude != null;

    const result = await client.query(
      `INSERT INTO bicycle_listings (
        bicycle_id, owner_user_id, hourly_price, daily_price, pickup_location,
        availability_schedule, rental_conditions, latitude, longitude, location, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,${hasCoords ? 'ST_SetSRID(ST_MakePoint($9,$8),4326)::geography' : 'NULL'},'pending')
       RETURNING id`,
      [
        bicycleId,
        userId,
        hourlyPrice,
        dailyPrice,
        pickupLocation.trim(),
        JSON.stringify(overrides.availabilitySchedule ?? bike.availability_schedule ?? {}),
        bike.rental_conditions ?? null,
        overrides.latitude ?? null,
        overrides.longitude ?? null
      ]
    );

    await notifyManagers({
      type: 'new_listing',
      title: 'New peer-to-peer listing pending review',
      message: `Bicycle "${bike.name}" was submitted for listing approval.`,
      metadata: { listingId: result.rows[0].id, bicycleId },
      io
    }, client);

    await logAudit({
      actorUserId: userId,
      action: 'listing.created',
      entityType: 'bicycle_listing',
      entityId: result.rows[0].id,
      metadata: { bicycleId }
    }, client);

    await client.query('COMMIT');
    return getListing(result.rows[0].id);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function updateListing(id, input, userId, role) {
  const isManager = role === 'manager';
  const existingRes = await pool.query('SELECT id, owner_user_id, status FROM bicycle_listings WHERE id = $1', [id]);
  if (!existingRes.rowCount) throw Object.assign(new Error('Listing not found'), { status: 404 });
  const existing = existingRes.rows[0];

  if (!isManager && existing.owner_user_id !== userId) {
    throw Object.assign(new Error('You can only edit your own listings'), { status: 403 });
  }

  const updates = [];
  const params = [];
  const addField = (col, val) => {
    params.push(val);
    updates.push(`${col} = $${params.length}`);
  };

  if (input.hourlyPrice !== undefined) addField('hourly_price', input.hourlyPrice);
  if (input.dailyPrice !== undefined) addField('daily_price', input.dailyPrice);
  if (input.pickupLocation !== undefined) addField('pickup_location', input.pickupLocation);
  if (input.availabilitySchedule !== undefined) addField('availability_schedule', JSON.stringify(input.availabilitySchedule));
  if (input.rentalConditions !== undefined) addField('rental_conditions', input.rentalConditions);

  if (input.latitude !== undefined && input.longitude !== undefined) {
    addField('latitude', input.latitude);
    addField('longitude', input.longitude);
    if (input.latitude != null && input.longitude != null) {
      updates.push(`location = ST_SetSRID(ST_MakePoint($${params.length}, $${params.length - 1}), 4326)::geography`);
    } else {
      updates.push('location = NULL');
    }
  }

  if (input.status !== undefined) {
    if (isManager) {
      addField('status', input.status);
    } else {
      // Owners may only pause an approved/active listing or resume a paused listing
      const canPause = ['approved', 'active'].includes(existing.status) && input.status === 'paused';
      const canResume = existing.status === 'paused' && input.status === 'active';
      if (!canPause && !canResume) {
        throw Object.assign(new Error('Owners can only pause an active listing or resume a paused listing'), { status: 400 });
      }
      addField('status', input.status);
    }
  }

  if (updates.length === 0) return getListing(id);

  updates.push('updated_at = now()');
  params.push(id);
  await pool.query(`UPDATE bicycle_listings SET ${updates.join(', ')} WHERE id = $${params.length}`, params);

  await logAudit({
    actorUserId: userId,
    action: 'listing.updated',
    entityType: 'bicycle_listing',
    entityId: id,
    metadata: { fields: Object.keys(input) }
  });
  return getListing(id);
}

export async function approveListing(id, managerId, rejectionReason = null, io = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const nextStatus = rejectionReason ? 'rejected' : 'approved';
    const result = await client.query(
      `UPDATE bicycle_listings
       SET status = $2, reviewed_by = $3, reviewed_at = now(), rejection_reason = $4, updated_at = now()
       WHERE id = $1 AND status = 'pending'
       RETURNING id, owner_user_id, bicycle_id`,
      [id, nextStatus, managerId, rejectionReason || null]
    );

    if (!result.rowCount) {
      throw Object.assign(new Error('Listing not found or not in pending status'), { status: 404 });
    }

    const row = result.rows[0];
    if (!rejectionReason) {
      await client.query(`UPDATE bicycles SET status = 'available', updated_at = now() WHERE id = $1`, [row.bicycle_id]);
    }

    await createNotification({
      userId: row.owner_user_id,
      type: rejectionReason ? 'listing_rejected' : 'listing_approved',
      title: rejectionReason ? 'Your bicycle listing was rejected' : 'Your bicycle listing is approved!',
      message: rejectionReason
        ? `Reason: ${rejectionReason}`
        : 'Your personal bicycle is now publicly discoverable for peer-to-peer rentals.',
      metadata: { listingId: row.id, bicycleId: row.bicycle_id },
      io
    }, client);

    await logAudit({
      actorUserId: managerId,
      action: rejectionReason ? 'listing.rejected' : 'listing.approved',
      entityType: 'bicycle_listing',
      entityId: id,
      metadata: { rejectionReason }
    }, client);

    await client.query('COMMIT');
    return getListing(id);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function deleteListing(id, userId, role) {
  const isManager = role === 'manager';
  const existing = await pool.query('SELECT id, owner_user_id, bicycle_id FROM bicycle_listings WHERE id = $1', [id]);
  if (!existing.rowCount) throw Object.assign(new Error('Listing not found'), { status: 404 });
  if (!isManager && existing.rows[0].owner_user_id !== userId) {
    throw Object.assign(new Error('You can only delete your own listings'), { status: 403 });
  }

  const activeBookings = await pool.query(
    `SELECT 1 FROM bookings WHERE bicycle_id = $1 AND status IN ('pending_approval','reserved','in_ride') LIMIT 1`,
    [existing.rows[0].bicycle_id]
  );
  if (activeBookings.rowCount) {
    throw Object.assign(new Error('Cannot delete a listing with an active reservation or ride'), { status: 409 });
  }

  await pool.query('DELETE FROM bicycle_listings WHERE id = $1', [id]);
  await logAudit({ actorUserId: userId, action: 'listing.deleted', entityType: 'bicycle_listing', entityId: id });
  return { id };
}

export async function getOwnerEarnings(userId) {
  const summaryRes = await pool.query(
    `SELECT COALESCE(SUM(total_earnings), 0)::numeric(10,2) AS total_earnings,
      COALESCE(SUM(total_rentals), 0)::int AS total_rentals,
      COUNT(*)::int AS total_listings,
      COUNT(*) FILTER (WHERE status IN ('approved','active'))::int AS active_listings,
      COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_listings
     FROM bicycle_listings
     WHERE owner_user_id = $1`,
    [userId]
  );
  const ledgerRes = await pool.query(
    `SELECT e.id, e.booking_id, e.gross_amount, e.commission_amount, e.net_amount,
      e.commission_percent, e.currency, e.status, e.created_at,
      b.name AS bicycle_name
     FROM owner_earnings e
     LEFT JOIN bicycle_listings l ON l.id = e.listing_id
     LEFT JOIN bicycles b ON b.id = l.bicycle_id
     WHERE e.owner_user_id = $1
     ORDER BY e.created_at DESC
     LIMIT 50`,
    [userId]
  );
  return {
    ...summaryRes.rows[0],
    ledger: ledgerRes.rows
  };
}

export async function listOwnerRentalRequests(ownerUserId) {
  const result = await pool.query(
    `SELECT b.id AS booking_id, b.status, b.owner_approval_status, b.reserved_at,
       b.started_at, b.completed_at, b.estimated_duration_minutes, b.estimated_fare, b.fare_currency,
       b.pickup_notes, b.qr_token,
       bike.id AS bicycle_id, bike.name AS bicycle_name,
       l.id AS listing_id, l.pickup_location,
       u.id AS renter_id, u.display_name AS renter_name, u.phone_e164 AS renter_phone
     FROM bookings b
     JOIN bicycles bike ON bike.id = b.bicycle_id
     JOIN bicycle_listings l ON l.id = b.listing_id
     JOIN users u ON u.id = b.user_id
     WHERE l.owner_user_id = $1 AND b.booking_type = 'p2p'
     ORDER BY b.reserved_at DESC
     LIMIT 100`,
    [ownerUserId]
  );
  return result.rows;
}
