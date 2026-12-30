// The "real drones" panel: small indoor fleets, planned with the same code.
import { textMask } from '../formations/text.js';
import { crazyswarmPackage, skybrushPackage, summarise } from '../export/package.js';
import { MAX_PIECES } from '../export/polynomials.js';
import { LAB, labSteps } from '../planner/programme.js';
import { planeSquash } from '../formations/shapes.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);

export function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export class Lab {
  constructor({ planner, toast, preview, fullShow }) {
    Object.assign(this, { planner, toast, preview, fullShow });
    this.version = 0;
    for (const id of ['labText', 'labN', 'labD', 'labV']) $(id).addEventListener('input', () => this.changed());
    $('lab').addEventListener('submit', (e) => e.preventDefault());
    $('labFiles').addEventListener('click', () => this.download());
    $('labShow').addEventListener('click', () => this.preview(this.text, this.fleet.n));
    $('bigFiles').addEventListener('click', () => this.downloadBig());
  }
  get text() { return $('labText').value.trim(); }
  get fleet() { return { ...LAB, n: +$('labN').value, spacing: +$('labD').value, vmax: +$('labV').value, amax: Math.max(0.6, 1.5 * +$('labV').value) }; }

  changed() { this.labels(); clearTimeout(this.timer); this.timer = setTimeout(() => this.plan(), 180); }

  labels() {
    const f = this.fleet, put = (id, text) => { $(id).parentElement.querySelector('output').textContent = text; };
    put('labN', t('unitD', { n: f.n })); put('labD', t('unitM', { n: f.spacing.toFixed(2) })); put('labV', t('unitV', { n: f.vmax.toFixed(1) }));
  }

  async plan() {
    const version = ++this.version, fleet = this.fleet, text = this.text;
    this.show = null; $('labFiles').disabled = $('labShow').disabled = true;
    const mask = text && await textMask(text, { n: fleet.n, aspect: 3, kz: planeSquash(fleet.kz, fleet.lean) });
    if (version !== this.version) return;
    if (!mask) { $('facts').textContent = ''; $('labNote').textContent = t('blank'); return; }
    try {
      const { show } = await this.planner.ask({ cmd: 'show', dry: true, fresh: true, fleet, view: null, steps: labSteps([mask], fleet) });
      if (version !== this.version) return;
      this.show = show; this.facts();
    } catch { if (version === this.version) $('labNote').textContent = t('failed'); }
  }

  facts() {
    if (!this.show) return;
    const f = summarise(this.show), box = $('facts');
    box.textContent = '';
    for (const [k, v] of [['arena', `${f.arena.map((x) => x.toFixed(1)).join(' × ')} m`], ['time', `${f.duration.toFixed(0)} s`], ['near', `${f.minSeparation.toFixed(2)} m`], ['memory', t('memoryVal', { a: f.pieces })]]) {
      const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = t(k); dd.textContent = v; box.append(dt, dd);
    }
    const letters = Array.from(this.text.replace(/\s/g, '')), need = letters.reduce((s, c) => s + (/[\uac00-\ud7a3\u3400-\u9fff]/.test(c) ? 13 : 5.5), 0);
    const fits = f.pieces <= MAX_PIECES;
    $('labNote').textContent = !fits ? t('overflow') : need > f.drones ? t('tooFew', { n: Math.ceil(need) }) : '';
    $('labFiles').disabled = !fits; $('labShow').disabled = false;
  }

  async download() {
    if (!this.show) return;
    save(await crazyswarmPackage(this.show, this.text), '2027-lights-crazyswarm2.zip');
    this.toast(t('saved'));
  }

  async downloadBig() {
    const b = $('bigFiles');
    b.disabled = true;
    try {
      const show = await this.fullShow();
      const blob = await skybrushPackage(show, 4, (p) => { b.textContent = t('packing', { n: Math.round(p * 100) }); });
      save(blob, '2027-lights-skybrush-csv.zip'); this.toast(t('saved'));
    } catch { this.toast(t('failed')); }
    b.disabled = false; b.textContent = t('downloadBig');
  }
}
