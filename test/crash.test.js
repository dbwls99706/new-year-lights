import test from 'node:test';
import assert from 'node:assert/strict';
import { AFLOAT, Crash, FALLING, FLYING } from '../src/app/crash.js';
import { minSpacing } from '../src/planner/certificate.js';
import { ANIMALS } from '../src/planner/programme.js';
import { outdoor, planStep, positionsAt } from '../src/planner/show.js';
import { testMask } from './helpers.js';

const showOf = (from, act, flight, fleet) => ({
  fleet, from, acts: [act], flights: [flight], duration: flight.duration + 1e6,
  segments: [{ kind: 'fly', act: 0, t0: 0, t1: flight.duration }, { kind: 'hold', act: 0, t0: flight.duration, t1: flight.duration + 1e6 }],
});
function run(show, options) {
  const c = new Crash(show, options);
  show.wreck = c;
  for (let t = 0; t < show.segments[0].t1 + 90 && !c.settled; t += 0.05) c.advance(t);
  return c;
}
const n = 700, fleet = outdoor(n), view = { aspect: 1.78, t: 0.43, horizon: 0.46, tall: 0.52, centre: 0.24 };
const text = planStep(null, { id: 'text', shape: { kind: 'mask', mask: testMask(), palette: 'wish' } }, fleet, view).act;
const flight = (random) => { const { act, flight: f } = planStep(text.end, { ...ANIMALS[2027], motion: null }, fleet, view, { random }); return showOf(text.end, act, f, fleet); };

test('a planned flight goes through the same crash test without a scratch', () => {
  const c = run(flight(false));
  assert.equal(c.down, 0);
  assert.ok(c.settled || c.t >= c.end);
});

test('without a plan drones come down, and take others with them', () => {
  const show = flight(true), c = run(show), count = (s) => c.state.filter((x) => x === s).length;
  assert.ok(c.down > n * 0.2, `${c.down} down`);
  assert.ok(c.chained > 0 && c.chained < c.down);
  assert.equal(count(FALLING), 0); assert.equal(count(AFLOAT), c.down); assert.equal(count(FLYING), n - c.down);
  // The rest are exactly where the plan wants them, the fallen on the water, far enough apart to take off.
  const now = positionsAt(show, c.t), afloat = [];
  delete show.wreck;
  const plan = positionsAt(show, c.t);
  for (let i = 0; i < n; i++) {
    if (c.state[i] === FLYING) for (let k = 0; k < 3; k++) assert.ok(Math.abs(now[i * 3 + k] - plan[i * 3 + k]) < 1e-3);
    else { assert.ok(now[i * 3 + 2] < 0.1); afloat.push(...now.subarray(i * 3, i * 3 + 3)); }
  }
  assert.ok(minSpacing(Float32Array.from(afloat), c.down, 1) > 0.9);
  assert.ok(now.every(Number.isFinite));
});

test('the same flight always crashes the same way', () => {
  const a = run(flight(true)), b = run(flight(true));
  assert.equal(a.down, b.down); assert.equal(a.chained, b.chained); assert.deepEqual(a.pos, b.pos);
});

test('a drone hovering below a collision is hit by the wreckage', () => {
  // Two meet head on at the middle of the leg; a column of others hangs underneath.
  const from = [-4, 0, 60, 4, 0, 60], to = [4, 0, 60, -4, 0, 60];
  for (let k = 0; k < 40; k++) for (const x of [-3, -1.5, 0, 1.5, 3]) for (const y of [-3, -1.5, 0, 1.5, 3]) { const p = [x * 1.02, y * 1.02, 54 - k]; from.push(...p); to.push(...p); }
  const m = from.length / 3, end = Float32Array.from(to), f = { ...outdoor(m), spacing: 1.5 };
  const c = run(showOf(Float32Array.from(from), { begin: end, end, pos: end, col: end, motion: null }, { duration: 8 }, f), { calm: true });
  assert.ok(c.state[0] === AFLOAT && c.state[1] === AFLOAT);
  assert.ok(c.chained > 0, 'nobody below was hit');
  assert.equal(c.down, c.chained + 2);
});
