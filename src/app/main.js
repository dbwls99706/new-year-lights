import { Renderer } from '../render/renderer.js';
import { SUNRISE } from '../render/ephemeris.js';
import { textMask } from '../formations/text.js';
import { bounds, frame as frameShot, outdoor, TALL } from '../planner/show.js';
import { ANIMALS, newYearSteps } from '../planner/programme.js';
import { Planner } from './planner-client.js';
import { Player } from './player.js';
import { Sound } from './audio.js';
import { Demo } from './demo.js';
import { Lab, save } from './lab.js';
import { Ride, projector } from './ride.js';
import { AFLOAT, Crash, FLYING } from './crash.js';
import { Controls, speedFor, steers } from './controls.js';
import { FAST, Flock, GENTLE } from './flock.js';
import { decodeWish, wishLink } from './share.js';
import { lang, setFleet, setLang, t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const body = document.body, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const query = new URLSearchParams(location.search);
const LIVE_RATE = 4, SHOW_RATE = 3, CHAOS_RATE = 2.5, REST_HOUR = -0.012;
const wait = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

// ------------------------------------------------------------- the calendar

// ?now=2026-12-31T23:59:20 rehearses any moment in the viewer's own time zone.
const skew = Date.parse(query.get('now') || '') - Date.now() || 0;
const clockNow = () => Date.now() + skew;
const yearStart = (y) => new Date(y, 0, 1).getTime();
const nextYear = () => new Date(clockNow()).getFullYear() + 1;
/** Until summer a show greets the year that has begun, after that the next one. */
const greeted = () => { const d = new Date(clockNow()); return d.getFullYear() + (d.getMonth() < 6 ? 0 : 1); };

// There are as many drones as the year being waited for. When it arrives, one
// more joins and the count starts again.
let target = nextYear();
const justBegun = () => clockNow() - yearStart(target - 1) < 31 * 864e5;
const firstFleet = justBegun() ? target - 1 : target;

const planner = new Planner(), player = new Player(), sound = new Sound(), ride = new Ride({ calm }), controls = new Controls();
let flock = null; // while someone flies by hand, and until everyone is back in place
// Seen from inside, the same flight is slower: close to the speed of the real thing.
const ABOARD = { live: 0.3, show: 0.42, chaos: 0.34 };
let pace = 1, cam = null, hover = -1;
let renderer, mode = 'boot';
let wish = '', gift = null, notice = '';
// The sky clock: `base` follows the plan, `slip` is a leftover that melts away, so
// going back to an earlier hour rewinds the night instead of cutting to it.
let hour = REST_HOUR, base = REST_HOUR, slip = 0, clockKeys = null, sparks = [], cues = [], sweepAt = -9, last = 0, now = 0, dim = 1;
const star = { index: -1, level: 0, goal: 0 };

function setMode(next) { mode = next; body.dataset.mode = next; delete body.dataset.over; $('verdict').textContent = $('chain').textContent = ''; words(); }
let toastTimer;
function toast(text) { const el = $('toast'); el.textContent = text; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 2600); }
const say = (text) => { if ($('live').textContent !== text) $('live').textContent = text; };
const typed = () => $('wish').value.trim();

// ------------------------------------------------------------ text to masks

/** Room the lens leaves for text, as width over height. */
const room = () => { const v = renderer.view; return (0.74 * v.aspect) / TALL(v); };
const bucket = () => Math.round(room() * 4) / 4;
const maskCache = new Map();
async function mask(text) {
  const key = `${text}/${bucket()}`;
  if (!maskCache.has(key)) {
    if (maskCache.size > 60) maskCache.delete(maskCache.keys().next().value);
    const m = await textMask(text, { n: fleetN || firstFleet, aspect: bucket() });
    if (m) m.key = key;
    maskCache.set(key, m);
  }
  return maskCache.get(key);
}
// On a phone the year stands on two lines, so it can be twice as large.
const yearMask = (y) => mask(renderer.view.portrait ? `${String(y).slice(0, 2)} ${String(y).slice(2)}` : String(y));

// ------------------------------------------------------- changing the plan

let pending = null, ticket = 0, lead = 0.3;

/**
 * Plans from where the drones will be in a moment, moving as they will be
 * moving, and switches over exactly then. The sky never stops or jumps.
 */
async function takeOver(ask, rate, commit) {
  const mine = ++ticket;
  while (player.show.wreck && !player.show.wreck.settled) { player.show.wreck.hurry = true; await wait(40); if (mine !== ticket) return false; } // nobody takes off under falling drones
  for (let tries = 0; tries < 6; tries++) {
    const show = player.show, still = !player.flying && !player.frame().act.motion, at = still ? player.t : player.after(lead);
    const s = player.stateAt(at), began = performance.now();
    const r = await ask(s.vel ? { pos: s.pos, vel: s.vel.map((v) => v / rate), tau: s.coast * rate } : { pos: s.pos });
    const took = (performance.now() - began) / 1000;
    if (mine !== ticket || player.show !== show || !r.ok) return false;
    if (still && !player.flying) { commit(r, s.act, 0); return true; }
    if (player.t <= at) {
      lead = Math.min(1.6, Math.max(0.14, took * 1.4 + 0.05));
      await new Promise((done) => { pending = { at, show, go: (late) => { commit(r, s.act, late * rate); done(); } }; });
      return true;
    }
    lead = Math.min(1.8, took * 1.5 + 0.1);
  }
  return false;
}

/** One formation, held until something else is asked for. */
function loadFlight(r, rate, prevAct, head = 0) {
  const T = r.flight ? r.flight.duration : 0, segments = [];
  if (r.flight) segments.push({ kind: r.flight.drift ? 'drift' : 'fly', act: 0, t0: 0, t1: T });
  segments.push({ kind: 'hold', act: 0, t0: T, t1: T + 1e9 });
  player.load({ fleet: r.fleet, from: r.from, prevAct, acts: [r.act], flights: [r.flight], segments, duration: T + 1e9 }, rate, head); carry();
  sweepAt = now + T / rate; clockKeys = null; cues = [];
}
/** Whoever has left the plan stays out when it changes. */
function carry() {
  if (!flock) return;
  if (flock.n === player.show.fleet.n) flock.follow(player.show, player.t); else { flock = null; handOver(false); }
}
const lastAct = () => player.show?.acts.at(-1) || null;
const landed = async () => { while (player.show && (pending || player.flying || (player.show.wreck && !player.show.wreck.settled))) await wait(30); };
/** Where everyone is, once landed: in formation, or on the water. */
const parked = () => (player.show.wreck ? player.stateAt(player.t).pos : lastAct().end);

