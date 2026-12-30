// The people on the shore and the ground they stand on. Drawn once into a
// texture whenever the window changes shape:
//   alpha  the silhouette
//   green  how much of the light from the sky an edge catches
//   red    screens of phones held up to film
// Bodies are soft unions of tapered limbs, so coats and shoulders flow into each other.
import { rng } from '../planner/sampling.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Signed distance to a limb: a segment whose thickness runs from ra to rb. */
function limb(x, y, [ax, ay, ra, bx, by, rb]) {
  const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(x - ax - dx * t, y - ay - dy * t) - ra - (rb - ra) * t;
}
const blend = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// Everything below is in units of the person's own height, feet at 0, seen from
// behind, in winter: padded shoulders, coats that hang away from the body.
const ARMS = {
  down: (s) => [[s * 0.13, 0.765, 0.046, s * 0.168, 0.6, 0.042], [s * 0.168, 0.6, 0.042, s * 0.165, 0.46, 0.031]],
  pocket: (s) => [[s * 0.13, 0.765, 0.048, s * 0.19, 0.62, 0.044], [s * 0.19, 0.62, 0.043, s * 0.14, 0.5, 0.04]],
  point: (s) => [[s * 0.125, 0.768, 0.046, s * 0.235, 0.83, 0.04], [s * 0.235, 0.83, 0.038, s * 0.35, 0.925, 0.02]],
  film: (s) => [[s * 0.13, 0.765, 0.047, s * 0.178, 0.7, 0.042], [s * 0.178, 0.7, 0.04, s * 0.085, 0.865, 0.027]],
  carry: (s) => [[s * 0.13, 0.765, 0.047, s * 0.192, 0.655, 0.042], [s * 0.192, 0.655, 0.04, s * 0.09, 0.75, 0.03]],
  lift: (s) => [[s * 0.13, 0.765, 0.046, s * 0.205, 0.7, 0.041], [s * 0.205, 0.7, 0.04, s * 0.18, 0.885, 0.026]],
  wave: (s) => [[s * 0.125, 0.765, 0.045, s * 0.22, 0.83, 0.038], [s * 0.22, 0.83, 0.036, s * 0.235, 0.99, 0.024]],
  hold: (s, drop = 0) => [[s * 0.13, 0.765, 0.046, s * 0.178, 0.61, 0.041], [s * 0.178, 0.61, 0.04, s * 0.235, 0.475 - drop, 0.028]],
  round: (s, far = 0.3) => [[s * 0.125, 0.765, 0.046, s * 0.21, 0.72, 0.043], [s * 0.21, 0.72, 0.042, s * far, 0.735, 0.035]],
};

