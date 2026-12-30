// Turns a flight plan and a time into something the renderer can draw.
import { beta } from '../planner/timing.js';

const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

export class Player {
  constructor() { this.show = null; this.t = 0; this.rate = 1; this.playing = false; this.pads = 190; }

  load(show, rate) {
    // Formations without a camera of their own (the pads) borrow the next one's.
    show.acts.forEach((a, i) => { a.lens = a.camera || show.acts[i + 1]?.camera || show.acts[i - 1]?.lens || this.lens || this.pads; });
    this.fromLens = this.lens || show.acts[0].lens;
    this.show = show; this.rate = rate; this.t = 0; this.playing = true;
  }

  get done() { return !this.show || this.t >= this.show.duration; }

  segmentAt(t) {
    const s = this.show.segments;
    for (let i = 0; i < s.length; i++) if (t <= s[i].t1 || i === s.length - 1) return s[i];
    return s[0];
  }

  /** Show time at which a formation is complete. */
  arrival(id) {
    const k = this.show.acts.findIndex((a) => a.id === id);
    return k < 0 ? null : this.show.segments.find((s) => s.act === k && s.kind === 'hold').t0;
  }
  departure(id) {
    const k = this.show.acts.findIndex((a) => a.id === id);
    return k < 0 ? null : (this.show.segments.find((s) => s.act === k && s.kind === 'fly') || this.show.segments.find((s) => s.act === k)).t0;
  }

  /** Renderer input for the current moment. `shutter` is the exposure in show seconds. */
  frame(shutter = 0.55) {
    const show = this.show, t = Math.min(this.t, show.duration), seg = this.segmentAt(t), act = show.acts[seg.act];
    // Before the first act the drones are wherever the previous flight left them.
    const prev = seg.act > 0 ? show.acts[seg.act - 1] : show.prevAct || null;
    const span = Math.max(1e-6, seg.t1 - seg.t0), u = Math.min(1, Math.max(0, (t - seg.t0) / span));
    const before = Math.min(1, Math.max(0, (t - shutter - seg.t0) / span)), b = beta(u), b0 = beta(before);
    if (seg.kind === 'fly') {
      const lens0 = seg.act > 0 ? prev.lens : this.fromLens;
      this.lens = lerp(lens0, act.lens, ease(u * 1.1 - 0.05));
      const f = show.flights[seg.act];
      return {
        seg, act, u, b,
        data: { from: show.acts[seg.act - 1]?.end || show.from, to: act.begin, colA: prev ? prev.col : act.col, colB: act.col, norA: prev?.norEnd, norB: act.norBegin, flags: f.hits },
        distance: this.lens, beta: [b, b0, 0, 1], move: [0, 0, 0, 0], dim: 1 - 0.42 * 4 * u * (1 - u), flight: f,
      };
    }
    this.lens = act.lens;
    const m = act.motion || {}, at = (x) => (m.from || 0) + (m.turn || 0) * x;
    return {
      seg, act, u, b,
      data: { from: act.pos, to: act.pos, colA: act.col, colB: act.col, norA: act.nor, norB: act.nor, flags: show.flights[seg.act]?.hits },
      distance: this.lens, beta: [1, 1, 1, 1], move: [at(b), (m.rise || 0) * b, at(b0), (m.rise || 0) * b0], dim: 1, flight: null,
    };
  }

  /** Distance between the two closest drones right now, in metres. */
  closest(f) {
    if (f.flight) {
      const c = f.flight.curve, x = f.b * (c.length - 1), k = Math.min(c.length - 2, Math.floor(x));
      return lerp(c[k], c[k + 1], x - k);
    }
    const flight = this.show.flights[f.seg.act];
    return flight ? flight.curve[flight.curve.length - 1] : this.show.fleet.spacing;
  }
}