// --------------------------------------------- live flying: write as you type

let want = null, flown = '', pumping = false, fleetN = 0;

async function raise(fleet) { // a different fleet starts from its own pads
  const r = await planner.ask({ cmd: 'fly', fleet, view: renderer.view, state: null, step: { id: 'pads', shape: { kind: 'pads' } } });
  const first = !fleetN;
  fleetN = fleet.n; star.level = star.goal = 0;
  loadFlight({ ...r, fleet }, LIVE_RATE, null);
  return first;
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (want && want.key !== flown) {
      const w = want, fleet = w.fleet || outdoor(fleetN === target - 1 ? fleetN : target);
      if (fleet.n !== fleetN) await wait((await raise(fleet)) ? 900 : 250);
      const step = await w.step();
      if (want !== w) continue;
      if (w.random) { await landed(); while (flock) await wait(30); }
      const ok = step && await takeOver((state) => planner.ask({ cmd: 'fly', fleet, view: renderer.view, step, state, random: w.random }), w.rate || LIVE_RATE,
        (r, prevAct, head) => { loadFlight({ ...r, fleet }, w.rate || LIVE_RATE, prevAct, head); flown = w.key; w.onFly?.(r); });
      if (!ok && want === w) flown = w.key;
    }
  } catch (e) { console.error(e); toast(t('failed')); } finally { pumping = false; }
}
function fly(w) { want = w; pump(); }