function standing({ coat = 0.4, wide = 1, hat, hair, scarf, stance = 0.058, left = 'down', right = 'down', reachL, reachR, legs = true } = {}) {
  const p = [], under = [], flare = 0.066 + 0.13 * (0.62 - coat); // a longer coat swings wider at the hem
  if (legs) for (const s of [-1, 1]) under.push([s * 0.046, 0.48, 0.056, s * stance * 0.96, 0.25, 0.04], [s * stance * 0.96, 0.25, 0.04, s * stance, 0.05, 0.029], [s * stance, 0.021, 0.022, s * (stance + 0.028), 0.018, 0.02]);
  for (const s of [-1, 1]) p.push([s * flare * wide, coat + 0.02, 0.05 * wide, s * 0.046 * wide, 0.6, 0.07 * wide], [s * 0.046 * wide, 0.6, 0.07 * wide, s * 0.064, 0.75, 0.064]);
  p.push([-flare * 0.6 * wide, coat + 0.03, 0.06, flare * 0.6 * wide, coat + 0.03, 0.06], [0, coat + 0.07, 0.1 * wide, 0, 0.72, 0.092]);
  p.push([-0.1, 0.778, 0.05, 0.1, 0.778, 0.05], [0, 0.8, 0.05, 0, 0.865, 0.034]);
  if (scarf) p.push([-0.034, 0.842, 0.04, 0.034, 0.842, 0.04]);
  p.push(...ARMS[left](-1, reachL), ...ARMS[right](1, reachR));
  const top = [[0, 0.918, 0.05, 0, 0.945, 0.054]];
  if (hair === 'long') top.push([0, 0.935, 0.061, 0, 0.8, 0.068]);
  if (hair === 'bob') top.push([0, 0.94, 0.063, 0, 0.888, 0.066]);
  if (hair === 'bun') top.push([0, 0.94, 0.058, 0, 0.92, 0.056], [0, 1.02, 0.028, 0, 1.024, 0.028]);
  if (hat === 'beanie') top.push([0, 0.95, 0.063, 0, 0.972, 0.054], [0, 1.045, 0.021, 0, 1.047, 0.021]);
  if (hat === 'hood') top.push([0, 0.865, 0.08, 0, 0.945, 0.064]);
  if (hat === 'brim') top.push([-0.085, 0.968, 0.009, 0.085, 0.968, 0.009], [0, 0.975, 0.054, 0, 0.99, 0.047]);
  return { parts: p, top, under };
}
/** Sitting on the ground, knees drawn up. */
const seated = ({ hair, hat, tilt = 0 } = {}) => {
  const top = [[tilt * 0.5, 0.56, 0.052, tilt * 0.75, 0.59, 0.054]];
  if (hair) top.push([tilt * 0.62, 0.575, 0.062, tilt * 0.3, 0.45, 0.07]);
  if (hat) top.push([tilt * 0.8, 0.6, 0.063, tilt * 0.9, 0.62, 0.054], [tilt * 1.05, 0.69, 0.02, tilt * 1.05, 0.692, 0.02]);
  return { parts: [[-0.09, 0.07, 0.085, 0.09, 0.07, 0.085], [-0.055, 0.1, 0.09, -0.06, 0.34, 0.078], [0.055, 0.1, 0.09, 0.06, 0.34, 0.078], [0, 0.12, 0.13, 0, 0.36, 0.09], [-0.095, 0.392, 0.05, 0.095, 0.392, 0.05], [0, 0.41, 0.05, tilt * 0.4, 0.5, 0.036],
    [-0.12, 0.38, 0.046, -0.175, 0.2, 0.042], [0.12, 0.38, 0.046, 0.175, 0.2, 0.042], [-0.175, 0.2, 0.042, -0.15, 0.07, 0.04], [0.175, 0.2, 0.042, 0.15, 0.07, 0.04]], top };
};
const dog = { parts: [[-0.13, 0.235, 0.066, 0.09, 0.245, 0.08], [0.11, 0.28, 0.06, 0.175, 0.37, 0.05], [-0.15, 0.19, 0.036, -0.175, 0.1, 0.02], [-0.175, 0.1, 0.02, -0.155, 0.02, 0.018], [-0.1, 0.19, 0.036, -0.105, 0.02, 0.018], [0.08, 0.2, 0.036, 0.082, 0.02, 0.018], [0.13, 0.2, 0.036, 0.135, 0.02, 0.018], [-0.185, 0.27, 0.026, -0.25, 0.37, 0.022], [-0.25, 0.37, 0.022, -0.225, 0.42, 0.013]],
  top: [[0.18, 0.415, 0.056, 0.26, 0.392, 0.028], [0.15, 0.465, 0.02, 0.125, 0.39, 0.024]] };

