import { Renderer } from '../render/renderer.js';
import { SUNRISE } from '../render/ephemeris.js';
import { textMask } from '../formations/text.js';
import { frame as frameShot, OUTDOOR, TALL } from '../planner/show.js';
import { newYearSteps } from '../planner/programme.js';
import { Planner } from './planner-client.js';
import { Player } from './player.js';
import { Sound } from './audio.js';
import { Demo } from './demo.js';
import { Lab, save } from './lab.js';
import { decodeWish, wishLink } from './share.js';
import { lang, setLang, t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const body = document.body, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NEW_YEAR = new Date(2027, 0, 1).getTime(); // local midnight, wherever this is opened
const LIVE_RATE = 5, SHOW_RATE = 3, REST_HOUR = -0.02;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const planner = new Planner(), player = new Player(), sound = new Sound();
let renderer, mode = 'boot';
let wish = '', sender = '', gift = null;
let hour = REST_HOUR, clockKeys = null, sparks = [], cues = [], sweepAt = -9, sweepWidth = 100, last = 0, now = 0;

function setMode(next) { mode = next; body.dataset.mode = next; delete body.dataset.over; $('verdict').textContent = ''; words(); }
let toastTimer;
function toast(text) { const el = $('toast'); el.textContent = text; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 2600); }
const say = (text) => { if ($('live').textContent !== text) $('live').textContent = text; };

// ------------------------------------------------------------ text to masks

/** Room the lens leaves for text, as width over height. */
const room = () => { const v = renderer.view; return (0.74 * v.aspect) / TALL(v); };
const bucket = () => Math.round(room() * 4) / 4;
const maskCache = new Map();
async function mask(text) {
  const key = `${text}/${bucket()}`;
  if (!maskCache.has(key)) {
    if (maskCache.size > 40) maskCache.delete(maskCache.keys().next().value);
    const m = await textMask(text, { n: OUTDOOR.n, aspect: bucket() });
    if (m) m.key = key;
    maskCache.set(key, m);
  }
  return maskCache.get(key);
}

// On a phone the year stands on two lines, so it can be twice as large.
const year = (y) => mask(renderer.view.portrait ? `20 ${y}` : `20${y}`);

// --------------------------------------------- live flying: write as you type

let want = null, flownKey = '', pumping = false, fleetN = 0;
const landed = async () => { while (player.show && player.segmentAt(player.t).kind === 'fly') await wait(40); };

function loadFlight(r, rate, prevAct) {
  const T = r.flight ? r.flight.duration : 0;
  const segments = r.flight ? [{ kind: 'fly', act: 0, t0: 0, t1: T }] : [];
  segments.push({ kind: 'hold', act: 0, t0: T, t1: T + 1e9 });
  player.load({ fleet: r.fleet, from: r.from, prevAct, acts: [r.act], flights: [r.flight], segments, duration: T + 1e9 }, rate);
  sweepAt = now + T / rate; clockKeys = null; cues = []; sparks = [];
}
const lastAct = () => player.show?.acts.at(-1) || null;

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (want && want.key !== flownKey) {
      await landed();
      const w = want, fleet = w.fleet || OUTDOOR;
      if (fleet.n !== fleetN) { // a different fleet starts from its own pads
        const r = await planner.ask({ cmd: 'fly', fresh: true, fleet, view: renderer.view, step: { id: 'pads', shape: { kind: 'pads' } } });
        fleetN = fleet.n; loadFlight({ ...r, fleet }, LIVE_RATE, null);
        await wait(fleet.n === OUTDOOR.n && !flownKey ? 900 : 250);
      }
      const step = await w.step();
      if (want !== w) continue;
      if (!step) break;
      const r = await planner.ask({ cmd: 'fly', fleet, view: renderer.view, step, random: w.random });
      if (!r.ok) break;
      loadFlight({ ...r, fleet }, w.rate || LIVE_RATE, lastAct());
      flownKey = w.key; w.onFly?.(r);
    }
  } catch (e) { console.error(e); toast(t('failed')); } finally { pumping = false; }
}
function fly(w) { want = w; pump(); }

