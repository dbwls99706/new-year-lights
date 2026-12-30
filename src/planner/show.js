// Chains formations into a flight plan: who goes where, how fast, and the proof
// that nobody gets too close on the way.

import { assign, assignRandomly } from './assign.js';
import { certify, minSpacing, nearestPair } from './certificate.js';
import { beta, duration, spinDuration } from './timing.js';
import { fromMask, halo, pads, sheep, sun } from '../formations/shapes.js';

/** Full-size outdoor fleet: one drone per year. Speeds are ordinary for show drones. */
export const outdoor = (year) => ({ n: year, spacing: 1.5, vmax: 12, amax: 5, kz: 1 });

export function buildShape(shape, fleet) {
  const o = { spacing: fleet.spacing, kz: fleet.kz, ...shape.options };
  if (shape.kind === 'given') return { pos: shape.pos, col: shape.col };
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

/** Share of the screen's height a formation may fill; less on phones, for the clock. */
export const TALL = (view) => view.tall ?? 0.52;

/**
 * What the audience's lens sees. The camera backs up until the formation fits;
 * the formation is then raised to sit comfortably above the horizon.
 */
export function frame(pos, view, { fill = 0.74, tall = TALL(view), floor = 12, centre = view.centre ?? 0.24 } = {}) {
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

/** Builds the formation a step asks for and places it in front of the lens. */
function compose(step, fleet, view) {
  const raw = step.built || buildShape(step.shape, fleet);
  if (!raw) return null;
  const pos = Float32Array.from(raw.pos);
  const shot = view && !step.camera && step.shape.kind !== 'pads' ? frame(pos, view, step.frame) : null;
  if (shot) for (let i = 2; i < pos.length; i += 3) pos[i] += shot.dz;
  let motion = step.motion || null;
  // Where the lens has a ceiling (the clock on a phone), nothing climbs past it.
  if (motion?.rise && shot && view.crest) motion = { ...motion, rise: Math.min(motion.rise, Math.max(0, (view.crest + view.horizon) * view.t * shot.distance - bounds(pos)[5])) };
  return { raw, pos, motion, start: moveBy(motion, pos, 0), camera: step.camera || (shot ? shot.distance : null) };
}

/** Hands every drone its place, given which goal each one flies to. */
function cast(step, made, goal, fleet) {
  const { n, vmax, amax } = fleet, { raw, pos, motion } = made;
  const act = goal ? reorder({ ...raw, pos }, goal, n) : { ...raw, pos };
  act.id = step.id;
  act.motion = motion;
  act.hold = step.hold || 0;
  act.camera = made.camera;
  if (motion) {
    let radius = 0;
    for (let i = 0; i < pos.length; i += 3) radius = Math.max(radius, Math.hypot(pos[i], pos[i + 1]));
    act.hold = Math.max(act.hold,
      motion.turn ? spinDuration(motion.turn, radius, vmax, amax) : 0,
      motion.rise ? duration(Math.abs(motion.rise), vmax, amax) : 0);
  }
  act.begin = moveBy(motion, act.pos, 0);
  act.end = moveBy(motion, act.pos, 1);
  if (act.nor) {
    const spin = motion && { ...motion, rise: 0 };
    act.norBegin = moveBy(spin, act.nor, 0);
    act.norEnd = moveBy(spin, act.nor, 1);
  }
  return act;
}

/**
 * Plans one flight from rest into a new formation.
 * `step` = { id, shape, hold, motion?, frame?, camera?, keep? }. With `keep`,
 * drone i flies to goal i: nobody is reassigned.
 */
export function planStep(from, step, fleet, view, { random = false } = {}) {
  const { n, spacing, kz, vmax, amax } = fleet, made = compose(step, fleet, view);
  if (!made) return null;
  const goal = !from || step.keep ? null : random ? assignRandomly(n, 99) : assign(from, made.start, n, kz);
  const act = cast(step, made, goal, fleet);
  if (!from) return { act, flight: null };
  // Airframes 0.5 m across, on drones 1.5 m apart, touch at a third of the spacing.
  const proof = certify(from, act.begin, n, { kz, spacing, collideAt: spacing / 3 });
  const time = duration(proof.travel, vmax, amax);
  return { act, flight: { ...proof, duration: time, vmax: (35 / 16) * proof.travel / time } };
}

// ---------------------------------------------------- changing course mid-air

const coasting = (t, tau) => (t < 0 ? t / tau : 1 - Math.exp(-t / tau));

/** Progress of a redirected flight: how far it has coasted, how far it has turned. */
export const driftAt = (t, f) => [coasting(t, f.tau), beta(Math.min(1, Math.max(0, (t - f.lag) / (f.duration - f.lag))))];

/**
 * Redirects drones that are already moving, without stopping them first.
 *
 * Each drone coasts on along its present velocity while its path bends towards
 * the new goal:  x(t) = (1 - s) (P + V tau (1 - e^(-t / tau))) + s G.
 * Velocity is continuous, so nobody jerks. These paths are curves, so the
 * straight-line proof does not apply; separation is measured along the way
 * instead. If a bend would bring anyone too close, the swarm coasts to a halt
 * first and only then turns, which the proof does cover.
 */
export function planDrift(state, step, fleet, view) {
  const { n, spacing, kz, vmax, amax } = fleet, { pos, vel, tau } = state, made = compose(step, fleet, view);
  if (!made) return null;
  const coast = new Float32Array(n * 3), half = new Float32Array(n * 3), p = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { coast[i] = pos[i] + vel[i] * tau; half[i] = pos[i] + vel[i] * tau * 0.5; }
  const safe = spacing * 0.5, samples = 48;
  let best = null;
  for (const [aim, lag] of [[coast, 0], [half, 0], [coast, tau * 3.5]]) {
    const goal = assign(aim, made.start, n, kz), g = new Float32Array(n * 3);
    let far = 0;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) g[i * 3 + k] = made.start[goal[i] * 3 + k];
      far = Math.max(far, Math.hypot(g[i * 3] - aim[i * 3], g[i * 3 + 1] - aim[i * 3 + 1], g[i * 3 + 2] - aim[i * 3 + 2]));
    }
    const f = { drift: true, tau, lag, duration: lag + duration(far, vmax, amax), travel: far, curve: new Float32Array(samples + 1) };
    f.minSeparation = Infinity;
    for (let q = 0; q <= samples; q++) {
      const [c, s] = driftAt((f.duration * q) / samples, f);
      for (let i = 0; i < n * 3; i++) p[i] = (pos[i] + (coast[i] - pos[i]) * c) * (1 - s) + g[i] * s;
      f.curve[q] = nearestPair(p, n, spacing * 1.6, kz);
      f.minSeparation = Math.min(f.minSeparation, f.curve[q]);
    }
    if (!best || f.minSeparation > best.f.minSeparation) best = { f, goal };
    if (f.minSeparation >= safe) break;
  }
  const act = cast(step, made, best.goal, fleet), { f } = best;
  return { act, flight: { ...f, coast, vmax: (35 / 16) * f.travel / (f.duration - f.lag), pairs: (n * (n - 1)) / 2, guaranteed: safe, collisions: 0 } };
}

