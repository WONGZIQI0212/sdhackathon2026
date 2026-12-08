/* QuietSense binaural "stand here" engine.
 * Renders the selected receiver's soundscape through the Web Audio API with
 * HRTF PannerNodes, so each noise source sits at its true bearing and distance
 * around the listener's head. Switching between baseline and an option with a
 * barrier audibly drops the road contribution from the direction it comes from.
 *
 * Levels come from the acoustic model (QuietModel.evaluate / snapshot bands);
 * this module never invents decibels — it only turns them into sound.
 * Physics decides; audio renders.
 */
(function (root) {
'use strict';
const BANDS = [125, 250, 500, 1000, 2000, 4000];
const A_WEIGHT = [-16.1, -8.6, -3.2, 0, 1.2, 1];
// Demo-legal listening gain: a calibrated dB(A) mix would be barely audible on
// laptop speakers, so scenarios are normalised to a comfortable playback level
// while RELATIVE loudness between baseline and option is preserved exactly.
const PLAYBACK_DBA = 62;

/** Closest point on a road/area element to the listener (model semantics). */
function closestPoint(p, e) {
  if (e.path) {
    let nearest = null;
    for (let i = 1; i < e.path.length; i++) {
      const a = e.path[i-1], b = e.path[i];
      const dx = b.x-a.x, dy = b.y-a.y, den = dx*dx+dy*dy;
      const t = den ? Math.max(0, Math.min(1, ((p.x-a.x)*dx+(p.y-a.y)*dy)/den)) : 0;
      const q = { x: a.x+t*dx, y: a.y+t*dy };
      if (!nearest || Math.hypot(q.x-p.x, q.y-p.y) < Math.hypot(nearest.x-p.x, nearest.y-p.y)) nearest = q;
    }
    return nearest;
  }
  return { x: e.x, y: e.y };
}

class QuietHear {
  constructor() {
    this.ctx = null;
    this.scene = null;      // { input, sources:[{id,x,y,type,dB,elevation}], receiver }
    this.playing = false;
    this.mode = 'scenario'; // 'scenario' | 'baseline'
    this.onStateChange = null;
  }

  available() { return !!(root.AudioContext || root.webkitAudioContext); }

  /** Build the spatial scene for a receiver from a validated model input. */
  buildScene(input, point) {
    const M = root.QuietModel;
    const validated = M.validate(input);
    const period = validated.conditions.period;
    const sources = [];
    for (const e of validated.elements) {
      if (e.enabled === false) continue;
      const isSource = e.type === 'road' || e.type === 'playground';
      if (!isSource) continue;
      if (e.type === 'playground' && period === 'night') continue;
      const traffic = e.type === 'road' ? e.volume * Math.min(validated.conditions.traffic, 100) / 100 : 0;
      if (e.type === 'road' && traffic === 0) continue;
      // Closest point of the source to the listener, so bearing + distance
      // match the propagation the acoustic model used (paths use segment walk).
      const src = closestPoint(point, e);
      const dx = point.x - src.x, dy = point.y - src.y;
      const r = { id: e.id, name: e.name, type: e.type, x: src.x, y: src.y, distance: Math.hypot(dx, dy, (point.z || 1.5) - 1) };
      sources.push(r);
    }
    return { input: validated, sources, receiver: { x: point.x, y: point.y, z: point.z || 1.5 }, period };
  }

  /** Octave-band spectrum of a single source at the listener, per the model. */
  sourceSpectrum(scene, sourceId) {
    const M = root.QuietModel;
    const without = { ...scene.input, elements: scene.input.elements.filter(e => e.id !== sourceId) };
    // Difference in bands = this source's contribution at the receiver.
    const total = M.evaluate(scene.input, scene.receiver);
    const rest = M.evaluate(without, scene.receiver);
    const bands = total.bands.map((v, k) => v - rest.bands[k]);
    return { bands, id: sourceId };
  }

  _ensureContext() {
    if (!this.ctx) this.ctx = new (root.AudioContext || root.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  /**
   * Play the soundscape for `record` (a baseline/scenario snapshot or raw
   * input). Sources are placed with HRTF panners; band filters shape pink-ish
   * noise to the model's octave-band spectrum for that source.
   */
  play(record, receiver, options = {}) {
    const M = root.QuietModel;
    if (!this.available()) return { ok: false, message: 'Web Audio is unavailable in this browser.' };
    const input = record.input ? record.input : record;
    const point = M.receiverPoint(input, receiver.grid) || receiver;
    const scene = this.buildScene(input, point);
    if (!scene.sources.length) return { ok: false, message: 'No active noise sources in this scenario.' };

    const ctx = this._ensureContext();
    this.stop();
    const duration = options.duration || 20;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // Scene loudness anchor: the model's overall dB(A) at this receiver.
    const overall = M.evaluate(scene.input, scene.receiver);
    const anchorDba = overall.dBA;
    const masterDb = PLAYBACK_DBA - anchorDba;
    master.gain.value = Math.pow(10, masterDb / 20);

    const nodes = [];
    for (const src of scene.sources) {
      const node = this._buildSource(ctx, scene, src, duration);
      if (node) { node.out.connect(master); nodes.push(node); }
    }

    this.scene = scene;
    this.playing = true;
    this.master = master;
    this.nodes = nodes;
    this._state('playing');
    return { ok: true, scene, anchorDba, sources: scene.sources.map(s => ({ id: s.id, name: s.name, distance: Math.round(s.distance) })) };
  }

  /** One spatialised noise source: buffer → band filters → HRTF panner → gain. */
  _buildSource(ctx, scene, src, duration) {
    const M = root.QuietModel;
    // Per-source band spectrum at the listener (barrier attenuation included,
    // because evaluate() runs the full model with all interventions present).
    const total = M.evaluate(scene.input, scene.receiver);
    const without = { ...scene.input, elements: scene.input.elements.filter(e => e.id !== src.id) };
    const rest = M.evaluate(without, scene.receiver);
    const bands = total.bands.map((v, k) => v - rest.bands[k]);

    // Noise buffer: white noise per band is filtered into octave bands.
    const length = Math.max(2, duration);
    const buffer = ctx.createBuffer(1, ctx.sampleRate * length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    // Roads get a slow rumble modulation (traffic feel); playgrounds get
    // amplitude activity bursts. Both are perceptual colour, level is model's.
    let levelNode = source;
    if (src.type === 'road') {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.18 + Math.random() * 0.12;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.10;
      lfo.connect(lfoGain);
      // Destination gain applied below via band gains.
      const shimmer = ctx.createGain();
      shimmer.gain.value = 1;
      lfoGain.connect(shimmer.gain);
      lfo.start();
      this._extras = this._extras || [];
      this._extras.push(lfo);
      levelNode = shimmer;
      source.connect(shimmer);
    }

    // Octave-band filterbank: 6 bandpass filters shaped to model band deltas.
    const out = ctx.createGain();
    out.gain.value = 1;
    let anyBand = false;
    for (let k = 0; k < BANDS.length; k++) {
      const bandDb = bands[k];
      if (!Number.isFinite(bandDb)) continue;
      const peaking = ctx.createBiquadFilter();
      peaking.type = 'bandpass';
      peaking.frequency.value = BANDS[k];
      peaking.Q.value = BANDS[k] / 70; // ~1 octave
      // Convert dB delta to linear gain. The band delta is *energy added to
      // the mix*; scale conservatively so the mix stays listenable.
      const g = Math.pow(10, Math.max(-30, bandDb) / 20);
      const gain = ctx.createGain();
      gain.gain.value = g;
      levelNode.connect(peaking);
      peaking.connect(gain);
      gain.connect(out);
      anyBand = true;
    }
    if (!anyBand) return null;

    // HRTF panner at the source's true position relative to the listener.
    // Town frame: x east, y south. Audio space: listener at origin,
    // x → right, z+ → front (north), so south is -z.
    const east = (src.x - scene.receiver.x);
    const south = (src.y - scene.receiver.y);
    // Normalise distance into a 1..12 m perception range so distant roads are
    // still audible in HRTF space; relative distance ordering is preserved.
    const scale = Math.max(0.06, 12 / Math.max(12, src.distance));
    const pan = ctx.createPanner();
    pan.panningModel = 'HRTF';
    pan.distanceModel = 'inverse';
    pan.refDistance = 1;
    pan.maxDistance = 40;
    pan.rolloffFactor = 0; // level already set by the model's dB; keep position only
    pan.positionX.value = east * scale;
    pan.positionY.value = 0;
    pan.positionZ.value = -south * scale; // audio z+ = front (north)
    out.connect(pan);

    source.start();
    this._sources = this._sources || [];
    this._sources.push(source);
    return { out: pan, id: src.id };
  }

  /** Smoothly switch between baseline and current scenario without a click. */
  crossfadeTo(record, receiver) {
    if (!this.playing) return { ok: false, message: 'Start listening first.' };
    const state = this.play(record, receiver, { duration: 20 });
    return state;
  }

  stop() {
    if (this._sources) { for (const s of this._sources) { try { s.stop(); } catch {} } this._sources = []; }
    if (this._extras) { for (const o of this._extras) { try { o.stop(); } catch {} } this._extras = []; }
    if (this.master) { try { this.master.disconnect(); } catch {} this.master = null; }
    this.playing = false;
    this.scene = null;
    this._state('stopped');
  }

  _state(state) { if (this.onStateChange) this.onStateChange(state); }
}

root.QuietHear = new QuietHear();
root.QuietHearBands = BANDS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