function countdown() {
  const left = NEW_YEAR - Date.now();
  if (left <= 0) return '2027';
  const m = Math.ceil(left / 60000);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
/** What should be in the sky while nobody is watching a show. */
function rest() {
  const typed = $('wish').value.trim(), text = typed || countdown();
  fly({ key: `${text}/${bucket()}`, step: async () => { const m = await mask(text); return m && { id: 'text', shape: { kind: 'mask', mask: m, palette: typed ? 'wish' : 'clock' } }; } });
}

// ----------------------------------------------------------------- the show

async function planNewYear(text, { fresh = false, dry = false, onProgress } = {}) {
  const [a, b, c] = await Promise.all([year(26), year(27), mask(text)]);
  if (!c) return null;
  const steps = newYearSteps({ from: fresh ? null : lastAct(), year26: a, year27: b, wish: c, fresh });
  const r = await planner.ask({ cmd: 'show', fleet: OUTDOOR, view: renderer.view, steps, fresh, dry }, onProgress);
  r.show.steps = steps;
  return r.show;
}

async function startShow(text, { fresh = false } = {}) {
  setMode(mode === 'gift' ? 'gift' : 'plan');
  const button = mode === 'gift' ? $('open') : $('fly');
  button.disabled = true; want = null;
  try {
    while (pumping) await wait(30);
    await landed();
    const show = await planNewYear(text, { fresh: fresh || fleetN !== OUTDOOR.n, onProgress: (p) => $('fly').style.setProperty('--p', p) });
    if (!show) { toast(t('blank')); setMode('live'); return; }
    wish = text; fleetN = OUTDOOR.n; flownKey = '';
    begin(show, lastAct());
  } catch (e) { console.error(e); toast(t('failed')); setMode(gift ? 'gift' : 'live'); } finally { button.disabled = false; $('fly').style.setProperty('--p', 0); }
}

/** Monotone interpolation through [time, value] pairs. */
function track(k) {
  const n = k.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((k[i + 1][1] - k[i][1]) / Math.max(1e-6, k[i + 1][0] - k[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x) => {
    if (x <= k[0][0]) return k[0][1];
    if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0; while (x > k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0], s = (x - k[i][0]) / h, a = s * s;
    return k[i][1] * (1 + 2 * s) * (1 - s) ** 2 + m[i] * h * s * (1 - s) ** 2 + k[i + 1][1] * a * (3 - 2 * s) + m[i + 1] * h * a * (s - 1);
  };
}

function begin(show, prevAct) {
  show.prevAct = show.from ? prevAct : null;
  player.load(show, SHOW_RATE);
  const at = (id) => player.arrival(id), go = (id) => player.departure(id), end = show.duration;
  // One night in a minute: midnight strikes when 2027 is complete, the moon
  // rises behind the sheep, and the sun arrives with the drones' sun.
  clockKeys = track([[0, REST_HOUR], [at('2027'), 0], [go('sheep'), 0.03], [at('sheep'), 0.6], [go('wish'), 2.7], [at('wish'), 3.2], [go('sun'), 3.9], [at('sun'), 6.85], [end - 30, 7.36], [end, 7.72]]);
  const R = SHOW_RATE;
  const sunriseT = (() => { let a = at('sun'), b = end; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (clockKeys(m) < SUNRISE) a = m; else b = m; } return a; })();
  cues = [
    { t: at('2027') - 0.1, run: () => { sound.bell(1); sweepAt = now; } },
    { t: at('sheep') + 1, run: () => sound.bell(0.35) },
    { t: at('wish') - 0.1, run: () => { sound.bell(0.7); sweepAt = now; say(wish); } },
    { t: sunriseT, run: () => sound.bell(0.9) },
  ];
  sparks = calm ? [] : fireworks(at('2027'), R).concat(finale(at('wish'), R));
  for (const s of sparks) cues.push({ t: s.t0, run: () => sound.burst() });
  cues.sort((a, b) => a.t - b.t);
  setMode('show'); hour = REST_HOUR;
}

const HUES = [[[1, 0.72, 0.36], [1, 0.3, 0.08]], [[1, 0.36, 0.26], [0.9, 0.08, 0.1]], [[0.72, 0.84, 1], [0.2, 0.36, 1]], [[1, 0.92, 0.78], [1, 0.55, 0.2]]];
function volley(t0, rate, list) { return list.map(([dt, x, z, r, hue, kind], i) => ({ t0: t0 + dt * rate, x, z, r, seed: (i * 7.31 + t0) % 97, kind, a: HUES[hue][0], b: HUES[hue][1] })); }
const fireworks = (t0, rate) => volley(t0, rate, [
  [0.1, -0.7, 0.95, 0.3, 0, 0], [0.35, 0.72, 1.02, 0.32, 1, 0], [1.0, -0.36, 1.16, 0.26, 3, 1], [1.25, 0.42, 1.12, 0.28, 0, 1], [2.0, -0.86, 0.72, 0.24, 2, 0],
  [2.2, 0.88, 0.76, 0.25, 3, 0], [2.9, 0.02, 1.2, 0.34, 1, 1], [3.5, -0.58, 1.08, 0.3, 3, 0], [3.7, 0.6, 1.06, 0.3, 2, 0]]);
const finale = (t0, rate) => volley(t0, rate, [[0.4, -0.8, 1.02, 0.24, 1, 0], [0.8, 0.8, 1.04, 0.24, 0, 0], [2.2, -0.62, 1.14, 0.2, 3, 1], [2.5, 0.64, 1.14, 0.2, 1, 1]]);

function finish() {
  setMode('done');
  $('done').classList.toggle('reply', !!gift);
  $('another').className = gift ? 'solid' : 'link';
  if (gift) { $('letter').firstElementChild.textContent = gift.wish; $('letter').lastElementChild.textContent = gift.from; }
  $('linkbox').textContent = '';
}

// ------------------------------------------------- flying without the maths

function chaos() {
  $('why').close(); setMode('chaos');
  const text = $('wish').value.trim() || t('defaultWish');
  fly({
    key: `chaos/${Date.now()}`, random: true, rate: 4,
    step: async () => ({ id: 'sheep', key: 'sheep', shape: { kind: 'sheep', grow: 1.35 }, motion: { from: 0.42, turn: -1.2 }, frame: { tall: 0.44, centre: 0.19 } }),
    onFly: async (r) => {
      const hits = Float32Array.from(r.flight.hits).sort();
      const own = player.show;
      const count = () => { const b = player.frame().b, k = player.segmentAt(player.t).kind === 'hold' ? 1 : b; let n = 0; while (n < hits.length && hits[n] <= k) n++; return n; };
      while (player.show === own && mode === 'chaos') {
        const n = count(); $('verdict').textContent = t('hits', { n: n.toLocaleString(lang) });
        if (player.segmentAt(player.t).kind === 'hold') { body.dataset.over = ''; say($('verdict').textContent); break; }
        await wait(60);
      }
    },
  });
  $('fix').onclick = () => { setMode('live'); if (!$('wish').value.trim()) $('wish').value = text; rest(); };
}

function previewLab(text, n) {
  $('real').close(); setMode('lab');
  $('verdict').textContent = t('labSeen', { n }); put($('skip'), t('back'));
  const fleet = { ...OUTDOOR, n, spacing: 8 };
  fly({ key: `lab/${n}/${text}/${bucket()}`, fleet, rate: 7, step: async () => { const m = await textMask(text, { n, aspect: bucket() }); return m && { id: 'text', shape: { kind: 'mask', mask: m, palette: 'wish' } }; } });
}

// ------------------------------------------------------------------- frames

const two = (n) => String(n).padStart(2, '0');
function clockText(h) {
  const m = Math.floor(h * 60 + 1e-6), day = (m + 1440) % 1440, hh = Math.floor(day / 60), mm = day % 60;
  const date = new Date(Date.UTC(2027, 0, m < 0 ? 0 : 1));
  return { time: `${two(hh)}:${two(mm)}`, date: new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(date) };
}
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };

let slow = 0, frames = 0, minute = '', before = null, settled = false;
function tick(ms) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (ms - last) / 1000 || 0); last = ms;
  if (window.__paused) return;
  advance(dt);
  // Drop resolution rather than frames.
  if (settled || !dt || recording || document.visibilityState !== 'visible') return;
  slow += dt;
  if (++frames < 45) return;
  const avg = slow / frames; slow = frames = 0;
  if (before && avg > before.avg * 0.93) { renderer.quality = before.quality; settled = true; return; } // not the GPU's fault
  if (avg < 0.026) { before = null; return; }
  if (renderer.quality <= 0.45) { settled = true; return; }
  before = { avg, quality: renderer.quality };
  renderer.quality = Math.max(0.45, renderer.quality * 0.8);
}

