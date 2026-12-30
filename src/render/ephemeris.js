// The real sky over Ganjeolgot, Ulsan, on New Year's Day of any year. It is one
// of the first places on the Korean mainland to see the sun, around 07:31 KST.
//
// Low-precision orbits after Paul Schlyter, "Computing planetary positions".
// Good to a few arc minutes, checked against astronomy-engine in test/sky.test.js.

export const SITE = { lat: 35.3598, lon: 129.3606 };
/** The camera looks straight at the point where the sun will rise. */
export const LOOK_AZIMUTH = 118;
export const SUNRISE = 7.523; // hours after midnight, KST; varies by under a minute between years

const D = Math.PI / 180, { sin, cos, sqrt, atan2, asin, hypot } = Math;
export const PLANETS = ['venus', 'jupiter', 'mars'];

let midnight = 0; // days since 2000 January 0.0 UT, at 00:00 KST on 1 January

export function setNight(year) { midnight = (Date.UTC(year, 0, 1) - 9 * 3600e3 - Date.UTC(1999, 11, 31)) / 864e5; }
setNight(2027);

const ORBITS = { // N, i, w, a, e, M at epoch, with daily rates where they matter
  venus: [76.6799, 2.4659e-5, 3.3946, 54.891, 1.38374e-5, 0.72333, 0.006773, 48.0052, 1.6021302244],
  mars: [49.5574, 2.11081e-5, 1.8497, 286.5016, 2.92961e-5, 1.523688, 0.093405, 18.6021, 0.5240207766],
  jupiter: [100.4542, 2.76854e-5, 1.303, 273.8777, 1.64505e-5, 5.20256, 0.048498, 19.895, 0.0830853001],
};

function kepler(M, e) { let E = M + e * sin(M) * (1 + e * cos(M)); for (let k = 0; k < 5; k++) E -= (E - e * sin(E) - M) / (1 - e * cos(E)); return E; }

/** Rectangular ecliptic coordinates on an orbit. */
function onOrbit(N, i, w, a, e, M) {
  const E = kepler(M, e), x = a * (cos(E) - e), y = a * sqrt(1 - e * e) * sin(E), r = hypot(x, y), u = atan2(y, x) + w;
  return [r * (cos(N) * cos(u) - sin(N) * sin(u) * cos(i)), r * (sin(N) * cos(u) + cos(N) * sin(u) * cos(i)), r * sin(u) * sin(i), r];
}

const sunAt = (d) => {
  const w = (282.9404 + 4.70935e-5 * d) * D, M = (356.047 + 0.9856002585 * d) * D;
  return { p: onOrbit(0, 0, w, 1, 0.016709 - 1.151e-9 * d, M), M, w };
};

function moonAt(d, sun) {
  const N = (125.1228 - 0.0529538083 * d) * D, w = (318.0634 + 0.1643573223 * d) * D, M = (115.3654 + 13.0649929509 * d) * D;
  const [x, y, z, r0] = onOrbit(N, 5.1454 * D, w, 60.2666, 0.0549, M);
  const Ms = sun.M, Lm = N + w + M, Dm = Lm - (sun.w + Ms), F = Lm - N;
  const lon = atan2(y, x) + D * (-1.274 * sin(M - 2 * Dm) + 0.658 * sin(2 * Dm) - 0.186 * sin(Ms) - 0.059 * sin(2 * M - 2 * Dm)
    - 0.057 * sin(M - 2 * Dm + Ms) + 0.053 * sin(M + 2 * Dm) + 0.046 * sin(2 * Dm - Ms) + 0.041 * sin(M - Ms) - 0.035 * sin(Dm)
    - 0.031 * sin(M + Ms) - 0.015 * sin(2 * F - 2 * Dm) + 0.011 * sin(M - 4 * Dm));
  const lat = asin(z / r0) + D * (-0.173 * sin(F - 2 * Dm) - 0.055 * sin(M - F - 2 * Dm) - 0.046 * sin(M + F - 2 * Dm) + 0.033 * sin(F + 2 * Dm) + 0.017 * sin(2 * M + F));
  const r = r0 - 0.58 * cos(M - 2 * Dm) - 0.46 * cos(2 * Dm);
  return [r * cos(lon) * cos(lat), r * sin(lon) * cos(lat), r * sin(lat), r];
}

