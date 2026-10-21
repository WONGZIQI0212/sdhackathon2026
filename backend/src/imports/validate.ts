import { ApiError, type Input } from '../domain.js';
export type ImportKind = 'geojson' | 'traffic' | 'weather' | 'measurements';
export interface Issue { row?: number; feature?: number; message: string }
export interface Review { rows: Record<string, any>[]; errors: Issue[]; warnings: string[] }
export const MAX_BYTES = 1_000_000;
const numeric = (value: string, min: number, max: number, name: string) => {
  if (!value.trim() || !Number.isFinite(Number(value)) || Number(value) < min || Number(value) > max) throw Error(`${name} must be a number between ${min} and ${max}.`);
  return Number(value);
};
export function timestamp(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) throw Error('Timestamps need an explicit timezone, for example 2026-10-21T08:00:00+08:00.');
  const date = value.slice(0, 10); if (new Date(date).toISOString().slice(0, 10) !== date) throw Error('Invalid calendar date.');
  return new Date(value).toISOString();
}
function windowOf(row: Record<string, string>) {
  const start = timestamp(row.interval_start), end = timestamp(row.interval_end);
  if (start >= end) throw Error('interval_end must be later than interval_start.');
  return { start, end };
}

// Bounded RFC 4180-style parser. Physical line numbers survive quoted newlines.
export function parseCsv(raw: string): { line: number; values: Record<string, string> }[] {
  const text = raw.replace(/^\uFEFF/, ''), records: { line: number; fields: string[] }[] = [];
  let fields: string[] = [], field = '', quoted = false, closed = false, line = 1, start = 1;
  const cell = () => { if (field.length > 2000) throw Error('CSV field exceeds 2,000 characters.'); fields.push(field); field = ''; closed = false; if (fields.length > 40) throw Error('CSV has too many columns.'); };
  const record = () => { cell(); if (fields.some(v => v.trim())) records.push({ line: start, fields }); fields = []; if (records.length > 5001) throw Error('CSV is limited to 5,000 data records.'); };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else { quoted = false; closed = true; } } else { field += c; if (c === '\n') line++; } continue; }
    if (c === '"') { if (field || closed) throw Error(`Unexpected quote on line ${line}.`); quoted = true; }
    else if (c === ',') cell();
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; record(); line++; start = line; }
    else { if (closed) throw Error(`Unexpected text after closing quote on line ${line}.`); field += c; }
  }
  if (quoted) throw Error('Unterminated quoted CSV field.');
  if (field || fields.length || closed) record();
  const header = records.shift()?.fields.map(v => v.trim());
  if (!header?.length || new Set(header).size !== header.length || header.some(h => !/^[a-z][a-z0-9_]*$/.test(h))) throw Error('CSV requires unique lowercase column headers.');
  return records.map(r => { if (r.fields.length !== header.length) throw Error(`Column count mismatch on line ${r.line}.`); return { line: r.line, values: Object.fromEntries(header.map((h, i) => [h, r.fields[i].trim()])) }; });
}
export function reviewCsv(kind: Exclude<ImportKind, 'geojson'>, raw: string, input: Input): Review {
  const review: Review = { rows: [], errors: [], warnings: [] };
  let records: ReturnType<typeof parseCsv>;
  try { records = parseCsv(raw); } catch (error) { review.errors.push({ message: (error as Error).message }); return review; }
  const columns = kind === 'traffic' ? ['segment_id', 'volume_vehicles_per_hour', 'speed_kmh', 'heavy_percent', 'interval_start', 'interval_end'] :
    kind === 'weather' ? ['temperature_c', 'relative_humidity_percent', 'wind_from_deg', 'wind_speed_mps', 'interval_start', 'interval_end'] :
      ['receiver_id', 'x_m', 'y_m', 'height_m', 'interval_start', 'interval_end', 'metric', 'value_db', 'device', 'calibration_date'];
  if (!records.length) review.errors.push({ message: 'At least one data row is required.' });
  if (records.length && (columns.some(c => !(c in records[0].values)) || Object.keys(records[0].values).some(c => !columns.includes(c)))) {
    review.errors.push({ row: 1, message: 'Required columns (including units): ' + columns.join(',') }); return review;
  }
  if (kind === 'weather' && records.length !== 1) review.errors.push({ message: 'Supply one interval-level weather record. Time-series aggregation is not automatic.' });
  const segments = new Set(), bounds = { width: input.town.width || 1000, height: input.town.height || 950 };
  for (const { line, values: r } of records) {
    try {
      const window = windowOf(r); let data: Record<string, any> = { row: line, ...window };
      if (kind === 'traffic') {
        if (!input.elements.some((e: any) => e.id === r.segment_id && e.type === 'road')) throw Error('segment_id must match a road ID in this draft.');
        if (segments.has(r.segment_id)) throw Error('Duplicate segment_id; aggregate each segment explicitly before importing.');
        segments.add(r.segment_id);
        data = { ...data, segmentId: r.segment_id, volume: numeric(r.volume_vehicles_per_hour, 0, 5000, 'volume_vehicles_per_hour'), speed: numeric(r.speed_kmh, 10, 100, 'speed_kmh'), heavy: numeric(r.heavy_percent, 0, 100, 'heavy_percent') };
      } else if (kind === 'weather') {
        data = { ...data, temperature: numeric(r.temperature_c, -40, 60, 'temperature_c'), humidity: numeric(r.relative_humidity_percent, 0, 100, 'relative_humidity_percent'), windDirection: numeric(r.wind_from_deg, 0, 359, 'wind_from_deg'), windStrength: numeric(r.wind_speed_mps, 0, 10, 'wind_speed_mps (supported model range)') };
      } else {
        if (!r.receiver_id || !['overall_dBA', 'LAeq'].includes(r.metric)) throw Error('Supply receiver_id and metric overall_dBA or LAeq. LAeq is retained but cannot be validated against the current model.');
        if (!r.device || !/^\d{4}-\d{2}-\d{2}$/.test(r.calibration_date) || !Number.isFinite(Date.parse(r.calibration_date)) || new Date(r.calibration_date).toISOString().slice(0, 10) !== r.calibration_date || Date.parse(r.calibration_date) > Date.parse(window.start)) throw Error('Device and valid calibration_date on/before measurement are required.');
        data = { ...data, receiverId: r.receiver_id, x: numeric(r.x_m, 0, bounds.width, 'x_m'), y: numeric(r.y_m, 0, bounds.height, 'y_m'), z: numeric(r.height_m, .1, 300, 'height_m'), metric: r.metric, value: numeric(r.value_db, 0, 160, 'value_db'), device: r.device, calibrationDate: r.calibration_date };
      }
      review.rows.push(data);
    } catch (error) { if (review.errors.length < 100) review.errors.push({ row: line, message: (error as Error).message }); }
  }
  if (kind !== 'measurements' && new Set(review.rows.map(r => r.start + ':' + r.end)).size > 1) review.errors.push({ message: 'Every row must use the same observation interval.' });
  if (kind === 'traffic') review.warnings.push('Values are vehicles/hour, never daily totals. Applying sets the global traffic multiplier to 100% to avoid scaling the observations twice.');
  if (kind === 'weather') review.warnings.push('Only wind direction/strength enter the existing simplified engine. Temperature and humidity are retained as observations, not applied as new physics.');
  if (kind === 'measurements') review.warnings.push('Measurement import does not calibrate the engine. LAeq is not equivalent to the current model overall_dBA metric.');
  return review;
}

