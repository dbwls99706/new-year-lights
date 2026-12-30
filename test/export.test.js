import test from 'node:test';
import assert from 'node:assert/strict';
import { evalPieces, MAX_PIECES, piecesFor } from '../src/export/polynomials.js';
import { crazyswarmPackage, summarise, trajectoryCsv } from '../src/export/package.js';
import { crc32 } from '../src/export/zip.js';
import { planShow, positionsAt } from '../src/planner/show.js';
import { labSteps, LAB } from '../src/planner/programme.js';
import { testMask } from './helpers.js';

const fleet = { ...LAB, n: 20 };
const show = planShow(labSteps([testMask(), testMask()], fleet), fleet, null);

test('exported polynomials reproduce the planned flight', () => {
  let worst = 0;
  for (let i = 0; i < fleet.n; i += 3) {
    const pieces = piecesFor(show, i);
    for (let k = 0; k <= 600; k++) {
      const t = (show.duration * k) / 600, a = evalPieces(pieces, t), b = positionsAt(show, t);
      worst = Math.max(worst, Math.hypot(a[0] - b[i * 3], a[1] - b[i * 3 + 1], a[2] - b[i * 3 + 2]));
    }
  }
  assert.ok(worst < 0.002, `worst error ${worst} m`);
});

test('a show fits in Crazyflie trajectory memory and returns to its pads', () => {
  assert.ok(piecesFor(show, 0).length <= MAX_PIECES);
  const a = positionsAt(show, 0), z = positionsAt(show, show.duration);
  // Drones are interchangeable: every pad is taken again, not always by its owner.
  const key = (p, i) => `${p[i * 3].toFixed(2)},${p[i * 3 + 1].toFixed(2)}`;
  const pads = new Set(Array.from({ length: fleet.n }, (_, i) => key(a, i)));
  for (let i = 0; i < fleet.n; i++) assert.ok(pads.has(key(z, i)));
});

test('csv layout: 33 numeric columns, coefficients in ascending order', () => {
  const [head, first] = trajectoryCsv(piecesFor(show, 0)).split('\n');
  assert.equal(head.split(',').length, 33);
  assert.equal(first.split(',').length, 33);
  assert.ok(first.split(',').every((v) => Number.isFinite(Number(v))));
});

test('package is a readable zip', async () => {
  const bytes = new Uint8Array(await (await crazyswarmPackage(show, '2027')).arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 3, 4]);
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.ok(summarise(show).minSeparation >= fleet.spacing / Math.SQRT2 - 1e-6);
});
