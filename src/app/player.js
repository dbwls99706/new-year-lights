// Turns a flight plan and a time into something the renderer can draw.
import { beta } from '../planner/timing.js';
import { driftAt, plannedAt, positionsAt } from '../planner/show.js';

const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

export class Player {
  constructor() { this.show = null; this.t = 0; this.rate = 1; this.pads = 190; this.dim = 1; }

  /** `head` is show time already spent, when a plan takes over mid-flight. */
  load(show, rate, head = 0) {
    // Formations without a camera of their own (the pads) borrow the next one's.
    show.acts.forEach((a, i) => { a.lens = a.camera || show.acts[i + 1]?.camera || show.acts[i - 1]?.lens || this.lens || this.pads; });
    this.fromLens = this.lens || show.acts[0].lens;
    this.show = show; this.rate = rate; this.t = head;
  }

  get done() { return !this.show || this.t >= this.show.duration; }
  get flying() { return !!this.show && this.segmentAt(this.t).kind !== 'hold'; }

  segmentAt(t) {
    const s = this.show.segments;
    for (let i = 0; i < s.length; i++) if (t <= s[i].t1 || i === s.length - 1) return s[i];
    return s[0];
  }

  /** Moves `dt` real seconds on. Segments may run at a pace of their own. */
  after(dt) {
    let t = this.t, left = dt;
    for (let guard = 0; guard < 20 && left > 1e-9 && t < this.show.duration; guard++) {
      const seg = this.segmentAt(t + 1e-9), rate = seg.rate || this.rate, room = (seg.t1 - t) / rate;
      if (left <= room) return t + left * rate;
      t = seg.t1 + 1e-9; left -= room;
    }
    return t;
  }

  index(id) { return this.show.acts.findIndex((a) => a.id === id); }
  /** Show time at which a formation is complete, and at which it is set out for. */
  arrival(id) { const k = this.index(id); return k < 0 ? null : this.show.segments.find((s) => s.act === k && s.kind === 'hold').t0; }
  departure(id) { const k = this.index(id); return k < 0 ? null : this.show.segments.find((s) => s.act === k).t0; }

  /**
   * Where every drone will be at show time t, how fast it will move in real
   * seconds, and what colour it shows. Enough to plan a change of course.
   */
  stateAt(t) {
    const show = this.show, seg = this.segmentAt(t), act = show.acts[seg.act], prev = show.acts[seg.act - 1] || show.prevAct;
    // Someone out flying by hand is the plan's business only where the plan expects them.
    const where = show.wreck && !show.wreck.loose ? positionsAt : plannedAt;
    const n = act.pos.length, pace = seg.rate || this.rate, e = 0.004;
    const pos = Float32Array.from(where(show, t)), rest = seg.kind === 'hold' && !act.motion;
    let vel = null, room = 1;
    if (!rest) {
      const a = Float32Array.from(where(show, Math.max(seg.t0, t - e))), b = Float32Array.from(where(show, Math.min(seg.t1, t + e)));
      const span = Math.min(seg.t1, t + e) - Math.max(seg.t0, t - e);
      vel = new Float32Array(n);
      let top = 0;
      for (let i = 0; i < n; i++) { vel[i] = span > 0 ? ((b[i] - a[i]) / span) * pace : 0; top = Math.max(top, Math.abs(vel[i])); }
      if (top < 0.02) vel = null;
      // Never coast past the goal that was being flown to.
      if (vel && seg.kind === 'fly') { const T = seg.t1 - seg.t0, u = (t - seg.t0) / T, d = Math.max(1e-6, (beta(Math.min(1, u + 1e-3)) - beta(Math.max(0, u - 1e-3))) / 2e-3); room = (0.9 * (1 - beta(u)) * T) / (d * pace); }
    }
    let col = act.col, nor = act.nor;
    if (seg.kind !== 'hold' && prev) {
      const x = seg.kind === 'drift' ? driftAt(t - seg.t0, show.flights[seg.act])[1] : beta((t - seg.t0) / (seg.t1 - seg.t0)), k = ease((x - 0.12) / 0.76);
      col = act.col.map((v, i) => lerp(prev.col[i] ?? v, v, k));
      nor = k > 0.5 ? act.norBegin : prev.norEnd;
    } else if (nor && act.motion) {
      const a = (act.motion.from || 0) + (act.motion.turn || 0) * beta((t - seg.t0) / Math.max(1e-6, seg.t1 - seg.t0)), c = Math.cos(a), s = Math.sin(a);
      nor = nor.map((v, i) => (i % 3 === 0 ? c * v - s * act.nor[i + 1] : i % 3 === 1 ? s * act.nor[i - 1] + c * v : v));
    }
    // Drones on the water have gone dark; they light up again as they take off.
    if (show.wreck && !show.wreck.loose) col = col.map((v, i) => (show.wreck.state[(i / 3) | 0] ? v * 0.05 : v));
    return { pos, vel, coast: Math.max(0.05, Math.min(0.42, room)), act: { col, norEnd: nor, end: pos } };
  }

