// Two drones, two goals, one question. The smallest possible version of the
// planner, small enough to argue with.
import { beta } from '../planner/timing.js';

export class Demo {
  constructor(canvas, onChange) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.onChange = onChange;
    // In units of a 100-wide board: two starts at the bottom, two goals on top.
    this.p = [[30, 38], [66, 34], [64, 7], [36, 9]];
    this.swapped = this.better(); this.glow = 0; this.drag = -1; this.running = false;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, () => { this.drag = -1; canvas.style.cursor = 'grab'; });
    canvas.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
      if (!d) return;
      e.preventDefault(); this.place(2, this.p[2][0] + d[0], this.p[2][1] + d[1]);
    });
  }
  get height() { return (100 * this.c.clientHeight) / Math.max(1, this.c.clientWidth); }
  at(e) { const r = this.c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.width) * 100]; }
  down(e) {
    const [x, y] = this.at(e);
    let best = 9;
    this.p.forEach((q, i) => { const d = Math.hypot(q[0] - x, q[1] - y); if (d < best) { best = d; this.drag = i; } });
    if (this.drag >= 0) { this.c.setPointerCapture(e.pointerId); this.c.style.cursor = 'grabbing'; }
  }
  move(e) { if (this.drag >= 0) this.place(this.drag, ...this.at(e)); }
  place(i, x, y) {
    x = Math.min(96, Math.max(4, x)); y = Math.min(this.height - 4, Math.max(4, y));
    const mate = this.p[i ^ 1], d = Math.hypot(x - mate[0], y - mate[1]); // keep the pair's own gap
    if (d < 12) { const f = 12 / (d || 1); x = mate[0] + (x - mate[0]) * f; y = mate[1] + (y - mate[1]) * f; }
    this.p[i] = [x, y];
    const next = this.better();
    if (next !== this.swapped) { this.swapped = next; this.glow = 1; }
  }
  /** Is swapping the shorter choice, in summed squares? Same test as p . q < 0. */
  better() {
    const [a, b, g, h] = this.p;
    return (b[0] - a[0]) * (h[0] - g[0]) + (b[1] - a[1]) * (h[1] - g[1]) < 0;
  }
  start() { if (this.running) return; this.running = true; const loop = (t) => { if (!this.running) return; this.draw(t / 1000); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  stop() { this.running = false; }
  draw(time) {
    const { c, g } = this, dpr = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    if (!w) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const k = (w * dpr) / 100, [a, b] = this.p, goals = this.swapped ? [this.p[3], this.p[2]] : [this.p[2], this.p[3]], wrong = this.swapped ? [this.p[2], this.p[3]] : [this.p[3], this.p[2]];
    g.clearRect(0, 0, c.width, c.height);
    const line = (p, q, style, dash) => { g.strokeStyle = style; g.setLineDash(dash.map((v) => v * dpr)); g.lineWidth = 1.5 * dpr; g.beginPath(); g.moveTo(p[0] * k, p[1] * k); g.lineTo(q[0] * k, q[1] * k); g.stroke(); };
    line(a, wrong[0], 'rgba(165,177,198,.22)', [2, 6]); line(b, wrong[1], 'rgba(165,177,198,.22)', [2, 6]);
    this.glow = Math.max(0, this.glow - 0.03);
    const col = `rgba(255,${177 + 60 * this.glow},${74 + 150 * this.glow},${0.55 + 0.45 * this.glow})`;
    line(a, goals[0], col, []); line(b, goals[1], col, []);
    for (const q of [this.p[2], this.p[3]]) { g.strokeStyle = '#e6ecf7'; g.setLineDash([]); g.lineWidth = 1.5 * dpr; g.beginPath(); g.arc(q[0] * k, q[1] * k, 6 * dpr, 0, 7); g.stroke(); }
    for (const q of [a, b]) { g.fillStyle = 'rgba(230,236,247,.5)'; g.beginPath(); g.arc(q[0] * k, q[1] * k, 4 * dpr, 0, 7); g.fill(); }
    const phase = (time % 4.2) / 3, s = beta(Math.min(1, Math.max(0, phase))), u = [0, 1].map((i) => { const p = i ? b : a, q = goals[i]; return [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]; });
    g.globalCompositeOperation = 'lighter';
    for (const q of u) { const r = g.createRadialGradient(q[0] * k, q[1] * k, 0, q[0] * k, q[1] * k, 15 * dpr); r.addColorStop(0, '#fff2dc'); r.addColorStop(0.25, 'rgba(255,177,74,.95)'); r.addColorStop(1, 'rgba(255,120,40,0)'); g.fillStyle = r; g.beginPath(); g.arc(q[0] * k, q[1] * k, 15 * dpr, 0, 7); g.fill(); }
    g.globalCompositeOperation = 'source-over';
    // Exact closest approach and the guarantee for this very configuration.
    const px = b[0] - a[0], py = b[1] - a[1], qx = goals[1][0] - goals[0][0], qy = goals[1][1] - goals[0][1], ex = qx - px, ey = qy - py, ee = ex * ex + ey * ey;
    const m = ee ? Math.min(1, Math.max(0, -(px * ex + py * ey) / ee)) : 0, near = Math.hypot(px + m * ex, py + m * ey), sure = Math.min(Math.hypot(px, py), Math.hypot(qx, qy)) / Math.SQRT2;
    this.onChange?.(near / 10, sure / 10);
  }
}