/** Unit vector in equatorial axes, plus distances for brightness. */
function locate(name, hour) {
  const d = midnight + hour / 24, sun = sunAt(d), ecl = (23.4393 - 3.563e-7 * d) * D;
  let v, helio = 1;
  if (name === 'sun') v = sun.p;
  else if (name === 'moon') v = moonAt(d, sun);
  else {
    const [N, dN, i, w, dw, a, e, M, dM] = ORBITS[name];
    const h = onOrbit((N + dN * d) * D, i * D, (w + dw * d) * D, a, e, (M + dM * d) * D);
    helio = h[3]; v = [h[0] + sun.p[0], h[1] + sun.p[1], h[2]];
  }
  const r = hypot(v[0], v[1], v[2]);
  return { u: [v[0] / r, (v[1] * cos(ecl) - v[2] * sin(ecl)) / r, (v[1] * sin(ecl) + v[2] * cos(ecl)) / r], r, helio, sunDistance: sun.p[3] };
}

export const equatorial = (name, hour) => locate(name, hour).u;

/** Apparent magnitude of a planet. */
export function magnitude(name, hour) {
  const { r, helio: h, sunDistance: s } = locate(name, hour), FV = Math.acos((h * h + r * r - s * s) / (2 * h * r)) / D, base = 5 * Math.log10(h * r);
  if (name === 'venus') return -4.34 + base + 0.013 * FV + 4.2e-7 * FV ** 3;
  return name === 'mars' ? -1.51 + base + 0.016 * FV : -9.25 + base + 0.014 * FV;
}

/**
 * Column-major 3x3 matrix taking equatorial unit vectors to world axes
 * (x right, y into the screen, z up) at `hour` after midnight KST.
 */
export function skyMatrix(hour) {
  // Days since J2000.0, which is 1.5 days after the epoch the orbits use.
  const gmst = 18.697374558 + 24.06570982441908 * (midnight + hour / 24 - 1.5);
  const lst = ((((gmst + SITE.lon / 15) % 24) + 24) % 24) * 15 * D, lat = SITE.lat * D, az = LOOK_AZIMUTH * D;
  const sl = sin(lst), cl = cos(lst), sp = sin(lat), cp = cos(lat);
  const east = [-sl, cl, 0], north = [-sp * cl, -sp * sl, cp], up = [cp * cl, cp * sl, sp];
  // Forward is (sin az) east + (cos az) north; right is 90 degrees clockwise.
  const fwd = east.map((e, i) => sin(az) * e + cos(az) * north[i]);
  const right = east.map((e, i) => cos(az) * e - sin(az) * north[i]);
  return new Float32Array([right[0], fwd[0], up[0], right[1], fwd[1], up[1], right[2], fwd[2], up[2]]);
}

/** World direction of a body as seen from the shore. */
export function direction(name, hour) {
  const m = skyMatrix(hour), { u, r } = locate(name, hour);
  const d = [0, 1, 2].map((k) => m[k] * u[0] + m[3 + k] * u[1] + m[6 + k] * u[2]);
  let alt = asin(d[2]) / D;
  // The moon is close enough that standing on the surface matters.
  if (name === 'moon') alt -= asin(1 / r) * cos(alt * D) / D;
  // Refraction lifts everything near the horizon by about half a degree. It is
  // why the sun is seen before it is geometrically there.
  // Below -2 degrees the formula breaks down, so it fades out unseen.
  const near = Math.max(alt, -2), fade = Math.min(1, Math.max(0, (alt + 6) / 4));
  alt += (fade * 1.02) / 60 / Math.tan((near + 10.3 / (near + 5.11)) * D);
  const k = cos(alt * D) / hypot(d[0], d[1]);
  return [d[0] * k, d[1] * k, sin(alt * D)];
}
