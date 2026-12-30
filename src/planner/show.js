// Chains formations into a flight plan: who goes where, how fast, and the proof
// that nobody gets too close on the way.

import { assign, assignRandomly } from './assign.js';
import { certify, minSpacing } from './certificate.js';
import { beta, duration, spinDuration } from './timing.js';
import { fromMask, halo, pads, sheep, sun } from '../formations/shapes.js';

/** Full-size outdoor fleet. Speeds are ordinary for show drones. */
export const OUTDOOR = { n: 2027, spacing: 1.5, vmax: 12, amax: 5, kz: 1 };

export function buildShape(shape, fleet) {
  const o = { spacing: fleet.spacing, kz: fleet.kz, ...shape.options };
  if (shape.kind === 'pads') return pads(fleet.n, o);
  if (shape.kind === 'sheep') return sheep(fleet.n, { ...o, spacing: o.spacing * (shape.grow || 1) });
  if (shape.kind === 'sun') return sun(fleet.n, { ...o, grow: shape.grow || 1 });
  if (shape.kind === 'halo') return halo(fleet.n, { ...o, palette: shape.palette });
  if (shape.kind === 'mask') return fromMask(shape.mask, fleet.n, { ...o, palette: shape.palette });
  throw new Error(`unknown shape ${shape.kind}`);
}

export function bounds(pos) {
  const b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
    if (pos[i + k] < b[k * 2]) b[k * 2] = pos[i + k];
    if (pos[i + k] > b[k * 2 + 1]) b[k * 2 + 1] = pos[i + k];
  }
  return b;
}

/** Share of the half-height a formation may fill; less on phones, for the clock. */
export const TALL = (view) => (view.aspect < 0.85 ? 0.43 : 0.52);

/**
 * What the audience's lens sees. The camera backs up until the formation fits;
 * the formation is then raised to sit comfortably above the horizon.
 */
export function frame(pos, view, { fill = 0.74, tall = TALL(view), floor = 12, centre = view.aspect < 0.85 ? 0.2 : 0.24 } = {}) {
  const b = bounds(pos), w = b[1] - b[0], depth = b[3] - b[2], h = b[5] - b[4];
  const wide = Math.max(w, depth * 0.9);
  const distance = Math.max(wide / 2 / (view.t * view.aspect * fill), h / (2 * view.t * tall)) + depth / 2;
  const up = Math.max(floor, (centre + view.horizon) * view.t * distance - h / 2);
  return { distance, dz: up - b[4], width: w, height: h };
}

/** Rigid motion of a held formation at progress u in [0, 1] (already eased). */
export function moveBy(motion, pos, u, out = new Float32Array(pos.length)) {
  if (!motion) { out.set(pos); return out; }
  const a = (motion.from || 0) + (motion.turn || 0) * u, c = Math.cos(a), s = Math.sin(a), dz = (motion.rise || 0) * u;
  for (let i = 0; i < pos.length; i += 3) {
    out[i] = c * pos[i] - s * pos[i + 1];
    out[i + 1] = s * pos[i] + c * pos[i + 1];
    out[i + 2] = pos[i + 2] + dz;
  }
  return out;
}

function reorder(shape, goal, n) {
  const out = {};
  for (const key of ['pos', 'col', 'nor']) {
    if (!shape[key]) continue;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) a[i * 3 + k] = shape[key][goal[i] * 3 + k];
    out[key] = a;
  }
  return out;
}

/**
 * Plans one flight from the drones' current positions into a new formation.
 * `step` = { id, shape, hold, motion?, frame? }.
 */
export function planStep(from, step, fleet, view, { random = false } = {}) {
  const { n, spacing, kz, vmax, amax } = fleet;
  const raw = step.built || buildShape(step.shape, fleet);
  if (!raw) return null;
  const pos = Float32Array.from(raw.pos);
  const shot = view && step.shape.kind !== 'pads' ? frame(pos, view, step.frame) : null;
  if (shot) for (let i = 2; i < pos.length; i += 3) pos[i] += shot.dz;
  const start = moveBy(step.motion, pos, 0);

  const goal = !from ? null : random ? assignRandomly(n, 99) : assign(from, start, n, kz);
  const act = goal ? reorder({ ...raw, pos }, goal, n) : { ...raw, pos };
  act.id = step.id;
  act.motion = step.motion || null;
  act.hold = step.hold || 0;
  act.camera = shot ? shot.distance : null;

  const begin = moveBy(step.motion, act.pos, 0);
  act.begin = begin;
  if (step.motion) {
    let radius = 0;
    for (let i = 0; i < pos.length; i += 3) radius = Math.max(radius, Math.hypot(pos[i], pos[i + 1]));
    act.hold = Math.max(act.hold,
      step.motion.turn ? spinDuration(step.motion.turn, radius, vmax, amax) : 0,
      step.motion.rise ? duration(Math.abs(step.motion.rise), vmax, amax) : 0);
  }
  act.end = moveBy(step.motion, act.pos, 1);
  if (act.nor) {
    const spin = step.motion && { ...step.motion, rise: 0 };
    act.norBegin = moveBy(spin, act.nor, 0);
    act.norEnd = moveBy(spin, act.nor, 1);
  }

  let flight = null;
  if (from) {
    // Airframes 0.5 m across, on drones 1.5 m apart, touch at a third of the spacing.
    const hits = random ? new Float32Array(n) : null;
    const proof = certify(from, begin, n, { kz, spacing, collideAt: spacing / 3, hits });
    const time = duration(proof.travel, vmax, amax);
    flight = { ...proof, hits, duration: time, vmax: (35 / 16) * proof.travel / time };
  }
  return { act, flight };
}

/** Plans a whole programme. Returns acts, flights and a flat timeline. */
export function planShow(steps, fleet, view, from = null, onStep) {
  const acts = [], flights = [], segments = [];
  let t = 0, at = from;
  steps.forEach((step, k) => {
    const planned = planStep(at, step, fleet, view);
    if (!planned) return;
    const { act, flight } = planned;
    acts.push(act); flights.push(flight);
    const a = acts.length - 1;
    if (flight) { segments.push({ kind: 'fly', act: a, t0: t, t1: t + flight.duration }); t += flight.duration; }
    segments.push({ kind: 'hold', act: a, t0: t, t1: t + act.hold }); t += act.hold;
    at = act.end;
    if (onStep) onStep(k + 1, steps.length);
  });
  const flown = flights.filter(Boolean);
  return {
    fleet, from, acts, flights, segments, duration: t,
    proof: {
      pairs: flown.reduce((s, f) => s + f.pairs, 0),
      minSeparation: Math.min(...flown.map((f) => f.minSeparation)),
      guaranteed: fleet.spacing / Math.SQRT2,
      collisions: flown.reduce((s, f) => s + f.collisions, 0),
      vmax: Math.max(...flown.map((f) => f.vmax)),
      travel: Math.max(...flown.map((f) => f.travel)),
    },
  };
}

/** Position of every drone at show time t, for exports and tests. */
export function positionsAt(show, t, out = new Float32Array(show.fleet.n * 3)) {
  const time = Math.min(Math.max(t, 0), show.duration);
  const seg = show.segments.find((s) => time <= s.t1) || show.segments.at(-1);
  const act = show.acts[seg.act], span = seg.t1 - seg.t0;
  const s = beta(span > 0 ? (time - seg.t0) / span : 1);
  if (seg.kind === 'hold') return moveBy(act.motion, act.pos, s, out);
  const a = seg.act > 0 ? show.acts[seg.act - 1].end : show.from;
  const b = act.begin;
  for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * s;
  return out;
}

export { minSpacing };
