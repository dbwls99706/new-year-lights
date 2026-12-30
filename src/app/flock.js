// Someone has taken the controls. One drone leaves the plan and goes where it is
// flown; the others make way, close up behind it and settle back into place.
// They can only accelerate so hard, so they make way for a gentle pilot and not
// for a reckless one. Whoever falls takes off again a little later.
//
// Runs on real seconds. The plan underneath keeps to its own time, may change
// at any moment, and never hears about any of this.
import { plannedAt } from '../planner/show.js';
import { AFLOAT, Crash, DT, FALLING, FLYING, WATER } from './crash.js';

const GAP = 2.4, REACH = 7; // metres kept clear around the pilot; metres over which everyone else closes ranks to allow it
const SIGHT = 5; // how far ahead of the pilot they can tell where it is going
const FORESEE = 0.55; // seconds of their own path they look ahead
const YIELD = 3, EASE = 3.5, PANIC = 9; // m/s^2 to make way, to close up again, and when it gets tight
const NEAR = 1.7, GRACE = 1.2; // closer than this they stop caring where they belong; seconds before a new pilot can hit anyone
// How close to the pilot is too close: half a metre of airframe and the air it throws about, which reaches further at speed.
const wash = (v) => 0.7 + 0.075 * Math.max(0, v - 11);
const PUSH = 17, GRIP = 3.2; // the pilot's own acceleration, and how briskly it answers
const ROOM = 0.95; // metres that those making way leave each other
const HOME = 9; // m/s on the way back from the water
export const GENTLE = 10, FAST = 20;

export class Flock extends Crash {
  constructor(show, t, { calm = false, seed = 2027 } = {}) {
    super(show, { calm, seed });
    const { n } = this, f = (k) => new Float32Array(n * k);
    Object.assign(this, { loose: true, pilot: -1, want: [0, 0, 0], shore: 190, now: 0, since: 0, rate: 1, total: 0, off: f(3), offV: f(3), acc: f(3), last: f(3), rest: f(1), lit: f(1).fill(1), busy: [], moved: new Uint8Array(n), home: new Uint8Array(n), seen: f(3) });
    this.follow(show, t);
    plannedAt(show, t, this.plan); this.last.set(this.plan); this.pos.set(this.plan); this.vel.fill(0);
  }

  /** The plan has changed under everyone. It takes over without a jump, so nothing else does. */
  follow(show, t) { this.show = show; this.shown = t; show.wreck = this; }

  at() { return this.now; }
  // Nobody has to wait for this to be over before the plan can go on.
  get over() { return true; }
  get settled() { return true; }
  /** Everyone is back where the plan wants them. */
  get idle() { return this.pilot < 0 && !this.down && !this.moved.includes(1); }
  get flown() { return this.pilot >= 0 && this.state[this.pilot] === FLYING; }

  take(i) { if (this.pilot === i) return; this.release(); this.pilot = i; this.since = this.t; this.moved[i] = this.home[i] = 0; this.lit[i] = 1; this.want.fill(0); }

  release() {
    const i = this.pilot;
    this.pilot = -1;
    if (i >= 0 && this.state[i] === FLYING) this.rejoin(i);
  }

  /** From wherever it is back to its place in the plan. */
  rejoin(i) {
    const { pos, vel, plan, last, off, offV } = this;
    for (let k = i * 3; k < i * 3 + 3; k++) { off[k] = pos[k] - plan[k]; offV[k] = vel[k] - (plan[k] - last[k]) / DT; }
    this.moved[i] = this.home[i] = 1;
  }

  /** dt real seconds have passed and the show has got to t. */
  advance(t, dt) {
    if (!(dt > 0)) return;
    const gone = t - this.shown;
    if (gone > 1e-7 && gone < 3) this.rate = gone / dt;
    this.now += dt; this.shown = t;
    while (this.t + DT <= this.now) this.tick(t - (this.now - this.t - DT) * (gone > 0 ? this.rate : 0));
  }