function countdown() {
  const left = yearStart(target) - clockNow(), d = new Date(clockNow());
  if (left > 100 * 3600e3) return t('days', { n: Math.round((Date.UTC(target, 0, 1) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5) });
  const m = Math.max(1, Math.ceil(left / 60000));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** What should be in the sky while nobody is watching a show. */
function rest() {
  if (joining || counting) return;
  if (ride.on) { tour(); return; }
  if (yearStart(target) <= clockNow()) target = nextYear();
  if ((fleetN || firstFleet) === target - 1) { join(); return; }
  const own = typed(), text = own || countdown();
  fly({ key: `${text}/${bucket()}`, step: async () => { const m = await mask(text); return m && { id: 'text', shape: { kind: 'mask', mask: m, palette: own ? 'wish' : 'clock' } }; } });
}

// ---------------------------------------------------------- going on board

/** Formations worth being inside of, one after another. */
let touring = false, tourHour = REST_HOUR;
const HOURS = { animal: 1.95, wish: 3.6, sun: 7.62, year: 0.05 }; // each has its own time of the night
async function tour() {
  if (touring) return;
  touring = true;
  try {
    const text = () => typed() || t('defaultWish'), pads = lastAct()?.id === 'pads'; // straight up into the wish, from the water
    const tourOrder = pads ? ['wish', 'animal', 'sun', 'year'] : ['animal', 'sun', 'year', 'wish'];
    for (let k = 0; ride.on && mode === 'live'; k++) {
      await landed();
      for (let i = 0; i < (ride.hands ? 150 : pads && k === 0 ? 7 : lastAct()?.id === 'sun' ? 80 : 34) && ride.on && mode === 'live'; i++) await wait(100); // hang there a moment and look round
      if (!ride.on || mode !== 'live') break;
      const steps = await stepsFor(greeted(), text());
      if (!steps) break;
      const order = tourOrder.map((id) => steps.find((s) => s.id === id)).filter(Boolean), step = order[k % order.length];
      tourHour = pads && k === 0 ? REST_HOUR : HOURS[step.id];
      const next = step.id === 'sun' ? { ...step, motion: null, frame: { tall: 0.4 } } : step;
      fly({ key: `tour/${k}/${step.id}/${bucket()}`, step: async () => next });
      await wait(60); while (pumping && ride.on) await wait(40);
    }
  } catch (e) { console.error(e); } finally { touring = false; }
}

function board(i = -1) {
  if (!player.show || counting || joining || !['live', 'show', 'chaos'].includes(mode)) return;
  const n = player.show.fleet.n;
  if (n < 200) return;
  const pos = ride.read(player.show, Math.min(player.t, player.show.duration)), fit = (j) => !player.show.wreck || player.show.wreck.state[j] === FLYING;
  if (i >= 0 && !fit(i)) return;
  if (i < 0) { // someone with neighbours on every side, a little above the middle
    const b = bounds(pos), goal = [(b[0] + b[1]) / 2 + (Math.random() - 0.5) * (b[1] - b[0]) * 0.7, (b[2] + b[3]) / 2, b[4] + (b[5] - b[4]) * (0.45 + 0.3 * Math.random())];
    let best = Infinity;
    for (let j = 0; j < n; j++) { const d = (pos[j * 3] - goal[0]) ** 2 + (pos[j * 3 + 1] - goal[1]) ** 2 + (pos[j * 3 + 2] - goal[2]) ** 2; if (j !== ride.index && d < best && fit(j)) { best = d; i = j; } }
    if (i < 0) { alight(); return; }
  }
  const first = !ride.on;
  if (first) { tourHour = REST_HOUR; settled = false; before = null; slow = frames = 0; }
  ride.board(i); body.dataset.ride = ''; hover = -1;
  if (ride.hands) flock.take(i);
  $('wish').blur();
  seated(); say($('seat').textContent);
  if (first && mode === 'live') tour();
}
function alight() {
  if (!ride.on) return;
  handOver(false);
  ride.leave(); delete body.dataset.ride;
  if (mode === 'live') { flown = ''; rest(); }
}

// ---------------------------------------------------------- flying by hand

function seated() {
  put($('seat'), t(ride.hands ? 'flying' : 'aboard', { n: ride.index + 1 }));
  put($('how'), t(!ride.hands ? 'lookRound' : coarse() ? 'thumbs' : 'keyboard'));
  put($('yield'), !ride.hands ? '' : flock.total ? `${t('hits', { n: flock.total })}. ${t('yield')}` : t('yield'));
  put($('pilot'), t(ride.hands ? 'autopilot' : 'pilot'));
}
const coarse = () => matchMedia('(pointer: coarse)').matches;
const canSteer = () => ride.on && !document.querySelector('dialog[open]') && ['live', 'show'].includes(mode) && (!player.show.wreck || player.show.wreck.loose);

/** Takes the drone out of the programme, or gives it back. */
function handOver(on) {
  if (on === ride.hands || (on && !canSteer())) return;
  controls.reset(); thumbs(); ride.grab(on);
  if (on) { flock ||= new Flock(player.show, Math.min(player.t, player.show.duration), { calm }); flock.take(ride.index); } else flock?.release();
  body.toggleAttribute('data-hands', on); document.activeElement?.blur?.();
  if (ride.on) { seated(); say($('seat').textContent); }
}

/** Passes on what the pilot wants, once a frame. */
let knocked = 0;
function steering(dt) {
  if (!ride.on) return;
  if (!ride.hands) { if (controls.grabbed) handOver(true); return; }
  const c = controls.read();
  flock.shore = ride.coast || flock.shore;
  if (ride.leaving) flock.since = flock.t;
  flock.want = ride.steer(dt, c, (m) => speedFor(m, GENTLE, FAST));
  if (flock.total !== knocked) { if (flock.total > knocked && !flock.flown && !calm) navigator.vibrate?.(90); knocked = flock.total; if (flock.flown) seated(); }
}

/** Points back to the swarm once it is out of sight. */
let lost = false;
function wayBack() {
  const el = $('way'), c = ride.crowd;
  let show = false;
  if (ride.hands && cam && c) {
    const away = Math.hypot(c[0], c[1], ride.above), sky = $('sky'), W = sky.clientWidth, H = sky.clientHeight, p = ride.at(ride.index);
    const q = projector(cam, renderer.view.aspect, W, H)(p[0] + c[0], p[1] + c[1], p[2] + ride.above), seen = q && q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H;
    show = !seen && away > (lost ? 30 : 38);
    if (show) {
      const right = (c[0] - cam.eye[0] + p[0]) * Math.cos(cam.yaw) - (c[1] - cam.eye[1] + p[1]) * Math.sin(cam.yaw) >= 0;
      el.classList.toggle('right', right); put(el.lastElementChild, t('swarm', { n: Math.round(away / 5) * 5 }));
    }
  }
  if (show !== lost) { lost = show; el.classList.toggle('on', show); }
}

/** Shows where the thumbs are. */
function thumbs() {
  controls.sticks.forEach((s, i) => {
    const el = $(i ? 'stickR' : 'stickL');
    el.classList.toggle('held', !!s);
    el.style.left = s ? `${s.x}px` : ''; el.style.top = s ? `${s.y}px` : '';
    el.firstElementChild.style.transform = s ? `translate(${s.dx * 38}px, ${s.dy * 38}px)` : '';
  });
}

// ------------------------------------------------------- one more every year

let joining = false;

/** The new year has begun: its first drone rises from the sea and takes a place. */
async function join() {
  joining = true; alight(); want = null;
  const year = target - 1, live = () => mode === 'live';
  try {
    fly({ key: `year/${year}/${bucket()}`, fleet: outdoor(year), step: async () => ({ id: 'year', shape: { kind: 'mask', mask: await yearMask(year), palette: 'gold' } }) });
    words();
    await wait(60); while (pumping) await wait(30);
    await landed(); await wait(900);
    if (!live()) return;

    const base = lastAct(), v = renderer.view, D = base.camera, half = v.t * v.aspect * D, b = bounds(base.end), n = year;
    const grow = (a, xyz) => { const p = new Float32Array((n + 1) * 3); p.set(a); p.set(xyz, n * 3); return p; };
    const from = [half * 0.55, -14, 0.5], to = [0, -20, (b[4] + b[5]) / 2], fleet = outdoor(n + 1);
    const r = await planner.ask({ cmd: 'fly', fleet, view: v, state: { pos: grow(base.end, from) },
      step: { id: 'join', keep: true, camera: D, shape: { kind: 'given', pos: grow(base.end, to), col: grow(base.col, [1, 0.8, 0.5]) } } });
    if (!live()) return;
    const secs = 3.4;
    fleetN = n + 1; maskCache.clear();
    loadFlight({ ...r, fleet }, r.flight.duration / secs, null);
    Object.assign(star, { index: n, level: 0, goal: 1 });
    // Sparks where it leaves the water, and falling from it on the way up.
    const gold = [[1, 0.78, 0.42], [1, 0.36, 0.1]], glow = [[1, 0.95, 0.85], [1, 0.62, 0.25]];
    const along = (q) => { const s = q ** 4 * (35 - 84 * q + 70 * q * q - 20 * q ** 3); return from.map((x, i) => x + (to[i] - x) * s); };
    if (!calm) {
      sparks.push({ born: now + 0.05, at: from, radius: D * 0.055, seed: 3, kind: 0, count: 120, a: gold[0], b: gold[1] });
      for (let k = 0; k < 44; k++) { const q = 0.14 + (k / 43) * 0.8; sparks.push({ born: now + q * secs, at: along(q), radius: D * 0.026, seed: 11 + k, kind: 0, count: 12, a: gold[0], b: gold[1] }); }
    }
    await landed();
    notice = t('joined', { n: n + 1 }); say(notice); words(); setFleet(n + 1); sweepAt = now; sound.stir();
    if (!calm) sparks.push({ born: now, at: to, radius: D * 0.2, seed: 21, kind: 1, count: 320, a: glow[0], b: glow[1] }, { born: now + 0.12, at: to, radius: D * 0.1, seed: 5, kind: 0, count: 160, a: gold[0], b: gold[1] });
    await wait(2200);
  } catch (e) { console.error(e); } finally {
    joining = false; star.goal = 0;
    if (live()) { flown = ''; rest(); setTimeout(() => { notice = ''; words(); }, 3800); } else notice = '';
    words();
  }
}

// -------------------------------------------------------- the last minute

let counting = false;

/** Counts in with the drones. Every number is complete on its own second. */
async function countIn() {
  counting = true; alight(); // midnight is best seen from the shore
  const due = yearStart(target), until = (ms) => wait(due - ms - clockNow()), live = () => mode === 'live';
  try {
    const marks = [50, 40, 30, 20, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].filter((k) => due - clockNow() > k * 1000 + 1900);
    await Promise.all([...marks.map((k) => mask(String(k))), yearMask(target)]);
    const fleet = outdoor(fleetN), ask = async (m, state, more) => ({ ...(await planner.ask({ cmd: 'fly', fleet, view: renderer.view, state, step: { id: 'count', shape: { kind: 'mask', mask: m, palette: 'clock' }, ...more } })), fleet });
    let next = null;
    for (const k of marks) {
      if (k > 10 && typed()) continue; // someone is writing: leave the sky to them a little longer
      const secs = k >= 10 ? 1.7 : 0.74;
      if (!next) { await until(k * 1000 + secs * 1000 + 900); want = null; ticket++; pending = null; await landed(); next = ask(await mask(String(k)), { pos: parked() }); }
      const r = await next;
      await until(k * 1000 + secs * 1000);
      if (!live()) return;
      loadFlight(r, r.flight.duration / secs, lastAct()); flown = `count/${k}`;
      body.toggleAttribute('data-hush', k <= 10 && document.activeElement !== $('wish')); // nothing but the sky
      next = k <= 10 && k > 1 ? ask(await mask(String(k - 1)), { pos: r.act.end }) : null;
    }
    // Midnight: the last number bursts into the new year.
    const year = target, text = typed(), steps = await stepsFor(year, text || t('defaultWish'), { event: true });
    if (!lastAct()) return;
    await landed();
    const first = await planner.ask({ cmd: 'fly', fleet, view: renderer.view, step: steps[0], state: { pos: lastAct().end } });
    await until(980);
    if (!live()) return;
    wish = text || t('defaultWish'); target++; alone = !text;
    open(first, steps, fleet, lastAct(), 0, 0.98);
  } catch (e) { console.error(e); } finally { counting = false; body.removeAttribute('data-hush'); if (mode === 'live' && !joining) rest(); }
}

// ----------------------------------------------------------------- the show

let alone = false; // the New Year came and nobody had asked for a show

async function stepsFor(year, text, { event = false, fresh = false } = {}) {
  const [before, now27, m] = await Promise.all([event ? null : yearMask(year - 1), yearMask(year), mask(text)]);
  if (!m) return null;
  const steps = newYearSteps({ year, masks: { before, year: now27, wish: m }, fresh });
  if (event) steps[0] = { ...steps[0], hold: 30 };
  return Object.assign(steps, { year, all: steps });
}

/** Starts a programme whose first flight is planned; the rest follows shortly. */
function open(r, steps, fleet, prevAct, head = 0, firstSeconds = 0) {
  const T = r.flight.duration, show = {
    fleet, steps, from: r.from, prevAct, acts: [r.act], flights: [r.flight], open: steps.length > 1, duration: T + r.act.hold,
    segments: [{ kind: r.flight.drift ? 'drift' : 'fly', act: 0, t0: 0, t1: T, rate: firstSeconds ? T / firstSeconds : 0 }, { kind: 'hold', act: 0, t0: T, t1: T + r.act.hold }],
  };
  if (renderer.year !== steps.year) renderer.setNight(steps.year);
  player.load(show, SHOW_RATE, head); carry(); want = null; flown = '';
  if (mode !== 'show') setMode('show');
  schedule();
  if (!show.open) return;
  planner.ask({ cmd: 'show', fleet, view: renderer.view, steps: steps.slice(1), state: { pos: r.act.end } }).then(({ show: tail }) => {
    const at = show.duration;
    show.acts.push(...tail.acts); show.flights.push(...tail.flights);
    show.segments.push(...tail.segments.map((s) => ({ ...s, act: s.act + 1, t0: s.t0 + at, t1: s.t1 + at })));
    show.acts.forEach((a, i) => { a.lens = a.lens || a.camera || show.acts[i - 1].lens; });
    show.duration += tail.duration; show.open = false;
    if (player.show === show) schedule();
  }).catch((e) => { console.error(e); show.open = false; });
}

const perform = (steps) => {
  const fleet = outdoor(fleetN);
  return takeOver((state) => planner.ask({ cmd: 'fly', fleet, view: renderer.view, step: steps[0], state }), SHOW_RATE, (r, prevAct, head) => open(r, steps, fleet, prevAct, head));
};

async function startShow(text, { event = false } = {}) {
  const was = mode, button = was === 'gift' ? $('open') : $('fly');
  if (was === 'live') setMode('plan');
  button.disabled = true; want = null; alone = false;
  try {
    while (pumping) await wait(20);
    if (fleetN !== target && fleetN !== target - 1) await raise(outdoor(target));
    const steps = await stepsFor(event ? target : greeted(), text, { event });
    if (!steps) { toast(t('blank')); setMode(was); return; }
    wish = text;
    if (!(await perform(steps))) setMode(was);
  } catch (e) { console.error(e); toast(t('failed')); setMode(was); } finally { button.disabled = false; }
}

/** A letter is opened: the year in the sky turns into what somebody wrote. */
async function openGift() {
  const button = $('open');
  button.disabled = true; want = null; alone = false;
  try {
    while (pumping) await wait(20);
    const { all, year } = (await stepsFor(greeted(), gift.wish)) || {};
    if (!all) { toast(t('blank')); return; }
    const steps = Object.assign(all.slice(all.findIndex((s) => s.id === 'wish')), { year, all });
    steps[0] = { ...steps[0], hold: 45 }; // time to read it twice
    wish = gift.wish;
    await perform(steps);
  } catch (e) { console.error(e); toast(t('failed')); } finally { button.disabled = false; }
}

/** Leaves for a later chapter from wherever the drones are right now. */
let leaving = false;
async function leaveFor(id) {
  if (leaving) return;
  leaving = true;
  const { all, year } = player.show.steps, steps = all.slice(all.findIndex((s) => s.id === id)); // the whole night, even after a skip
  Object.assign(steps, { year, all });
  try { await perform(steps); } finally { leaving = false; }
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

/** Sets the sky clock and the sound cues for whatever is still to come. */
function schedule() {
  const p = player, at = (id) => p.arrival(id), go = (id) => p.departure(id), show = p.show, sun = at('sun'), t0 = p.t;
  // One night in a minute: midnight strikes when the year is complete, the moon
  // and the planets rise in between, and the sun arrives with the drones' sun.
  const ways = [[at('year'), 0], [go('animal') ?? go('wish'), 0.03], [at('animal'), 0.6], [at('animal') !== null ? go('wish') : null, 2.7], [at('wish'), 3.2], [go('sun'), 3.9], [sun, 7.1], [sun === null ? null : show.duration, 7.72]];
  const next = ways.find(([time]) => time !== null && time > t0 + 0.01);
  if (next && base >= next[1]) { const back = next[1] === 0 ? REST_HOUR : next[1] - 0.5; slip += base - back; base = back; }
  const keys = [[t0, base]];
  for (const [time, h] of ways) if (time !== null && time > keys.at(-1)[0] + 0.01 && h > keys.at(-1)[1]) keys.push([time, h]);
  if (keys.length < 2) keys.push([t0 + 1e6, base + 1e-6]);
  clockKeys = track(keys);

  cues = [];
  const cue = (time, run) => { if (time !== null && time > t0) cues.push({ t: time, run }); };
  cue(at('year') === null ? null : at('year') - 0.1, () => { sound.bell(); sound.stir(1.4); sweepAt = now; volley(show.steps[0]?.hold > 20 ? GRAND : FIRST); });
  cue(at('wish') === null ? null : at('wish') - 0.1, () => { sound.stir(0.7); sweepAt = now; say(wish); volley(show.steps[0]?.id === 'wish' && gift ? FIRST : SECOND); });
  if (sun !== null) {
    let a = sun, b = show.duration;
    for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (clockKeys(m) < SUNRISE) a = m; else b = m; }
    cue(a, () => sound.stir(0.8));
  }
  cues.sort((a, b) => a.t - b.t);
}

const HUES = [[[1, 0.72, 0.36], [1, 0.3, 0.08]], [[1, 0.36, 0.26], [0.9, 0.08, 0.1]], [[0.72, 0.84, 1], [0.2, 0.36, 1]], [[1, 0.92, 0.78], [1, 0.55, 0.2]]];
// Seconds after the cue, across, up, size, colour, ring or ball.
const FIRST = [[0.1, -0.7, 0.95, 0.3, 0, 0], [0.35, 0.72, 1.02, 0.32, 1, 0], [1.0, -0.36, 1.16, 0.26, 3, 1], [1.25, 0.42, 1.12, 0.28, 0, 1], [2.0, -0.86, 0.72, 0.24, 2, 0],
  [2.2, 0.88, 0.76, 0.25, 3, 0], [2.9, 0.02, 1.2, 0.34, 1, 1], [3.5, -0.58, 1.08, 0.3, 3, 0], [3.7, 0.6, 1.06, 0.3, 2, 0]];
const GRAND = [...FIRST, [4.6, -0.8, 1.0, 0.3, 1, 1], [4.8, 0.82, 1.04, 0.3, 0, 1], [5.5, -0.2, 1.18, 0.36, 0, 0], [5.7, 0.3, 1.14, 0.32, 3, 0], [6.4, -0.66, 0.86, 0.28, 2, 1], [6.5, 0.68, 0.9, 0.28, 1, 0], [7.2, 0, 1.22, 0.42, 3, 1]];
const SECOND = [[0.4, -0.8, 1.02, 0.24, 1, 0], [0.8, 0.8, 1.04, 0.24, 0, 0], [2.2, -0.62, 1.14, 0.2, 3, 1], [2.5, 0.64, 1.14, 0.2, 1, 1]];
/** Bursts keep their own time, so changing the plan never cuts one short. */
function volley(list) {
  if (calm) return;
  const D = player.lens, v = renderer.view, half = v.t * v.aspect * D, size = D * v.t * 1.5 * Math.min(1, v.aspect * 1.25);
  list.forEach(([dt, x, z, r, hue, kind], i) => {
    sparks.push({ born: now + dt, at: [x * half, 30, (v.horizon + z * 0.72) * v.t * D], radius: r * size, seed: (i * 7.31 + now) % 97, kind, a: HUES[hue][0], b: HUES[hue][1] });
    sound.firework(dt, x, r * 2, kind === 0 && i % 3 === 1);
  });
}

function finish() {
  alight();
  if (alone) { alone = false; $('wish').value = ''; setMode('live'); rest(); return; }
  setMode('done');
  $('done').classList.toggle('reply', !!gift);
  $('another').className = gift ? 'solid' : 'link';
  if (gift) { $('letter').firstElementChild.textContent = gift.wish; $('letter').lastElementChild.textContent = gift.from; }
  $('linkbox').textContent = '';
}

// ------------------------------------------------- flying without the maths

function chaos() {
  $('why').close(); setMode('chaos');
  const text = typed() || t('defaultWish');
  fly({
    key: `chaos/${clockNow()}`, random: true, rate: CHAOS_RATE,
    step: async () => ({ ...ANIMALS[2027], motion: { from: 0.42, turn: -1.2 } }),
    onFly: () => { player.show.wreck = new Crash(player.show, { t: player.t, calm }); },
  });
  $('fix').onclick = () => { if (!typed()) $('wish').value = text; setMode('live'); rest(); };
}

/** Sees to whatever has just hit something: the tally, and whoever was on board. */
let sunk = 0;
function aftermath(dt, w) {
  w.advance(player.t, dt);
  if (w === flock && flock.idle) { flock = null; player.show.wreck = null; knocked = 0; }
  if (mode === 'chaos' && !w.loose) {
    put($('verdict'), t('hits', { n: w.down }));
    if (w.over) { put($('chain'), t('chain', { n: w.chained })); if (!('over' in body.dataset)) { body.dataset.over = ''; say(`${$('verdict').textContent}. ${$('chain').textContent}`); } }
  }
  if (!ride.on) { sunk = 0; return; }
  const state = w.state[ride.index];
  if (state !== FLYING) { put($('seat'), t('fell')); say(t('fell')); if (ride.hands) put($('yield'), t('hits', { n: w.total })); }
  sunk = state === AFLOAT ? sunk + dt : 0;
  if (sunk > 1.9) { sunk = 0; board(); } // fished out, and up to one that still flies
}

function previewLab(text, n) {
  $('real').close(); setMode('lab');
  $('verdict').textContent = t('labSeen', { n });
  const fleet = { ...outdoor(n), spacing: 8 };
  fly({ key: `lab/${n}/${text}/${bucket()}`, fleet, rate: 7, step: async () => { const m = await textMask(text, { n, aspect: bucket() }); return m && { id: 'text', shape: { kind: 'mask', mask: m, palette: 'wish' } }; } });
}

// ------------------------------------------------------------------- frames

const two = (n) => String(n).padStart(2, '0');
function clockText(h) {
  const m = Math.floor(h * 60 + 1e-6), day = (m + 1440) % 1440;
  const date = new Date(Date.UTC(renderer.year, 0, m < 0 ? 0 : 1));
  return { time: `${two(Math.floor(day / 60))}:${two(day % 60)}`, date: new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(date) };
}
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };

let slow = 0, frames = 0, shown = '', before = null, settled = false;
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
  if (avg < 0.026) { before = null; return; }
  // Displays round frames up to 17, 33, 50 ms, so one step down may not show. If
  // two change nothing, it is not the GPU's fault: put the pixels back.
  if (before && avg > before.avg * 0.93) { if (++before.steps > 1) { renderer.quality = before.quality; settled = true; return; } } else before = { avg, quality: renderer.quality, steps: 0 };
  if (renderer.quality <= 0.45) { settled = true; return; }
  renderer.quality = Math.max(0.45, renderer.quality * 0.8);
}

