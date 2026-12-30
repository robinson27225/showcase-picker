// Signing in with WikiTree, the way the Challenge Kit and the Marathon Kit do it. WikiTree's own login page sends the browser back with a
// one-time code (?authcode=...). The page hands the code to the Apps Script backend, which asks WikiTree whose it is, checks the WikiTree ID
// against its list (js/team.js), and answers with a token. The page keeps only that token (and the WikiTree ID, to show who is signed in), in
// this browser tab, until it runs out (two hours), the tab closes, or the person signs out, which also cancels it on the backend. The page never sees a password. No imports: both pages and the tests use it.

const KEY = 'showcase-picker.login.v1'; // { token, id }; the picker and the G2G page are on one address, so one sign-in serves both while the person stays in the tab
export const LOGIN_URL = 'https://api.wikitree.com/api.php';
export const LOGIN_APP_ID = 'showcasepicker';

/** This tab's storage (cleared when the tab closes), or a stand-in that forgets on reload when the browser will not give it (private mode, a blocked file page). */
export function browserStorage() {
  try {
    window.localStorage.removeItem(KEY); // versions up to 0.8.9 kept the sign-in here, where it outlived the tab
  } catch {
    // No local storage: nothing to clean up.
  }
  try {
    const s = window.sessionStorage;
    s.getItem(KEY);
    return s;
  } catch {
    const mem = {};
    return { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  }
}

/** This page's address without the sign-in code or the #: where WikiTree sends the browser back to, so the tab and the other settings stay. */
export function cleanAddress(href) {
  const url = new URL(href);
  url.searchParams.delete('authcode');
  url.hash = '';
  return url.toString();
}

function read(storage) {
  try {
    const v = JSON.parse(storage.getItem(KEY) || 'null');
    return v && typeof v.token === 'string' && v.token ? { token: v.token, id: String(v.id || '') } : null;
  } catch {
    return null;
  }
}

function write(storage, value) {
  try {
    if (value) storage.setItem(KEY, JSON.stringify(value));
    else storage.removeItem(KEY);
  } catch {
    // Private mode: signed in for this visit only.
  }
}

/**
 * A sign-in for this browser. `send(payload)` posts one request to the backend and resolves to its reply (js/backend.js callBackend).
 * begin() finishes a sign-in WikiTree just sent the browser back from; ask() sends a request with the token; signOut() forgets it and has the backend cancel it.
 */
export function createSession(storage, send) {
  let current = read(storage);
  return {
    get id() { return current ? current.id : ''; },
    get token() { return current ? current.token : ''; },
    get signedIn() { return Boolean(current); },
    /** Resolves to null when nobody is signing in, else the backend's answer to the login (ok, or an error to show). */
    async begin(location = window.location, history = window.history) {
      const authcode = new URLSearchParams(location.search).get('authcode');
      if (!authcode) return null;
      history.replaceState(null, '', cleanAddress(location.href)); // the code works once
      current = null;
      write(storage, null);
      const reply = await send({ action: 'login', authcode });
      if (reply && reply.ok && reply.token) {
        current = { token: reply.token, id: String(reply.id || '') };
        write(storage, current);
      }
      return reply;
    },
    /** `payload` has its action. A "please sign in again" answer forgets the token. */
    async ask(payload) {
      const reply = await send({ ...payload, token: current ? current.token : '' });
      if (reply && reply.signedOut) {
        current = null;
        write(storage, null);
      }
      return reply;
    },
    /** Signs out here at once, then asks the backend to cancel the token. Resolves to its reply, or null when nobody was signed in. */
    async signOut() {
      const token = current ? current.token : '';
      current = null;
      write(storage, null);
      return token ? send({ action: 'logout', token }) : null;
    },
  };
}

/** Goes to WikiTree to sign in, and comes back to this page with a one-time code. */
export function signIn(doc = document, href = window.location.href) {
  const form = doc.createElement('form');
  form.method = 'POST';
  form.action = LOGIN_URL;
  for (const [name, value] of [['appId', LOGIN_APP_ID], ['action', 'clientLogin'], ['returnURL', cleanAddress(href)]]) {
    const input = doc.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  doc.body.appendChild(form);
  form.submit();
}
