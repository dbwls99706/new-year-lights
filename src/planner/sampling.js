// Turning shapes into exactly n well-spaced points.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform bucket grid over 2D points, for neighbour queries. */
class Buckets {
  constructor(w, h, cell) {
    this.cell = cell;
    this.cols = Math.max(1, Math.ceil(w / cell));
    this.rows = Math.max(1, Math.ceil(h / cell));
    this.head = new Int32Array(this.cols * this.rows);
    this.next = null;
  }
  build(px, py, n) {
    this.head.fill(-1);
    if (!this.next || this.next.length < n) this.next = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const c = this.key(px[i], py[i]);
      this.next[i] = this.head[c]; this.head[c] = i;
    }
  }
  key(x, y) {
    const cx = Math.min(this.cols - 1, Math.max(0, (x / this.cell) | 0));
    const cy = Math.min(this.rows - 1, Math.max(0, (y / this.cell) | 0));
    return cy * this.cols + cx;
  }
}

/**
 * Places exactly n points evenly inside a bitmap (non-zero = inside).
 * Hexagonal start, Lloyd relaxation, then a push-apart pass that raises the
 * smallest gap. Returns pixel coordinates.
 */
export function sampleMask(mask, w, h, n, seed = 2027) {
  const rand = rng(seed);
  const ink = [];
  for (let i = 0; i < w * h; i++) if (mask[i]) ink.push(i);
  if (!ink.length) return null;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[(y | 0) * w + (x | 0)] > 0;

  // Hexagonal lattice with a pitch that lands as close to n points as possible.
  const lattice = (pitch) => {
    const xs = [], ys = [], dy = pitch * 0.8660254;
    for (let r = 0, y = dy / 2; y < h; y += dy, r++)
      for (let x = (r & 1 ? pitch : pitch / 2); x < w; x += pitch) if (inside(x, y)) { xs.push(x); ys.push(y); }
    return [xs, ys];
  };
  const pitch0 = Math.sqrt(ink.length / (n * 0.8660254));
  let lo = pitch0 * 0.5, hi = pitch0 * 1.8, best = lattice(pitch0);
  for (let k = 0; k < 22; k++) {
    const mid = (lo + hi) / 2, l = lattice(mid);
    if (Math.abs(l[0].length - n) < Math.abs(best[0].length - n)) best = l;
    if (l[0].length > n) lo = mid; else hi = mid;
    if (l[0].length === n) break;
  }
  const px = new Float64Array(n), py = new Float64Array(n);
  const [bx, by] = best;
  while (bx.length > n) { const k = (rand() * bx.length) | 0; bx.splice(k, 1); by.splice(k, 1); }
  for (let i = 0; i < n; i++) {
    if (i < bx.length) { px[i] = bx[i]; py[i] = by[i]; } else {
      const p = ink[(rand() * ink.length) | 0];
      px[i] = (p % w) + rand(); py[i] = ((p / w) | 0) + rand();
    }
  }

  // Lloyd: every point moves to the centre of the ink it owns.
  const step = Math.max(1, Math.floor(ink.length / (n * 60)));
  const cell = Math.max(2, pitch0 * 1.2);
  const grid = new Buckets(w, h, cell);
  const sx = new Float64Array(n), sy = new Float64Array(n), sc = new Int32Array(n);
  const nearest = (x, y) => {
    const cx = (x / cell) | 0, cy = (y / cell) | 0;
    let bi = -1, bd = Infinity;
    for (let ring = 0; ring < 40; ring++) {
      if (bi >= 0 && (ring - 1) * cell > Math.sqrt(bd)) break;
      for (let gy = cy - ring; gy <= cy + ring; gy++) {
        if (gy < 0 || gy >= grid.rows) continue;
        const edge = gy === cy - ring || gy === cy + ring;
        for (let gx = cx - ring; gx <= cx + ring; gx += edge || ring === 0 ? 1 : 2 * ring) {
          if (gx < 0 || gx >= grid.cols) continue;
          for (let i = grid.head[gy * grid.cols + gx]; i >= 0; i = grid.next[i]) {
            const d = (px[i] - x) ** 2 + (py[i] - y) ** 2;
            if (d < bd) { bd = d; bi = i; }
          }
        }
      }
    }
    return bi;
  };
  for (let it = 0; it < 22; it++) {
    grid.build(px, py, n);
    sx.fill(0); sy.fill(0); sc.fill(0);
    for (let k = it % step; k < ink.length; k += step) {
      const x = (ink[k] % w) + 0.5, y = ((ink[k] / w) | 0) + 0.5, i = nearest(x, y);
      sx[i] += x; sy[i] += y; sc[i]++;
    }
    for (let i = 0; i < n; i++) if (sc[i]) {
      const x = sx[i] / sc[i], y = sy[i] / sc[i];
      if (inside(x, y)) { px[i] = x; py[i] = y; }
    }
  }

  // Push apart the closest neighbours without leaving the ink.
  const want = pitch0 * 0.94;
  for (let it = 0; it < 60; it++) {
    grid.build(px, py, n);
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const cx = Math.min(grid.cols - 1, (px[i] / cell) | 0), cy = Math.min(grid.rows - 1, (py[i] / cell) | 0);
      let fx = 0, fy = 0;
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(grid.rows - 1, cy + 1); gy++)
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(grid.cols - 1, cx + 1); gx++)
          for (let j = grid.head[gy * grid.cols + gx]; j >= 0; j = grid.next[j]) {
            if (j === i) continue;
            const dx = px[i] - px[j], dy = py[i] - py[j], d = Math.hypot(dx, dy) || 1e-6;
            if (d < want) { const f = (want - d) / d * 0.45; fx += dx * f; fy += dy * f; }
          }
      if (fx || fy) {
        if (inside(px[i] + fx, py[i] + fy)) { px[i] += fx; py[i] += fy; moved++; }
        else if (inside(px[i] + fx, py[i])) { px[i] += fx; moved++; }
        else if (inside(px[i], py[i] + fy)) { py[i] += fy; moved++; }
      }
    }
    if (!moved) break;
  }
  return { x: px, y: py };
}

/**
 * Picks exactly n of the candidate surface points with the largest spacing that
 * still leaves n of them (Poisson-disk selection, radius found by bisection).
 */
export function pickSpaced(candidates, n, seed = 7) {
  const rand = rng(seed);
  const order = candidates.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
  const select = (r) => {
    const cells = new Map(), out = [], rr = r * r;
    for (const k of order) {
      const p = candidates[k].p, ix = Math.floor(p[0] / r), iy = Math.floor(p[1] / r), iz = Math.floor(p[2] / r);
      let ok = true;
      for (let x = ix - 1; ok && x <= ix + 1; x++) for (let y = iy - 1; ok && y <= iy + 1; y++) for (let z = iz - 1; ok && z <= iz + 1; z++) {
        const c = cells.get(x * 73856093 ^ y * 19349663 ^ z * 83492791);
        if (c) for (const q of c) if ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2 < rr) { ok = false; break; }
      }
      if (!ok) continue;
      const key = ix * 73856093 ^ iy * 19349663 ^ iz * 83492791;
      if (cells.has(key)) cells.get(key).push(p); else cells.set(key, [p]);
      out.push(k);
    }
    return out;
  };
  let lo = 0.001, hi = 1, picked = null;
  for (let it = 0; it < 18; it++) {
    const mid = (lo + hi) / 2, s = select(mid);
    if (s.length >= n) { lo = mid; picked = s; } else hi = mid;
  }
  picked = picked || order;
  return picked.slice(0, n).map((k) => candidates[k]);
}
