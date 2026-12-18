import '../config/env.js';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

const includeDemo = process.argv.includes('--demo');

const phone = process.env.MANAGER_BOOTSTRAP_PHONE;
const email = process.env.MANAGER_BOOTSTRAP_EMAIL?.trim().toLowerCase();
const password = process.env.MANAGER_BOOTSTRAP_PASSWORD;
const isDevelopment = ['development', 'test'].includes(process.env.NODE_ENV);

if (includeDemo && !isDevelopment) {
  console.error('Demo data can only be seeded when NODE_ENV is development or test.');
  process.exitCode = 1;
} else if (!includeDemo && (!phone || !email || !password || password === 'change-this-before-use')) {
  console.error('Set MANAGER_BOOTSTRAP_PHONE, MANAGER_BOOTSTRAP_EMAIL, and a unique MANAGER_BOOTSTRAP_PASSWORD before seeding.');
  process.exitCode = 1;
} else {
  try {
    let managerId = null;
    if (!includeDemo) {
      const passwordHash = await bcrypt.hash(password, 12);
      const managerRes = await pool.query(
        `INSERT INTO users (phone_e164, email, display_name, role, password_hash)
         VALUES ($1, $2, 'VeloCity Manager', 'manager', $3)
         ON CONFLICT (phone_e164) DO UPDATE SET email=EXCLUDED.email, role='manager', password_hash=EXCLUDED.password_hash
         RETURNING id`,
        [phone, email, passwordHash]
      );
      managerId = managerRes.rows[0].id;
      console.log(`Manager provisioned for ${email}.`);
    }

    if (includeDemo) {
      const demoBicycleImages = [
        '/demo-bikes/velocity-demo-bike-share-1.jpg',
        '/demo-bikes/velocity-demo-bike-share-2.jpg',
        '/demo-bikes/velocity-demo-city-bikes.jpg'
      ];
      const demoStations = [
        { name: 'Indiranagar Metro Hub (Sample)', address: '100 Feet Rd, Indiranagar (hypothetical)', type: 'railway_station', lat: 12.9784, lng: 77.6408, cap: 20, target: 6 },
        { name: 'Cubbon Park Gate (Sample)', address: 'Kasturba Rd, Bengaluru (hypothetical)', type: 'community', lat: 12.9763, lng: 77.5929, cap: 16, target: 6 },
        { name: 'Tech Campus North (Sample)', address: 'MG Road Junction (hypothetical)', type: 'college', lat: 12.9756, lng: 77.6066, cap: 14, target: 5 }
      ];

      for (const st of demoStations) {
        const conflictingStation = await pool.query(
          'SELECT id, is_sample FROM stations WHERE name = $1',
          [st.name]
        );
        if (conflictingStation.rows.some((station) => !station.is_sample)) {
          throw new Error(`Refusing to attach demo bicycles to non-sample station "${st.name}".`);
        }
        const existing = await pool.query('SELECT id FROM stations WHERE name = $1 AND is_sample = true', [st.name]);
        let stationId = existing.rows[0]?.id;
        if (!stationId) {
          const inserted = await pool.query(
            `INSERT INTO stations (name, address, station_type, location, capacity, target_inventory, is_sample, sample_label, created_by)
             VALUES ($1,$2,$3,ST_SetSRID(ST_MakePoint($5,$4),4326)::geography,$6,$7,true,'Demonstration location',$8)
             RETURNING id`,
            [st.name, st.address, st.type, st.lat, st.lng, st.cap, st.target, managerId]
          );
          stationId = inserted.rows[0].id;
        }
        const bikeCount = await pool.query(
          'SELECT count(*)::int AS count FROM bicycles WHERE station_id=$1 AND is_sample=true',
          [stationId]
        );
        for (let i = bikeCount.rows[0].count + 1; i <= st.target; i++) {
          await pool.query(
            `INSERT INTO bicycles (name, serial_number, brand, model, bicycle_type, condition, ownership_type, station_id, status, is_sample, sample_label, images)
             VALUES ($1,$2,'VeloCity','Urban Glide','city','good','platform',$3,'available',true,'Demonstration bicycle',$4::jsonb)`,
            [
              `Sample ${st.name.split(' ')[0]} City Bicycle #${i}`,
              `DEMO-${stationId.slice(0, 6)}-${i}`,
              stationId,
              JSON.stringify([demoBicycleImages[(i - 1) % demoBicycleImages.length]])
            ]
          );
        }
        const demoBikes = await pool.query(
          `SELECT id, serial_number FROM bicycles
           WHERE station_id=$1 AND is_sample=true AND serial_number LIKE $2`,
          [stationId, `DEMO-${stationId.slice(0, 6)}-%`]
        );
        for (const bike of demoBikes.rows) {
          const number = Number(bike.serial_number.split('-').pop());
          const image = demoBicycleImages[(number - 1) % demoBicycleImages.length];
          await pool.query(
            `UPDATE bicycles SET images=$2::jsonb
             WHERE id=$1 AND (images IS NULL OR images='[]'::jsonb)`,
            [bike.id, JSON.stringify([image])]
          );
        }
      }
      console.log('Hypothetical sample stations and bicycles seeded. Existing user and production inventory was not modified.');
    }
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
