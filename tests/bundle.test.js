import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bundle } from '../tools/bundle.mjs';

test('js/app.bundle.js is up to date with the modules in js/ (run "npm run bundle" if this fails)', () => {
  const onDisk = readFileSync(new URL('../js/app.bundle.js', import.meta.url), 'utf8');
  assert.equal(onDisk, bundle());
});

test('index.html loads the bundle and the data as ordinary scripts, so it opens from a folder', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<script src="data\/data\.js"><\/script>/);
  assert.match(html, /<script src="js\/app\.bundle\.js" defer><\/script>/);
  assert.doesNotMatch(html, /type="module"/);
});
