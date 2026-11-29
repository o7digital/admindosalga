export const SESSION_EXPIRED_MESSAGE = 'No se pudo renovar tu sesión. Vuelve a iniciar sesión para continuar.';

export const isSessionError = error => error?.message === SESSION_EXPIRED_MESSAGE;

const expiredResponse = () => new Response(JSON.stringify({ message: SESSION_EXPIRED_MESSAGE, code: 'ADMIN_SESSION_EXPIRED' }), {
  status: 401, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
});

export function createSessionClient({ fetch: send, getToken, origin, onExpired = () => {}, onRecovered = () => {}, refreshTimeoutMs = 10000 }) {
  let expired = false;
  let refreshing;
  let reconnecting;

  const internalApi = input => {
    try {
      const base = typeof origin === 'function' ? origin() : origin;
      const url = new URL(input, base);
      return url.origin === base && url.pathname.startsWith('/api/');
    } catch { return false; }
  };

  const refresh = () => {
    if (!refreshing) {
      let timer;
      refreshing = Promise.race([
        Promise.resolve().then(() => getToken({ skipCache: true })).catch(() => null),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), refreshTimeoutMs); }),
      ]).finally(() => { clearTimeout(timer); refreshing = null; });
    }
    return refreshing;
  };

  const run = async (input, options = {}, reconnect = false) => {
    // Never attach a session token to an external URL or to Clerk's own routes.
    if (!internalApi(input)) return send(input, options);
    // Pause polling and writes until a read-only session check succeeds.
    if (expired && !reconnect) return expiredResponse();
    const settings = { ...options, credentials: 'same-origin' };
    let response = await send(input, settings);
    if (response.status === 401) {
      const token = await refresh();
      if (token) {
        const headers = new Headers(options.headers);
        headers.set('Authorization', `Bearer ${token}`);
        // A 401 is rejected by auth before the handler runs. Retry only that
        // response, once; never replay successful or uncertain price writes.
        response = await send(input, { ...settings, headers });
      }
      if (response.status === 401) {
        if (!expired) { expired = true; onExpired(); }
        return expiredResponse();
      }
    }
    if (reconnect && response.ok && expired) { expired = false; onRecovered(); }
    return response;
  };

  return {
    request: (input, options) => run(input, options),
    reconnect: () => {
      if (!reconnecting) reconnecting = run('/api/auth/session', { cache: 'no-store' }, true)
        .finally(() => { reconnecting = null; });
      return reconnecting;
    },
  };
}
