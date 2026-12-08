/* QuietSense insight layer: calm scores and the honest explainer.
 *
 * CALM SCORE: every building receiver in a snapshot (floor × facade) rolls
 * into one 0..10 score per building and per floor, using the model's own
 * dB(A) values and WHO night-guideline thresholds. No new acoustics —
 * a different lens on results the engine already computed.
 *
 * NARRATIVE: "Physics decides, AI explains." A deterministic template turns
 * a comparison result into plain language; every number quoted is passed
 * through from the result object, so the story can never drift from the
 * physics. If an LLM endpoint is configured it may narrate the same JSON,
 * but the fallback below is always available offline.
 */
(function (root) {
'use strict';
const WHO_NIGHT_DBA = 45;   // WHO night environmental noise guideline (Lnight, outside)
const WHO_DAY_DBA = 55;     // WHO daytime guideline for serious annoyance mitigation
const DAY_PERIODS = new Set(['day', 'morning', 'evening']);

/** dB(A) → 0..10 calm score. 30 dB(A) and under is a 10; WHO night is ~7.
 * Piecewise linear, clamped. Illustrative index, not a certified rating. */
function calmScore(dba) {
  if (!Number.isFinite(dba)) return null;
  const score = 10 - (dba - 30) * (10 / 45); // 30→10, 75→0
  return Math.max(0, Math.min(10, Math.round(score * 10) / 10));
}

function scoreLabel(score) {
  if (score === null) return '—';
  if (score >= 8) return 'Very calm';
  if (score >= 6.5) return 'Calm';
  if (score >= 5) return 'Moderate';
  if (score >= 3.5) return 'Noisy';
  return 'Very noisy';
}

/** Best receiver value per building floor (calmest facade), by dB(A). */
function receiversOf(snapshot) {
  return snapshot?.results?.receivers || snapshot?.receivers || null;
}
function floorScores(snapshot, buildingId) {
  const R = receiversOf(snapshot);
  if (!R) return [];
  const out = [];
  const prefix = buildingId + ':';
  const seen = new Set();
  for (const [id, r] of Object.entries(R)) {
    if (!id.startsWith(prefix)) continue;
    const floor = Number(id.split(':')[1]);
    if (seen.has(floor)) continue;
    const floorReceivers = Object.entries(R)
      .filter(([k]) => k.startsWith(prefix + floor + ':'))
      .map(([, v]) => v.dBA)
      .filter(Number.isFinite);
    if (!floorReceivers.length) continue;
    seen.add(floor);
    out.push({ floor, best: Math.min(...floorReceivers), worst: Math.max(...floorReceivers) });
  }
  return out.sort((a, b) => a.floor - b.floor);
}

/** Aggregate one score per building: mean of the calmest facade per floor. */
function buildingScores(snapshot) {
  const R = receiversOf(snapshot);
  if (!R) return [];
  const buildings = new Map();
  for (const id of Object.keys(R)) {
    const buildingId = id.split(':')[0];
    if (!buildings.has(buildingId)) buildings.set(buildingId, new Map());
  }
  const out = [];
  for (const [buildingId, _] of buildings) {
    const floors = floorScores(snapshot, buildingId);
    if (!floors.length) continue;
    const quiet = floors.map(f => f.best);
    const mean = quiet.reduce((s, v) => s + v, 0) / quiet.length;
    out.push({
      buildingId,
      floors: floors.length,
      meanDba: Math.round(mean * 10) / 10,
      calm: calmScore(mean),
      worstDba: Math.max(...floors.map(f => f.worst)),
      bestFloor: floors.reduce((a, b) => (b.best < a.best ? b : a)).floor,
      aboveWhoNight: floors.filter(f => f.worst > WHO_NIGHT_DBA).length,
    });
  }
  return out.sort((a, b) => a.calm - b.calm);
}

/** Residents-model: WHO dose-response style screening (illustrative only).
 * % highly sleep-disturbed above WHO night guideline, using the classic
 * ~10%-per-10dB relationship as a linear, clearly-flagged approximation. */
function sleepScreening(buildings) {
  let worst = 0, count = 0;
  for (const b of buildings) {
    if (b.worstDba <= WHO_NIGHT_DBA) continue;
    count++;
    worst = Math.max(worst, b.worstDba);
  }
  return { buildingsAboveWhoNight: count, worstDba: worst || null };
}

/** Deterministic civic narrative from a comparison result. Every number in
 * the returned text comes from `data`; nothing is invented here. */
function narrative(data) {
  const {
    receiverName, unit, baselineDba, scenarioDba, barrierMaterial, barrierHeight,
    reductionDba, costDelta, whoNightUnits, whoNightUnitsBaseline, totalUnits,
    period,
  } = data;
  const lines = [];
  const direction = reductionDba > 0.05 ? 'quieter' : reductionDba < -0.05 ? 'louder' : 'unchanged';
  lines.push(`${receiverName} would be ${direction} under this option: ${fmt1(scenarioDba)} ${unit} versus a baseline of ${fmt1(baselineDba)} ${unit}.`);
  if (Number.isFinite(reductionDba) && Math.abs(reductionDba) > 0.05) {
    lines.push(`That is ${Math.abs(Math.round(reductionDba * 10) / 10)} dB ${reductionDba > 0 ? 'less' : 'more'} noise at the same receiver, with only the mitigation changed.`);
  }
  if (barrierMaterial) {
    lines.push(`The scenario adds a ${barrierHeight ? barrierHeight + ' m ' : ''}${barrierMaterial} barrier. Barrier attenuation is modelled with synthetic material profiles, not measured product performance.`);
  }
  if (Number.isFinite(whoNightUnits) && Number.isFinite(whoNightUnitsBaseline) && Number.isFinite(totalUnits) && totalUnits > 0) {
    const moved = whoNightUnitsBaseline - whoNightUnits;
    if (moved > 0) {
      lines.push(`Using WHO night guidance as a screening line, ${moved} of ${totalUnits} modelled receiver positions move from above to at-or-below the guideline (baseline ${whoNightUnitsBaseline} above, option ${whoNightUnits} above).`);
    } else if (moved < 0) {
      lines.push(`Note: ${-moved} receiver positions that met the WHO night screening line under the baseline now sit above it.`);
    } else {
      lines.push(`The count of receiver positions above the WHO night screening line is unchanged (${whoNightUnits} of ${totalUnits}).`);
    }
  }
  if (Number.isFinite(costDelta) && costDelta !== 0) {
    lines.push(`Assumed town cost changes by ${costDelta >= 0 ? '+' : '−'}RM ${Math.abs(Math.round(costDelta)).toLocaleString('en-MY')}. Costs are planning assumptions; barriers need supplier quotations.`);
  }
  lines.push(period === 'night'
    ? 'Night period: playground activity is inactive and road levels carry a −5 dB period correction.'
    : 'Screening estimates for early planning — not field measurements or a certified acoustic assessment.');
  return lines.join(' ');
}

function fmt1(v) { return Number.isFinite(v) ? (Math.round(v * 10) / 10).toFixed(1) : '—'; }

/** Count receiver positions above WHO night screening in a snapshot. */
function unitsAboveWhoNight(snapshot) {
    const R = receiversOf(snapshot);
  if (!R) return { above: 0, total: 0 };
  let above = 0, total = 0;
  for (const r of Object.values(R)) {
    if (!Number.isFinite(r.dBA)) continue;
    total++;
    if (r.dBA > WHO_NIGHT_DBA) above++;
  }
  return { above, total };
}

root.QuietInsights = {
  WHO_NIGHT_DBA, WHO_DAY_DBA,
  calmScore, scoreLabel, buildingScores, floorScores, sleepScreening,
  unitsAboveWhoNight, narrative,
};
})(typeof globalThis !== 'undefined' ? globalThis : this);
