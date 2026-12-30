// What happens without the maths. Drones that touch stop flying: they tumble,
// spin or shoot off sideways, come down with whatever they hit on the way, and
// end up afloat. Runs on show time in fixed steps, so a replay crashes alike.
import { positionsAt } from '../planner/show.js';
import { rng } from '../planner/sampling.js';

export const FLYING = 0, FALLING = 1, AFLOAT = 2;
export const DT = 1 / 60, WATER = 0.05;
const G = 9.81, DRAG = G / 16 ** 2; // a dead quadcopter tops out near 16 m/s
const CELL = 1.1, TABLE = 8192, BOUNCE = 0.35;

const slot = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (TABLE - 1);

/** Sparks, embers and spray: written here once, flown by the GPU. */
export class Debris {
  constructor(max = 8192) { this.max = max; this.data = new Float32Array(max * 9).fill(-1e6); this.next = 0; this.fresh = true; this.until = -1; }
  add(x, y, z, vx, vy, vz, born, life, kind) {
    this.data.set([x, y, z, born, vx, vy, vz, life, kind], this.next * 9);
    this.next = (this.next + 1) % this.max; this.fresh = true; this.until = Math.max(this.until, born + life);
  }
}

export class Crash {
  /** `touch` is how close two airframes, half a metre across, may get in one piece. */
  constructor(show, { t = 0, seed = 2027, touch = 0.5, calm = false } = {}) {
    const n = show.fleet.n, f = (k) => new Float32Array(n * k);
    Object.assign(this, { show, n, t, touch, calm, ticks: 0, down: 0, chained: 0, wet: 0, calmed: 0, hurry: false });
    this.random = rng(seed);
    this.state = new Uint8Array(n);
    this.pos = f(3); this.vel = f(3); this.was = f(3); this.plan = f(3);
    this.hitAt = f(1); this.wetAt = f(1);
    this.lift = f(1); this.fade = f(1); this.tilt = f(1); this.roll = f(1); this.turn = f(1); this.phase = f(1); this.fire = f(1);
    this.fall = f(4); this.drop = f(4); // for the renderer
    this.head = new Int32Array(TABLE); this.next = new Int32Array(n);
    this.debris = new Debris();
    this.end = show.segments.find((s) => s.kind === 'hold').t0;
    positionsAt(show, t, this.pos);
  }

  get falling() { return this.down - this.wet; }
  /** The time that goes with hitAt and wetAt, at show time t. */
  at(t) { return t; }
  /** Nobody is in trouble any more. */
  get over() { return this.t >= this.end && !this.falling; }
  /** And those afloat have drifted far enough apart to take off again. `hurry` speeds that up. */
  get settled() { return this.over && this.calmed > 0; }

  advance(t) {
    if (this.settled) { this.t = t; return; }
    while (this.t + DT <= t) this.tick();
  }

