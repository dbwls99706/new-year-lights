// WebGL2 renderer. No libraries: a sky, a sea that reflects it, and a few thousand lights.
import * as G from './shaders.js';
import { STARS, STAR_COUNT } from '../../data/stars.js';
import { PLANETS, direction, equatorial, magnitude, setNight, skyMatrix } from './ephemeris.js';
import { drawShore } from './shore.js';
import { airframe } from './airframe.js';

const LEVELS = 7;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl2');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('float');
    this.gl = gl;
    this.quality = 1;
    this.setup();
  }

  setup() {
    const gl = this.gl;
    this.shoreKey = '';
    this.prog = {
      sky: this.program(G.QUAD_VS, G.SKY_FS), star: this.program(G.STAR_VS, G.STAR_FS),
      drone: this.program(G.DRONE_VS, G.DRONE_FS), spark: this.program(G.SPARK_VS, G.SPARK_FS), debris: this.program(G.DEBRIS_VS, G.SPARK_FS),
      body: this.program(G.BODY_VS, G.BODY_FS), crowd: this.program(G.CROWD_VS, G.STAR_FS),
      sea: this.program(G.QUAD_VS, G.SEA_FS), down: this.program(G.QUAD_VS, G.DOWN_FS),
      up: this.program(G.QUAD_VS, G.UP_FS), final: this.program(G.QUAD_VS, G.FINAL_FS),
    };
    this.empty = gl.createVertexArray();
    this.initStars();
    this.droneVao = gl.createVertexArray();
    gl.bindVertexArray(this.droneVao);
    this.buffers = [3, 3, 3, 3, 3, 3, 4, 3, 4].map((size, i) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(i, 1);
      return b;
    });
    this.initBodies();
    this.initDebris();
    gl.bindVertexArray(null);
    this.count = 0;
    this.bound = {};
    this.size = [0, 0];
    this.shore = gl.createTexture();
    if (this.year) this.setNight(this.year);
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }

  initBodies() {
    const gl = this.gl, mesh = airframe(), F = 4;
    this.mesh = mesh;
    this.bodyVao = gl.createVertexArray();
    gl.bindVertexArray(this.bodyVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    [[3, 0], [3, 3], [1, 6]].forEach(([size, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, mesh.stride * F, at * F); });
    this.bodyBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bodyBuffer);
    [[3, 0], [3, 3], [4, 6]].forEach(([size, at], i) => { gl.enableVertexAttribArray(i + 3); gl.vertexAttribPointer(i + 3, size, gl.FLOAT, false, 10 * F, at * F); gl.vertexAttribDivisor(i + 3, 1); });
  }

  initDebris() {
    const gl = this.gl;
    this.debrisVao = gl.createVertexArray(); this.debris = null;
    gl.bindVertexArray(this.debrisVao);
    this.debrisBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.debrisBuffer);
    [[4, 0], [4, 4], [1, 8]].forEach(([size, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 36, at * 4); gl.vertexAttribDivisor(i, 1); });
  }

  initStars() {
    const gl = this.gl, raw = Uint8Array.from(atob(STARS), (c) => c.charCodeAt(0)), v = new DataView(raw.buffer);
    const a = new Float32Array((STAR_COUNT + PLANETS.length) * 4);
    for (let i = 0; i < STAR_COUNT; i++) {
      a[i * 4] = v.getUint16(i * 6, true) / 65535;
      a[i * 4 + 1] = v.getInt16(i * 6 + 2, true) / 32767;
      a[i * 4 + 2] = v.getUint8(i * 6 + 4) / 30 - 2;
      a[i * 4 + 3] = v.getUint8(i * 6 + 5) / 85 - 0.5;
    }
    this.starData = a;
    this.starCount = STAR_COUNT + PLANETS.length;
    this.starVao = gl.createVertexArray();
    gl.bindVertexArray(this.starVao);
    this.starBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  /** Which New Year's night to show: moves the moon, the sun and the planets. */
  setNight(year) {
    setNight(year); this.year = year;
    const gl = this.gl, a = this.starData;
    PLANETS.forEach((name, k) => {
      const e = equatorial(name, 4), i = (STAR_COUNT + k) * 4;
      a[i] = ((Math.atan2(e[1], e[0]) / (2 * Math.PI)) + 1) % 1;
      a[i + 1] = Math.asin(e[2]) / (Math.PI / 2);
      a[i + 2] = magnitude(name, 4); a[i + 3] = name === 'mars' ? 1.4 : 0.5;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
  }

  /** Lens for the current shape of the window. */
  get view() {
    const aspect = Math.max(0.3, this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight));
    // The bank is as high as the controls that stand on it need.
    const bank = Math.min(0.2, Math.max(0.12, 112 / Math.max(1, this.canvas.clientHeight)));
    if (aspect >= 0.85) return { aspect, portrait: false, t: 0.43, horizon: 0.36, tall: 0.52, centre: 0.25, bank };
    // On a phone the controls stand on the rocks. The shorter the screen, the
    // higher the shore has to be for the words to stay off the bright water.
    const sea = Math.min(0.41, Math.max(0.34, 290 / Math.max(1, this.canvas.clientHeight))), k = (sea - 0.34) / 0.07;
    return { aspect, portrait: true, t: 0.6, horizon: 1 - 2 * sea, bank: 0.68 * sea, tall: 0.43 - 0.07 * k, centre: 0.2 + 0.05 * k, crest: 0.6 };
  }

  resize() {
    const gl = this.gl, c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    const w = Math.max(2, Math.round(c.clientWidth * dpr)), h = Math.max(2, Math.round(c.clientHeight * dpr));
    if (w === this.size[0] && h === this.size[1]) return;
    this.size = [w, h]; c.width = w; c.height = h; this.px = dpr;
    for (const t of this.targets || []) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
    this.scene = this.target(w, h);
    this.comp = this.target(w, h);
    if (this.depth) gl.deleteRenderbuffer(this.depth);
    this.depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    this.lights = this.target(Math.max(2, w >> 1), Math.max(2, h >> 1), true);
    this.chain = [];
    for (let i = 1; i <= LEVELS; i++) this.chain.push(this.target(Math.max(2, w >> i), Math.max(2, h >> i)));
    this.targets = [this.scene, this.comp, this.lights, ...this.chain];

    this.drawPeople();
  }

  /** The shoreline only depends on the shape of the window. */
  drawPeople() {
    const gl = this.gl, view = this.view, key = `${view.portrait}/${view.aspect.toFixed(3)}/${view.bank.toFixed(3)}/${this.size[1] > 1100}`;
    if (key === this.shoreKey) return;
    this.shoreKey = key;
    // Keep people the same height on screen whatever the width of the window.
    const tall = view.bank + (view.portrait ? 0.16 : 0.21), sh = Math.round(Math.min(720, Math.max(360, this.size[1] * tall * 1.15)));
    const sw = Math.min(3200, Math.round((sh / tall) * view.aspect));
    this.shoreHeight = tall;
    gl.bindTexture(gl.TEXTURE_2D, this.shore);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, drawShore(sw, sh, { portrait: view.portrait, bank: view.bank / tall }));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  target(w, h, mips = false) {
    const gl = this.gl, tex = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }

  /** Uploads per-drone data. Arrays already bound are skipped, except the fallen: they move every frame. */
  bind({ from, to, goal, colA, colB, norA, norB, wreck }) {
    const n = to.length / 3, gl = this.gl, zero = this.zero?.length === n * 3 ? this.zero : (this.zero = new Float32Array(n * 3));
    const none = this.none?.length === n * 4 ? this.none : (this.none = new Float32Array(n * 4));
    const list = [from || to, to, colA || colB, colB, norA || zero, norB || zero, wreck?.fall || none, goal || to, wreck?.drop || none];
    list.forEach((a, i) => {
      if (this.bound[i] === a && a !== wreck?.fall && a !== wreck?.drop) return;
      this.bound[i] = a;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[i]);
      gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
    });
    this.count = n;
  }

  use(p, extra = {}) {
    const gl = this.gl;
    gl.useProgram(p.p);
    const all = { ...this.common, ...extra };
    for (const k in p.u) {
      const v = all[k], loc = p.u[k];
      if (v === undefined) continue;
      if (typeof v === 'number') { if (k === 'uTex' || k === 'uBloom' || k === 'uShore' || k === 'uScene' || k === 'uLights') gl.uniform1i(loc, v); else gl.uniform1f(loc, v); }
      else if (v.length === 9) gl.uniformMatrix3fv(loc, false, v);
      else gl[`uniform${v.length}fv`](loc, v);
    }
  }

  to(t) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : this.size[0], t ? t.h : this.size[1]); }
  quad() { const gl = this.gl; gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  texture(unit, tex) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }

  drawLights(s, flip = 1) {
    const gl = this.gl;
    if (this.count) {
      this.use(this.prog.drone, { uFlip: flip });
      gl.bindVertexArray(this.droneVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    }
    const d = s.debris;
    if (d && d.clock < d.until) {
      gl.bindVertexArray(this.debrisVao);
      if (d.fresh || this.debris !== d.data) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.debrisBuffer); gl.bufferData(gl.ARRAY_BUFFER, d.data, gl.DYNAMIC_DRAW);
        this.debris = d.data; d.fresh = false;
      }
      this.use(this.prog.debris, { uFlip: flip, uClock: d.clock });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, d.max);
    }
    if (s.sparks?.length) {
      gl.bindVertexArray(this.empty);
      for (const b of s.sparks) {
        this.use(this.prog.spark, { uFlip: flip, uAt: b.at, uBurst: [b.age, b.radius, b.seed, b.kind], uColA: b.a, uColB: b.b });
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count || 260);
      }
    }
  }

  render(s) {
    this.resize();
    const gl = this.gl, [w, h] = this.size, v = this.view;
    const sun = direction('sun', s.hour), moon = direction('moon', s.hour);
    const alt = (Math.asin(sun[2]) * 180) / Math.PI;
    const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const dawn = step(-9, 1, alt);
    // The eye stands on the shore unless it has gone up to join the drones.
    const c = s.cam || { eye: [s.sway || 0, -s.distance, 7], yaw: 0, pitch: 0, t: v.t, shift: v.horizon, away: 0, coast: s.distance, waves: s.distance };
    const [cy, sy, cp, sp] = [Math.cos(c.yaw), Math.sin(c.yaw), Math.cos(c.pitch), Math.sin(c.pitch)];
    const R = [cy, -sy, 0], A = [sy * cp, cy * cp, sp], U = [-sy * sp, -cy * sp, cp];
    // Halfway there the water changes how it finds its reflections; they dip as it does.
    const aloft = c.away > 0.5, calmWater = Math.abs(1 - 2 * c.away);
    this.common = {
      uLens: [c.t, v.aspect, c.shift], uEye: c.eye, uRot: [R[0], A[0], U[0], R[1], A[1], U[1], R[2], A[2], U[2]],
      uWater: [aloft ? 1 : 0, calmWater * calmWater, c.coast, c.waves], uGlow: s.glow ?? 1, uBank: c.away > 0 ? 0 : v.bank * 0.78,
      uSun: sun, uMoon: moon, uSky: skyMatrix(s.hour),
      uTime: s.time % 1000, uRes: [w, h], uPx: Math.max(1, h / 900), uDawn: dawn, uFade: (1 - step(-14, -3.5, alt)) * 0.98 + 0.02,
      uMove: s.move || [0, 0, 0, 0], uBeta: s.beta || [1, 1, 1, 1], uSweep: s.sweep || [1e6, 1, 0], uDim: s.dim ?? 1, uBig: s.big || 1, uTurn: s.turn || [-1, -1], uStar: s.star || [-1, 0],
      uMip: Math.max(0, Math.log2(h / 2 / 300)) + 1, uExposure: 1.12 - 0.3 * dawn,
      uShoreBox: [this.shoreHeight, 0.62 * step(0, 0.3, c.away), c.away < 0.3 ? 1 : 0, step(-6, 2, alt)],
    };

    // The sky.
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    this.to(this.scene);
    this.use(this.prog.sky); this.quad();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    this.use(this.prog.star);
    gl.bindVertexArray(this.starVao); gl.drawArrays(gl.POINTS, 0, this.starCount);

    // The lights alone, blurred down, for the sea to pick reflections from.
    this.to(this.lights);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    this.drawLights(s, aloft ? -1 : 1); gl.disable(gl.BLEND);
    this.texture(1, this.lights.tex); gl.generateMipmap(gl.TEXTURE_2D);
    this.texture(0, this.scene.tex);

    // The sea, then everything that flies over it.
    this.to(this.comp);
    this.use(this.prog.sea, { uScene: 0, uLights: 1 }); this.quad();
    gl.enable(gl.BLEND);
    if (c.away > 0.05) { this.use(this.prog.crowd); gl.bindVertexArray(this.empty); gl.drawArrays(gl.POINTS, 0, 900); }
    if (s.bodies?.count) {
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(this.bodyVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bodyBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, s.bodies.data.subarray(0, s.bodies.count * 10), gl.DYNAMIC_DRAW);
      this.use(this.prog.body);
      gl.disable(gl.BLEND); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.mesh.solid, s.bodies.count);
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.drawArraysInstanced(gl.TRIANGLES, this.mesh.solid, this.mesh.discs, s.bodies.count);
    }
    this.drawLights(s);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);

    // Bloom.
    let src = this.comp;
    this.chain.forEach((t, i) => {
      this.to(t); this.texture(0, src.tex);
      this.use(this.prog.down, { uTex: 0, uTexel: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); this.quad(); src = t;
    });
    gl.enable(gl.BLEND);
    for (let i = LEVELS - 2; i >= 0; i--) {
      const small = this.chain[i + 1];
      this.to(this.chain[i]); this.texture(0, small.tex);
      this.use(this.prog.up, { uTex: 0, uTexel: [1 / small.w, 1 / small.h], uGain: 0.72 }); this.quad();
    }
    gl.disable(gl.BLEND);

    this.to(null);
    this.texture(0, this.comp.tex); this.texture(1, this.chain[0].tex); this.texture(2, this.shore);
    this.use(this.prog.final, { uTex: 0, uBloom: 1, uShore: 2 }); this.quad();
  }
}
