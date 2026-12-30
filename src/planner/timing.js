// Minimum-snap, rest-to-rest timing law. A 7th-order polynomial that starts and
// ends with zero velocity, acceleration and jerk, so it is flyable as is and
// matches the polynomial format Crazyflie firmware evaluates on board.

export const beta = (s) => { const q = s * s; return q * q * (35 + s * (-84 + s * (70 - 20 * s))); };
export const dBeta = (s) => { const r = s * (1 - s); return 140 * r * r * r; };
export const ddBeta = (s) => { const r = s * (1 - s); return 420 * r * r * (1 - 2 * s); };
export const dddBeta = (s) => { const r = s * (1 - s); return 840 * r * (1 - 2 * s) * (1 - 2 * s) - 840 * r * r; };

/** Peak of dBeta (at s = 1/2) and of |ddBeta|. */
export const PEAK_V = 35 / 16;
export const PEAK_A = (84 * Math.sqrt(5)) / 25;

/** Shortest duration that keeps a move of `distance` metres inside the limits. */
export function duration(distance, vmax, amax) {
  return Math.max((PEAK_V * distance) / vmax, Math.sqrt((PEAK_A * distance) / amax), 0.5);
}

/** Shortest duration for a rest-to-rest spin of `angle` rad at `radius` metres. */
export function spinDuration(angle, radius, vmax, amax) {
  const arc = Math.abs(angle) * radius;
  // Tangential and centripetal peaks do not coincide; adding them is conservative.
  const a = PEAK_A * arc + PEAK_V * PEAK_V * Math.abs(angle) * arc;
  return Math.max((PEAK_V * arc) / vmax, Math.sqrt(a / amax), 0.5);
}