function advance(dt) {
  now += dt;
  if (player.show && player.playing) player.t += dt * player.rate;
  while (cues.length && player.t >= cues[0].t) { const c = cues.shift(); if (player.t - c.t < 1.5 * player.rate) c.run(); }

  if (clockKeys) hour = clockKeys(player.t);
  else hour += (REST_HOUR - hour) * (1 - Math.exp(-dt * 1.9)); // rewind the night
  if (mode === 'show' && player.done) finish();

  if (mode === 'live' || mode === 'plan') {
    const c = countdown();
    if (c !== minute) {
      const first = !minute, arrived = !first && c === '2027';
      minute = c;
      if (arrived && !$('wish').value.trim()) { $('wish').value = ''; startShow(t('defaultWish')); } else if (!first && !$('wish').value.trim() && mode === 'live') rest();
      words();
    }
    if (now - sweepAt > 11) sweepAt = now;
  }
  draw();
}

function draw() {
  const s = { hour, time: now, distance: player.pads, sway: 0 };
  let effort = 0;
  if (player.show) {
    const f = player.frame(0.16 * player.rate), v = renderer.view, D = f.distance, half = v.t * v.aspect * D;
    renderer.bind(f.data);
    const n = f.data.to.length / 3, x = (now - sweepAt) / 1.7;
    sweepWidth = half * 0.17;
    const dawn = Math.min(1, Math.max(0, (hour - SUNRISE - 0.02) / 0.17));
    Object.assign(s, {
      distance: D, beta: [f.beta[0], f.beta[1], f.beta[2], 1 - 0.72 * dawn], move: f.move, dim: f.dim, big: n < 200 ? 2.6 : 1,
      sway: calm ? 0 : Math.sin(now * 0.13) * D * 0.028,
      sweep: x > 0 && x < 1 && !f.flight ? [(x * 2.6 - 1.3) * half, sweepWidth, calm ? 0 : 1] : [0, 1, 0],
      // Waiting on the pads, the fleet breathes instead of glaring.
      ...(f.act.id === 'pads' && !f.flight ? { dim: 0.34 + 0.1 * Math.sin(now * 1.4) } : {}),
      alarm: f.data.flags ? 1 : 0,
      sparks: sparks.filter((b) => player.t >= b.t0 && player.t < b.t0 + 4 * player.rate).map((b) => ({ ...b, age: (player.t - b.t0) / player.rate, radius: b.r * D * v.t * 1.5 * Math.min(1, v.aspect * 1.25), at: [b.x * half, 30, (v.horizon + b.z * 0.72) * v.t * D] })),
    });
    if (f.flight) effort = Math.min(1, (4 * f.u * (1 - f.u)) ** 1.5);
    if (mode === 'show') meter(player.closest(f));
    if (mode === 'show') {
      const c = clockText(hour);
      put($('clock').firstElementChild, c.time); put($('clock').lastElementChild, `${c.date}, ${t('place')}`);
      const toWish = player.t < (player.departure('wish') ?? 0);
      put($('skip'), t(toWish ? 'skipToWish' : 'skip'));
    }
  }
  renderer.render(s);
  sound.update(effort, mode === 'show' || mode === 'done');
}

