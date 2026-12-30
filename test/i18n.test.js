import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keys } from '../src/app/i18n.js';

test('Korean and English have the same strings', () => assert.deepEqual(keys('ko').sort(), keys('en').sort()));

test('every string the page asks for exists', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [, key] of html.matchAll(/data-t(?:-placeholder|-label)?="(\w+)"/g)) assert.ok(keys('en').includes(key), key);
});
