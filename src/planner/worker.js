// Planning runs off the main thread so the sky never stutters. The worker keeps
// no memory of the drones: every request says where they are and how they move.
import { buildShape, planFrom, planShow } from './show.js';

const built = new Map(); // formations that never change: the years, the animal, the sun

function prepare(step, fleet) {
  if (!step.key) return step;
  const key = `${step.key}/${fleet.n}/${fleet.spacing}/${fleet.kz}`;
  if (!built.has(key)) built.set(key, buildShape(step.shape, fleet));
  return { ...step, built: built.get(key) };
}

self.onmessage = ({ data }) => {
  const { cmd, id, fleet, view, state } = data;
  try {
    if (cmd === 'warm') {
      data.steps.forEach((s) => prepare(s, fleet));
      self.postMessage({ id, ok: true });
    } else if (cmd === 'fly') {
      const planned = planFrom(state, prepare(data.step, fleet), fleet, view, { random: data.random });
      self.postMessage(planned ? { id, ok: true, from: state?.pos || null, ...planned } : { id, ok: false });
    } else if (cmd === 'show') {
      const show = planShow(data.steps.map((s) => prepare(s, fleet)), fleet, view, state, (k, of) => self.postMessage({ id, progress: k / of }));
      self.postMessage({ id, ok: true, show });
    }
  } catch (error) {
    self.postMessage({ id, ok: false, error: String((error && error.stack) || error) });
  }
};