export function drawShore(width, height, { portrait, bank }) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d', { willReadFrequently: true });
  const rand = rng(portrait ? 5 : 12), n = 256;
  const table = Float32Array.from({ length: n * n }, rand);
  const noise = (x, y) => { // value noise that wraps
    const i = Math.floor(x), j = Math.floor(y), u = step(0, 1, x - i), v = step(0, 1, y - j), at = (a, b) => table[(((b % n) + n) % n) * n + (((a % n) + n) % n)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };

  // Low dunes, a little higher towards the sides.
  const ground = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const u = x / width, edge = Math.abs(u - 0.5) * 2, q = (x / height) * 2.1;
    ground[x] = height * (1 - bank * (1 + (portrait ? 0.06 : 0.34) * edge ** 2.4)) + height * 0.034 * (noise(q * 0.8, 3) - 0.5) + height * 0.012 * (noise(q * 3.1, 9) - 0.5) + height * 0.0036 * (noise(q * 19, 20) - 0.5);
  }
  const top = (x) => ground[clamp(Math.round(x), 0, width - 1)];

  // Beach grass, thickest at the sides.
  g.strokeStyle = '#000'; g.lineCap = 'round';
  const tufts = portrait ? 26 : 74;
  for (let k = 0; k < tufts; k++) {
    const side = rand() < 0.5 ? -1 : 1, x = width * (0.5 + side * (0.5 - 0.3 * rand() ** 2.1)), tall = height * (0.035 + 0.075 * rand()) * (portrait ? 0.6 : 1);
    for (let b = 0; b < 9; b++) {
      const bx = x + (rand() - 0.5) * height * 0.05, y = top(bx) + 3, lean = (rand() - 0.35) * tall * 0.95, h = tall * (0.5 + 0.5 * rand());
      g.lineWidth = height * 0.0028; g.beginPath(); g.moveTo(bx, y); g.quadraticCurveTo(bx + lean * 0.2, y - h * 0.7, bx + lean, y - h); g.stroke();
    }
  }
  const img = g.getImageData(0, 0, width, height), px = img.data;
  for (let i = 0; i < px.length; i += 4) px[i + 1] = px[i + 3] ? 150 : 0;

  for (let x = 0; x < width; x++) {
    const y0 = ground[x], from = Math.max(0, Math.floor(y0)), slope = (ground[Math.min(width - 1, x + 3)] - ground[Math.max(0, x - 3)]) / 6;
    for (let y = from; y < height; y++) {
      const i = (y * width + x) * 4, deep = (y - y0) / height, grain = 0.25 + 0.7 * noise(x * 0.013 + 7, y * 0.05) + 0.45 * noise(x * 0.043, y * 0.13 + 5) + 0.4 * noise(x * 0.19, y * 0.41);
      px[i + 3] = Math.max(px[i + 3], 255 * clamp(y - y0 + 1, 0, 1));
      px[i + 1] = 255 * clamp((0.42 * Math.exp(-deep * 110) + 0.42 * Math.exp(-deep * 9)) * grain * (1 - Math.min(0.5, Math.abs(slope))), 0, 1);
    }
  }

  const unit = height * (portrait ? 0.27 : 0.4);
  const draw = (x, scale, body, { lean = 0, lift = 0, k = 0.036 } = {}) => {
    const side = x < width / 2 ? -1 : 1; // the show hangs over the middle
    const h = unit * scale, base = top(x) + h * 0.012 - lift * unit, all = [...body.parts, ...body.top, ...(body.under || [])];
    const x0 = Math.min(...all.map((l) => Math.min(l[0] - l[2], l[3] - l[5]))) - 0.05 - Math.abs(lean), x1 = Math.max(...all.map((l) => Math.max(l[0] + l[2], l[3] + l[5]))) + 0.05 + Math.abs(lean);
    const y1 = Math.max(...all.map((l) => Math.max(l[1] + l[2], l[4] + l[5]))) + 0.04;
    const field = (u, v) => {
      const w = u - lean * v * v;
      let d = 9, e = 9;
      for (const l of body.parts) d = blend(d, limb(w, v, l), k);
      for (const l of body.top) e = blend(e, limb(w, v, l), 0.025);
      d = blend(d, e, 0.022);
      if (body.under) { let f = 9; for (const l of body.under) f = blend(f, limb(w, v, l), 0.018); d = blend(d, f, 0.012); }
      return d;
    };
    for (let py = Math.max(0, Math.floor(base - y1 * h)); py < Math.min(height, base + 0.05 * h); py++) for (let qx = Math.max(0, Math.floor(x + x0 * h)); qx < Math.min(width, x + x1 * h); qx++) {
      const u = (qx + 0.5 - x) / h, v = (base - py - 0.5) / h, d = field(u, v);
      if (d * h > 0.6) continue;
      const i = (py * width + qx) * 4, cover = clamp(0.5 - d * h, 0, 1), e = 0.006;
      const nx = field(u + e, v) - d, ny = field(u, v + e) - d, l = Math.hypot(nx, ny) || 1;
      // The lights are ahead and above: edges glow, most on top, and cloth rounds off into the dark.
      // Thin and uneven on purpose: an even outline would look drawn.
      const facing = clamp(0.25 + 0.85 * (ny / l) - 0.35 * (nx / l) * side, 0, 1), cloth = 0.6 + 0.8 * noise(u * 26 + x, v * 17);
      const rim = (Math.exp(d * 120) * facing * cloth + Math.exp(d * 45) * 0.16 * facing) * step(-0.05, 0.35, v + lift);
      px[i + 1] = px[i + 1] * (1 - cover) + 255 * clamp(rim, 0, 1) * cover;
      px[i + 3] = Math.max(px[i + 3], 255 * cover);
    }
  };
  const screen = (x, scale, u, v, w = 0.05, h = 0.092, tilt = 0) => { // a lit phone
    const k = unit * scale, cx = x + u * k, cy = top(x) - v * k, r = Math.hypot(w, h) * k;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let q = Math.floor(cx - r); q <= cx + r; q++) {
      if (y < 0 || q < 0 || y >= height || q >= width) continue;
      const a = q + 0.5 - cx, b = y + 0.5 - cy, m = a * Math.cos(tilt) + b * Math.sin(tilt), o = b * Math.cos(tilt) - a * Math.sin(tilt);
      const d = Math.max(Math.abs(m) - (w * k) / 2, Math.abs(o) - (h * k) / 2), i = (y * width + q) * 4, body = clamp(0.5 - d, 0, 1), lit = clamp(0.5 - d - 0.009 * k, 0, 1);
      px[i + 3] = Math.max(px[i + 3], 255 * body); px[i + 1] *= 1 - body; px[i] = Math.max(px[i], 255 * lit);
    }
  };
  const at = (u) => width * u, k = unit;

  if (!portrait) {
    // Someone filming; a family; a child on shoulders.
    const a = at(0.068); draw(a, 0.98, standing({ hat: 'beanie', left: 'film', right: 'film' })); screen(a, 0.98, 0, 0.905, 0.15, 0.078);
    const f = at(0.158); draw(f, 0.96, standing({ coat: 0.3, hair: 'long', right: 'hold', left: 'pocket', scarf: true })); draw(f + k * 0.36, 0.62, standing({ hat: 'beanie', wide: 1.14, left: 'wave', right: 'wave', coat: 0.4 })); draw(f + k * 0.74, 1.06, standing({ right: 'point', left: 'pocket', wide: 1.06 }));
    const s = at(0.29); draw(s, 1.05, standing({ wide: 1.08, left: 'carry', right: 'carry' })); draw(s, 0.6, standing({ hat: 'beanie', left: 'wave', right: 'point', wide: 1.16, legs: false, coat: 0.5 }), { lift: 0.53 });
    // Two on the sand; friends; a couple; someone with a dog.
    const w = at(0.683); draw(w, 1.02, seated({ tilt: 0.07 })); draw(w + k * 0.245, 0.96, seated({ hair: true, tilt: -0.1 }));
    const q = at(0.765); draw(q, 1.02, standing({ hat: 'hood', right: 'round', left: 'pocket', reachR: 0.3 })); draw(q + k * 0.29, 0.95, standing({ hair: 'bun', right: 'lift', left: 'pocket', coat: 0.36 })); screen(q + k * 0.29, 0.95, 0.17, 0.95, 0.062, 0.118, 0.06);
    const m = at(0.862); draw(m, 1.06, standing({ right: 'round', left: 'pocket', reachR: 0.27, scarf: true }), { lean: 0.02 }); draw(m + k * 0.26, 0.95, standing({ hair: 'long', coat: 0.3, left: 'pocket', right: 'down' }), { lean: -0.05 });
    const o = at(0.948); draw(o, 1, standing({ hat: 'brim', coat: 0.32, left: 'hold', right: 'pocket', reachL: 0.02 })); draw(o - k * 0.62, 0.92, dog);
  } else {
    const f = at(0.1); draw(f, 0.96, standing({ coat: 0.3, hair: 'long', right: 'hold', left: 'pocket', scarf: true })); draw(f + k * 0.36, 0.62, standing({ hat: 'beanie', wide: 1.14, left: 'wave', right: 'wave', coat: 0.4 })); draw(f + k * 0.74, 1.06, standing({ right: 'point', left: 'pocket', wide: 1.06 }));
    const w = at(0.6); draw(w, 1.02, seated({ tilt: 0.07 })); draw(w + k * 0.245, 0.96, seated({ hair: true, tilt: -0.1 }));
    const m = at(0.835); draw(m, 1.04, standing({ hat: 'hood', right: 'round', left: 'pocket', reachR: 0.3 })); draw(m + k * 0.29, 0.95, standing({ hair: 'bun', right: 'lift', left: 'pocket', coat: 0.36 })); screen(m + k * 0.29, 0.95, 0.17, 0.95, 0.062, 0.118, 0.06);
  }
  g.putImageData(img, 0, 0);
  // Premultiplied canvases round colour away where alpha is low, so hand over the raw pixels.
  return img;
}
