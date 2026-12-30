// The seat on board: a camera that leaves the shore, catches one drone and
// stays with it while everyone else flies past.
import { positionsAt } from '../planner/show.js';
import { FALLING, FLYING } from './crash.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const near = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

const REACH = 26, MOST = 420; // airframes are drawn this many metres around the eye, at most this many
const CLIMB = 3.8, HOP = 1.7; // seconds
const SEAT = 3.1; // metres behind the drone

export class Ride {
  constructor({ calm = false } = {}) {
    this.calm = calm; this.on = false; this.k = 0; this.index = -1;
    this.angle = 0; this.rise = 0.24; this.reach = this.zoom = SEAT; this.idle = 9;
    this.focus = [0, 0, 60]; this.shift = [0, 0, 0]; this.hop = 1;
    this.data = new Float32Array(MOST * 10); this.bodies = { data: this.data, count: 0 };
    this.stats = { height: 0, speed: 0, nearest: 0 };
    this.now = this.back = this.fore = null;
    this.hands = false; this.rush = this.face = 0; // somebody is flying it, and how fast
  }

  /** Away from the shore, or still on the way back to it. */
  get active() { return this.on || this.k > 0; }

  board(i) {
    if (this.on && this.index >= 0) { // from one drone to another
      const p = this.at(i); this.shift = this.focus.map((v, k) => v - p[k]); this.hop = 0;
    } else { this.rise = 0.24; this.zoom = this.reach = SEAT; this.shift = [0, 0, 0]; this.hop = 1; this.coast = 0; this.zoomed = false; this.lean = 0; this.angle = this.best(i); }
    this.index = i; this.on = true; this.idle = 9; this.face = 7; this.mark = -1;
    if (this.calm) { this.k = 1; this.hop = 1; }
  }

  leave() { this.on = false; if (this.calm) this.k = 0; }
  at(i) { const p = this.now; return [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]; }

