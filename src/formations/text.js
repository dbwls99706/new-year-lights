// Rasterises a wish into a bitmap the drones can fill. Runs on the main thread
// because it needs the page's fonts.

const FAMILY = '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
const LINE = 1.14;

let canvas;
const context = () => {
  canvas = canvas || document.createElement('canvas');
  return canvas.getContext('2d', { willReadFrequently: true });
};

const graphemes = (s) => (typeof Intl !== 'undefined' && Intl.Segmenter
  ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), (g) => g.segment)
  : Array.from(s));

/** Fewer drones per letter means thinner strokes, down to a single row. */
export function strokeWeight(n, text) {
  const letters = graphemes(text.replace(/\s/g, '')).length || 1;
  const each = n / letters;
  return each > 130 ? 620 : each > 80 ? 520 : each > 45 ? 380 : each > 22 ? 200 : 60;
}

/** Every way of splitting words over `lines` lines, scored by the widest line. */
function breakInto(words, joiner, lines, widthOf) {
  const memo = new Map();
  const solve = (from, left) => {
    const key = from * 16 + left;
    if (memo.has(key)) return memo.get(key);
    let best = null;
    if (left === 1) {
      const line = words.slice(from).join(joiner);
      best = { w: widthOf(line), out: [line] };
    } else for (let to = from + 1; to <= words.length - left + 1; to++) {
      const line = words.slice(from, to).join(joiner);
      const rest = solve(to, left - 1);
      if (!rest) continue;
      const w = Math.max(widthOf(line), rest.w);
      if (!best || w < best.w) best = { w, out: [line, ...rest.out] };
    }
    memo.set(key, best);
    return best;
  };
  return words.length >= lines ? solve(0, lines) : null;
}

/** Picks the line breaks that make the letters as large as possible. */
export function layout(text, aspect, widthOf) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const words = clean.split(' ');
  const options = [];
  for (let k = 1; k <= Math.min(5, words.length); k++) options.push(breakInto(words, ' ', k, widthOf));
  // One long word: Hangul, Hanja and kana may break anywhere, other scripts may not.
  if (words.length === 1 && /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/.test(clean)) {
    const chars = graphemes(clean);
    for (let k = 2; k <= Math.min(4, Math.floor(chars.length / 2)); k++) options.push(breakInto(chars, '', k, widthOf));
  }
  let best = null;
  for (const o of options) {
    if (!o) continue;
    const size = Math.min(aspect / o.w, 1 / (o.out.length * LINE));
    if (!best || size > best.size * 1.04) best = { size, lines: o.out, width: o.w };
  }
  return best;
}

/**
 * @param {string} text
 * @param {{n:number, aspect?:number, kz?:number}} options kz squashes the bitmap
 *   vertically so that the sampler leaves extra vertical clearance.
 */
export async function textMask(text, { n, aspect = 3.2, kz = 1 }) {
  const weight = strokeWeight(n, text);
  const font = (px) => `${weight} ${px}px ${FAMILY}`;
  try { await document.fonts.load(font(64), text); } catch { /* falls back to a system font */ }
  const ctx = context();
  const em = 100, track = 0.045;
  const setup = (px) => {
    ctx.font = font(px);
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(px * track).toFixed(2)}px`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff';
  };
  setup(em);
  const plan = layout(text, aspect, (s) => ctx.measureText(s).width / em);
  if (!plan) return null;

  // Enough ink that each drone owns a few dozen pixels.
  const letters = graphemes(text.replace(/\s/g, '')).length;
  const px = Math.max(28, Math.min(260, Math.sqrt((n * 46) / Math.max(1, letters * 0.24))));
  const w = Math.ceil((plan.width + 0.3) * px), h = Math.ceil((plan.lines.length * LINE + 0.35) * px * kz);
  canvas.width = w; canvas.height = h;
  setup(px);
  ctx.setTransform(1, 0, 0, kz, 0, 0);
  ctx.textAlign = 'center';
  plan.lines.forEach((line, i) => ctx.fillText(line, w / 2, (0.98 + i * LINE) * px));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  let any = 0;
  for (let i = 0; i < data.length; i++) if (rgba[i * 4 + 3] > 110) { data[i] = 1; any = 1; }
  return any ? { data, w, h, lines: plan.lines.length } : null;
}
