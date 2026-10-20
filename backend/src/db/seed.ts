import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { Pool } from 'pg';
import { engine } from '../engine.js';
import { repositoryRoot } from '../config.js';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before seeding.');
const require = createRequire(import.meta.url), geometry = require('../../../frontend/public/map-geometry.js');
const bytes = await readFile(join(repositoryRoot, 'datasets/elmina-osm.json')), hash = createHash('sha256').update(bytes).digest('hex'), datasetId = 'elmina-osm-' + hash.slice(0, 16);
const input = engine.studyInput(), scene = geometry.scene({ draft: input, receiver: { type: 'grid', grid: 'g0' } });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
let client;
try {
  client = await pool.connect();
  await client.query('BEGIN');
  await client.query('INSERT INTO dataset_versions(id,checksum,metadata) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [datasetId, hash, input.town.study]);
  for (const [kind, features] of [['road', scene.roads.features], ['building', scene.buildings.features], ['area', scene.areas.features]] as const) {
    for (const feature of features) {
      const featureKind = kind === 'area' ? feature.properties.kind : kind;
      await client.query(`INSERT INTO spatial_features(dataset_id,source_id,kind,geometry,metadata)
        VALUES($1,$2,$3,ST_SetSRID(ST_GeomFromGeoJSON($4),4326),$5) ON CONFLICT DO NOTHING`,
      [datasetId, kind + ':' + feature.id, featureKind, JSON.stringify(feature.geometry), feature.properties]);
    }
  }
  const count = await client.query('SELECT kind,count(*)::integer AS count FROM spatial_features WHERE dataset_id=$1 GROUP BY kind', [datasetId]);
  await client.query('COMMIT'); console.log(JSON.stringify({ datasetId, checksum: hash, features: count.rows }, null, 2));
} catch (error) { if (client) await client.query('ROLLBACK'); throw error; }
finally { client?.release(); await pool.end(); }