export function reviewGeoJson(raw: string): Review {
  const review: Review = { rows: [], errors: [], warnings: ['Catalog only: geometry is not activated in the fixed Elmina acoustic engine or substituted into historical snapshots.'] };
  try {
    const value = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (value.type !== 'FeatureCollection' || value.crs !== undefined || !Array.isArray(value.features) || value.features.length < 1 || value.features.length > 2000) throw Error('Supply a WGS84 GeoJSON FeatureCollection of 1–2,000 features, without a legacy crs member.');
    const ids = new Set(); let coordinateCount = 0;
    for (let i = 0; i < value.features.length; i++) {
      try {
        const f = value.features[i], kind = f.properties?.kind, sourceId = f.properties?.source_id ?? f.id;
        if (f.type !== 'Feature' || !['road', 'building', 'green', 'water'].includes(kind) || typeof sourceId !== 'string' || !sourceId || sourceId.length > 200 || ids.has(sourceId)) throw Error('Each feature needs a unique string source_id/id and kind road, building, green or water.');
        ids.add(sourceId);
        const g = f.geometry;
        if (!g || !(kind === 'road' ? g.type === 'LineString' : ['Polygon', 'MultiPolygon'].includes(g.type))) throw Error('Roads require LineString; buildings, green and water require Polygon/MultiPolygon.');
        const position = (p: any) => { if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) throw Error('Coordinates must be [longitude, latitude] in EPSG:4326.'); if (++coordinateCount > 50_000) throw Error('GeoJSON exceeds 50,000 coordinates.'); };
        const line = (points: any, ring: boolean) => { if (!Array.isArray(points) || points.length < (ring ? 4 : 2)) throw Error('Insufficient geometry coordinates.'); points.forEach(position); if (ring && (points[0][0] !== points.at(-1)[0] || points[0][1] !== points.at(-1)[1])) throw Error('Polygon rings must be closed.'); };
        const polygon = (rings: any) => { if (!Array.isArray(rings) || !rings.length) throw Error('Empty polygon.'); rings.forEach((r: any) => line(r, true)); };
        if (g.type === 'LineString') line(g.coordinates, false); else if (g.type === 'Polygon') polygon(g.coordinates); else { if (!Array.isArray(g.coordinates) || !g.coordinates.length) throw Error('Empty MultiPolygon.'); g.coordinates.forEach(polygon); }
        review.rows.push({ row: i + 1, sourceId, kind, geometry: g, metadata: f.properties });
      } catch (error) { if (review.errors.length < 100) review.errors.push({ feature: i + 1, message: (error as Error).message }); }
    }
  } catch (error) { review.errors.push({ message: (error as Error).message }); }
  return review;
}

export function checkContent(content: string) {
  if (Buffer.byteLength(content, 'utf8') > MAX_BYTES) throw new ApiError('IMPORT_TOO_LARGE', 'An import is limited to 1 MB.', 413);
  if (content.includes('\0')) throw new ApiError('INVALID_IMPORT_FILE', 'Binary/NUL content is not supported.');
}