let meterText = '';
function meter(d) {
  const { spacing } = player.show.fleet, floor = spacing / Math.SQRT2, text = `${d.toFixed(2)} m`;
  if (text === meterText) return;
  meterText = text;
  const x = (m) => 8 + Math.min(164, (m / (spacing * 1.7)) * 164);
  $('gap').setAttribute('x1', 12); $('gap').setAttribute('x2', x(d) - 4); $('other').setAttribute('cx', x(d));
  $('limit').setAttribute('x1', x(floor)); $('limit').setAttribute('x2', x(floor));
  put($('near'), text); put($('floor'), `${floor.toFixed(2)} m`);
}

/** Copy that depends on more than the language. */
function words() {
  const clock = $('clock');
  if (mode !== 'show') {
    put(clock.firstElementChild, '');
    const idle = (mode === 'live' || mode === 'plan') && !$('wish').value.trim();
    put(clock.lastElementChild, idle ? t(countdown() === '2027' ? 'arrived' : 'countdown') : '');
  }
  put($('rate'), t('speed', { n: SHOW_RATE })); $('rate').hidden = mode !== 'show';
  $('meter').hidden = mode === 'chaos'; $('meter').style.display = mode === 'chaos' ? 'none' : '';
  $('fly').firstElementChild.textContent = t(mode === 'plan' ? 'planning' : 'fly');
  $('sound').querySelector('span').textContent = t(sound.on ? 'soundOn' : 'soundOff'); $('sound').setAttribute('aria-label', t('sound'));
  $('share').textContent = t(navigator.share && matchMedia('(pointer: coarse)').matches ? 'send' : 'copy');
  $('another').textContent = t(gift ? 'reply' : 'another');
  if (gift) document.querySelector('#gift .say').textContent = gift.from ? t('giftFrom', { from: gift.from }) : t('gift');
}

