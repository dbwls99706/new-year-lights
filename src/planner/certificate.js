// Proof that a transition is collision-free.
//
// Two drones i, j start separated by vector p and finish separated by vector q.
// Everybody flies a straight line on the same clock, so their separation is
// (1 - s) p + s q for s in [0, 1].
//
// If the assignment minimises the sum of squared distances, swapping the two
// goals cannot help, which is the same statement as p . q >= 0. The segment from
// p to q therefore never gets closer to zero than |p||q| / sqrt(|p|^2 + |q|^2),
// and with |p|, |q| >= d that is at least d / sqrt(2).
//
// This is the core of CAPT (Turpin, Michael, Kumar, IJRR 2014). We do not just
// trust the theorem: every pair is checked in closed form, exactly.

/** Closest distance from the origin to the segment p -> q, squared. */
function closestSq(px, py, pz, qx, qy, qz) {
  const ex = qx - px, ey = qy - py, ez = qz - pz;
  const ee = ex * ex + ey * ey + ez * ez;
  let s = ee > 0 ? -(px * ex + py * ey + pz * ez) / ee : 0;
  s = s < 0 ? 0 : s > 1 ? 1 : s;
  const x = px + s * ex, y = py + s * ey, z = pz + s * ez;
  return x * x + y * y + z * z;
}

/** Smallest pairwise distance inside one formation. */
export function minSpacing(a, n, kz = 1) {
  let m = Infinity;
  for (let i = 0; i < n; i++) {
    const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
    for (let j = i + 1; j < n; j++) {
      const dx = a[j * 3] - x, dy = a[j * 3 + 1] - y, dz = (a[j * 3 + 2] - z) * kz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < m) m = d;
    }
  }
  return Math.sqrt(m);
}

/** Smallest pairwise distance, by buckets. For checks along curved paths. */
export function nearestPair(p, n, reach, kz = 1) {
  const cells = new Map(), key = (x, y, z) => (x + 4096) * 67108864 + (y + 4096) * 8192 + (z + 4096);
  let m = reach * reach;
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2] * kz;
    const cx = Math.floor(x / reach), cy = Math.floor(y / reach), cz = Math.floor(z / reach);
    for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) for (let c = cz - 1; c <= cz + 1; c++) {
      const cell = cells.get(key(a, b, c));
      if (cell) for (const j of cell) {
        const d = (p[j * 3] - x) ** 2 + (p[j * 3 + 1] - y) ** 2 + (p[j * 3 + 2] * kz - z) ** 2;
        if (d < m) m = d;
      }
    }
    const k = key(cx, cy, cz), own = cells.get(k);
    if (own) own.push(i); else cells.set(k, [i]);
  }
  return Math.sqrt(m);
}

/**
 * Checks every pair of drones over a whole transition a[i] -> b[i].
 * Returns the exact closest approach plus a sampled min-separation curve.
 * `hits`, if given, receives the progress at which each drone first gets closer
 * than `collideAt` to another one (2 = never).
 */
export function certify(a, b, n, { kz = 1, spacing = 1, samples = 48, collideAt = 0, hits = null } = {}) {
  let min = Infinity, pairI = 0, pairJ = 0, minDot = Infinity, travel = 0, collisions = 0;
  const near = [];
  if (hits) hits.fill(2);
  const nearSq = (spacing * 1.6) ** 2;
  const hitSq = collideAt * collideAt;
  for (let i = 0; i < n; i++) {
    const i3 = i * 3;
    const ax = a[i3], ay = a[i3 + 1], az = a[i3 + 2], bx = b[i3], by = b[i3 + 1], bz = b[i3 + 2];
    const t = Math.hypot(bx - ax, by - ay, bz - az);
    if (t > travel) travel = t;
    for (let j = i + 1; j < n; j++) {
      const j3 = j * 3;
      const px = a[j3] - ax, py = a[j3 + 1] - ay, pz = (a[j3 + 2] - az) * kz;
      const qx = b[j3] - bx, qy = b[j3 + 1] - by, qz = (b[j3 + 2] - bz) * kz;
      const dot = px * qx + py * qy + pz * qz;
      if (dot < minDot) minDot = dot;
      const c = closestSq(px, py, pz, qx, qy, qz);
      if (c < min) { min = c; pairI = i; pairJ = j; }
      if (c < hitSq) {
        collisions++;
        if (hits) { // progress at which this pair is closest
          const ex = qx - px, ey = qy - py, ez = qz - pz, ee = ex * ex + ey * ey + ez * ez || 1;
          const s = Math.min(1, Math.max(0, -(px * ex + py * ey + pz * ez) / ee));
          if (s < hits[i]) hits[i] = s;
          if (s < hits[j]) hits[j] = s;
        }
      }
      if (c < nearSq && near.length < 60000) near.push(i, j);
    }
  }
  const curve = new Float32Array(samples + 1).fill(Infinity);
  for (let k = 0; k < near.length; k += 2) {
    const i = near[k] * 3, j = near[k + 1] * 3;
    const px = a[j] - a[i], py = a[j + 1] - a[i + 1], pz = (a[j + 2] - a[i + 2]) * kz;
    const ex = b[j] - b[i] - px, ey = b[j + 1] - b[i + 1] - py, ez = (b[j + 2] - b[i + 2]) * kz - pz;
    for (let s = 0; s <= samples; s++) {
      const u = s / samples, x = px + u * ex, y = py + u * ey, z = pz + u * ez;
      const d = x * x + y * y + z * z;
      if (d < curve[s]) curve[s] = d;
    }
  }
  for (let s = 0; s <= samples; s++) curve[s] = Number.isFinite(curve[s]) ? Math.sqrt(curve[s]) : spacing * 1.6;
  return {
    pairs: (n * (n - 1)) / 2,
    minSeparation: Math.sqrt(min),
    closestPair: [pairI, pairJ],
    guaranteed: spacing / Math.SQRT2,
    minDot, travel, collisions, curve,
  };
}
