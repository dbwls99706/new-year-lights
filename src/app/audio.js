// What a drone show by the sea sounds like from the beach. Three quiet layers
// loop at different lengths, so together they do not repeat: waves, people
// talking too far off to follow, and the propellers, which blur into a hush.
// Fireworks and the midnight bell come on top.
const LAYERS = { waves: { loop: 62, level: 0.66 }, voices: { loop: 47, level: 0.34 }, swarm: { loop: 29, level: 0.2 } };
const MARGIN = 0.25; // each loop carries half a second of itself at either end
const SLOT = 3.2, SHELLS = 8, FIZZ = [1, 4]; // fireworks.mp3: seconds per firework, how many, and which of them crackle
const LAG = 0.45; // light first, then the bang

export class Sound {
  constructor() { this.on = false; this.ctx = null; this.level = {}; this.tolls = []; this.last = -1; }

  async enable(on) {
    this.on = on;
    if (on && !this.ctx) this.build();
    if (!this.ctx) return;
    clearTimeout(this.sleep);
    if (on) await this.ctx.resume(); else this.sleep = setTimeout(() => this.ctx.suspend(), 1600);
    if (this.on === on) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, on ? 0.9 : 0.3);
  }

  build(ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!ctx && !Ctx) return;
    const c = (this.ctx = ctx || new Ctx());
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    this.ready = Promise.all([
      ...Object.entries(LAYERS).map(async ([name, { loop, level }]) => {
        const g = (this.level[name] = c.createGain()); g.gain.value = 0; g.connect(this.master);
        const buffer = await this.load(name);
        if (!buffer) return;
        const s = c.createBufferSource();
        Object.assign(s, { buffer, loop: true, loopStart: MARGIN, loopEnd: MARGIN + loop });
        s.connect(g); s.start(0, MARGIN + Math.random() * loop); g.gain.setTargetAtTime(level, c.currentTime, 0.8);
      }),
      this.load('fireworks').then((b) => { this.shells = b; }), this.load('bell').then((b) => { this.toll = b; }),
    ]);
  }

  async load(name) {
    try {
      const r = await fetch(new URL(`../../sounds/${name}.mp3`, import.meta.url));
      if (!r.ok) throw new Error(r.status);
      const data = await r.arrayBuffer();
      return await new Promise((done, fail) => { this.ctx.decodeAudioData(data, done, fail); });
    } catch (e) { console.warn('sound', name, e); return null; }
  }

  play(buffer, delay, gain, { from = 0, length, pan = 0, rate = 1 } = {}) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner?.();
    s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = gain;
    if (p) { p.pan.value = pan; s.connect(g).connect(p).connect(this.master); } else s.connect(g).connect(this.master);
    s.start(c.currentTime + delay, from, length);
    return { s, g };
  }

  /** One firework, `delay` seconds from now; x runs from -1 to 1 across the sky. */
  firework(delay, x = 0, big = 0.5, fizz = false) {
    if (!this.on || !this.shells) return;
    let i;
    do i = fizz ? FIZZ[(Math.random() * FIZZ.length) | 0] : (Math.random() * SHELLS) | 0; while (i === this.last && !fizz);
    this.last = i;
    this.play(this.shells, delay + LAG + Math.random() * 0.08, 0.3 + 0.22 * big, { from: i * SLOT, length: SLOT, pan: 0.6 * x, rate: 0.9 + 0.2 * Math.random() });
  }

  /** The New Year bell: a few unhurried strokes, each softer than the last. */
  bell(strokes = 3, gap = 6.5) {
    if (!this.on || !this.toll) return;
    this.hush();
    for (let k = 0; k < strokes; k++) this.tolls.push(this.play(this.toll, 0.05 + k * gap, 0.46 * 0.76 ** k));
    const g = this.level.waves.gain, t = this.ctx.currentTime, { level } = LAYERS.waves; // the sea makes room for it
    g.cancelScheduledValues(t); g.setTargetAtTime(level * 0.62, t, 0.5); g.setTargetAtTime(level, t + strokes * gap, 3);
  }
  hush() { for (const { s, g } of this.tolls) { g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5); try { s.stop(this.ctx.currentTime + 3); } catch { /* already over */ } } this.tolls = []; }

  /** The people on the shore stir a little, then settle down again. */
  stir(amount = 1) {
    if (!this.on || !this.ctx) return;
    const g = this.level.voices.gain, t = this.ctx.currentTime, { level } = LAYERS.voices;
    g.cancelScheduledValues(t); g.setTargetAtTime(level * (1 + amount), t, 0.7); g.setTargetAtTime(level, t + 4, 3);
  }

  /** Called every frame with how hard the propellers are working, 0 to 1. */
  update(effort) {
    if (!this.on || !this.ctx || Math.abs(effort - (this.effort ?? -1)) < 0.02) return;
    this.effort = effort;
    this.level.swarm.gain.setTargetAtTime(LAYERS.swarm.level * (1 + 1.9 * effort), this.ctx.currentTime, 0.5);
  }

  stream() {
    if (!this.ctx) return null;
    const d = this.ctx.createMediaStreamDestination(); this.master.connect(d); return d.stream;
  }
}
