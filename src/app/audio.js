// All sound is synthesised. The bell follows the Divine Bell of King Seongdeok
// (771): two mode pairs a fraction of a hertz apart, 64.07/64.42 Hz and
// 168.52/168.63 Hz, whose interference is the slow breathing called maengnori.

const PAIRS = [
  // frequency pair, loudness, seconds to fade by 60 dB
  [64.07, 64.42, 0.95, 26], [168.52, 168.63, 0.62, 19], [360.1, 360.9, 0.2, 7],
  [477.0, 478.3, 0.1, 4.2], [546.5, 547.9, 0.075, 3.2], [689.2, 691.0, 0.05, 2.2], [1140, 1144, 0.02, 1.1],
];
// The music is one slow pad and nothing else. It is tuned to the bell rather than
// to A = 440: the bell's strike note, 168.52 Hz, is its tonic an octave up.
const TONIC = 168.52 / 2, CHORD = 13; // Hz, seconds a chord lasts
const note = (semitones) => TONIC * 2 ** (semitones / 12);
// Semitones above the tonic. Neighbours share notes, so changes are barely noticed.
const HOME = [0, 7, 16, 19, 26], SIXTH = [-3, 4, 12, 19, 26], FOURTH = [-7, 5, 12, 16, 19], FIFTH = [-5, 7, 14, 19, 24], SECOND = [2, 9, 12, 17, 21];
const CHORDS = [HOME, SIXTH, FOURTH, FIFTH, HOME, SECOND, FOURTH, FIFTH];

export class Sound {
  constructor() { this.on = false; this.ctx = null; }

  async enable(on) {
    this.on = on;
    if (on && !this.ctx) this.build();
    if (!this.ctx) return;
    clearTimeout(this.sleep); clearInterval(this.clock);
    if (on) {
      await this.ctx.resume();
      if (!this.on) return; // switched off again meanwhile
      // On a timer, not on frames: the music goes on while another tab is in front.
      this.score(this.ctx.currentTime + 3);
      this.clock = setInterval(() => this.score(this.ctx.currentTime + 3), 700);
    } else this.sleep = setTimeout(() => this.ctx.suspend(), 1600);
    this.master.gain.setTargetAtTime(on ? 0.85 : 0, this.ctx.currentTime, on ? 0.8 : 0.3);
  }

  build(ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!ctx && !Ctx) return;
    const c = (this.ctx = ctx || new Ctx());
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
    const surf = loop(360, 0.3, 'lowpass', 0.034), lfo = c.createOscillator(), depth = c.createGain();
    lfo.frequency.value = 0.07; depth.gain.value = 0.018; lfo.connect(depth).connect(surf.gain); lfo.start();
    // The swarm: thousands of small propellers blur into a soft band of sound.
    this.swarm = loop(300, 0.7, 'bandpass', 0);