  tick() {
    const { show, n, pos, vel, was, plan, state } = this, t = this.t + DT;
    was.set(pos); positionsAt(show, t, plan);
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      if (state[i] === FLYING) for (let k = j; k < j + 3; k++) { vel[k] = (plan[k] - pos[k]) / DT; pos[k] = plan[k]; }
      else if (state[i] === FALLING) this.tumble(i, t);
    }
    this.t = t; this.ticks++;
    if (this.t < this.end + 1 || this.falling) this.collide();
    if (this.wet && (this.hurry || this.ticks % 4 === 0)) for (let k = this.hurry ? 3 : 1; k > 0 && !this.calmed; k--) this.spread();
  }

  /** Which way up a broken drone is. */
  up(i, t = this.t) {
    const age = (this.state[i] === AFLOAT ? this.wetAt[i] : t) - this.hitAt[i], a = this.tilt[i] + this.roll[i] * age, p = this.phase[i] + this.turn[i] * age, s = Math.sin(a);
    return [s * Math.cos(p), s * Math.sin(p), Math.cos(a)];
  }

  tumble(i, t) {
    const { pos, vel } = this, j = i * 3, age = t - this.hitAt[i], u = this.up(i, t), push = this.lift[i] * G * Math.exp(-age / this.fade[i]);
    const slow = DRAG * Math.hypot(vel[j], vel[j + 1], vel[j + 2]);
    for (let k = 0; k < 3; k++) { vel[j + k] += (push * u[k] - (k === 2 ? G : 0) - slow * vel[j + k]) * DT; pos[j + k] += vel[j + k] * DT; }
    if (this.fire[i] && !this.calm && (this.ticks + i) % 3 === 0) {
      const r = this.random, late = r() * 3 * DT; // scattered along the way, or the trail looks dotted
      this.debris.add(pos[j] - vel[j] * late, pos[j + 1] - vel[j + 1] * late, pos[j + 2] - vel[j + 2] * late, vel[j] * 0.3 + (r() - 0.5) * 1.6, vel[j + 1] * 0.3 + (r() - 0.5) * 1.6, vel[j + 2] * 0.3 + r(), t, 0.35 + r() * 0.8, 1);
    }
    if (pos[j + 2] > WATER) return;
    this.state[i] = AFLOAT; this.wetAt[i] = t; this.wet++;
    if (!this.calm) for (let q = 0, r = this.random; q < 9; q++) { const a = r() * 6.283, s = 0.6 + r() * 1.6; this.debris.add(pos[j], pos[j + 1], 0.1, Math.cos(a) * s, Math.sin(a) * s, 3 + r() * 4.5, t, 0.9 + r() * 0.5, 2); }
    pos[j + 2] = WATER; vel[j] = vel[j + 1] = vel[j + 2] = 0;
  }

  /** Everyone still in the air against everyone else, along the whole step. */
  collide() {
    const { n, pos, was, state, head, next } = this, near = this.touch ** 2;
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      if (state[i] === AFLOAT) continue;
      const a = i * 3, x = Math.floor(pos[a] / CELL), y = Math.floor(pos[a + 1] / CELL), z = Math.floor(pos[a + 2] / CELL);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        for (let j = head[slot(x + dx, y + dy, z + dz)]; j >= 0; j = next[j]) {
          if (state[i] === FALLING && state[j] === FALLING) continue; // both past saving
          if (this.apart(i, j)) continue;
          const b = j * 3, px = was[b] - was[a], py = was[b + 1] - was[a + 1], pz = was[b + 2] - was[a + 2];
          const ex = pos[b] - pos[a] - px, ey = pos[b + 1] - pos[a + 1] - py, ez = pos[b + 2] - pos[a + 2] - pz, ee = ex * ex + ey * ey + ez * ez;
          const s = ee > 1e-12 ? Math.min(1, Math.max(0, -(px * ex + py * ey + pz * ez) / ee)) : 0, qx = px + ex * s, qy = py + ey * s, qz = pz + ez * s;
          if (qx * qx + qy * qy + qz * qz < near) this.hit(i, j, qx, qy, qz);
        }
      }
      const c = slot(x, y, z); next[i] = head[c]; head[c] = i;
    }
  }

  /** Pairs known to be clear of each other. */
  apart() { return false; }

  hit(i, j, x, y, z) {
    const { vel, pos, state } = this, r = this.random, a = i * 3, b = j * 3, d = Math.hypot(x, y, z) || 1, m = [x / d, y / d, z / d];
    let speed = 0;
    for (let k = 0; k < 3; k++) speed += (vel[a + k] - vel[b + k]) * m[k];
    const push = 0.5 * (1 + BOUNCE) * Math.max(0, speed), struck = state[i] === FALLING || state[j] === FALLING;
    for (let k = 0; k < 3; k++) { vel[a + k] -= push * m[k]; vel[b + k] += push * m[k]; }
    for (const q of [i, j]) if (state[q] === FLYING) { this.fail(q); if (struck) this.chained++; }
    const at = [0, 1, 2].map((k) => (pos[a + k] + pos[b + k]) / 2), v = [0, 1, 2].map((k) => (vel[a + k] + vel[b + k]) / 2);
    if (!this.calm) for (let q = 0; q < 11; q++) {
      const w = r() * 2 - 1, g = r() * 6.283, h = Math.sqrt(1 - w * w), s = 2.5 + r() * 7;
      this.debris.add(...at, v[0] * 0.5 + h * Math.cos(g) * s, v[1] * 0.5 + h * Math.sin(g) * s, v[2] * 0.5 + w * s, this.t, 0.45 + r() * 0.75, 0);
    }
  }

  /** Half go down like stones, a third spiral, and the rest run away at full throttle. */
  fail(i) {
    const r = this.random, way = r() < 0.5 ? -1 : 1, kind = r(), set = (lift, fade, tilt, roll, turn) => { this.lift[i] = lift; this.fade[i] = fade; this.tilt[i] = tilt; this.roll[i] = roll; this.turn[i] = turn; };
    if (kind < 0.52) set(r() * 0.3, 1, r(), way * (3 + r() * 7), r() * 2);
    else if (kind < 0.87) set(0.5 + r() * 0.35, 4, 0.5 + r() * 0.5, 0, way * (4 + r() * 5));
    else set(1.3 + r() * 0.7, 1.7, 0.9 + r() * 0.6, 0.2 * way, way * r() * 0.8);
    this.phase[i] = r() * 6.283; this.fire[i] = r() < 0.4 ? 1 : 0;
    for (let k = 0; k < 3; k++) this.vel[i * 3 + k] += (r() - 0.5) * 3;
    this.state[i] = FALLING; this.hitAt[i] = this.t; this.down++;
  }

  /**
   * The swell nudges drones on the water apart. Take-off is planned from where
   * they lie, and never brings two closer than 71% of the gap they start with.
   */
  spread() {
    const { n, pos, state, head, next } = this, gap = this.show.fleet.spacing;
    let worst = 0;
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      if (state[i] !== AFLOAT) continue;
      const a = i * 3, x = Math.floor(pos[a] / gap), y = Math.floor(pos[a + 1] / gap);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let j = head[slot(x + dx, y + dy, 0)]; j >= 0; j = next[j]) {
        const b = j * 3;
        let ex = pos[b] - pos[a], ey = pos[b + 1] - pos[a + 1], d = Math.hypot(ex, ey);
        if (d >= gap) continue;
        if (d < 1e-3) { ex = this.random() - 0.5; ey = this.random() - 0.5; d = Math.hypot(ex, ey) || 1; } else worst = Math.max(worst, gap - d);
        const s = Math.min(0.09, (gap - Math.min(d, gap)) * 0.3 + 0.004) / d;
        pos[a] -= ex * s; pos[a + 1] -= ey * s; pos[b] += ex * s; pos[b + 1] += ey * s;
      }
      const c = slot(x, y, 0); next[i] = head[c]; head[c] = i;
    }
    if (this.over && worst < gap * 0.35) this.calmed++;
  }

  /** Overrides planned positions for everyone who has left the plan. */
  place(out, t) {
    const { n, pos, vel, state } = this, d = t - this.t;
    for (let i = 0; i < n; i++) {
      if (state[i] === FLYING) continue;
      const j = i * 3;
      out[j] = pos[j] + vel[j] * d; out[j + 1] = pos[j + 1] + vel[j + 1] * d; out[j + 2] = Math.max(WATER, pos[j + 2] + vel[j + 2] * d);
    }
    return out;
  }

  /** How brightly a broken drone burns, how much of that is a flash, how much is fire. */
  glow(i, t) {
    const age = t - this.hitAt[i], flash = this.calm ? 0 : Math.exp(-age * 2.6), wave = Math.sin(t * (9 + (i % 7)) + i * 2.4) * Math.sin(t * 5.3 + i);
    if (this.state[i] === AFLOAT) return [(0.05 + 0.5 * Math.exp(-(t - this.wetAt[i]) * 0.3)) * (0.8 + 0.2 * wave), 0, 0.75];
    const lamp = this.fire[i] ? 1.15 + 0.35 * wave : 0.5 + (this.calm ? 0 : 0.4 * wave);
    return [lamp + 2.2 * flash, flash, this.fire[i] ? 0.55 + 0.45 * Math.min(1, age) : 0.75];
  }

  /** Fills the renderer's view of the fallen; `back` is the exposure in show seconds. */
  fill(t, back) {
    const { n, state, pos, vel, fall, drop } = this, d = t - this.t;
    for (let i = 0; i < n; i++) {
      if (state[i] === FLYING) continue;
      const j = i * 3, q = i * 4, [level, , ember] = this.glow(i, t);
      fall[q] = pos[j] + vel[j] * d; fall[q + 1] = pos[j + 1] + vel[j + 1] * d; fall[q + 2] = Math.max(WATER, pos[j + 2] + vel[j + 2] * d); fall[q + 3] = 1 + level;
      drop[q] = vel[j] * back; drop[q + 1] = vel[j + 1] * back; drop[q + 2] = vel[j + 2] * back; drop[q + 3] = ember;
    }
  }
}
