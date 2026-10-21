import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export async function migrate(connectionString: string) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('quietsense-migrations'))");
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
    for (const name of ['001_foundation.sql', '002_simulation_jobs.sql', '003_reviewed_imports.sql']) {
    const sql = await readFile(new URL(name, import.meta.url), 'utf8'), hash = createHash('sha256').update(sql).digest('hex');
    const previous = await client.query('SELECT checksum FROM schema_migrations WHERE name=$1', [name]);
    if (previous.rows.length && previous.rows[0].checksum !== hash) throw new Error('Applied migration checksum changed. Add a new migration.');
    if (!previous.rows.length) { await client.query(sql); await client.query('INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)', [name, hash]); }
    }
    await client.query('COMMIT');
  } catch (error) { if (client) await client.query('ROLLBACK'); throw error; }
  finally { client?.release(); await pool.end(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before running migrations.');
  await migrate(process.env.DATABASE_URL); console.log('Database migrations applied.');
}
