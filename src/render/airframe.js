// A small quadcopter, half a metre across, as triangles. Each vertex carries a
// position, a normal and a part: 0 body, 1 lamp, 2 rotor disc.
const FLOATS = 7;

export function airframe() {
  const solid = [], discs = [];
  const tri = (out, a, b, c, part, n) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const m = n || [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...m) || 1;
    for (const p of [a, b, c]) out.push(...p, m[0] / l, m[1] / l, m[2] / l, part);
  };
  const quad = (out, a, b, c, d, part, n) => { tri(out, a, b, c, part, n); tri(out, a, c, d, part, n); };
  /** A stack of rings, [radius, height], closed at both ends. */
  const lathe = (cx, cy, rings, sides, part, squash = 1) => {
    const at = ([r, z], i) => { const a = ((i + 0.5) / sides) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * squash, z]; };
    for (let i = 0; i < sides; i++) {
      for (let k = 0; k + 1 < rings.length; k++) quad(solid, at(rings[k], i), at(rings[k], i + 1), at(rings[k + 1], i + 1), at(rings[k + 1], i), part);
      tri(solid, [cx, cy, rings[0][1]], at(rings[0], i + 1), at(rings[0], i), part);
      const top = rings.at(-1); tri(solid, [cx, cy, top[1]], at(top, i), at(top, i + 1), part);
    }
  };
  // Shell, with a battery hump, and the lamp slung underneath.
  lathe(0, 0, [[0.045, -0.028], [0.078, -0.012], [0.08, 0.012], [0.055, 0.032], [0.03, 0.04]], 8, 0, 0.78);
  lathe(0, 0, [[0.018, -0.062], [0.036, -0.05], [0.04, -0.034], [0.034, -0.026]], 8, 1);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), R = 0.215;
    const p = (r, w, z) => [c * r - s * w, s * r + c * w, z];
    const w0 = 0.013, w1 = 0.009, lo = -0.008, hi = 0.012;
    quad(solid, p(0.05, -w0, hi), p(R, -w1, hi + 0.012), p(R, w1, hi + 0.012), p(0.05, w0, hi), 0);
    quad(solid, p(0.05, w0, lo), p(R, w1, lo + 0.014), p(R, -w1, lo + 0.014), p(0.05, -w0, lo), 0);
    quad(solid, p(0.05, -w0, lo), p(R, -w1, lo + 0.014), p(R, -w1, hi + 0.012), p(0.05, -w0, hi), 0);
    quad(solid, p(0.05, w0, hi), p(R, w1, hi + 0.012), p(R, w1, lo + 0.014), p(0.05, w0, lo), 0);
    lathe(c * R, s * R, [[0.012, -0.03], [0.019, 0.0], [0.019, 0.034], [0.007, 0.046]], 6, 0);
    // The rotor is a disc; the shader spins the blades. The normal holds the
    // place on the disc, the part says which way it turns.
    const r = 0.128, z = 0.05, corner = (x, y) => [[c * R + x * r, s * R + y * r, z], [x, y, k]];
    const q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    for (const i of [0, 1, 2, 0, 2, 3]) discs.push(...q[i][0], ...q[i][1], 2);
  }
  return { data: new Float32Array([...solid, ...discs]), stride: FLOATS, solid: solid.length / FLOATS, discs: discs.length / FLOATS };
}