function advance(dt) {
  now += dt;
  if (player.show) {
    pace += ((ride.on ? ABOARD[mode] ?? 1 : 1) - pace) * (1 - Math.exp(-dt * 1.6));
    player.t = player.after(dt * pace);
    steering(dt);
    if (player.show.wreck) aftermath(dt, player.show.wreck);
    if (pending && player.show !== pending.show) pending = null;
    if (pending && player.t >= pending.at) { const p = pending; pending = null; p.go((player.t - p.at) / player.rate); }
  }
  while (cues.length && player.t >= cues[0].t) { const c = cues.shift(); if (player.t - c.t < 2 * player.rate) c.run(); }

  if (clockKeys) base = clockKeys(player.t);
  else { const rest = ride.on && mode === 'live' ? tourHour : REST_HOUR; slip += base - rest; base = rest; }
  slip *= Math.exp(-dt * (ride.on && !clockKeys ? 0.3 : 1.9));
  hour = base + slip;
  star.level += (star.goal - star.level) * (1 - Math.exp(-dt * (star.goal ? 5 : 0.9)));
  if (mode === 'show' && player.done && !player.show.open && !leaving) finish();
  if (mode === 'live') watch();
  draw(dt);
}

/** Keeps the sky in step with the real calendar. */
function watch() {
  const left = yearStart(target) - clockNow();
  if (now - sweepAt > 11) sweepAt = now;
  if (counting || joining) return;
  if (left <= 0) { // the page was asleep at midnight
    if (left > -600e3 && fleetN === target) { startShow(typed() || t('defaultWish'), { event: true }).then(() => { target++; }); alone = !typed(); counting = false; } else rest();
    return;
  }
  if (left < 58e3 && left > 3200 && fleetN === target) { countIn(); return; }
  const c = countdown();
  if (c !== shown) { const first = !shown; shown = c; if (!first && !typed()) rest(); words(); }
}

