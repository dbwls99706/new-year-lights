// Formations. Every builder returns { pos, col, nor? } for exactly n drones,
// scaled so that no two drones are closer than `spacing` metres.
//
// Axes: x right, y away from the audience, z up. Metres.

import { minSpacing } from '../planner/certificate.js';
import { pickSpaced, rng, sampleMask } from '../planner/sampling.js';

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Scales about the origin so the closest pair sits exactly at `spacing`. */
function fit(pos, n, spacing, kz) {
  const s = (spacing * 1.0005) / minSpacing(pos, n, kz);
  for (let i = 0; i < pos.length; i++) pos[i] *= s;
  return s;
}

/** Lifts a formation so its lowest drone hovers at `floor` metres. */
function lift(pos, floor) {
  let lo = Infinity;
  for (let i = 2; i < pos.length; i += 3) lo = Math.min(lo, pos[i]);
  for (let i = 2; i < pos.length; i += 3) pos[i] += floor - lo;
}

function centreDepth(pos) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
  for (let i = 1; i < pos.length; i += 3) pos[i] -= (lo + hi) / 2;
}

/** Launch pads. 2027 is prime, so the last row is always short. */
export function pads(n, { spacing, floor = 0 }) {
  const cols = Math.ceil(Math.sqrt(n * 1.6)), rows = Math.ceil(n / cols);
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = ((i % cols) - (cols - 1) / 2) * spacing * 1.0005;
    pos[i * 3 + 1] = (Math.floor(i / cols) - (rows - 1) / 2) * spacing * 1.0005;
    pos[i * 3 + 2] = floor;
    col.set([0.4, 0.5, 0.74], i * 3);
  }
  return { pos, col };
}

const PALETTES = {
  // Colours fade across the width; the last stop warms the lower edge.
  old: [[0.42, 0.62, 1], [0.78, 0.88, 1]],
  gold: [[1, 0.42, 0.1], [1, 0.74, 0.3]],
  wish: [[1, 0.3, 0.22], [1, 0.72, 0.3], [1, 0.92, 0.72]],
  clock: [[1, 0.86, 0.62], [1, 0.7, 0.38]],
};

function ramp(stops, t) {
  const f = clamp01(t) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(f));
  return mix(stops[k], stops[k + 1], f - k);
}

/**
 * How much a step up the text plane counts as clearance when height is worth
 * `kz`. Leaning the plane back turns stacking into depth, so nobody hovers right
 * in the downwash of the drone above.
 */
export const planeSquash = (kz, lean = 0) => Math.hypot(Math.sin(lean), kz * Math.cos(lean));

/** Text or any other bitmap, facing the audience, upright or leaning back. */
export function fromMask(mask, n, { spacing, floor = 30, kz = 1, lean = 0, palette = 'gold' }) {
  const pts = sampleMask(mask.data, mask.w, mask.h, n);
  if (!pts) return null;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, pts.x[i]); x1 = Math.max(x1, pts.x[i]);
    y0 = Math.min(y0, pts.y[i]); y1 = Math.max(y1, pts.y[i]);
  }
  for (let i = 0; i < n; i++) {
    pos[i * 3] = pts.x[i] - (x0 + x1) / 2;
    const up = (y1 - pts.y[i]) / planeSquash(kz, lean);
    pos[i * 3 + 1] = up * Math.sin(lean);
    pos[i * 3 + 2] = up * Math.cos(lean);
    const u = (pts.x[i] - x0) / Math.max(1, x1 - x0), v = (pts.y[i] - y0) / Math.max(1, y1 - y0);
    col.set(ramp(PALETTES[palette], u * 0.75 + (1 - v) * 0.25), i * 3);
  }
  fit(pos, n, spacing, kz);
  lift(pos, floor);
  centreDepth(pos);
  return { pos, col };
}

