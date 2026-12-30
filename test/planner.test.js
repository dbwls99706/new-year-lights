import test from 'node:test';
import assert from 'node:assert/strict';
import { assign, assignRandomly } from '../src/planner/assign.js';
import { certify, minSpacing } from '../src/planner/certificate.js';
import { beta, dBeta, ddBeta, PEAK_A, PEAK_V } from '../src/planner/timing.js';
import { outdoor, planShow, positionsAt } from '../src/planner/show.js';
import { sheep, sun } from '../src/formations/shapes.js';
import { solveAssignment, squaredCosts } from './exact-solver.js';
import { pick, scatter, testMask } from './helpers.js';

const N = 2027, OUTDOOR = outdoor(N);

test('2027 is prime, so no launch grid is ever full', () => {
  for (let k = 2; k * k <= N; k++) assert.notEqual(N % k, 0);
});

test('exact reference solver agrees with brute force', () => {
  const perms = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
  for (let seed = 1; seed <= 25; seed++) {
    const n = 6, a = scatter(n, 0.2, [4, 4, 4], seed), b = scatter(n, 0.2, [4, 4, 4], seed + 500), c = squaredCosts(a, b, n);
    const cost = (p) => p.reduce((s, j, i) => s + c[i * n + j], 0);
    const best = Math.min(...perms([0, 1, 2, 3, 4, 5]).map(cost));
    assert.ok(Math.abs(cost([...solveAssignment(c, n)]) - best) < 1e-9);
  }
});

test('swap planner: a permutation nobody wants to change, near the optimum', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const n = 180, a = scatter(n, 1, [22, 22, 3], seed), b = scatter(n, 1, [40, 2, 20], seed + 90);
    const goal = assign(a, b, n), g = pick(b, goal, n);
    assert.equal(new Set(goal).size, n);
    assert.ok(certify(a, g, n).minDot >= -1e-6);
    const sum = (p) => { const q = pick(b, p, n); return a.reduce((s, v, i) => s + (v - q[i]) ** 2, 0); };
    const gap = sum(goal) / sum(solveAssignment(squaredCosts(a, b, n), n)) - 1;
    assert.ok(gap >= -1e-9 && gap < 0.03, `gap ${gap}`);
  }
});

test('separation never drops below spacing / sqrt(2), on 200 random problems', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const n = 40, a = scatter(n, 1, [9, 9, 9], seed), b = scatter(n, 1, [9, 9, 9], seed + 1000);
    const proof = certify(a, pick(b, assign(a, b, n), n), n, { spacing: 1 });
    assert.ok(proof.minSeparation >= Math.SQRT1_2 - 1e-9, `seed ${seed}: ${proof.minSeparation}`);
  }
});

test('the closed-form certificate matches brute-force simulation', () => {
  const n = 60, a = scatter(n, 1, [10, 10, 6], 3), b = scatter(n, 1, [10, 10, 6], 4), g = pick(b, assignRandomly(n, 5), n);
  const proof = certify(a, g, n);
  let seen = Infinity;
  for (let s = 0; s <= 4000; s++) seen = Math.min(seen, minSpacing(a.map((v, i) => v + (g[i] - v) * (s / 4000)), n));
  assert.ok(seen >= proof.minSeparation - 1e-9 && seen - proof.minSeparation < 2e-3);
});

test('downwash margin: the same bound holds with height squashed', () => {
  const n = 60, kz = 0.5;
  const squash = (p) => p.map((v, i) => (i % 3 === 2 ? v / kz : v));
  const a = squash(scatter(n, 1, [9, 9, 5], 8)), b = squash(scatter(n, 1, [9, 9, 5], 9));
  const proof = certify(a, pick(b, assign(a, b, n, kz), n), n, { kz, spacing: 1 });
  assert.ok(proof.minSeparation >= Math.SQRT1_2 - 1e-9);
});

test('timing law starts and stops at rest and has the stated peaks', () => {
  assert.equal(beta(0), 0); assert.ok(Math.abs(beta(1) - 1) < 1e-12);
  let v = 0, a = 0;
  for (let i = 0; i <= 1e5; i++) { v = Math.max(v, dBeta(i / 1e5)); a = Math.max(a, Math.abs(ddBeta(i / 1e5))); }
  assert.ok(Math.abs(v - PEAK_V) < 1e-6); assert.ok(Math.abs(a - PEAK_A) < 1e-6);
});

test('formations hold exactly 2,027 drones at the required spacing', () => {
  for (const f of [sheep(N, { spacing: 1.5 }), sun(N, { spacing: 1.5 })]) {
    assert.equal(f.pos.length, N * 3);
    assert.ok(minSpacing(f.pos, N) >= 1.5);
  }
});

test('a full 2,027-drone show stays safe and inside its speed limits', () => {
  const view = { aspect: 16 / 9, t: 0.43, horizon: 0.46 };
  const show = planShow([
    { id: 'pads', shape: { kind: 'pads' } },
    { id: 'text', shape: { kind: 'mask', mask: testMask() }, hold: 4 },
    { id: 'sheep', shape: { kind: 'sheep', grow: 1.3 }, motion: { from: -0.4, turn: 4 } },
    { id: 'sun', shape: { kind: 'sun', grow: 1.5 }, motion: { turn: 1, rise: 20 } },
  ], OUTDOOR, view);
  assert.equal(show.proof.collisions, 0);
  assert.equal(show.proof.pairs, 3 * 2053351);
  assert.ok(show.proof.minSeparation >= show.proof.guaranteed - 1e-3);
  assert.ok(show.proof.vmax <= OUTDOOR.vmax + 1e-6);

  // Fly it: measure real speed, separation and ground clearance along the way.
  const dt = 0.05;
  let prev = positionsAt(show, 0), top = 0, low = Infinity;
  for (let t = dt; t < show.duration; t += dt) {
    const p = positionsAt(show, t);
    for (let i = 0; i < N * 3; i += 3) {
      top = Math.max(top, Math.hypot(p[i] - prev[i], p[i + 1] - prev[i + 1], p[i + 2] - prev[i + 2]) / dt);
      low = Math.min(low, p[i + 2]);
    }
    prev = p;
  }
  assert.ok(top <= OUTDOOR.vmax * 1.001, `speed ${top}`);
  assert.ok(low >= -1e-6);
  for (let k = 0; k <= 40; k++) assert.ok(minSpacing(positionsAt(show, (show.duration * k) / 40), N) >= show.proof.guaranteed - 1e-3);
});

test('without the planner, drones do collide', () => {
  const n = 400, a = scatter(n, 1, [30, 30, 2], 1), b = scatter(n, 1, [50, 1, 30], 2);
  assert.ok(certify(a, pick(b, assignRandomly(n, 1), n), n, { collideAt: 1 / 3 }).collisions > 50);
});