function draw(dt = 0) {
  const s = { hour, time: now, distance: player.pads, sway: 0 };
  let effort = 0; // how hard the propellers work
  if (player.show) {
    const f = player.frame(), v = renderer.view, D = f.distance, half = v.t * v.aspect * D, w = player.show.wreck;
    if (w) { const at = w.at(player.t); w.fill(at, 0.024 * (w.loose ? 1 : player.rate * pace)); s.debris = Object.assign(w.debris, { clock: at }); }
    renderer.bind(f.data);
    const n = f.data.to.length / 3, x = (now - sweepAt) / 1.7;
    const dawn = Math.min(1, Math.max(0, (hour - SUNRISE - 0.02) / 0.17));
    // Waiting on the pads, the fleet breathes instead of glaring.
    const want = f.act.id === 'pads' && !f.flight ? 0.34 + 0.1 * Math.sin(now * 1.4) : f.dim;
    dim += (want - dim) * (1 - Math.exp(-dt * 7));
    sparks = sparks.filter((b) => now < b.born + 4);
    Object.assign(s, {
      distance: D, beta: [f.beta[0], f.beta[1], f.beta[2], 1 - 0.72 * dawn], move: f.move, turn: f.turn, dim, big: n < 200 ? 2.6 : 1,
      star: [star.index, star.level > 0.01 ? star.level : 0],
      sway: calm ? 0 : Math.sin(now * 0.13) * D * 0.028,
      sweep: x > 0 && x < 1 && !f.flight ? [(x * 2.6 - 1.3) * half, half * 0.17, calm ? 0 : 1] : [0, 1, 0],
      sparks: sparks.filter((b) => now >= b.born).map((b) => ({ ...b, age: now - b.born })),
    });
    if (f.flight) effort = Math.min(1, (4 * f.u * (1 - f.u)) ** 1.5) * (w ? 1 - w.down / w.n : 1);
    aboard(dt, s, f, v);
    if (mode === 'show') {
      meter(player.closest(f), f.flight?.guaranteed ?? player.show.fleet.spacing / Math.SQRT2);
      const c = clockText(hour), id = f.act.id, skip = $('skip');
      put($('clock').firstElementChild, c.time); put($('clock').lastElementChild, `${c.date}, ${t('place')}`);
      const early = id !== 'wish' && id !== 'sun';
      put(skip, t(early ? 'skipToWish' : id === 'wish' ? 'skip' : 'finish'));
      skip.classList.toggle('lit', early);
    }
  }
  renderer.render(s);
  sound.update(ride.on ? Math.min(1, 0.45 + ride.stats.speed / 16) : effort);
  tag();
}

