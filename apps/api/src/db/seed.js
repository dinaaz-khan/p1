import '../config/env.js';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

const includeDemo = process.argv.includes('--demo');

const phone = process.env.MANAGER_BOOTSTRAP_PHONE;
const email = process.env.MANAGER_BOOTSTRAP_EMAIL?.trim().toLowerCase();
const password = process.env.MANAGER_BOOTSTRAP_PASSWORD;

if (!phone || !email || !password || password === 'change-this-before-use') {
  console.error('Set MANAGER_BOOTSTRAP_PHONE, MANAGER_BOOTSTRAP_EMAIL, and a unique MANAGER_BOOTSTRAP_PASSWORD before seeding.');
  process.exitCode = 1;
} else {
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const managerRes = await pool.query(
      `INSERT INTO users (phone_e164, email, display_name, role, password_hash)
       VALUES ($1, $2, 'VeloCity Manager', 'manager', $3)
       ON CONFLICT (phone_e164) DO UPDATE SET email=EXCLUDED.email, role='manager', password_hash=EXCLUDED.password_hash
       RETURNING id`,
      [phone, email, passwordHash]
    );
    const managerId = managerRes.rows[0].id;
    console.log(`Manager provisioned for ${email}.`);

    if (includeDemo) {
      const demoStations = [
        { name: 'Indiranagar Metro Hub (Sample)', address: '100 Feet Rd, Indiranagar', type: 'railway_station', lat: 12.9784, lng: 77.6408, cap: 20, target: 6 },
        { name: 'Cubbon Park Gate (Sample)', address: 'Kasturba Rd, Bengaluru', type: 'community', lat: 12.9763, lng: 77.5929, cap: 16, target: 6 },
        { name: 'Tech Campus North (Sample)', address: 'MG Road Junction', type: 'college', lat: 12.9756, lng: 77.6066, cap: 14, target: 5 }
      ];

      for (const st of demoStations) {
        const existing = await pool.query('SELECT id FROM stations WHERE name = $1', [st.name]);
        let stationId = existing.rows[0]?.id;
        if (!stationId) {
          const inserted = await pool.query(
            `INSERT INTO stations (name, address, station_type, location, capacity, target_inventory, is_sample, sample_label, created_by)
             VALUES ($1,$2,$3,ST_SetSRID(ST_MakePoint($5,$4),4326)::geography,$6,$7,true,'Demo Neighbourhood',$8)
             RETURNING id`,
            [st.name, st.address, st.type, st.lat, st.lng, st.cap, st.target, managerId]
          );
          stationId = inserted.rows[0].id;
        }
        const bikeCount = await pool.query('SELECT count(*)::int AS c FROM bicycles WHERE station_id = $1', [stationId]);
        if (bikeCount.rows[0].c === 0) {
          const toInsert = st.name.includes('Indiranagar') ? 8 : st.name.includes('Cubbon') ? 3 : 0;
          for (let i = 1; i <= toInsert; i++) {
            await pool.query(
              `INSERT INTO bicycles (name, serial_number, brand, model, bicycle_type, condition, hourly_price, daily_price, ownership_type, station_id, status)
               VALUES ($1,$2,'VeloCity','Urban Glide','city','good',2.50,18.00,'platform',$3,'available')`,
              [`${st.name.split(' ')[0]} Bike #${i}`, `DEMO-${stationId.slice(0, 6)}-${i}`, stationId]
            );
          }
        }
      }
      console.log('Sample demonstration stations and platform bicycles seeded (marked is_sample=true).');
    }
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
