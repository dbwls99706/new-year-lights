import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeWish, encodeWish, MAX_WISH, wishLink } from '../src/app/share.js';

test('a wish survives the trip through a link', () => {
  for (const w of [{ wish: '새해 복 많이 받으세요', from: '유진' }, { wish: 'Happy New Year! 🎉 <b>&"\'', from: '' }, { wish: '福', from: 'A/B+C=' }])
    assert.deepEqual(decodeWish(`#w=${encodeWish(w)}`), w);
});

test('links are url-safe and keep the page address', () => {
  assert.match(wishLink({ wish: '새해???>>>', from: '~~' }, 'https://x.io/new-year-lights/#old'), /^https:\/\/x\.io\/new-year-lights\/#w=[A-Za-z0-9_-]+$/);
});

test('broken or hostile links are ignored, long ones are cut', () => {
  for (const h of ['', '#', '#w=', '#w=%%%', '#w=AAAA', '#w=bnVsbA', `#w=${'A'.repeat(5000)}`]) assert.equal(decodeWish(h), null);
  assert.equal(Array.from(decodeWish(`#w=${encodeWish({ wish: '가'.repeat(99), from: '' })}`).wish).length, MAX_WISH);
  assert.equal(decodeWish(`#w=${encodeWish({ wish: 'a\u202eb\u0000c', from: '' })}`).wish, 'a b c');
});