    // The pad: rounded tones, a filter that opens and closes over half a minute, a long hall.
    this.wave = c.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, 0.24, 0.07, 0.03]));
    this.pad = c.createGain(); this.pad.gain.value = 1;
    const soft = (this.soft = c.createBiquadFilter()), drift = c.createOscillator(), range = c.createGain();
    soft.type = 'lowpass'; soft.frequency.value = 900; soft.Q.value = 0.2;
    drift.frequency.value = 1 / 31; range.gain.value = 260; drift.connect(range).connect(soft.frequency); drift.start();
    const dry = c.createGain(); dry.gain.value = 0.6;
    soft.connect(this.pad); this.pad.connect(dry).connect(this.master); this.pad.connect(this.hall);
    this.nextChord = c.currentTime + 0.1; this.chord = 0;
  }

  /** Writes the music up to `until`, one chord melting into the next. */
  score(until) {
    if (!this.ctx) return;
    const c = this.ctx;
    this.nextChord = Math.max(this.nextChord, c.currentTime + 0.05);
    while (this.nextChord < until) {
      const t = this.nextChord, swell = 5, fade = 7;
      const chord = CHORDS[this.chord++ % CHORDS.length];
      // The top note again an octave higher, barely there, so small speakers have something to play.
      [...chord, chord[4] + 12].forEach((semitones, i) => {
        const level = [0.03, 0.036, 0.046, 0.044, 0.034, 0.011][i], g = c.createGain(), pan = c.createStereoPanner?.();
        const start = t + i * 0.45, end = t + CHORD + i * 0.3; // from the bass up
        g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(level, start + swell);
        g.gain.setValueAtTime(level, end); g.gain.linearRampToValueAtTime(0, end + fade);
        if (pan) { pan.pan.value = [0, -0.2, 0.4, -0.5, 0.55, -0.3][i]; g.connect(pan).connect(this.soft); } else g.connect(this.soft);
        // A quieter twin a few cents off gives the upper notes a slow shimmer; in the bass it would throb.
        for (const [cents, share] of i < 2 ? [[0, 1]] : [[-2, 1], [5, 0.3]]) {
          const o = c.createOscillator(), h = c.createGain();
          o.setPeriodicWave(this.wave); o.frequency.value = note(semitones); o.detune.value = cents; h.gain.value = share;
          o.connect(h).connect(g); o.start(start); o.stop(end + fade + 0.1);
        }
      });
      this.nextChord += CHORD;
    }
  }

  impulse(seconds) {
    const c = this.ctx, n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const e = (1 - i / n) ** 3.4; y += (Math.random() * 2 - 1 - y) * (0.25 + 0.5 * e); d[i] = y * e; } }
    return b;
  }

  bell(strength = 1) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + 0.02;
    // The music steps back and lets it ring.
    this.pad.gain.cancelScheduledValues(t); this.pad.gain.setTargetAtTime(1 - 0.65 * Math.min(1, strength), t, 0.4); this.pad.gain.setTargetAtTime(1, t + 6, 4);
    for (const [f1, f2, a, fade] of PAIRS) for (const f of [f1, f2]) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(a * 0.13 * strength, t + (f < 200 ? 0.03 : 0.006));
      g.gain.setTargetAtTime(0, t + 0.05, fade / 6.9);
      o.connect(g); g.connect(this.master); if (f > 100) g.connect(this.hall);
      o.start(t); o.stop(t + fade * 1.3);
    }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); // the wooden striker
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.18);
    g.gain.setValueAtTime(0.09 * strength, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24); s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + 0.3);
  }

  /** A small soft tone, for things the visitor does and the last ten seconds. */
  chime(semitones, gain = 0.05) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + 0.01;
    for (const [ratio, a, fade] of [[1, 1, 0.55], [2, 0.16, 0.25]]) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = note(semitones) * ratio;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * gain, t + 0.025); g.gain.setTargetAtTime(0, t + 0.03, fade);
      o.connect(g); g.connect(this.master); g.connect(this.hall); o.start(t); o.stop(t + fade * 8);
    }
  }

  burst(delay = 0) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + 0.25 + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(60, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, t + 1.3);
    s.connect(f).connect(g); g.connect(this.master); g.connect(this.hall); s.start(t, Math.random() * 2); s.stop(t + 1.4);
  }

  /** Two airframes meeting: a dry crack and a little metal. At most twenty a second. */
  crack(force = 1) {
    if (!this.on || !this.ctx || this.ctx.currentTime < (this.nextCrack || 0)) return;
    const c = this.ctx, t = c.currentTime + 0.005, loud = 0.02 + 0.045 * Math.min(1, force / 14) * (0.6 + 0.4 * Math.random());
    this.nextCrack = t + 0.03 + Math.random() * 0.04;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.value = 900 + Math.random() * 900;
    g.gain.setValueAtTime(loud * 1.6, t); g.gain.exponentialRampToValueAtTime(0.0006, t + 0.09);
    s.connect(f).connect(g); g.connect(this.master); g.connect(this.hall); s.start(t, Math.random() * 3); s.stop(t + 0.1);
    const o = c.createOscillator(), h = c.createGain(), top = 420 + Math.random() * 480;
    o.type = 'triangle'; o.frequency.setValueAtTime(top, t); o.frequency.exponentialRampToValueAtTime(top * 0.3, t + 0.12);
    h.gain.setValueAtTime(loud * 0.5, t); h.gain.exponentialRampToValueAtTime(0.0006, t + 0.13); o.connect(h).connect(this.master); o.start(t); o.stop(t + 0.14);
  }

  splash() {
    if (!this.on || !this.ctx || this.ctx.currentTime < (this.nextSplash || 0)) return;
    const c = this.ctx, t = c.currentTime + 0.005, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    this.nextSplash = t + 0.05 + Math.random() * 0.07;
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(900 + Math.random() * 500, t); f.frequency.exponentialRampToValueAtTime(260, t + 0.3);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.04 + Math.random() * 0.03, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.36);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 3); s.stop(t + 0.4);
  }

  /** Called every frame with how hard the swarm is working, 0 to 1. */
  update(effort) {
    if (this.on && this.ctx) this.swarm.gain.setTargetAtTime(0.002 + 0.02 * effort, this.ctx.currentTime, 0.5);
  }

  stream() {
    if (!this.ctx) return null;
    const d = this.ctx.createMediaStreamDestination(); this.tap.connect(d); return d.stream;
  }
}
