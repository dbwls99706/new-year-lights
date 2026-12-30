// Reference solver used only by the tests: the exact optimum of the assignment
// problem (dense Jonker-Volgenant), to measure how close the fast swap planner
// in src/planner/assign.js gets.

/** Row-major n*n cost matrix of squared distances. `kz` scales the z axis. */
export function squaredCosts(a, b, n, kz = 1) {
  // Moving b by a constant never changes the optimal assignment, but putting
  // both centroids on top of each other gives the solver much better duals.
  const s = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) s[k] += (a[i * 3 + k] - b[i * 3 + k]) / n;
  const c = new Float64Array(n * n);
  for (let i = 0, p = 0; i < n; i++) {
    const x = a[i * 3] - s[0], y = a[i * 3 + 1] - s[1], z = a[i * 3 + 2] - s[2];
    for (let j = 0; j < n; j++, p++) {
      const dx = x - b[j * 3], dy = y - b[j * 3 + 1], dz = (z - b[j * 3 + 2]) * kz;
      c[p] = dx * dx + dy * dy + dz * dz;
    }
  }
  return c;
}

/** Solves the linear assignment problem. Returns row -> column. */
export function solveAssignment(cost, n) {
  const x = new Int32Array(n).fill(-1);
  const y = new Int32Array(n).fill(-1);
  const v = new Float64Array(n);
  const free = new Int32Array(n);
  const matches = new Int32Array(n);
  let numFree = 0;

  // Column reduction.
  for (let j = n - 1; j >= 0; j--) {
    let min = Infinity, imin = 0;
    for (let i = 0, p = j; i < n; i++, p += n) if (cost[p] < min) { min = cost[p]; imin = i; }
    v[j] = min;
    if (++matches[imin] === 1) { x[imin] = j; y[j] = imin; }
  }

  // Reduction transfer.
  for (let i = 0; i < n; i++) {
    if (matches[i] === 0) free[numFree++] = i;
    else if (matches[i] === 1) {
      const j1 = x[i], row = i * n;
      let min = Infinity;
      for (let j = 0; j < n; j++) if (j !== j1) { const h = cost[row + j] - v[j]; if (h < min) min = h; }
      if (min < Infinity) v[j1] -= min;
    }
  }

  // Augmenting row reduction, two sweeps.
  for (let sweep = 0; sweep < 2; sweep++) {
    const prev = numFree;
    let k = 0, guard = prev * 60;
    numFree = 0;
    while (k < prev) {
      const i = free[k++], row = i * n;
      let u1 = Infinity, u2 = Infinity, j1 = 0, j2 = -1;
      for (let j = 0; j < n; j++) {
        const h = cost[row + j] - v[j];
        if (h < u2) {
          if (h >= u1) { u2 = h; j2 = j; } else { u2 = u1; j2 = j1; u1 = h; j1 = j; }
        }
      }
      let i0 = y[j1];
      const lowered = v[j1] - (u2 - u1) < v[j1];
      if (lowered) v[j1] -= u2 - u1;
      else if (i0 >= 0 && j2 >= 0) { j1 = j2; i0 = y[j1]; }
      x[i] = j1; y[j1] = i;
      if (i0 >= 0) {
        x[i0] = -1;
        if (lowered && guard-- > 0) free[--k] = i0; else free[numFree++] = i0;
      }
    }
  }

  // Shortest augmenting paths for the rows that are still free.
  const d = new Float64Array(n);
  const pred = new Int32Array(n);
  const cols = new Int32Array(n);
  for (let f = 0; f < numFree; f++) {
    const start = free[f], row0 = start * n;
    for (let j = 0; j < n; j++) { d[j] = cost[row0 + j] - v[j]; pred[j] = start; cols[j] = j; }
    let low = 0, up = 0, last = 0, end = -1, min = 0;
    while (end < 0) {
      if (up === low) {
        last = low;
        min = d[cols[up++]];
        for (let k = up; k < n; k++) {
          const j = cols[k], h = d[j];
          if (h <= min) {
            if (h < min) { up = low; min = h; }
            cols[k] = cols[up]; cols[up++] = j;
          }
        }
        for (let k = low; k < up; k++) if (y[cols[k]] < 0) { end = cols[k]; break; }
        if (end >= 0) break;
      }
      const j1 = cols[low++], i = y[j1], row = i * n;
      const h = cost[row + j1] - v[j1] - min;
      for (let k = up; k < n; k++) {
        const j = cols[k], v2 = cost[row + j] - v[j] - h;
        if (v2 < d[j]) {
          pred[j] = i;
          if (v2 === min) {
            if (y[j] < 0) { end = j; break; }
            cols[k] = cols[up]; cols[up++] = j;
          }
          d[j] = v2;
        }
      }
    }
    for (let k = 0; k < last; k++) { const j = cols[k]; v[j] += d[j] - min; }
    for (let j = end, i = -1; i !== start;) { i = pred[j]; y[j] = i; const t = x[i]; x[i] = j; j = t; }
  }
  return x;
}

/** Convenience wrapper: which target does each drone fly to? */
export function assign(a, b, n, kz = 1) {
  return solveAssignment(squaredCosts(a, b, n, kz), n);
}