/** The first sun: an even sphere, deep red at the bottom, gold at the top. */
export function sun(n, { spacing, floor = 6, kz = 1, grow = 1 }) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - z * z), a = i * golden;
    pos.set([r * Math.cos(a), r * Math.sin(a), z], i * 3);
    nor.set([r * Math.cos(a), r * Math.sin(a), z], i * 3);
    col.set(ramp([[1, 0.12, 0.05], [1, 0.36, 0.08], [1, 0.72, 0.28]], (z + 1) / 2), i * 3);
  }
  fit(pos, n, spacing * grow, kz);
  lift(pos, floor);
  return { pos, col, nor };
}

/** A level ring, for fleets too small to draw anything finer. */
export function halo(n, { spacing, floor = 1, palette = 'gold' }) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const r = (spacing * 1.0005) / (2 * Math.sin(Math.PI / Math.max(2, n)));
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pos.set([r * Math.cos(a), r * Math.sin(a), floor], i * 3);
    col.set(ramp(PALETTES[palette], (Math.sin(a) + 1) / 2), i * 3);
  }
  return { pos, col };
}

// ---------------------------------------------------------------- the sheep

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * 2027 is the year of the red sheep. The body is a union of soft blobs; only
 * points on the outer surface survive, so the drones form a hollow shell.
 */
function sheepParts() {
  const wool = [];
  const rand = rng(11);
  // Fleece: puffs spread over an ellipsoid.
  const golden = Math.PI * (3 - Math.sqrt(5)), puffs = 46;
  for (let i = 0; i < puffs; i++) {
    const z = 1 - (2 * (i + 0.5)) / puffs, r = Math.sqrt(1 - z * z), a = i * golden;
    wool.push({ c: [r * Math.cos(a) * 1.18, r * Math.sin(a) * 0.72, 2.05 + z * 0.74], r: [0.34 + rand() * 0.05] });
  }
  wool.push({ c: [0, 0, 2.05], r: [1.28, 0.82, 0.84] });
  for (const [x, y, z] of [[1.42, 0, 3.02], [1.3, 0.2, 2.94], [1.3, -0.2, 2.94], [1.58, 0.14, 3], [1.58, -0.14, 3]]) wool.push({ c: [x, y, z], r: [0.24] });
  wool.push({ c: [-1.52, 0, 2.3], r: [0.27] });
  const parts = wool.map((b) => ({ ...b, kind: 'wool' }));
  parts.push({ c: [1.66, 0, 2.62], r: [0.36, 0.3, 0.42], kind: 'face' }, { c: [1.92, 0, 2.42], r: [0.25, 0.21, 0.22], kind: 'face' });
  for (const s of [1, -1]) parts.push({ c: [1.38, s * 0.58, 2.62], r: [0.13, 0.28, 0.1], kind: 'face' });
  for (const [x, y] of [[0.72, 0.36], [0.72, -0.36], [-0.72, 0.36], [-0.72, -0.36]])
    for (let k = 0; k < 7; k++) parts.push({ c: [x, y, 0.16 + k * 0.17], r: [k === 0 ? 0.19 : 0.15], kind: k === 0 ? 'hoof' : 'leg' });
  // Curled horns: a tapering spiral on each side of the head.
  for (const s of [1, -1]) for (let k = 0; k < 22; k++) {
    const t = k / 21, a = 1.9 + t * 5.2, q = 0.44 - t * 0.27;
    parts.push({ c: [1.36 + Math.cos(a) * q * 1.05, s * (0.42 + t * 0.34), 2.78 + Math.sin(a) * q], r: [0.13 - t * 0.055], kind: 'horn' });
  }
  return parts;
}

const SHEEP_COLOURS = {
  wool: [[0.95, 0.1, 0.08], [1, 0.34, 0.26]],
  face: [[1, 0.86, 0.72], [1, 0.95, 0.88]],
  leg: [[1, 0.78, 0.6], [1, 0.86, 0.7]],
  hoof: [[0.9, 0.45, 0.2], [1, 0.55, 0.25]],
  horn: [[1, 0.62, 0.14], [1, 0.82, 0.36]],
};
// Features that carry the likeness get more drones per square metre.
const DETAIL = { wool: 1, face: 2.2, leg: 1.5, hoof: 1.8, horn: 3.2 };

