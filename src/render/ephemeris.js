// The real sky over Ganjeolgot, Ulsan: where the first sunrise of 2027 reaches
// mainland Korea, at 07:31 KST. Coordinates of date, computed with
// astronomy-engine and checked in test/sky.test.js.

export const SITE = { lat: 35.3598, lon: 129.3606 };
/** The camera looks straight at the point where the sun will rise. */
export const LOOK_AZIMUTH = 118;
export const SUNRISE = 7.523; // hours after midnight, KST

// Local sidereal time at 00:00 KST, 1 January 2027, and its rate per clock hour.
const LST0 = 6.2944, LST_RATE = 1.0027379;

const D = Math.PI / 180;

// [right ascension h, declination deg] at 0h, and the drift per hour.
const BODIES = {
  sun: [18.7205, -23.07, 0.00307, 0.0032],
  moon: [13.1735, -12.31, 0.0236, -0.255],
  venus: [15.4445, -15.29, 0.00218, -0.0085],
  mars: [10.842, 10.9, 0.0002, 0],
  jupiter: [9.935, 13.57, -0.0001, 0],
};

export const PLANETS = [
  { name: 'venus', mag: -4.6, color: [1, 0.97, 0.88] },
  { name: 'jupiter', mag: -2.4, color: [1, 0.93, 0.8] },
  { name: 'mars', mag: -0.1, color: [1, 0.62, 0.38] },
];

/**
 * Column-major 3x3 matrix taking equatorial unit vectors to world axes
 * (x right, y into the screen, z up) at `hour` after midnight KST.
 */
export function skyMatrix(hour) {
  const lst = (LST0 + LST_RATE * hour) * 15 * D, lat = SITE.lat * D, az = LOOK_AZIMUTH * D;
  const sl = Math.sin(lst), cl = Math.cos(lst), sp = Math.sin(lat), cp = Math.cos(lat);
  const east = [-sl, cl, 0];
  const north = [-sp * cl, -sp * sl, cp];
  const up = [cp * cl, cp * sl, sp];
  // Forward is (sin az) east + (cos az) north; right is 90 degrees clockwise.
  const fwd = east.map((e, i) => Math.sin(az) * e + Math.cos(az) * north[i]);
  const right = east.map((e, i) => Math.cos(az) * e - Math.sin(az) * north[i]);
  return new Float32Array([right[0], fwd[0], up[0], right[1], fwd[1], up[1], right[2], fwd[2], up[2]]);
}

export function equatorial(name, hour) {
  const [ra, dec, dra, ddec] = BODIES[name];
  const a = (ra + dra * hour) * 15 * D, d = (dec + ddec * hour) * D;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/** World direction of a body: x right, y into the screen, z up. */
export function direction(name, hour) {
  const m = skyMatrix(hour), e = equatorial(name, hour);
  const d = [0, 1, 2].map((r) => m[r] * e[0] + m[3 + r] * e[1] + m[6 + r] * e[2]);
  // Refraction lifts everything near the horizon by about half a degree. It is
  // why the sun is seen before it is geometrically there.
  const alt = Math.asin(d[2]) / D;
  if (alt < -2) return d;
  const seen = (alt + 1.02 / 60 / Math.tan((alt + 10.3 / (alt + 5.11)) * D)) * D, k = Math.cos(seen) / Math.hypot(d[0], d[1]);
  return [d[0] * k, d[1] * k, Math.sin(seen)];
}