  /** The bearing from which this drone has the rest of the swarm behind it. */
  best(i) {
    const p = this.now, n = p.length, at = this.at(i);
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < n; j += 3) { x += p[j]; y += p[j + 1]; z += p[j + 2]; }
    x = (x * 3) / n - at[0]; y = (y * 3) / n - at[1]; this.above = (z * 3) / n - at[2];
    const d = Math.hypot(x, y) + 6, side = Math.abs(x / d) < 0.42 ? (x < 0 ? -0.42 : 0.42) : x / d;
    // Mostly along the formation, a little out to sea, never square on.
    this.crowd = [x, y];
    return Math.atan2(-side * 1.12, Math.max(0.24, y / d + 0.66));
  }

  /** Backing out: nobody can be hit on the way. */
  get leaving() { return this.hands && this.face > 0; }

  /** Flown by hand: the seat stays behind, turns with the sticks, and the drone is told where to go. */
  steer(dt, c, speed) {
    // To begin with it backs out in front of the others, until all of them can be
    // seen, and waits there. Touching anything ends that.
    if (c.ahead || c.side || c.up || c.turn || this.idle < 0.2 || !this.crowd) this.face = 0;
    if (this.face > 0) {
      this.face -= dt;
      // Square on to the one nearest the middle, so that straight ahead is where the lights are.
      const here = this.at(this.index), mid = [here[0] + this.crowd[0], here[1] + this.crowd[1], here[2] + this.above], p = this.now;
      if (this.mark < 0) for (let j = 0, best = Infinity; j < p.length; j += 3) { const q = (p[j] - mid[0]) ** 2 + (p[j + 1] - mid[1]) ** 2 + (p[j + 2] - mid[2]) ** 2; if (q < best && j !== this.index * 3) { best = q; this.mark = j / 3; } }
      const [x, y, z] = this.at(this.mark).map((v, k) => v - here[k]), to = [x, y - (this.narrow ? 105 : 74), z], d = Math.hypot(...to), v = Math.min(19, 1.3 * d) / (d || 1);
      if (Math.hypot(x, y) > 4) this.angle += near(this.angle, -Math.atan2(x, y)) * (1 - Math.exp(-dt * 3));
      if (d < 2) this.face = 0;
      return to.map((q) => q * v);
    }
    this.angle -= (1.9 * c.turn + 0.75 * c.side * (c.ahead < -0.1 ? -0.4 : 1)) * dt;
    const m = Math.hypot(c.ahead, c.side), v = m > 0 ? speed(m) / m : 0, s = Math.sin(this.angle), k = Math.cos(this.angle);
    this.rush += ((m > 0.76 ? (m - 0.75) * 4 : 0) - this.rush) * (1 - Math.exp(-dt * 2.4));
    return [(-s * c.ahead + k * c.side) * v, (k * c.ahead + s * c.side) * v, 0.72 * Math.sign(c.up) * speed(Math.abs(c.up))];
  }
  grab(on) { this.hands = on; this.face = 7; this.mark = -1; if (on) { this.idle = 1; this.zoomed = true; this.zoom = 3.7; this.rise = Math.min(0.5, Math.max(0.12, this.rise)); } else { this.zoomed = false; this.idle = 3; } }

  look(dx, dy) { this.angle -= dx; this.rise = Math.min(1.45, Math.max(-0.7, this.rise + dy)); this.idle = 0; }
  pull(f) { this.zoomed = true; this.zoom = Math.min(this.hands ? 14 : 240, Math.max(1.8, this.zoom * f)); this.idle = 0; }

  /** Where every drone is, and a moment before and after, to see how it leans. */
  read(show, t) {
    const n = show.fleet.n * 3;
    if (this.now?.length !== n) { this.now = new Float32Array(n); this.back = new Float32Array(n); this.fore = new Float32Array(n); }
    positionsAt(show, t, this.now);
    return this.now;
  }

  /**
   * Moves the eye on by dt seconds. `shore` is where the audience would look
   * from; `pace` is show seconds per real second.
   */
  update(dt, show, t, shore, pace, colours, moving = true) {
    this.k = Math.min(1, Math.max(0, this.k + ((this.on ? 1 : -1.25) * dt) / CLIMB));
    if (!this.on && this.k === 0) { this.index = -1; this.bodies.count = 0; return null; }
    const pos = this.read(show, t), i = Math.min(this.index, show.fleet.n - 1), h = 0.12;
    positionsAt(show, Math.max(0, t - h), this.back); positionsAt(show, Math.min(show.duration, t + h), this.fore);
    if (!this.coast) this.coast = shore.distance;
    this.narrow = shore.aspect < 0.85;
    if (!this.on) this.coast += (shore.distance - this.coast) * (1 - smooth(0, 0.6, this.k));

    // The drone, or a point sliding from the last one to this one.
    this.hop = Math.min(1, this.hop + dt / HOP);
    const s = 1 - smoother(this.hop), p = this.at(i);
    this.focus = p.map((v, k) => v + this.shift[k] * s);
    this.idle += dt;
    // Left alone, the seat turns slowly to keep the swarm in view.
    if (!this.hands) this.rush *= Math.exp(-dt * 2.4);
    if (this.on && !this.calm && !this.hands) { const w = smooth(4, 8, this.idle); this.angle += near(this.angle, this.best(i) + 0.22 * Math.sin((this.sway = (this.sway || 0) + dt * 0.21))) * (1 - Math.exp(-dt * 0.42 * w)); }
    // While the swarm hangs still the seat falls back to take it in, and closes up again to fly.
    const free = this.idle > 5 && !this.zoomed && this.on, want = free ? (moving ? SEAT : 7.5) : this.zoom + (this.calm ? 0 : 1.1 * this.rush);
    this.reach += (want - this.reach) * (1 - Math.exp(-dt * (free ? 0.7 : 7)));
    if (free) this.zoom = this.reach;

    // Pulled right back, the seat looks at the whole swarm and not at one drone.
    this.best(i);
    const wide = smooth(18, 110, this.reach);
    this.focus = [this.focus[0] + this.crowd[0] * wide, this.focus[1] + this.crowd[1] * wide, this.focus[2] + (this.above - this.reach * 0.07) * wide];

    // A knock is felt in the seat, briefly.
    const wreck = show.wreck, clock = wreck ? wreck.at(t) : t, shaken = !this.calm && wreck?.state[i] === FALLING ? Math.exp(-(clock - wreck.hitAt[i]) * 2.2) : 0;
    if (shaken > 0.01) this.focus = this.focus.map((v, k) => v + 0.13 * shaken * Math.sin(clock * (31 + k * 7) + k * 2));

    const e = smoother(this.k), ca = Math.cos(this.angle), sa = Math.sin(this.angle), cr = Math.cos(this.rise), sr = Math.sin(this.rise);
    const seat = [this.focus[0] + sa * cr * this.reach, this.focus[1] - ca * cr * this.reach, Math.max(1.2, this.focus[2] + sr * this.reach)];
    const from = [shore.sway, -shore.distance, 7];
    // Climbs early and swings out a little, so it arrives from the side.
    const eye = from.map((v, k) => v + (seat[k] - v) * (k === 2 ? 1 - (1 - e) ** 1.35 : e));
    const aim = [this.focus[0] - eye[0], this.focus[1] - eye[1], this.focus[2] + 0.1 - eye[2]], d = Math.hypot(...aim) || 1;
    // The drone sits a little to one side, so the swarm fills the rest.
    const c = this.crowd || [0, 0], to = Math.atan2(c[0], c[1]), away = Math.hypot(c[0], c[1]);
    const lean = this.hands ? 0 : (1 - wide) * Math.max(-0.2, Math.min(0.2, near(Math.atan2(aim[0], aim[1]), to) * 0.5)) * smooth(3, 20, away) * e * smooth(4, 8, this.idle) * Math.min(1, shore.aspect / 1.6);
    this.lean = (this.lean || 0) + (lean - (this.lean || 0)) * (1 - Math.exp(-dt * 0.9));
    const yaw = Math.atan2(aim[0], aim[1]) + this.lean, pitch = Math.asin(aim[2] / d), w = smooth(0, 0.5, e);
    const cam = {
      eye, yaw: near(0, yaw) * w, pitch: pitch * w, t: shore.t + (0.52 + (this.calm ? 0 : 0.06 * this.rush) - shore.t) * w, shift: shore.horizon * (1 - w) + 0.1 * w,
      away: this.k, coast: this.coast, waves: this.coast,
    };
    this.measure(dt, i, pace, h);
    this.dress(eye, colours, h, wreck, clock);
    return cam;
  }

  measure(dt, i, pace, h) {
    const p = this.now, x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], s = this.stats;
    let best = Infinity;
    for (let j = 0; j < p.length; j += 3) { if (j === i * 3) continue; const a = p[j] - x, b = p[j + 1] - y, c = p[j + 2] - z, d = a * a + b * b + c * c; if (d < best) best = d; }
    const v = (Math.hypot(this.fore[i * 3] - this.back[i * 3], this.fore[i * 3 + 1] - this.back[i * 3 + 1], this.fore[i * 3 + 2] - this.back[i * 3 + 2]) / (2 * h)) * pace;
    s.nearest = Math.sqrt(best); s.height = z; s.speed += (v - s.speed) * (1 - Math.exp(-dt * 8));
  }

  /** The airframes worth drawing: those near the eye. */
  dress(eye, colours, h, wreck, t) {
    const p = this.now, list = [];
    for (let j = 0; j < p.length; j += 3) {
      const d = (p[j] - eye[0]) ** 2 + (p[j + 1] - eye[1]) ** 2 + (p[j + 2] - eye[2]) ** 2;
      if (d < REACH * REACH && d > 0.9) list.push([d, j / 3]);
    }
    if (list.length > MOST) { list.sort((a, b) => a[0] - b[0]); list.length = MOST; }
    const o = this.data, { from, to, k, dim } = colours;
    list.forEach(([, i], q) => {
      const a = q * 10, j = i * 3;
      for (let c = 0; c < 3; c++) {
        o[a + c] = p[j + c];
        o[a + 3 + c] = (this.fore[j + c] - 2 * p[j + c] + this.back[j + c]) / (h * h);
        o[a + 6 + c] = Math.pow(Math.max(0, from[j + c] + (to[j + c] - from[j + c]) * k), 1.85) * dim * 3.2;
      }
      wreck?.lean?.(i, o, a + 3);
      o[a + 5] += 9.81; o[a + 9] = i;
      if (!wreck || wreck.state[i] === FLYING) return;
      const up = wreck.up(i, t), [level, , ember] = wreck.glow(i, t), fire = [4.2, 0.42, 0.07];
      for (let c = 0; c < 3; c++) { o[a + 3 + c] = up[c]; o[a + 6 + c] += (fire[c] - o[a + 6 + c]) * ember; o[a + 6 + c] *= Math.min(1.6, level); }
    });
    this.bodies.count = list.length;
  }

  /** The drone under a point of the screen, or -1. `project` maps metres to pixels. */
  pick(pos, project, x, y, within) {
    let best = within * within, hit = -1;
    for (let i = 0; i < pos.length / 3; i++) {
      const q = project(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      if (!q) continue;
      const d = (q[0] - x) ** 2 + (q[1] - y) ** 2;
      if (d < best) { best = d; hit = i; }
    }
    return hit;
  }
}

/** Projection to CSS pixels for a camera, matching the shaders. */
export function projector(cam, aspect, width, height) {
  const [cy, sy, cp, sp] = [Math.cos(cam.yaw), Math.sin(cam.yaw), Math.cos(cam.pitch), Math.sin(cam.pitch)];
  return (x, y, z) => {
    const a = x - cam.eye[0], b = y - cam.eye[1], c = z - cam.eye[2];
    const w = a * sy * cp + b * cy * cp + c * sp;
    if (w < 0.4) return null;
    const r = a * cy - b * sy, u = -a * sy * sp - b * cy * sp + c * cp;
    return [(r / (cam.t * aspect * w) + 1) * 0.5 * width, (1 - (u / cam.t - cam.shift * w) / w) * 0.5 * height, w];
  };
}