  tick(shown) {
    const { n, pos, vel, was, plan, last, state, moved, off, offV, acc } = this;
    this.t += DT; this.ticks++;
    was.set(pos); last.set(plan); plannedAt(this.show, shown, plan);
    if (this.flown) this.steer(this.pilot);
    const p = this.flown ? this.pilot : -1, a = Math.max(0, p) * 3, X = pos[a], Y = pos[a + 1], Z = pos[a + 2], far = REACH + SIGHT;
    const sp = Math.hypot(vel[a], vel[a + 1], vel[a + 2]), see = Math.min(1, SIGHT / Math.max(0.1, sp)), lx = vel[a] * see, ly = vel[a + 1] * see, lz = vel[a + 2] * see;
    this.busy.length = 0;
    for (let i = 0; i < n; i++) {
      if (state[i] === FALLING) { this.tumble(i, this.t); continue; }
      if (state[i] === AFLOAT) { if (this.t - this.wetAt[i] > this.rest[i]) this.relaunch(i); else continue; }
      if (i === p) continue;
      const j = i * 3, vx = (plan[j] - last[j]) / DT, vy = (plan[j + 1] - last[j + 1]) / DT, vz = (plan[j + 2] - last[j + 2]) / DT;
      let tx = 0, ty = 0, tz = 0;
      if (p >= 0) {
        const x = plan[j] - X, y = plan[j + 1] - Y, z = plan[j + 2] - Z, own = Math.hypot(vx, vy, vz) * FORESEE;
        if (Math.abs(x) < far + own && Math.abs(y) < far + own && Math.abs(z) < far + own) {
          // The stretch the pilot is about to cover, seen from this drone. Distance to it,
          // d, shrinks no gap between two others by more than GAP / REACH when d becomes
          // GAP + d (1 - GAP / REACH).
          const sx = lx - vx * FORESEE, sy = ly - vy * FORESEE, sz = lz - vz * FORESEE, ss = sx * sx + sy * sy + sz * sz, s = Math.sqrt(ss);
          const q = ss > 1e-6 ? Math.min(1, Math.max(0, (x * sx + y * sy + z * sz) / ss)) : 0, dx = x - sx * q, dy = y - sy * q, dz = z - sz * q, d = Math.hypot(dx, dy, dz);
          if (d < REACH) {
            // Aside rather than ahead; dead ahead, everyone has a side of their own.
            const along = ss > 1e-6 ? ((dx * sx + dy * sy + dz * sz) / ss) * 0.8 * Math.min(1, s) : 0, h = i * 2.39996;
            let ux = dx - sx * along + 0.14 * Math.cos(h), uy = dy - sy * along + 0.14 * Math.sin(h), uz = dz - sz * along + 0.14 * Math.sin(h * 1.7);
            const m = (GAP * (1 - d / REACH)) / (Math.hypot(ux, uy, uz) || 1);
            tx = ux * m; ty = uy * m; tz = uz * m;
          }
        }
      }
      if (!moved[i] && tx === 0 && ty === 0 && tz === 0) {
        for (let k = 0; k < 3; k++) pos[j + k] = plan[j + k];
        vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz; continue;
      }
      moved[i] = 1; if (!this.home[i]) this.busy.push(i);
      const ex = tx - off[j], ey = ty - off[j + 1], ez = tz - off[j + 2], e = Math.hypot(ex, ey, ez);
      const away = tx * tx + ty * ty + tz * tz > off[j] ** 2 + off[j + 1] ** 2 + off[j + 2] ** 2 || ex * tx + ey * ty + ez * tz > 0, most = away ? YIELD : EASE;
      const v = e > 1e-5 ? Math.min(this.home[i] ? HOME : 14, 8 * e, Math.sqrt(1.2 * most * e)) / e : 0;
      let ax = (ex * v - offV[j]) * 14, ay = (ey * v - offV[j + 1]) * 14, az = (ez * v - offV[j + 2]) * 14;
      let g = Math.hypot(ax, ay, az), c = g > most ? most / g : 1; ax *= c; ay *= c; az *= c;
      if (p >= 0) { // too close for manners: straight away from the pilot's path, from where it really is
        const x = plan[j] + off[j] - X, y = plan[j + 1] + off[j + 1] - Y, z = plan[j + 2] + off[j + 2] - Z;
        if (x * x + y * y + z * z < (NEAR + SIGHT) ** 2) {
          const q = sp > 0.1 ? Math.min(1, Math.max(0, (x * lx + y * ly + z * lz) / (lx * lx + ly * ly + lz * lz))) : 0, dx = x - lx * q, dy = y - ly * q, dz = z - lz * q, d = Math.hypot(dx, dy, dz);
          if (d < NEAR) {
            const ux = dx / (d || 1), uy = dy / (d || 1), uz = dz / (d || 1), out = (10 * (1 - d / NEAR) + 0.6 - (ux * (vx + offV[j]) + uy * (vy + offV[j + 1]) + uz * (vz + offV[j + 2]))) * 14, more = out - (ax * ux + ay * uy + az * uz);
            if (more > 0) { ax += ux * more; ay += uy * more; az += uz * more; g = Math.hypot(ax, ay, az); c = g > PANIC ? PANIC / g : 1; ax *= c; ay *= c; az *= c; }
          }
        }
      }
      offV[j] += ax * DT; offV[j + 1] += ay * DT; offV[j + 2] += az * DT; acc[j] = ax; acc[j + 1] = ay; acc[j + 2] = az;
      for (let k = 0; k < 3; k++) { off[j + k] += offV[j + k] * DT; pos[j + k] = plan[j + k] + off[j + k]; }
      vel[j] = vx + offV[j]; vel[j + 1] = vy + offV[j + 1]; vel[j + 2] = vz + offV[j + 2];
      if (this.lit[i] < 1) this.lit[i] = Math.min(1, this.lit[i] + DT / 1.6);
      if (e < 0.004 && tx === 0 && ty === 0 && tz === 0 && Math.hypot(offV[j], offV[j + 1], offV[j + 2]) < 0.03) { moved[i] = this.home[i] = 0; for (let k = 0; k < 3; k++) off[j + k] = offV[j + k] = acc[j + k] = 0; }
    }
    this.spare();
    this.meet();
  }

