import { rng } from '../src/planner/sampling.js';

/** Random points no closer than `gap`, inside a box of the given size. */
export function scatter(n, gap, size, seed) {
  const r = rng(seed), p = [];
  for (let tries = 0; p.length < n && tries < 4e5; tries++) {
    const q = size.map((s) => r() * s);
    if (p.every((o) => (o[0] - q[0]) ** 2 + (o[1] - q[1]) ** 2 + (o[2] - q[2]) ** 2 >= gap * gap)) p.push(q);
  }
  if (p.length < n) throw new Error('box too small');
  return Float64Array.from(p.flat());
}

export const pick = (b, goal, n) => Float64Array.from({ length: n * 3 }, (_, i) => b[goal[(i / 3) | 0] * 3 + (i % 3)]);

/** A crude but honest bitmap: three thick bars and a disc. */
export function testMask(w = 420, h = 150) {
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const bar = x % 110 < 34 && x < 330, disc = (x - 370) ** 2 + (y - 75) ** 2 < 46 ** 2;
    if (bar || disc || (y > 60 && y < 84 && x < 330)) data[y * w + x] = 1;
  }
  return { data, w, h };
}
