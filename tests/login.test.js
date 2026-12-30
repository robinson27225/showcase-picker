import test from 'node:test';
import assert from 'node:assert/strict';
import { browserStorage, cleanAddress, createSession, signIn, LOGIN_URL } from '../js/login.js';

const memory = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m }; };
const here = (url) => { const u = new URL(url); return { href: u.href, search: u.search }; };
const history = () => { const h = { to: '', replaceState: (a, b, to) => { h.to = to; } }; return h; };

test('cleanAddress drops the sign-in code and the #, and keeps the rest', () => {
  assert.equal(cleanAddress('https://apps.wikitree.com/apps/robinson27225/showcase-picker/index.html?tab=ops&authcode=abc123#x'), 'https://apps.wikitree.com/apps/robinson27225/showcase-picker/index.html?tab=ops');
  assert.equal(cleanAddress('https://x.test/g2g.html?authcode=abc'), 'https://x.test/g2g.html');
});

test('begin: with no code nobody is signing in; the token kept before is still there', async () => {
  const storage = memory();
  storage.setItem('showcase-picker.login.v1', JSON.stringify({ token: 'tok-1', id: 'Wall-7415' }));
  const s = createSession(storage, async () => { throw new Error('should not call'); });
  assert.equal(await s.begin(here('https://x.test/index.html?tab=ops'), history()), null);
  assert.equal(s.signedIn, true);
  assert.equal(s.id, 'Wall-7415');
  assert.equal(s.token, 'tok-1');
});

test('begin: a code from WikiTree is sent to the backend, the address is cleaned, and the token is kept', async () => {
  const storage = memory();
  const sent = [];
  const h = history();
  const s = createSession(storage, async (p) => { sent.push(p); return { ok: true, token: 'new-token', id: 'Dodge-4214' }; });
  const reply = await s.begin(here('https://x.test/index.html?tab=ops&authcode=abc123'), h);
  assert.equal(reply.ok, true);
  assert.deepEqual(sent, [{ action: 'login', authcode: 'abc123' }]);
  assert.equal(h.to, 'https://x.test/index.html?tab=ops');
  assert.equal(s.id, 'Dodge-4214');
  assert.deepEqual(JSON.parse(storage.m['showcase-picker.login.v1']), { token: 'new-token', id: 'Dodge-4214' });
});

test('begin: a refused sign-in (not on the list) keeps nothing and hands back the reason', async () => {
  const storage = memory();
  storage.setItem('showcase-picker.login.v1', JSON.stringify({ token: 'old', id: 'Wall-7415' }));
  const s = createSession(storage, async () => ({ ok: false, notTeam: true, error: 'not on the list' }));
  const reply = await s.begin(here('https://x.test/g2g.html?authcode=zzz'), history());
  assert.equal(reply.notTeam, true);
  assert.equal(s.signedIn, false);
  assert.equal(storage.getItem('showcase-picker.login.v1'), null);
});

test('ask: sends the token; a "sign in again" answer forgets it; signOut forgets it', async () => {
  const storage = memory();
  storage.setItem('showcase-picker.login.v1', JSON.stringify({ token: 'tok-1', id: 'Wall-7415' }));
  const seen = [];
  const s = createSession(storage, async (p) => { seen.push(p); return p.action === 'ping' ? { ok: false, signedOut: true } : { ok: true }; });
  assert.equal((await s.ask({ action: 'data' })).ok, true);
  assert.deepEqual(seen[0], { action: 'data', token: 'tok-1' });
  assert.equal((await s.ask({ action: 'ping' })).signedOut, true);
  assert.equal(s.signedIn, false);
  assert.equal(storage.getItem('showcase-picker.login.v1'), null);
  storage.setItem('showcase-picker.login.v1', JSON.stringify({ token: 'tok-2', id: 'a' }));
  const t = createSession(storage, async () => ({ ok: true }));
  t.signOut();
  assert.equal(t.signedIn, false);
  assert.equal(storage.getItem('showcase-picker.login.v1'), null);
});

test('signOut: clears this browser at once and asks the backend to cancel the token, even when the backend cannot be reached', async () => {
  for (const reply of [{ ok: true }, { ok: false, network: true, error: 'no connection' }]) {
    const storage = memory();
    storage.setItem('showcase-picker.login.v1', JSON.stringify({ token: 'tok-1', id: 'Wall-7415' }));
    const sent = [];
    const s = createSession(storage, async (p) => { sent.push(p); return reply; });
    const done = s.signOut();
    assert.equal(s.signedIn, false, 'signed out before the backend answers');
    assert.equal(storage.getItem('showcase-picker.login.v1'), null);
    assert.deepEqual(await done, reply);
    assert.deepEqual(sent, [{ action: 'logout', token: 'tok-1' }]);
  }
});

test('signOut: sends nothing when nobody is signed in', async () => {
  const s = createSession(memory(), async () => { throw new Error('should not call'); });
  assert.equal(await s.signOut(), null);
});

test('browserStorage: uses the storage of this tab, deletes the sign-in older versions left in localStorage, and leaves other saved items alone', () => {
  const localStorage = memory();
  const sessionStorage = memory();
  localStorage.setItem('showcase-picker.login.v1', '{"token":"old","id":"a"}');
  localStorage.setItem('showcase-picker.other', 'keep me');
  globalThis.window = { localStorage, sessionStorage };
  try {
    assert.equal(browserStorage(), sessionStorage);
    assert.deepEqual(localStorage.m, { 'showcase-picker.other': 'keep me' });
    globalThis.window = { get localStorage() { throw new Error('blocked'); }, get sessionStorage() { throw new Error('blocked'); } };
    const standIn = browserStorage();
    standIn.setItem('a', 1);
    assert.equal(standIn.getItem('a'), '1');
  } finally {
    delete globalThis.window;
  }
});

test('a broken or empty stored value is no sign-in', () => {
  for (const bad of ['not json', '{"token":""}', '{}', 'null']) {
    const storage = memory();
    storage.setItem('showcase-picker.login.v1', bad);
    assert.equal(createSession(storage, async () => ({})).signedIn, false, bad);
  }
});

test('signIn posts to WikiTree with the app name and where to come back to, and no password', () => {
  const made = [];
  const doc = { createElement: (t) => { const e = { tag: t, children: [], appendChild(c) { this.children.push(c); }, submit() { this.submitted = true; } }; made.push(e); return e; }, body: { appendChild(f) { doc.form = f; } } };
  signIn(doc, 'https://x.test/index.html?tab=ops&authcode=old#top');
  assert.equal(doc.form.action, LOGIN_URL);
  assert.equal(doc.form.method, 'POST');
  assert.equal(doc.form.submitted, true);
  assert.deepEqual(Object.fromEntries(doc.form.children.map((c) => [c.name, c.value])), { appId: 'showcasepicker', action: 'clientLogin', returnURL: 'https://x.test/index.html?tab=ops' });
});