/** Everything that changes when the eye is up there with them. */
function aboard(dt, s, f, v) {
  const show = player.show, time = Math.min(player.t, show.duration), rate = (f.seg.rate || player.rate) * pace;
  const x = f.beta[2] > 0.5 ? 1 : Math.min(1, Math.max(0, ((f.turn ? f.turn[0] : f.beta[0]) - 0.12) / 0.76)), k = x * x * (3 - 2 * x);
  const shore = { sway: s.sway, distance: s.distance, t: v.t, horizon: v.horizon, aspect: v.aspect };
  cam = ride.active ? ride.update(dt, show, time, shore, rate, { from: f.data.colA || f.data.colB, to: f.data.colB, k, dim: s.dim }, !!f.flight) : null;
  if (!cam) { cam = { eye: [s.sway, -s.distance, 7], yaw: 0, pitch: 0, t: v.t, shift: v.horizon }; return; }
  const e = ride.k * ride.k * Math.exp(-(((ride.reach || 0) / 60) ** 2)); // lamps this close would dazzle
  Object.assign(s, { cam, bodies: ride.bodies, dim: s.dim * (1 - 0.45 * e), glow: 1 });
  wayBack();
  if (!ride.on) return;
  put($('height'), `${ride.stats.height.toFixed(0)} m`); put($('pace'), `${ride.stats.speed.toFixed(1)} m/s`); put($('beside'), `${ride.stats.nearest.toFixed(2)} m`);
}

/** Names the drone under the pointer, as an invitation. */
let tagged = -1;
function tag() {
  const el = $('tag');
  if (hover < 0 || ride.active || mode !== 'live' || !ride.now) { if (tagged >= 0) { tagged = -1; el.classList.remove('on'); } return; }
  const p = ride.read(player.show, Math.min(player.t, player.show.duration)), sky = $('sky');
  const q = projector(cam, renderer.view.aspect, sky.clientWidth, sky.clientHeight)(p[hover * 3], p[hover * 3 + 1], p[hover * 3 + 2]);
  if (!q) return;
  el.style.transform = `translate(${q[0].toFixed(1)}px, ${q[1].toFixed(1)}px)`;
  if (tagged !== hover) { tagged = hover; put(el.firstElementChild, t('boardThis', { n: hover + 1 })); el.classList.add('on'); }
}