  /** Those who move aside in a hurry mind the ones next to them, who may be slower off the mark. */
  spare() {
    const { busy, pos, vel, off, offV } = this;
    for (let a = 1; a < busy.length; a++) for (let b = 0; b < a; b++) {
      const i = busy[a] * 3, j = busy[b] * 3, x = pos[i] - pos[j];
      if (x > ROOM || x < -ROOM) continue;
      const y = pos[i + 1] - pos[j + 1], z = pos[i + 2] - pos[j + 2], dd = x * x + y * y + z * z;
      if (dd > ROOM * ROOM || dd < 1e-9) continue;
      const d = Math.sqrt(dd), u = [x / d, y / d, z / d], shut = Math.max(0, -((vel[i] - vel[j]) * u[0] + (vel[i + 1] - vel[j + 1]) * u[1] + (vel[i + 2] - vel[j + 2]) * u[2])) / 2, push = (ROOM - d) * 0.12;
      for (let k = 0; k < 3; k++) {
        off[i + k] += u[k] * push; pos[i + k] += u[k] * push; offV[i + k] += u[k] * shut; vel[i + k] += u[k] * shut;
        off[j + k] -= u[k] * push; pos[j + k] -= u[k] * push; offV[j + k] -= u[k] * shut; vel[j + k] -= u[k] * shut;
      }
    }
  }

