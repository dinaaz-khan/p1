import '../config/env.js';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { pool } from './pool.js';

const migrations = [
  '001_phase1.sql',
  '002_manager_email.sql',
  '003_stations_fleet_bookings.sql',
  '004_rides_reports.sql',
  '005_bicycle_enhancements.sql',
  '006_bicycle_listings.sql',
  '007_rides_pricing.sql',
  '008_payments.sql',
  '009_complete_platform.sql',
  '010_pricing_bicycle_age_samples.sql',
  '011_fix_sustainability_score_type.sql',
  '012_sample_station_label.sql',
  '013_platform_per_kilometer_pricing.sql',
  '014_judge_demo_accounts.sql'
];

export async function runMigrations() {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  for (const migration of migrations) {
    const applied = await pool.query('SELECT 1 FROM schema_migrations WHERE name=$1', [migration]);
    if (applied.rowCount) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const sql = await readFile(new URL(`../../../../db/migrations/${migration}`, import.meta.url), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [migration]);
      await client.query('COMMIT');
      console.log(`Database migration ${migration} applied.`);
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    await runMigrations();
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