let meterText = '';
function meter(d, floor) {
  const { spacing } = player.show.fleet, text = `${d.toFixed(2)} m`;
  if (text + floor === meterText) return;
  meterText = text + floor;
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
    const idle = mode === 'live' && !typed();
    put(clock.lastElementChild, notice || (idle ? t(joining ? 'arrived' : 'countdown', { y: joining ? target - 1 : target }) : ''));
  }
  put($('rate'), t('speed', { n: SHOW_RATE })); $('rate').hidden = mode !== 'show';
  $('meter').style.display = mode === 'chaos' ? 'none' : '';
  if (mode === 'lab') { put($('skip'), t('back')); $('skip').classList.remove('lit'); }
  if (ride.on) seated(); else put($('pilot'), t('pilot'));
  $('fly').firstElementChild.textContent = t(mode === 'plan' ? 'planning' : 'fly');
  $('sound').querySelector('span').textContent = t(sound.on ? 'soundOn' : 'soundOff'); $('sound').setAttribute('aria-label', t('sound'));
  for (const id of ['share', 'post']) $(id).textContent = t(byHand() ? 'send' : 'copy');
  body.toggleAttribute('data-typed', !!typed());
  $('another').textContent = t(gift ? 'reply' : 'another');
  if (gift) document.querySelector('#gift .say').textContent = gift.from ? t('giftFrom', { from: gift.from }) : t('gift');
}

// ------------------------------------------------------------------- saving

let recording = false;
async function film() {
  const b = $('video'), canvas = $('sky');
  const type = window.MediaRecorder && canvas.captureStream && ['video/mp4;codecs=avc1.4d002a,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  if (!type) { toast(t('videoFailed')); return; }
  recording = true; b.disabled = true;
  const quality = renderer.quality; renderer.quality = Math.max(quality, 0.85); // a keepsake deserves the pixels
  try {
    if (player.departure('wish') === null) await leaveFor('wish'); else player.t = player.departure('wish');
    setMode('done');
    const show = player.show;
    while (show.open) await wait(50);
    const from = player.departure('wish'), to = player.departure('sun'), chunks = [];
    schedule();
    const stream = canvas.captureStream(30), audio = sound.on && sound.stream();
    if (audio) for (const tr of audio.getAudioTracks()) stream.addTrack(tr);
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise((r) => { rec.onstop = r; });
    rec.start(500);
    while (player.t < to && player.show === show) { b.textContent = t('recording', { n: Math.round((100 * (player.t - from)) / (to - from)) }); await wait(120); }
    rec.stop(); await stopped;
    if (!chunks.length) { toast(t('videoFailed')); return; }
    save(new Blob(chunks, { type }), `new-year-lights.${type.includes('mp4') ? 'mp4' : 'webm'}`); toast(t('videoDone'));
  } finally { recording = false; renderer.quality = quality; b.disabled = false; b.textContent = t('video'); }
}

const byHand = () => !!navigator.share && matchMedia('(pointer: coarse)').matches;
/**
 * Letters go through a page of their own, so that a chat shows an envelope: the
 * year, never the wish. What was written stays behind the # until it is opened.
 */
const letterTo = (text, from) => wishLink({ wish: text, from: from.trim() }, new URL(lang === 'ko' ? 'letter/' : 'letter/en/', location.origin + location.pathname.replace(/[^/]*$/, '')).href);
async function send(link, box) {
  box.textContent = '';
  if (byHand()) {
    try { await navigator.share({ title: t('letterCard'), text: t('shareText'), url: link }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(link); toast(t('copied')); } catch { box.textContent = link; toast(t('copyFailed')); }
}

// ------------------------------------------------------------------ wire up

function wire() {
  let typing;
  // Wait for a real pause, and longer on a half-typed syllable, so the sky does not reshuffle at every key.
  $('wish').addEventListener('input', () => { words(); clearTimeout(typing); typing = setTimeout(() => { if (mode === 'live') rest(); }, /[\u3131-\u318e]$/.test(typed()) ? 1300 : 620); });
  $('compose').addEventListener('submit', (e) => { e.preventDefault(); if (mode !== 'live') return; $('wish').blur(); if (counting) { toast(t('soon')); return; } startShow(typed() || t('defaultWish')); });
  $('open').addEventListener('click', () => { setSound(true); openGift(); });
  $('skip').addEventListener('click', () => {
    if (mode === 'lab') { home(); return; }
    const id = player.frame().act.id;
    if (id === 'sun') finish(); else leaveFor(id === 'wish' ? 'sun' : 'wish');
  });
  $('again').addEventListener('click', () => { if (!recording) startShow(wish); });
  $('another').addEventListener('click', () => {
    if (recording) return;
    if (gift) { gift = null; history.replaceState(null, '', location.pathname + location.search); }
    $('wish').value = ''; home(); $('wish').focus({ preventScroll: true });
  });
  $('share').addEventListener('click', () => send(letterTo(wish, $('from').value), $('linkbox')));
  $('envelope').addEventListener('click', () => {
    $('wish').blur(); $('inside').textContent = typed(); $('postbox').textContent = '';
    $('card').src ||= 'docs/2027.jpg'; $('letterBox').showModal();
  });
  $('post').addEventListener('click', () => send(letterTo(typed(), $('sender').value), $('postbox')));
  $('peek').addEventListener('click', () => window.open(letterTo(typed(), $('sender').value), '_blank', 'noopener'));
  for (const [a, b] of [['from', 'sender'], ['sender', 'from']]) $(a).addEventListener('input', () => { $(b).value = $(a).value; });
  $('video').addEventListener('click', () => film().catch((e) => { console.error(e); toast(t('videoFailed')); }));
  $('sound').addEventListener('click', () => setSound(!sound.on));
  $('lang').addEventListener('click', () => chooseLang(lang === 'ko' ? 'en' : 'ko'));

  const demo = new Demo($('demo'), (d, g) => put($('demoOut'), t('whyDist', { d: `${d.toFixed(2)} m`, g: `${g.toFixed(2)} m` })));
  const fullShow = async () => {
    const steps = await stepsFor(greeted(), typed() || wish || t('defaultWish'), { fresh: true });
    return (await planner.ask({ cmd: 'show', fleet: outdoor(fleetN), view: renderer.view, steps, state: null })).show;
  };
  $('labText').value = String(greeted());
  const lab = new Lab({ planner, toast, preview: previewLab, fullShow });
  for (const b of document.querySelectorAll('[data-open]')) b.addEventListener('click', () => { const d = $(b.dataset.open); d.showModal(); if (d.id === 'why') demo.start(); else { lab.labels(); lab.plan(); } });
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    d.addEventListener('close', () => demo.stop());
  }
  $('chaos').addEventListener('click', chaos);
  chooseLang.after = () => { lab.labels(); lab.facts(); if (mode === 'live' && !typed()) { shown = countdown(); rest(); } };
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && ride.on && !document.querySelector('dialog[open]')) { if (ride.hands) handOver(false); else alight(); return; }
    if (ride.on && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input, dialog')) {
      if (steers(e.code) && !(e.code === 'Space' && e.target.closest?.('button'))) { e.preventDefault(); if (!ride.hands) handOver(true); }
      if (ride.hands) controls.key(e.code, true, e.shiftKey);
    }
    if (e.key === 'Escape' && (mode === 'lab' || mode === 'chaos') && !document.querySelector('dialog[open]')) home(); });

  $('board').addEventListener('click', () => board()); $('climb').addEventListener('click', () => board());
  addEventListener('keyup', (e) => controls.key(e.code, false, e.shiftKey));
  addEventListener('blur', () => { controls.reset(); thumbs(); });
  $('pilot').addEventListener('click', () => handOver(!ride.hands));
  $('hop').addEventListener('click', () => board()); $('alight').addEventListener('click', alight);
  seatBelts($('sky'));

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
  addEventListener('hashchange', () => { if (decodeWish(location.hash)) location.reload(); });
}
/** Tap a drone to board it, drag to look round, pinch or scroll to pull back. */
function seatBelts(sky) {
  const fingers = new Map();
  let moved = 0, spread = 0;
  const under = (x, y, within) => {
    if (!player.show || !cam || player.show.fleet.n < 200) return -1;
    const pos = ride.active ? ride.now : ride.read(player.show, Math.min(player.t, player.show.duration));
    return ride.pick(pos, projector(cam, renderer.view.aspect, sky.clientWidth, sky.clientHeight), x, y, within);
  };
  sky.addEventListener('pointerdown', (e) => { sky.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) moved = 0; spread = 0; if (ride.hands && e.pointerType !== 'mouse' && controls.touch(e.pointerId, e.clientX, e.clientY, sky.clientWidth) >= 0) thumbs(); });
  sky.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) { if (e.pointerType === 'mouse') { hover = !ride.active && mode === 'live' && !counting && !joining ? under(e.clientX, e.clientY, 16) : -1; sky.style.cursor = hover >= 0 ? 'pointer' : ride.on ? 'grab' : ''; } return; }
    const dx = e.clientX - f[0], dy = e.clientY - f[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (!ride.on) return;
    if (ride.hands && e.pointerType !== 'mouse') { if (controls.drag(e.pointerId, e.clientX, e.clientY) >= 0) thumbs(); return; }
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (spread) ride.pull(spread / d); spread = d;
    } else ride.look(dx * 0.0052, dy * 0.0046);
  });
  const up = (e) => {
    if (controls.lift(e.pointerId) >= 0) thumbs();
    if (!fingers.delete(e.pointerId) || e.type === 'pointercancel' || moved > 9 || fingers.size) return;
    const i = under(e.clientX, e.clientY, e.pointerType === 'mouse' ? 18 : 30);
    if (i >= 0 && i !== ride.index) board(i);
  };
  sky.addEventListener('pointerleave', () => { hover = -1; });
  sky.addEventListener('pointerup', up); sky.addEventListener('pointercancel', up);
  sky.addEventListener('wheel', (e) => { if (ride.on) { e.preventDefault(); ride.pull(Math.exp(e.deltaY * 0.0012)); } }, { passive: false });
}
function home() { clockKeys = null; flown = ''; setMode('live'); rest(); }
function setSound(on) { sound.enable(on); $('sound').setAttribute('aria-pressed', on); words(); }
function chooseLang(l) { setLang(l); words(); chooseLang.after?.(); try { localStorage.setItem('lang', l); } catch { /* private mode */ } }