export function sheep(n, { spacing, floor = 24, kz = 1 }) {
  const parts = sheepParts();
  const rand = rng(5);
  const depth = (p, b) => { const r = b.r.length === 3 ? b.r : [b.r[0], b.r[0], b.r[0]]; const d = sub(p, b.c); return Math.hypot(d[0] / r[0], d[1] / r[1], d[2] / r[2]); };
  const candidates = [];
  for (const b of parts) {
    const r = b.r.length === 3 ? b.r : [b.r[0], b.r[0], b.r[0]];
    const count = Math.ceil(2200 * (r[0] * r[1] + r[1] * r[2] + r[0] * r[2]));
    for (let k = 0; k < count; k++) {
      const u = unit([rand() - 0.5, rand() - 0.5, rand() - 0.5]);
      const p = [b.c[0] + u[0] * r[0], b.c[1] + u[1] * r[1], b.c[2] + u[2] * r[2]];
      if (parts.some((o) => o !== b && depth(p, o) < 0.985)) continue;
      const nor = unit([u[0] / r[0], u[1] / r[1], u[2] / r[2]]);
      candidates.push({ p, nor, kind: b.kind, shade: (u[2] + 1) / 2 });
    }
  }
  // Detail is bought by stretching space locally: select in groups, each with
  // its own share of the fleet, then check the spacing across groups.
  const weight = {};
  for (const c of candidates) weight[c.kind] = (weight[c.kind] || 0) + DETAIL[c.kind];
  const total = Object.values(weight).reduce((a, b) => a + b, 0);
  const kinds = Object.keys(weight);
  let left = n;
  const chosen = [];
  kinds.forEach((kind, i) => {
    const share = i === kinds.length - 1 ? left : Math.min(left, Math.round((n * weight[kind]) / total));
    left -= share;
    if (share > 0) chosen.push(...pickSpaced(candidates.filter((c) => c.kind === kind), share, 3 + i));
  });
  separate(chosen);

  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  chosen.forEach((c, i) => {
    pos.set([c.p[0], c.p[1], c.p[2] / kz], i * 3);
    nor.set(c.nor, i * 3);
    const [lo, hi] = SHEEP_COLOURS[c.kind];
    // The eyes are drones with their lights turned down.
    const eye = c.kind === 'face' && len(sub(c.p, [1.9, Math.sign(c.p[1]) * 0.25, 2.7])) < 0.125;
    col.set(eye ? [0.16, 0.05, 0.04] : mix(lo, hi, c.shade), i * 3);
  });
  fit(pos, n, spacing, kz);
  lift(pos, floor);
  return { pos, col, nor };
}

/** Relaxes pairs that ended up too close where two groups meet. */
function separate(pts) {
  const n = pts.length;
  const gaps = [];
  for (let i = 0; i < n; i += 7) {
    let m = Infinity;
    for (let j = 0; j < n; j++) if (j !== i) m = Math.min(m, len(sub(pts[i].p, pts[j].p)));
    gaps.push(m);
  }
  gaps.sort((a, b) => a - b);
  const want = gaps[Math.floor(gaps.length * 0.45)];
  for (let it = 0; it < 24; it++) {
    let moved = false;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const p = pts[i].p, q = pts[j].p, dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
      const dd = dx * dx + dy * dy + dz * dz;
      if (dd >= want * want) continue;
      const d = Math.sqrt(dd) || 1e-6, f = ((want - d) / d) * 0.5;
      p[0] -= dx * f; p[1] -= dy * f; p[2] -= dz * f; q[0] += dx * f; q[1] += dy * f; q[2] += dz * f;
      moved = true;
    }
    if (!moved) break;
  }
}