  /**
   * Renderer input for the current moment. `shutter` is the exposure in real
   * seconds: just enough to join up frames. Thousands of longer trails at once
   * are dizzying to watch.
   */
  frame(shutter = 0.024) {
    const show = this.show, t = Math.min(this.t, show.duration), seg = this.segmentAt(t), act = show.acts[seg.act];
    // Before the first act the drones are wherever the previous flight left them.
    const prev = seg.act > 0 ? show.acts[seg.act - 1] : show.prevAct || null;
    const span = Math.max(1e-6, seg.t1 - seg.t0), back = shutter * (seg.rate || this.rate);
    const u = Math.min(1, Math.max(0, (t - seg.t0) / span)), before = Math.min(1, Math.max(0, (t - back - seg.t0) / span)), b = beta(u), b0 = beta(before);
    if (seg.kind !== 'hold') {
      const lens0 = seg.act > 0 ? prev.lens : this.fromLens, f = show.flights[seg.act];
      this.lens = lerp(lens0, act.lens, ease(u * 1.1 - 0.05));
      const colours = { colA: prev && prev.col.length === act.col.length ? prev.col : act.col, colB: act.col, norA: prev?.norEnd, norB: act.norBegin };
      const out = { seg, act, u, distance: this.lens, move: [0, 0, 0, 0], dim: 1 - 0.42 * 4 * u * (1 - u), flight: f };
      const from = show.acts[seg.act - 1]?.end || show.from;
      if (seg.kind === 'drift') {
        const [c, s] = driftAt(t - seg.t0, f), [c0, s0] = driftAt(t - seg.t0 - back, f);
        return { ...out, b: s, data: { from, to: f.coast, goal: act.begin, ...colours, wreck: show.wreck }, beta: [c, c0, 0, 1], turn: [s, s0] };
      }
      return { ...out, b, data: { from, to: act.begin, ...colours, wreck: show.wreck }, beta: [b, b0, 0, 1] };
    }
    this.lens = act.lens;
    const m = act.motion || {}, at = (x) => (m.from || 0) + (m.turn || 0) * x;
    return {
      seg, act, u, b,
      data: { from: act.pos, to: act.pos, colA: act.col, colB: act.col, norA: act.nor, norB: act.nor, wreck: show.wreck },
      distance: this.lens, beta: [1, 1, 1, 1], move: [at(b), (m.rise || 0) * b, at(b0), (m.rise || 0) * b0], dim: 1, flight: null,
    };
  }

  /** Distance between the two closest drones right now, in metres. */
  closest(f) {
    if (f.flight) {
      const c = f.flight.curve, x = (f.flight.drift ? f.u : f.b) * (c.length - 1), k = Math.min(c.length - 2, Math.floor(x));
      return lerp(c[k], c[k + 1], x - k);
    }
    const flight = this.show.flights[f.seg.act];
    return flight ? flight.curve[flight.curve.length - 1] : this.show.fleet.spacing;
  }
}
