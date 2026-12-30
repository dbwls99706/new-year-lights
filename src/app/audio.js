// All sound is synthesised. The bell follows the Divine Bell of King Seongdeok
// (771): two mode pairs a fraction of a hertz apart, 64.07/64.42 Hz and
// 168.52/168.63 Hz, whose interference is the slow breathing called maengnori.

const PAIRS = [
  // frequency pair, loudness, seconds to fade by 60 dB
  [64.07, 64.42, 0.95, 26], [168.52, 168.63, 0.62, 19], [360.1, 360.9, 0.2, 7],
  [477.0, 478.3, 0.1, 4.2], [546.5, 547.9, 0.075, 3.2], [689.2, 691.0, 0.05, 2.2], [1140, 1144, 0.02, 1.1],
];
// Pyeongjo-like pentatonic, two octaves, around D.
const SCALE = [146.83, 164.81, 196.0, 220.0, 246.94, 293.66, 329.63, 392.0, 440.0, 493.88];

export class Sound {
  constructor() { this.on = false; this.ctx = null; }

  async enable(on) {
    this.on = on;
    if (on && !this.ctx) this.build();
    if (!this.ctx) return;
    if (on) await this.ctx.resume();
    this.master.gain.setTargetAtTime(on ? 0.85 : 0, this.ctx.currentTime, 0.25);
  }

  build() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const c = (this.ctx = new Ctx());
    this.master = c.createGain(); this.master.gain.value = 0;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.ratio.value = 8;
    this.master.connect(limiter).connect(c.destination);
    this.tap = limiter;
    this.hall = c.createConvolver(); this.hall.buffer = this.impulse(4.6);
    const wet = c.createGain(); wet.gain.value = 0.55; this.hall.connect(wet).connect(this.master);

    const noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = noise;
    const loop = (freq, q, type, gain) => {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
      s.connect(f).connect(g).connect(this.master); s.start(0, Math.random() * 3);
      return g;
    };
    // Surf, breathing slowly.
    const surf = loop(420, 0.3, 'lowpass', 0.05), lfo = c.createOscillator(), depth = c.createGain();
    lfo.frequency.value = 0.09; depth.gain.value = 0.03; lfo.connect(depth).connect(surf.gain); lfo.start();
    // The swarm: thousands of small propellers blur into a soft band of sound.
    this.swarm = loop(620, 1.6, 'bandpass', 0);