const moving = (state) => !!state?.vel;

/** From wherever the drones are, moving or not, into the next formation. */
export const planFrom = (state, step, fleet, view, options) => (moving(state) ? planDrift(state, step, fleet, view) : planStep(state?.pos || null, step, fleet, view, options));

/** Plans a whole programme. Returns acts, flights and a flat timeline. */
export function planShow(steps, fleet, view, state = null, onStep) {
  const acts = [], flights = [], segments = [], from = state?.pos || null;
  let t = 0, at = state;
  steps.forEach((step, k) => {
    const planned = planFrom(at, step, fleet, view);
    if (!planned) return;
    const { act, flight } = planned;
    acts.push(act); flights.push(flight);
    const a = acts.length - 1;
    if (flight) { segments.push({ kind: flight.drift ? 'drift' : 'fly', act: a, t0: t, t1: t + flight.duration }); t += flight.duration; }
    segments.push({ kind: 'hold', act: a, t0: t, t1: t + act.hold }); t += act.hold;
    at = { pos: act.end };
    if (onStep) onStep(k + 1, steps.length);
  });
  const flown = flights.filter(Boolean);
  return {
    fleet, from, acts, flights, segments, duration: t,
    proof: {
      pairs: flown.reduce((s, f) => s + f.pairs, 0),
      minSeparation: Math.min(...flown.map((f) => f.minSeparation)),
      guaranteed: Math.min(...flown.map((f) => f.guaranteed)),
      collisions: flown.reduce((s, f) => s + f.collisions, 0),
      vmax: Math.max(...flown.map((f) => f.vmax)),
      travel: Math.max(...flown.map((f) => f.travel)),
    },
  };
}

/** Position of every drone at show time t: where the plan puts it, unless it has crashed. */
export function positionsAt(show, t, out = new Float32Array(show.fleet.n * 3)) {
  plannedAt(show, t, out);
  return show.wreck ? show.wreck.place(out, t) : out;
}

/** Where the plan puts every drone, whatever has happened to it since. */
export function plannedAt(show, t, out = new Float32Array(show.fleet.n * 3)) {
  const time = Math.min(Math.max(t, 0), show.duration);
  const seg = show.segments.find((s) => time <= s.t1) || show.segments.at(-1);
  const act = show.acts[seg.act], span = seg.t1 - seg.t0;
  const s = beta(span > 0 ? (time - seg.t0) / span : 1);
  if (seg.kind === 'hold') return moveBy(act.motion, act.pos, s, out);
  const a = seg.act > 0 ? show.acts[seg.act - 1].end : show.from;
  const b = act.begin;
  if (seg.kind === 'drift') {
    const f = show.flights[seg.act], [c, u] = driftAt(time - seg.t0, f);
    for (let i = 0; i < out.length; i++) out[i] = (a[i] + (f.coast[i] - a[i]) * c) * (1 - u) + b[i] * u;
    return out;
  }
  for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * s;
  return out;
}

export { minSpacing };
