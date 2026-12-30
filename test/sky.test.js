import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { direction, LOOK_AZIMUTH, magnitude, setNight, SUNRISE } from '../src/render/ephemeris.js';

// Reference values from astronomy-engine 2.x for 35.3598 N, 129.3606 E:
// [body, hours after midnight KST, altitude, azimuth, magnitude].
const reference = JSON.parse(readFileSync(new URL('./sky-reference.json', import.meta.url)));
const D = 180 / Math.PI;
const altAz = (name, hour) => {
  const [x, y, z] = direction(name, hour);
  return [Math.asin(z) * D, (LOOK_AZIMUTH + Math.atan2(x, y) * D + 360) % 360];
};

for (const [year, { sunrise, rows }] of Object.entries(reference)) {
  test(`sun, moon and planets stand where they will on 1 January ${year}`, () => {
    setNight(+year);
    for (const [name, hour, alt, az, mag] of rows) {
      const [a, z] = altAz(name, hour), label = `${name} at ${hour}h: ${a.toFixed(2)}, ${z.toFixed(2)} vs ${alt}, ${az}`;
      assert.ok(Math.abs(a - alt) < 0.25, label);
      assert.ok(Math.abs(((z - az + 540) % 360) - 180) * Math.cos(alt / D) < 0.25, label);
      if (mag !== null) assert.ok(Math.abs(magnitude(name, hour) - mag) < 0.45, `${name} magnitude ${magnitude(name, hour)} vs ${mag}`);
    }
  });

  test(`the sun breaks the horizon dead ahead on 1 January ${year}`, () => {
    setNight(+year);
    assert.ok(Math.abs(sunrise - SUNRISE) < 1 / 60, `sunrise ${sunrise}`);
    const [alt, az] = altAz('sun', SUNRISE);
    assert.ok(Math.abs(alt + 0.267) < 0.12 && Math.abs(az - LOOK_AZIMUTH) < 1);
  });
}
