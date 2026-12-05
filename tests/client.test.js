import test from 'node:test';
import assert from 'node:assert/strict';
import { backendAddress, callBackend } from '../js/backend.js';

test('backendAddress: the configured address, and a ?backend= address only when it is on this computer', () => {
  const configured = 'https://script.google.com/macros/s/AKfy/exec';
  assert.equal(backendAddress(configured, ''), configured);
  assert.equal(backendAddress(configured, '?backend=http://localhost:8766/exec'), 'http://localhost:8766/exec');
  assert.equal(backendAddress(configured, '?backend=http://127.0.0.1:9/exec'), 'http://127.0.0.1:9/exec');
  assert.equal(backendAddress(configured, '?backend=https://evil.example/exec'), configured, 'a link from someone else cannot redirect the host code');
  assert.equal(backendAddress(configured, '?backend=http://localhost.evil.example/exec'), configured);
  assert.equal(backendAddress('', ''), '');
});

test('callBackend: sends the request as text/plain JSON and returns the reply', async () => {
  let seen;
  const fetchFn = async (url, opts) => {
    seen = { url, opts };
    return { json: async () => ({ ok: true, data: { x: 1 } }) };
  };
  const res = await callBackend('https://x/exec', { action: 'data', code: 'c' }, fetchFn);
  assert.deepEqual(res, { ok: true, data: { x: 1 } });
  assert.equal(seen.opts.method, 'POST');
  assert.match(seen.opts.headers['Content-Type'], /^text\/plain/);
  assert.deepEqual(JSON.parse(seen.opts.body), { action: 'data', code: 'c' });
});

test('callBackend: a network failure and an unreadable reply become errors Azure can act on', async () => {
  const down = await callBackend('https://x/exec', {}, async () => { throw new TypeError('Failed to fetch'); });
  assert.equal(down.ok, false);
  assert.equal(down.network, true);
  assert.match(down.error, /could not reach the backend/);
  const html = await callBackend('https://x/exec', {}, async () => ({ json: async () => { throw new SyntaxError('Unexpected token <'); } }));
  assert.equal(html.ok, false);
  assert.match(html.error, /"Anyone"/);
  const nothing = await callBackend('https://x/exec', {}, async () => ({ json: async () => null }));
  assert.equal(nothing.ok, false);
});

test('the configured backend address is an Apps Script web app address', async () => {
  const { BACKEND_URL } = await import('../js/config.js');
  assert.match(BACKEND_URL, /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec$/);
});