// ------------------------------------------------------------------- saving

let recording = false;
async function film() {
  const b = $('video'), canvas = $('sky');
  const type = window.MediaRecorder && canvas.captureStream && ['video/mp4;codecs=avc1.4d002a,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  if (!type) { toast(t('videoFailed')); return; }
  const show = player.show, from = player.departure('wish'), to = player.departure('sun'), chunks = [];
  if (from === null) return;
  recording = true; b.disabled = true;
  const quality = renderer.quality; renderer.quality = Math.max(quality, 0.85); // a keepsake deserves the pixels
  const stream = canvas.captureStream(30), audio = sound.on && sound.stream();
  if (audio) for (const tr of audio.getAudioTracks()) stream.addTrack(tr);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6 });
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => { rec.onstop = r; });
  const all = cues; player.t = from; player.playing = true;
  cues = [{ t: player.arrival('wish') - 0.1, run: () => { sound.bell(0.7); sweepAt = now; } }];
  await wait(200); rec.start(500);
  while (player.t < to && player.show === show) { b.textContent = t('recording', { n: Math.round((100 * (player.t - from)) / (to - from)) }); await wait(120); }
  rec.stop(); await stopped;
  cues = all; recording = false; renderer.quality = quality; b.disabled = false; b.textContent = t('video');
  if (player.show === show) player.t = show.duration;
  if (!chunks.length) { toast(t('videoFailed')); return; }
  save(new Blob(chunks, { type }), `2027-lights.${type.includes('mp4') ? 'mp4' : 'webm'}`); toast(t('videoDone'));
}

async function send() {
  sender = $('from').value.trim();
  const link = wishLink({ wish, from: sender });
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: '2027 Lights', text: t('shareText'), url: link }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(link); toast(t('copied')); } catch { $('linkbox').textContent = link; toast(t('copyFailed')); }
}

// ------------------------------------------------------------------ wire up