async function main() {
  let saved = null;
  try { saved = localStorage.getItem('lang'); } catch { /* private mode */ }
  setFleet(firstFleet);
  setLang(query.get('lang') || saved || (navigator.languages?.some((l) => l.startsWith('ko')) ? 'ko' : 'en'));
  try { renderer = new Renderer($('sky')); } catch (e) {
    console.error(e); body.dataset.mode = 'gift'; document.querySelector('#gift .say').textContent = t('noGl'); $('open').hidden = true; document.querySelector('#gift .hint').hidden = true;
    return;
  }
  renderer.setNight(greeted());
  $('sky').addEventListener('webglcontextlost', (e) => { e.preventDefault(); window.__paused = true; });
  $('sky').addEventListener('webglcontextrestored', () => { renderer.setup(); window.__paused = false; });
  gift = decodeWish(location.hash);
  wire(); setMode(gift ? 'gift' : 'live');
  if (query.has('still')) window.__paused = true; // frame-by-frame capture
  requestAnimationFrame((ms) => { last = ms; tick(ms); });
  await Promise.race([document.fonts.load('600 64px "Pretendard Variable"', '0123456789:D-'), wait(1500)]).catch(() => {});
  if (gift) { // sealed: the sky shows the year and nothing else until it is opened
    const year = greeted();
    fly({ key: `gift/${year}`, fleet: outdoor(firstFleet), step: async () => ({ id: 'year', shape: { kind: 'mask', mask: await yearMask(year), palette: 'gold' } }) });
  } else rest();
  if (query.has('ride') && !gift) { // already seated when the fleet lifts off the water
    while (!fleetN) await wait(20);
    board(); if (ride.on) { ride.k = 1; pace = ABOARD.live; }
  }
  // Build the formations that never change while people are still typing.
  while (!fleetN) await wait(50);
  const steps = await stepsFor(greeted(), String(greeted()), {});
  planner.ask({ cmd: 'warm', fleet: outdoor(fleetN), view: renderer.view, steps: steps.filter((s) => s.key) }).catch(() => {});
}

window.__lights = { advance, player, star, ride, board, alight, get mode() { return mode; }, get hour() { return hour; }, get fleet() { return fleetN; }, get target() { return target; }, get pending() { return !!pending; }, set quality(q) { renderer.quality = q; settled = true; } };
main();