  /** The pilot's drone answers the sticks, and is held back softly at the edges of the bay. */
  steer(i) {
    const { pos, vel, acc, want } = this, j = i * 3, lo = [-330, 14 - this.shore, 1.3], hi = [330, 330, 260];
    let g = 0;
    for (let k = 0; k < 3; k++) { const w = Math.max((lo[k] - pos[j + k]) * 2.2, Math.min((hi[k] - pos[j + k]) * 2.2, want[k])); acc[j + k] = (w - vel[j + k]) * GRIP; g += acc[j + k] ** 2; }
    g = Math.sqrt(g); const c = g > PUSH ? PUSH / g : 1;
    for (let k = 0; k < 3; k++) { acc[j + k] *= c; vel[j + k] += acc[j + k] * DT; pos[j + k] += vel[j + k] * DT; }
    pos[j + 2] = Math.max(0.4, pos[j + 2]);
  }

  /** The plan and the way they make way keep everyone else apart. That leaves the pilot, and wreckage. */
  apart(i, j) { return this.state[i] === FLYING && this.state[j] === FLYING && ((i !== this.pilot && j !== this.pilot) || this.t - this.since < GRACE); }
  meet() {
    if (this.falling) this.collide();
    if (!this.flown || this.t - this.since < GRACE) return;
    const { n, pos, was, state, pilot } = this, a = pilot * 3, near = wash(Math.hypot(this.vel[a], this.vel[a + 1], this.vel[a + 2])) ** 2;
    for (let j = 0; j < n; j++) {
      if (j === pilot || state[j] !== FLYING) continue;
      const b = j * 3, x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2];
      if (x * x + y * y + z * z > 4) continue;
      const px = was[b] - was[a], py = was[b + 1] - was[a + 1], pz = was[b + 2] - was[a + 2], ex = x - px, ey = y - py, ez = z - pz, ee = ex * ex + ey * ey + ez * ez;
      const s = ee > 1e-12 ? Math.min(1, Math.max(0, -(px * ex + py * ey + pz * ez) / ee)) : 0, qx = px + ex * s, qy = py + ey * s, qz = pz + ez * s;
      if (qx * qx + qy * qy + qz * qz < near) { this.hit(pilot, j, qx, qy, qz); return; }
    }
  }

  fail(i) {
    super.fail(i);
    this.total++; this.moved[i] = this.home[i] = 0; this.rest[i] = 2.6 + 4 * this.random();
  }

  relaunch(i) {
    this.state[i] = FLYING; this.down--; this.wet--; this.lit[i] = 0.08;
    for (let k = i * 3; k < i * 3 + 3; k++) this.vel[k] = 0;
    this.rejoin(i);
  }

  place(out, t) {
    const { n, pos, vel, off, offV, state, moved, pilot } = this, d = (t - this.shown) / this.rate + this.now - this.t;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      if (state[i] !== FLYING || i === pilot) { out[j] = pos[j] + vel[j] * d; out[j + 1] = pos[j + 1] + vel[j + 1] * d; out[j + 2] = Math.max(WATER, pos[j + 2] + vel[j + 2] * d); } else if (moved[i]) for (let k = j; k < j + 3; k++) out[k] += off[k] + offV[k] * d;
    }
    return out;
  }

  /** What a drone does beyond the plan, as an acceleration, for the way it leans. */
  lean(i, out, at) {
    if (this.state[i] !== FLYING || (i !== this.pilot && !this.moved[i])) return;
    const drag = i === this.pilot ? 0.3 : 0; // into the wind
    for (let k = 0; k < 3; k++) out[at + k] += this.acc[i * 3 + k] + (k < 2 ? drag * this.vel[i * 3 + k] : 0);
  }

  fill(t, back) {
    const { n, state, moved, vel, fall, drop, seen, pilot, lit } = this;
    super.fill(this.t, back);
    this.place(plannedAt(this.show, this.shown, seen), this.shown);
    for (let i = 0; i < n; i++) {
      const j = i * 3, q = i * 4;
      if (state[i] === FLYING) { fall[q + 3] = moved[i] || i === pilot ? 0.25 * lit[i] : 0; drop[q + 3] = 0; }
      if (!fall[q + 3]) continue;
      for (let k = 0; k < 3; k++) { fall[q + k] = seen[j + k]; drop[q + k] = vel[j + k] * back; }
    }
  }
}
