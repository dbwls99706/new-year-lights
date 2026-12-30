// Flight plan -> piecewise 7th-order polynomials, the format the Crazyflie
// high-level commander evaluates on board. One piece is 132 bytes and the
// default trajectory memory holds 31 of them.

import { beta, dBeta, ddBeta, dddBeta } from '../planner/timing.js';

export const MAX_PIECES = 31;

/** Coefficients c0..c7 matching position, velocity, acceleration, jerk at both ends. */
export function septic(T, a, b) {
  const [p0, v0, a0, j0] = a, [p1, v1, a1, j1] = b;
  const P = p1 - (p0 + v0 * T + (a0 * T * T) / 2 + (j0 * T ** 3) / 6);
  const V = (v1 - (v0 + a0 * T + (j0 * T * T) / 2)) * T;
  const A = (a1 - (a0 + j0 * T)) * T * T;
  const J = (j1 - j0) * T ** 3;
  return [p0, v0, a0 / 2, j0 / 6,
    (35 * P - 15 * V + 2.5 * A - J / 6) / T ** 4,
    (-84 * P + 39 * V - 7 * A + J / 2) / T ** 5,
    (70 * P - 34 * V + 6.5 * A - J / 2) / T ** 6,
    (-20 * P + 10 * V - 2 * A + J / 6) / T ** 7];
}

/** Position and three derivatives of a drone during a held, moving formation. */
function heldState(motion, x, y, z, t, T) {
  const s = t / T, turn = motion?.turn || 0, rise = motion?.rise || 0;
  const th = (motion?.from || 0) + turn * beta(s), w = (turn * dBeta(s)) / T, dw = (turn * ddBeta(s)) / T ** 2, ddw = (turn * dddBeta(s)) / T ** 3;
  const X = Math.cos(th) * x - Math.sin(th) * y, Y = Math.sin(th) * x + Math.cos(th) * y;
  const re2 = -w * w, im2 = dw, re3 = -3 * w * dw, im3 = ddw - w ** 3;
  return [
    [X, -w * Y, re2 * X - im2 * Y, re3 * X - im3 * Y],
    [Y, w * X, re2 * Y + im2 * X, re3 * Y + im3 * X],
    [z + rise * beta(s), (rise * dBeta(s)) / T, (rise * ddBeta(s)) / T ** 2, (rise * dddBeta(s)) / T ** 3],
  ];
}

/** All pieces for drone i: [{ duration, x, y, z }]. */
export function piecesFor(show, i) {
  const out = [];
  for (const seg of show.segments) {
    const T = seg.t1 - seg.t0;
    if (T <= 1e-6) continue;
    const act = show.acts[seg.act], k = i * 3;
    if (seg.kind === 'fly') {
      const a = seg.act > 0 ? show.acts[seg.act - 1].end : show.from, b = act.begin;
      const axis = (q) => septic(T, [a[k + q], 0, 0, 0], [b[k + q], 0, 0, 0]);
      out.push({ duration: T, x: axis(0), y: axis(1), z: axis(2) });
    } else {
      // Spins are not polynomials, so they get one piece per 40 degrees or so.
      const parts = act.motion?.turn ? Math.max(4, Math.ceil(Math.abs(act.motion.turn) / 0.7)) : 1;
      for (let q = 0; q < parts; q++) {
        const at = (t) => heldState(act.motion, act.pos[k], act.pos[k + 1], act.pos[k + 2], t, T);
        const a = at((T * q) / parts), b = at((T * (q + 1)) / parts), d = T / parts;
        out.push({ duration: d, x: septic(d, a[0], b[0]), y: septic(d, a[1], b[1]), z: septic(d, a[2], b[2]) });
      }
    }
  }
  return out;
}

export function evalPieces(pieces, t) {
  let p = pieces[0], rest = t;
  for (const q of pieces) { p = q; if (rest <= q.duration) break; rest -= q.duration; }
  const at = Math.min(rest, p.duration), poly = (c) => c.reduceRight((s, v) => s * at + v, 0);
  return [poly(p.x), poly(p.y), poly(p.z)];
}