    // A held chord under everything.
    this.pad = c.createGain(); this.pad.gain.value = 0.0;
    const soft = c.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 620; soft.connect(this.pad); this.pad.connect(this.master); this.pad.connect(this.hall);
    for (const [f, a] of [[73.42, 0.5], [110, 0.32], [146.83, 0.3], [220, 0.16], [246.94, 0.1]]) for (const det of [-4, 4]) {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det; g.gain.value = a * 0.5; o.connect(g).connect(soft); o.start();
    }
    this.pad.gain.setTargetAtTime(0.075, c.currentTime, 3);
    this.nextPluck = c.currentTime + 1; this.step = 4;
  }

  impulse(seconds) {
    const c = this.ctx, n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const e = (1 - i / n) ** 3.4; y += (Math.random() * 2 - 1 - y) * (0.25 + 0.5 * e); d[i] = y * e; } }
    return b;
  }

  bell(strength = 1) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + 0.02;
    for (const [f1, f2, a, fade] of PAIRS) for (const f of [f1, f2]) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(a * 0.3 * strength, t + (f < 200 ? 0.03 : 0.006));
      g.gain.setTargetAtTime(0, t + 0.05, fade / 6.9);
      o.connect(g); g.connect(this.master); if (f > 100) g.connect(this.hall);
      o.start(t); o.stop(t + fade * 1.3);
    }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); // the wooden striker
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.18);
    g.gain.setValueAtTime(0.55 * strength, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24); s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + 0.3);
  }

  /** Plucked string, Karplus-Strong. */
  pluck(freq, when, gain) {
    const c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * 2.6), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
    const p = Math.max(2, Math.round(sr / freq));
    let y = 0;
    for (let i = 0; i < p; i++) { y += (Math.random() * 2 - 1 - y) * 0.45; d[i] = y; }
    for (let i = p; i < n; i++) d[i] = (d[i - p] * 0.52 + d[i - p + (i > p ? -1 : 0)] * 0.476);
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b;
    // The left hand presses the string after the pluck: a small wavering bend.
    s.playbackRate.setValueAtTime(1, when); s.playbackRate.linearRampToValueAtTime(1.018, when + 0.35); s.playbackRate.linearRampToValueAtTime(0.994, when + 0.62); s.playbackRate.linearRampToValueAtTime(1, when + 0.9);
    g.gain.value = gain; s.connect(g); g.connect(this.master); g.connect(this.hall); s.start(when);
  }

  pluckNow(freq, gain) { if (this.on && this.ctx) this.pluck(freq, this.ctx.currentTime + 0.01, gain); }

  burst(delay = 0) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + 0.25 + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(60, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.26, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + 1.3);
    s.connect(f).connect(g); g.connect(this.master); g.connect(this.hall); s.start(t, Math.random() * 2); s.stop(t + 1.4);
  }

  /** Two airframes meeting: a dry crack and a little metal. At most twenty a second. */
  crack(force = 1) {
    if (!this.on || !this.ctx || this.ctx.currentTime < (this.nextCrack || 0)) return;
    const c = this.ctx, t = c.currentTime + 0.005, loud = 0.05 + 0.1 * Math.min(1, force / 14) * (0.6 + 0.4 * Math.random());
    this.nextCrack = t + 0.03 + Math.random() * 0.04;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.value = 1500 + Math.random() * 1700;
    g.gain.setValueAtTime(loud * 1.6, t); g.gain.exponentialRampToValueAtTime(0.0006, t + 0.09);
    s.connect(f).connect(g); g.connect(this.master); g.connect(this.hall); s.start(t, Math.random() * 3); s.stop(t + 0.1);
    const o = c.createOscillator(), h = c.createGain(), top = 700 + Math.random() * 900;
    o.type = 'triangle'; o.frequency.setValueAtTime(top, t); o.frequency.exponentialRampToValueAtTime(top * 0.3, t + 0.12);
    h.gain.setValueAtTime(loud * 0.5, t); h.gain.exponentialRampToValueAtTime(0.0006, t + 0.13); o.connect(h).connect(this.master); o.start(t); o.stop(t + 0.14);
  }

  splash() {
    if (!this.on || !this.ctx || this.ctx.currentTime < (this.nextSplash || 0)) return;
    const c = this.ctx, t = c.currentTime + 0.005, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    this.nextSplash = t + 0.05 + Math.random() * 0.07;
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(900 + Math.random() * 500, t); f.frequency.exponentialRampToValueAtTime(260, t + 0.3);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07 + Math.random() * 0.05, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.36);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 3); s.stop(t + 0.4);
  }

  /** Called every frame with how hard the swarm is working, 0 to 1. */
  update(effort, music) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    this.swarm.gain.setTargetAtTime(0.004 + 0.042 * effort, t, 0.2);
    if (!music) { this.nextPluck = Math.max(this.nextPluck, t + 0.6); return; }
    while (this.nextPluck < t + 0.15) {
      this.step = Math.max(0, Math.min(SCALE.length - 1, this.step + [-2, -1, -1, 1, 1, 2, 3, -3][(Math.random() * 8) | 0]));
      this.pluck(SCALE[this.step], this.nextPluck, 0.16 + Math.random() * 0.08);
      if (Math.random() < 0.22) this.pluck(SCALE[Math.max(0, this.step - 3)] / 2, this.nextPluck + 0.05, 0.13);
      this.nextPluck += [0.42, 0.63, 0.63, 0.84, 1.26, 1.68][(Math.random() * 6) | 0];
    }
  }

  stream() {
    if (!this.ctx) return null;
    const d = this.ctx.createMediaStreamDestination(); this.tap.connect(d); return d.stream;
  }
}
