import test from 'node:test';
import assert from 'node:assert/strict';
import { FLYING } from '../src/app/crash.js';
import { Controls, EASY, speedFor } from '../src/app/controls.js';
import { FAST, Flock, GENTLE } from '../src/app/flock.js';
import { minSpacing } from '../src/planner/certificate.js';
import { ANIMALS } from '../src/planner/programme.js';
import { outdoor, planStep, plannedAt, positionsAt } from '../src/planner/show.js';
import { testMask } from './helpers.js';

const n = 900, fleet = outdoor(n), view = { aspect: 1.78, t: 0.43, horizon: 0.36, tall: 0.52, centre: 0.25 }, FRAME = 1 / 60, RATE = 1.2;
const text = planStep(null, { id: 'text', shape: { kind: 'mask', mask: testMask(), palette: 'wish' } }, fleet, view).act;
const next = planStep(text.end, { ...ANIMALS[2027], motion: null }, fleet, view);
const hanging = () => ({ fleet, from: text.end, acts: [text], flights: [null], duration: 1e6, segments: [{ kind: 'hold', act: 0, t0: 0, t1: 1e6 }] });
const moving = () => { const T = next.flight.duration; return { fleet, from: text.end, acts: [next.act], flights: [next.flight], duration: 1e6, segments: [{ kind: 'fly', act: 0, t0: 0, t1: T }, { kind: 'hold', act: 0, t0: T, t1: 1e6 }] }; };
const others = (f, p) => { const out = []; for (let i = 0; i < n; i++) if (i !== f.pilot && f.state[i] === FLYING) out.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); return Float32Array.from(out); };

/** Flies drone `i` straight through the place of `through`, square on, from 40 m in front. */
function dash(f, i, through, speed, each) {
  f.take(i);
  for (let k = 0; k < 3; k++) { f.pos[i * 3 + k] = f.plan[through * 3 + k] - (k === 1 ? 40 : 0); f.vel[i * 3 + k] = 0; }
  let t = 0;
  for (let k = 0; k < (80 / speed + 1.5) / FRAME && f.flown; k++) { f.want = [0, speed, 0]; t += FRAME * RATE; f.advance(t, FRAME); each?.(t); }
  return t;
}
const settle = (f, t) => { let k = 0; while (!f.idle && k++ < 60 * 60) { t += FRAME * RATE; f.advance(t, FRAME); } return t; };

test('they make way for a gentle pilot, and keep clear of each other doing it', () => {
  for (const i of [40, 333, 700]) {
    const show = hanging(), f = new Flock(show, 0, { calm: true });
    let gap = 9, pilot = 9, wide = 0;
    dash(f, 5, i, GENTLE, (t) => {
      const p = positionsAt(show, t), o = others(f, p);
      gap = Math.min(gap, minSpacing(o, o.length / 3, 1));
      for (let j = 0; j < o.length; j += 3) pilot = Math.min(pilot, Math.hypot(o[j] - p[15], o[j + 1] - p[16], o[j + 2] - p[17]));
      for (let j = 0; j < n * 3; j++) wide = Math.max(wide, Math.abs(f.off[j]));
    });
    assert.equal(f.total, 0);
    assert.ok(pilot > 1.2, `the pilot came within ${pilot} m`);
    assert.ok(gap > 0.6, `two others came within ${gap} m`);
    assert.ok(wide > 0.8, 'nobody moved');
  }
});

test('they cannot make way for a reckless one, and those who fall come back', () => {
  const show = hanging(), f = new Flock(show, 0, { calm: true });
  let t = dash(f, 5, 333, FAST);
  assert.ok(!f.flown && f.total >= 2, `${f.total} down`);
  assert.ok(!f.idle && f.settled, 'the plan need not wait for the wreckage');
  f.release(); t = settle(f, t);
  assert.ok(f.idle, 'someone never came home');
  assert.equal(f.down, 0); assert.equal(f.wet, 0);
  const now = positionsAt(show, t), plan = plannedAt(show, t);
  for (let j = 0; j < n * 3; j++) assert.ok(Math.abs(now[j] - plan[j]) < 0.01);
});

test('hovering among drones on the move is safe', () => {
  for (const i of [100, 450, 800]) {
    const f = new Flock(moving(), 0, { calm: true });
    f.take(i);
    for (let t = 0; t < next.flight.duration + 2; t += FRAME * RATE) f.advance(t, FRAME);
    assert.equal(f.total, 0);
  }
});

test('the plan can change under a pilot without anybody jumping', () => {
  const show = hanging(), f = new Flock(show, 0, { calm: true });
  let t = 0, before = null, after = 0, worst = 0;
  f.take(200);
  const step = (s) => { f.want = [3, 7, 1]; f.advance(t, FRAME); const p = positionsAt(s, t); if (before) for (let j = 0; j < n * 3; j++) worst = Math.max(worst, Math.abs(p[j] - before[j])); before = p; };
  for (; t < 3; t += FRAME * RATE) step(show);
  const then = moving(); t = 0; f.follow(then, 0);
  for (; t < 6; t += FRAME * RATE) { step(then); after = f.pos[601]; }
  assert.ok(worst < 0.4, `${worst} m in one frame`);
  assert.ok(after > text.end[601] + 20, 'the pilot was taken along by the plan');
});

test('a slow frame rate flies the same way', () => {
  const at = (dt) => { const show = hanging(), f = new Flock(show, 0, { calm: true }); f.take(9); f.want = [4, 6, 0]; for (let k = 1; k * dt < 4.0001; k++) f.advance(k * dt * RATE, dt); return positionsAt(show, f.shown).slice(27, 30); };
  const a = at(1 / 120), b = at(1 / 20);
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(a[k] - b[k]) < 0.15, `${a} ${b}`);
});

test('keys, thumbs and a gamepad say the same thing', () => {
  const c = new Controls();
  c.key('KeyW', true, false); assert.deepEqual({ ...c.read([]) }, { ahead: EASY, side: 0, up: 0, turn: 0 });
  c.key('KeyD', true, false); let o = c.read([]); assert.ok(Math.abs(Math.hypot(o.ahead, o.side) - EASY) < 1e-9);
  c.key('KeyD', false, true); o = c.read([]); assert.equal(o.ahead, 1);
  c.reset();
  assert.equal(c.touch(1, 300, 500, 390), 1); assert.equal(c.touch(2, 320, 400, 390), -1); assert.equal(c.touch(3, 60, 500, 390), 0);
  c.drag(1, 300, 300); c.drag(3, 60, 300); o = c.read([]);
  assert.ok(o.ahead > 0.99 && o.up > 0.99 && Math.abs(o.side) + Math.abs(o.turn) < 1e-9);
  c.lift(1); c.lift(3); o = c.read([]); assert.ok(!o.ahead && !o.up);
  o = c.read([null, { connected: true, axes: [1, -1, 0, -1] }]); assert.ok(o.turn === 1 && o.up === 1 && o.ahead === 1);
  assert.equal(speedFor(EASY, GENTLE, FAST), GENTLE); assert.equal(speedFor(1, GENTLE, FAST), FAST); assert.equal(speedFor(0, GENTLE, FAST), 0);
});
