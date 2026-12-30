import test from 'node:test';
import assert from 'node:assert/strict';
import { direction, LOOK_AZIMUTH, SUNRISE } from '../src/render/ephemeris.js';

const D = 180 / Math.PI;
const altAz = (name, hour) => {
  const [x, y, z] = direction(name, hour);
  return [Math.asin(z) * D, (LOOK_AZIMUTH + Math.atan2(x, y) * D + 360) % 360];
};
// Reference values from astronomy-engine 2.x for 35.3598 N, 129.3606 E.
const near = (a, b, tol) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

test('planets and moon stand where they will on 1 January 2027', () => {
  for (const [name, hour, alt, az] of [
    ['mars', 0, 24.0, 93.6], ['jupiter', 0, 36.5, 99.6], ['moon', 2, 5.4, 109.9], ['moon', 4, 25.6, 130.8],
    ['venus', 4, 1.6, 109.8], ['venus', 6, 22.5, 130.1], ['sun', 6, -17.6, 105.9],
  ]) { const [a, z] = altAz(name, hour); near(a, alt, 0.5); near(z, az, 0.5); }
});

test('the sun breaks the horizon at 07:31 KST, dead ahead', () => {
  const [before] = altAz('sun', SUNRISE - 0.1), [at, az] = altAz('sun', SUNRISE), radius = 0.267;
  assert.ok(before + radius < 0);
  near(at + radius, 0, 0.12);
  near(az, LOOK_AZIMUTH, 1);
});
