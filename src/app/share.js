// A wish travels inside the link itself, after the #, so it never reaches a
// server. It is encoded only to keep the surprise, not to keep it secret.

export const MAX_WISH = 40;
export const MAX_FROM = 16;

const clean = (s, max) => Array.from(String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('');

export function encodeWish({ wish, from }) {
  const bytes = new TextEncoder().encode(JSON.stringify([clean(wish, MAX_WISH), clean(from, MAX_FROM)]));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeWish(hash) {
  const m = /^#w=([A-Za-z0-9_-]{4,800})$/.exec(hash || '');
  if (!m) return null;
  try {
    const raw = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
    if (!Array.isArray(data)) return null;
    const wish = clean(data[0], MAX_WISH), from = clean(data[1], MAX_FROM);
    return wish ? { wish, from } : null;
  } catch { return null; }
}

export const wishLink = (w, base = location.href) => `${base.split('#')[0]}#w=${encodeWish(w)}`;