function wire() {
  let typing;
  $('wish').addEventListener('input', () => { words(); clearTimeout(typing); typing = setTimeout(() => { if (mode === 'live') rest(); }, 420); });
  $('compose').addEventListener('submit', (e) => { e.preventDefault(); if (mode !== 'live') return; $('wish').blur(); startShow($('wish').value.trim() || t('defaultWish')); });
  $('open').addEventListener('click', () => { setSound(true); startShow(gift.wish, { fresh: true }); });
  $('skip').addEventListener('click', () => { if (mode === 'lab') { home(); return; } const w = player.departure('wish'); if (player.t < w) player.t = w; else player.t = player.show.duration; cues = cues.filter((c) => c.t >= player.t); });
  $('again').addEventListener('click', () => { if (recording) return; const s = player.show; if (s.from) { player.lens = s.acts[0].lens; } begin(s, s.prevAct); });
  $('another').addEventListener('click', () => {
    if (recording) return;
    if (gift) { gift = null; history.replaceState(null, '', location.pathname + location.search); }
    $('wish').value = ''; clockKeys = null; flownKey = ''; setMode('live'); rest(); $('wish').focus({ preventScroll: true });
  });
  $('share').addEventListener('click', send); $('video').addEventListener('click', () => film().catch(() => { recording = false; $('video').disabled = false; toast(t('videoFailed')); }));
  $('sound').addEventListener('click', () => setSound(!sound.on));
  $('lang').addEventListener('click', () => chooseLang(lang === 'ko' ? 'en' : 'ko'));

  const demo = new Demo($('demo'), (d, g) => put($('demoOut'), t('whyDist', { d: `${d.toFixed(2)} m`, g: `${g.toFixed(2)} m` })));
  const lab = new Lab({ planner, toast, preview: previewLab, fullShow: () => planNewYear($('wish').value.trim() || wish || t('defaultWish'), { fresh: true, dry: true }) });
  for (const b of document.querySelectorAll('[data-open]')) b.addEventListener('click', () => { const d = $(b.dataset.open); d.showModal(); if (d.id === 'why') demo.start(); else { lab.labels(); lab.plan(); } });
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    d.addEventListener('close', () => demo.stop());
  }
  $('chaos').addEventListener('click', chaos);
  chooseLang.after = () => { lab.labels(); lab.facts(); };

  // Leaving the small-fleet preview.
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && (mode === 'lab' || mode === 'chaos') && !document.querySelector('dialog[open]')) home(); });
  $('sky').addEventListener('click', () => { if (mode === 'lab') home(); });

  let resizing;
  addEventListener('resize', () => {
    clearTimeout(resizing);
    resizing = setTimeout(() => {
      for (const a of player.show?.acts || []) if (a.camera) { a.camera = frameShot(a.begin, renderer.view).distance; a.lens = a.camera; }
      words(); if (mode === 'live') rest();
    }, 250);
  });
  const vv = window.visualViewport;
  vv?.addEventListener('resize', () => { const k = Math.max(0, innerHeight - vv.height - vv.offsetTop); body.style.setProperty('--lift', k > 80 ? `${-k}px` : '0'); });
  addEventListener('hashchange', () => { const g = decodeWish(location.hash); if (g) location.reload(); });
}
function home() { setMode('live'); rest(); }
function setSound(on) { sound.enable(on); $('sound').setAttribute('aria-pressed', on); words(); try { localStorage.setItem('sound', on ? '1' : '0'); } catch { /* private mode */ } }
function chooseLang(l) { setLang(l); words(); chooseLang.after?.(); try { localStorage.setItem('lang', l); } catch { /* private mode */ } }

async function main() {
  let saved = null;
  try { saved = localStorage.getItem('lang'); } catch { /* private mode */ }
  const asked = new URLSearchParams(location.search).get('lang');
  setLang(asked || saved || (navigator.languages?.some((l) => l.startsWith('ko')) ? 'ko' : 'en'));
  try { renderer = new Renderer($('sky')); } catch (e) {
    console.error(e); body.dataset.mode = 'gift'; document.querySelector('#gift .say').textContent = t('noGl'); $('open').hidden = true; document.querySelector('#gift .hint').hidden = true;
    return;
  }
  $('sky').addEventListener('webglcontextlost', (e) => { e.preventDefault(); window.__paused = true; });
  $('sky').addEventListener('webglcontextrestored', () => { renderer.setup(); window.__paused = false; });
  gift = decodeWish(location.hash);
  wire(); setMode(gift ? 'gift' : 'live');
  if (new URLSearchParams(location.search).has('still')) window.__paused = true; // frame-by-frame capture
  requestAnimationFrame((ms) => { last = ms; tick(ms); });
  await Promise.race([document.fonts.load('600 64px "Pretendard Variable"', '0123456789:'), wait(1500)]).catch(() => {});
  if (gift) {
    const r = await planner.ask({ cmd: 'fly', fresh: true, fleet: OUTDOOR, view: renderer.view, step: { id: 'pads', shape: { kind: 'pads' } } });
    fleetN = OUTDOOR.n; loadFlight({ ...r, fleet: OUTDOOR }, LIVE_RATE, null);
  } else rest();
  // Build the formations that never change while people are still typing.
  const [a, b] = await Promise.all([year(26), year(27)]);
  planner.ask({ cmd: 'warm', fleet: OUTDOOR, view: renderer.view, steps: newYearSteps({ year26: a, year27: b, wish: b, fresh: true }).filter((s) => s.key) }).catch(() => {});
}

window.__lights = { advance, get mode() { return mode; }, get player() { return player; }, get hour() { return hour; }, set quality(q) { renderer.quality = q; } };
main();
