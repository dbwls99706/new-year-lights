// Hands on the sticks: keyboard, two thumbs on glass, or a gamepad. All of them
// end up as the four things a drone can be told: ahead, side, up and turn, each
// from -1 to 1. Up to EASY of the way is gentle flying, beyond that it gets fast.
export const EASY = 0.75;

// Physical keys, so that they work with a Korean keyboard switched on.
const KEYS = {
  KeyW: ['ahead', 1], ArrowUp: ['ahead', 1], KeyS: ['ahead', -1], ArrowDown: ['ahead', -1],
  KeyD: ['side', 1], ArrowRight: ['side', 1], KeyA: ['side', -1], ArrowLeft: ['side', -1],
  KeyE: ['up', 1], Space: ['up', 1], KeyQ: ['up', -1], KeyC: ['up', -1],
};
export const steers = (code) => code in KEYS;

const THROW = 58; // pixels a thumb moves for full deflection
const dead = (v, d = 0.12) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));

export class Controls {
  constructor() { this.down = new Set(); this.quick = false; this.sticks = [null, null]; this.out = { ahead: 0, side: 0, up: 0, turn: 0 }; }

  key(code, on, shift) {
    if (steers(code)) { if (on) this.down.add(code); else this.down.delete(code); }
    this.quick = shift;
  }

  /** A thumb comes down: the stick is wherever it lands. Left half climbs and turns, right half moves. */
  touch(id, x, y, width) {
    const k = x < width / 2 ? 0 : 1;
    if (this.sticks[k]) return -1;
    this.sticks[k] = { id, x, y, dx: 0, dy: 0 };
    return k;
  }
  drag(id, x, y) {
    const k = this.sticks.findIndex((s) => s?.id === id);
    if (k < 0) return -1;
    const s = this.sticks[k], dx = (x - s.x) / THROW, dy = (y - s.y) / THROW, m = Math.max(1, Math.hypot(dx, dy));
    s.dx = dx / m; s.dy = dy / m;
    return k;
  }
  lift(id) { const k = this.sticks.findIndex((s) => s?.id === id); if (k >= 0) this.sticks[k] = null; return k; }
  reset() { this.down.clear(); this.quick = false; this.sticks = [null, null]; }

  read(pads = navigator.getGamepads?.() || []) {
    const o = this.out, d = this.down;
    o.ahead = o.side = o.up = o.turn = 0;
    for (const code of d) if (KEYS[code]) { const [axis, v] = KEYS[code]; o[axis] += v; }
    let m = Math.hypot(o.ahead, o.side);
    const top = this.quick ? 1 : EASY;
    if (m) { o.ahead *= top / m; o.side *= top / m; }
    o.up = Math.sign(o.up) * top;
    const [left, right] = this.sticks;
    if (left) { o.turn += dead(left.dx, 0.18); o.up -= dead(left.dy, 0.18); }
    if (right) { o.side += dead(right.dx, 0.08); o.ahead -= dead(right.dy, 0.08); }
    // The same two sticks a drone pilot holds: left climbs and turns, right moves.
    const pad = [...pads].find((p) => p?.connected && p.axes.length >= 4);
    if (pad) { const [lx, ly, rx, ry] = pad.axes; o.turn += dead(lx); o.up -= dead(ly); o.side += dead(rx); o.ahead -= dead(ry); }
    m = Math.hypot(o.ahead, o.side); if (m > 1) { o.ahead /= m; o.side /= m; }
    o.up = Math.max(-1, Math.min(1, o.up)); o.turn = Math.max(-1, Math.min(1, o.turn));
    return o;
  }
  /** A gamepad has been picked up: reason enough to hand over the drone. */
  get grabbed() { return [...(navigator.getGamepads?.() || [])].some((p) => p?.connected && p.axes.length >= 4 && p.axes.slice(0, 4).some((v) => Math.abs(v) > 0.5)); }
}

/** Metres per second for a deflection of m. */
export const speedFor = (m, gentle, fast) => (m <= EASY ? (gentle * m) / EASY : gentle + ((fast - gentle) * (m - EASY)) / (1 - EASY));
