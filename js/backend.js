// The page's side of the Apps Script backend: one function to send a request, and the rule for which address to use.
// The host code is sent only to the address set in js/config.js. A ?backend= address in the page link is honored only for a
// stand-in server on this computer, so a link someone else sends cannot make the page post the code somewhere else.

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i;

/** The address to use: the configured one, or (for testing only) a ?backend= address on this computer. */
export function backendAddress(configured, search = '') {
  const asked = new URLSearchParams(search).get('backend') || '';
  if (asked && LOCAL.test(asked)) return asked;
  return String(configured || '').trim();
}

/**
 * POSTs one request as text/plain, which browsers send without a preflight (an Apps Script web app answers no preflight).
 * Always resolves to an object: { ok: true, ... } or { ok: false, error }. A network failure or an unreadable reply becomes
 * an error text Azure can act on.
 */
export async function callBackend(url, payload, fetchFn = (...args) => fetch(...args)) {
  let res;
  try {
    res = await fetchFn(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow' });
  } catch {
    return { ok: false, network: true, error: 'The page could not reach the backend. Check the internet connection and the address in js/config.js.' };
  }
  try {
    const json = await res.json();
    return json && typeof json === 'object' ? json : { ok: false, error: 'The backend sent a reply that was not readable.' };
  } catch {
    return { ok: false, error: 'The backend sent a reply that was not readable. Check that the web app is deployed with access set to "Anyone".' };
  }
}
