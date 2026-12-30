import test from 'node:test';
import assert from 'node:assert/strict';
import { outdoor, planShow, planStep, planFrom, positionsAt } from '../src/planner/show.js';
import { ANIMALS } from '../src/planner/programme.js';
import { nearestPair, minSpacing } from '../src/planner/certificate.js';
import { scatter, testMask } from './helpers.js';

const view = { aspect: 16 / 9, t: 0.43, horizon: 0.46 }, fleet = outdoor(2027), n = fleet.n;
const text = { id: 'text', shape: { kind: 'mask', mask: testMask() }, hold: 4 };
const wide = { id: 'wide', shape: { kind: 'mask', mask: testMask(500, 110) }, hold: 4 };
const show = planShow([{ id: 'pads', shape: { kind: 'pads' } }, text, ANIMALS[2027], { id: 'sun', shape: { kind: 'sun', grow: 1.45 } }], fleet, view);

/** Where the drones are and how fast they move at show time t. */
function state(s, t, tau = 1) {
  const e = 1e-3, a = positionsAt(s, t - e), b = positionsAt(s, t + e);
  return { pos: positionsAt(s, t), vel: a.map((v, i) => (b[i] - v) / (2 * e)), tau };
}

test('bucketed nearest pair agrees with brute force', () => {
  for (let seed = 1; seed < 9; seed++) { const p = scatter(200, 0.5, [20, 20, 9], seed); assert.ok(Math.abs(nearestPair(p, 200, 3) - Math.min(3, minSpacing(p, 200))) < 1e-9); }
});

test('changing course mid-air: no jump, no jerk, nobody too close', () => {
  const cuts = [];
  for (const seg of show.segments) for (const u of [0.15, 0.5, 0.8]) if (seg.t1 - seg.t0 > 1) cuts.push(seg.t0 + (seg.t1 - seg.t0) * u);
  let worst = Infinity;
  for (const t of cuts) {
    const from = state(show, t), { act, flight } = planFrom(from, wide, fleet, view);
    const next = { fleet, from: from.pos, acts: [act], flights: [flight], segments: [{ kind: 'drift', act: 0, t0: 0, t1: flight.duration }, { kind: 'hold', act: 0, t0: flight.duration, t1: flight.duration + 4 }], duration: flight.duration + 4 };
    const p0 = positionsAt(next, 0), p1 = positionsAt(next, 0.02), end = positionsAt(next, flight.duration);
    let jump = 0, jerk = 0, miss = 0;
    for (let i = 0; i < n * 3; i++) {
      jump = Math.max(jump, Math.abs(p0[i] - from.pos[i]));
      jerk = Math.max(jerk, Math.abs((p1[i] - p0[i]) / 0.02 - from.vel[i]));
      miss = Math.max(miss, Math.abs(end[i] - act.begin[i]));
    }
    assert.ok(jump < 1e-4, `jump ${jump}`); assert.ok(jerk < 0.4, `velocity step ${jerk}`); assert.ok(miss < 1e-4);
    // Airframes are half a metre across.
    for (let k = 0; k <= 160; k++) worst = Math.min(worst, nearestPair(positionsAt(next, (flight.duration * k) / 160), n, 3));
  }
  console.log(`# closest approach over ${cuts.length} diversions: ${worst.toFixed(3)} m`);
  assert.ok(worst > 0.7, `worst ${worst}`);
});

test('one more drone joins the fleet without disturbing the others', () => {
  const a = planStep(null, text, fleet, view).act, more = outdoor(2028);
  const grow = (xyz) => { const p = new Float32Array(more.n * 3); p.set(a.pos); p.set(xyz, n * 3); return p; };
  const col = new Float32Array(more.n * 3).fill(1);
  const { act, flight } = planStep(grow([40, -20, 0]), { id: 'join', keep: true, camera: a.camera, shape: { kind: 'given', pos: grow([0, -22, 40]), col } }, more, view);
  assert.ok(flight.minSeparation >= 1.5 - 1e-3);
  assert.deepEqual([...act.end.slice(0, n * 3)], [...a.pos]);
  const next = planStep(act.end, wide, more, view);
  assert.equal(next.flight.pairs, (2028 * 2027) / 2);
  assert.ok(next.flight.minSeparation >= next.flight.guaranteed - 1e-3);
});
