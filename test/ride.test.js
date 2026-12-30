import test from 'node:test';
import assert from 'node:assert/strict';
import { Ride, projector } from '../src/app/ride.js';

// Three drones flying one straight leg together, two metres apart.
const from = Float32Array.from([0, 0, 40, 2, 0, 40, 0, 5, 47]), to = Float32Array.from([30, 0, 60, 32, 0, 60, 30, 5, 67]);
const show = {
  fleet: { n: 3, spacing: 1.5 }, from, duration: 14, flights: [{}],
  acts: [{ begin: to, end: to, pos: to, motion: null }],
  segments: [{ kind: 'fly', act: 0, t0: 0, t1: 10 }, { kind: 'hold', act: 0, t0: 10, t1: 14 }],
};
const shore = { sway: 0, distance: 190, t: 0.43, horizon: 0.46, aspect: 16 / 9 };
const col = Float32Array.from({ length: 9 }, () => 0.6), colours = { from: col, to: col, k: 1, dim: 1 };

test('the seat catches its drone, stays beside it and comes home', () => {
  const ride = new Ride();
  ride.read(show, 0); ride.board(0);
  let cam = null;
  for (let i = 0; i < 400; i++) cam = ride.update(0.02, show, i * 0.02, shore, 1, colours);
  const p = ride.at(0), d = Math.hypot(...cam.eye.map((v, k) => v - p[k]));
  assert.ok(d > 2 && d < 5, `camera ${d} m away`);
  assert.ok(Math.abs(ride.stats.nearest - 2) < 1e-4);
  assert.ok(ride.stats.speed > 0.5 && ride.stats.speed < 12);
  assert.equal(ride.bodies.count, 3);
  ride.leave();
  for (let i = 0; i < 250; i++) cam = ride.update(0.02, show, 12, shore, 1, colours);
  assert.equal(cam, null); assert.equal(ride.active, false);
});

test('a drone leans into its acceleration', () => {
  const ride = new Ride();
  ride.read(show, 2); ride.board(0);
  for (let i = 0; i < 300; i++) ride.update(0.02, show, 2, shore, 1, colours);
  const row = [...Array(ride.bodies.count).keys()].find((q) => ride.data[q * 10 + 9] === 0) * 10;
  assert.ok(ride.data[row + 3] > 0.2, 'speeding up along x tips the thrust that way');
  assert.ok(ride.data[row + 5] > 9.81, 'climbing takes more thrust than hovering');
});

test('picking finds the drone under the pointer', () => {
  const ride = new Ride(), cam = { eye: [0, -190, 7], yaw: 0, pitch: 0, t: 0.43, shift: 0.46 }, at = projector(cam, 16 / 9, 1600, 900);
  const [x, y] = at(2, 0, 40);
  assert.equal(ride.pick(from, at, x + 1, y - 1, 12), 1);
  assert.equal(ride.pick(from, at, 20, 20, 12), -1);
  // Level with the eye means on the horizon, which the lens pushes below the middle.
  assert.ok(Math.abs(at(0, 1e6, 7)[1] - (1 + 0.46) * 450) < 1e-6);
});
