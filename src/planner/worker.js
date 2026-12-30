// Planning runs off the main thread so the sky never stutters.
import { buildShape, planShow, planStep } from './show.js';

let current = null; // where the drones are once the last flight has landed
const built = new Map(); // formations that never change: 2026, 2027, sheep, sun

function prepare(step, fleet) {
  if (!step.key) return step;
  const key = `${step.key}/${fleet.n}/${fleet.spacing}/${fleet.kz}`;
  if (!built.has(key)) built.set(key, buildShape(step.shape, fleet));
  return { ...step, built: built.get(key) };
}

self.onmessage = ({ data }) => {
  const { cmd, id, fleet, view } = data;
  const t0 = performance.now();
  try {
    if (cmd === 'warm') {
      data.steps.forEach((s) => prepare(s, fleet));
      self.postMessage({ id, ok: true });
    } else if (cmd === 'fly') {
      const from = data.fresh ? null : data.from || current;
      const planned = planStep(from, prepare(data.step, fleet), fleet, view, { random: data.random });
      if (!planned) { self.postMessage({ id, ok: false }); return; }
      current = Float32Array.from(planned.act.end);
      self.postMessage({ id, ok: true, from: from && Float32Array.from(from), ...planned, ms: performance.now() - t0 });
    } else if (cmd === 'show') {
      const steps = data.steps.map((s) => prepare(s, fleet));
      const from = data.fresh ? null : data.from || current;
      const show = planShow(steps, fleet, view, from, (k, of) => self.postMessage({ id, progress: k / of }));
      if (!data.dry) current = Float32Array.from(show.acts.at(-1).end);
      self.postMessage({ id, ok: true, show, ms: performance.now() - t0 });
    }
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error && error.stack || error) });
  }
};
