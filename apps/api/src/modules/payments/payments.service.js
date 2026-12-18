import { createHmac, timingSafeEqual } from 'node:crypto';
import Razorpay from 'razorpay';
import { pool } from '../../db/pool.js';
import { logAudit } from '../audit/audit.service.js';
import { createNotification } from '../notifications/notifications.service.js';

export function getRazorpayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
  return {
    configured: Boolean(keyId && keySecret),
    keyId: keyId || null,
    mode: keyId.startsWith('rzp_live_') ? 'live' : 'test'
  };
}

function getClient() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw Object.assign(
      new Error('Razorpay test credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured in .env.'),
      { status: 503 }
    );
  }
  return { razorpay: new Razorpay({ key_id: keyId, key_secret: keySecret }), keyId, keySecret };
}

export async function createPaymentOrder({ bookingId, userId }) {
  const { razorpay, keyId } = getClient();

  const bookingRes = await pool.query(
    `SELECT b.id, b.user_id, b.fare_amount, b.estimated_fare, b.fare_currency, b.payment_status, bike.name AS bicycle_name
     FROM bookings b JOIN bicycles bike ON bike.id = b.bicycle_id
     WHERE b.id = $1`,
    [bookingId]
  );
  if (!bookingRes.rowCount) throw Object.assign(new Error('Booking not found'), { status: 404 });
  const booking = bookingRes.rows[0];
  if (booking.user_id !== userId) throw Object.assign(new Error('Forbidden'), { status: 403 });
  if (booking.payment_status === 'paid') throw Object.assign(new Error('Booking is already paid'), { status: 409 });

  const amount = Number(booking.fare_amount ?? booking.estimated_fare ?? 2.5);
  const currency = booking.fare_currency || 'INR';
  const amountSubunits = Math.max(100, Math.round(amount * 100));

  const order = await razorpay.orders.create({
    amount: amountSubunits,
    currency,
    receipt: `vc_${bookingId.slice(0, 12)}`,
    notes: { bookingId, userId }
  });

  const paymentRes = await pool.query(
    `INSERT INTO rental_payments (booking_id, user_id, amount, currency, payment_method, payment_provider_id, razorpay_order_id, payment_status)
     VALUES ($1,$2,$3,$4,'razorpay',$5,$5,'pending')
     RETURNING *`,
    [bookingId, userId, amount, currency, order.id]
  );

  await logAudit({ actorUserId: userId, action: 'payment.order_created', entityType: 'rental_payment', entityId: paymentRes.rows[0].id, metadata: { orderId: order.id, amount } });

  return {
    payment: paymentRes.rows[0],
    order: { id: order.id, amount: order.amount, currency: order.currency },
    keyId,
    bicycleName: booking.bicycle_name
  };
}

export async function verifyPaymentSignature({ userId, razorpayOrderId, razorpayPaymentId, razorpaySignature }, io = null) {
  const { keySecret } = getClient();
  const expectedSig = createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(razorpaySignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    await logAudit({ actorUserId: userId, action: 'payment.signature_invalid', entityType: 'rental_payment', metadata: { razorpayOrderId } });
    throw Object.assign(new Error('Invalid Razorpay payment signature'), { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const payRes = await client.query(
      `UPDATE rental_payments
       SET payment_status='paid', razorpay_payment_id=$2, razorpay_signature=$3, payment_date=now(), updated_at=now()
       WHERE razorpay_order_id=$1 AND user_id=$4
       RETURNING *`,
      [razorpayOrderId, razorpayPaymentId, razorpaySignature, userId]
    );
    if (!payRes.rowCount) throw Object.assign(new Error('Payment order not found'), { status: 404 });
    const payment = payRes.rows[0];

    await client.query(
      `UPDATE bookings SET payment_status='paid', payment_id=$2 WHERE id=$1`,
      [payment.booking_id, payment.id]
    );
    await client.query(
      `UPDATE owner_earnings SET payment_id=$2 WHERE booking_id=$1`,
      [payment.booking_id, payment.id]
    );

    await createNotification({
      userId,
      type: 'payment_status',
      title: 'Payment confirmed',
      message: `Payment of ${payment.currency} ${payment.amount} verified successfully.`,
      metadata: { paymentId: payment.id, bookingId: payment.booking_id },
      io
    }, client);

    await logAudit({ actorUserId: userId, action: 'payment.verified', entityType: 'rental_payment', entityId: payment.id }, client);
    await client.query('COMMIT');
    return payment;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function refundPayment({ paymentId, managerId, reason = 'Cancelled / manager refund' }, io = null) {
  const { razorpay } = getClient();
  const payRes = await pool.query('SELECT * FROM rental_payments WHERE id = $1', [paymentId]);
  if (!payRes.rowCount) throw Object.assign(new Error('Payment not found'), { status: 404 });
  const payment = payRes.rows[0];
  if (payment.payment_status !== 'paid' || !payment.razorpay_payment_id) {
    throw Object.assign(new Error('Only completed Razorpay payments can be refunded'), { status: 409 });
  }

  await razorpay.payments.refund(payment.razorpay_payment_id, { notes: { reason } });

  const updated = await pool.query(
    `UPDATE rental_payments
     SET payment_status='refunded', refund_amount=amount, refund_date=now(), refund_reason=$2, updated_at=now()
     WHERE id=$1 RETURNING *`,
    [paymentId, reason]
  );
  await pool.query(`UPDATE bookings SET payment_status='refunded' WHERE id=$1`, [payment.booking_id]);

  await createNotification({
    userId: payment.user_id,
    type: 'payment_status',
    title: 'Refund processed',
    message: `A refund of ${payment.currency} ${payment.amount} has been initiated.`,
    metadata: { paymentId },
    io
  });
  await logAudit({ actorUserId: managerId, action: 'payment.refunded', entityType: 'rental_payment', entityId: paymentId, metadata: { reason } });
  return updated.rows[0];
}

export async function listUserPayments(userId) {
  const res = await pool.query(
    `SELECT p.*, bike.name AS bicycle_name
     FROM rental_payments p
     JOIN bookings b ON b.id = p.booking_id
     JOIN bicycles bike ON bike.id = b.bicycle_id
     WHERE p.user_id = $1
     ORDER BY p.created_at DESC LIMIT 50`,
    [userId]
  );
  return res.rows;
}

export async function listAllPayments() {
  const res = await pool.query(
    `SELECT p.*, u.display_name AS user_name, bike.name AS bicycle_name
     FROM rental_payments p
     JOIN users u ON u.id = p.user_id
     JOIN bookings b ON b.id = p.booking_id
     JOIN bicycles bike ON bike.id = b.bicycle_id
     ORDER BY p.created_at DESC LIMIT 100`
  );
  return res.rows;
}
