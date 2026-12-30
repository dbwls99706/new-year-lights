// Promise wrapper around the planning worker.
export class Planner {
  constructor() {
    this.worker = new Worker(new URL('../planner/worker.js', import.meta.url), { type: 'module' });
    this.waiting = new Map();
    this.id = 0;
    this.worker.onmessage = ({ data }) => {
      const w = this.waiting.get(data.id);
      if (!w) return;
      if (data.progress !== undefined) { w.onProgress?.(data.progress); return; }
      this.waiting.delete(data.id);
      if (data.error) w.reject(new Error(data.error)); else w.resolve(data);
    };
    this.worker.onerror = (e) => { for (const w of this.waiting.values()) w.reject(new Error(e.message || 'worker')); this.waiting.clear(); };
  }
  ask(message, onProgress) {
    const id = ++this.id;
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject, onProgress }); this.worker.postMessage({ ...message, id }); });
  }
}
