// Two field recordings and nothing else: waves on a winter shore, and people
// talking quietly, too far off to follow. They loop at different lengths, so
// the pair does not repeat for the better part of an hour.
const LAYERS = { waves: { loop: 62, level: 1 }, voices: { loop: 47, level: 0.32 } };
const MARGIN = 0.25; // each file carries half a second of its own loop at either end

export class Sound {
  constructor() { this.on = false; this.ctx = null; this.level = {}; }

  async enable(on) {
    this.on = on;
    if (on && !this.ctx) this.build();
    if (!this.ctx) return;
    clearTimeout(this.sleep);
    if (on) await this.ctx.resume(); else this.sleep = setTimeout(() => this.ctx.suspend(), 1600);
    if (this.on === on) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, on ? 0.9 : 0.3);
  }

  build() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const c = (this.ctx = new Ctx());
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    for (const [name, { loop, level }] of Object.entries(LAYERS)) {
      const g = (this.level[name] = c.createGain()); g.gain.value = 0; g.connect(this.master);
      fetch(new URL(`../../sounds/${name}.mp3`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((data) => new Promise((done, fail) => { c.decodeAudioData(data, done, fail); }))
        .then((buffer) => {
          const s = c.createBufferSource();
          Object.assign(s, { buffer, loop: true, loopStart: MARGIN, loopEnd: MARGIN + loop });
          s.connect(g); s.start(0, MARGIN + Math.random() * loop); g.gain.setTargetAtTime(level, c.currentTime, 0.8);
        }).catch((e) => console.warn('sound', name, e));
    }
  }

  /** The people on the shore stir a little, then settle down again. */
  stir(amount = 1) {
    if (!this.on || !this.ctx) return;
    const g = this.level.voices.gain, t = this.ctx.currentTime, { level } = LAYERS.voices;
    g.cancelScheduledValues(t); g.setTargetAtTime(level * (1 + amount), t, 0.7); g.setTargetAtTime(level, t + 4, 3);
  }

  stream() {
    if (!this.ctx) return null;
    const d = this.ctx.createMediaStreamDestination(); this.master.connect(d); return d.stream;
  }
}
