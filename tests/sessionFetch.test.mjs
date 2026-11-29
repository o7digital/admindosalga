import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionClient, isSessionError, SESSION_EXPIRED_MESSAGE } from '../lib/sessionFetch.mjs';

const origin = 'https://admindosalga.vercel.app';
const json = (status, body = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

test('successful price writes execute once without renewing a session', async () => {
  let calls = 0;
  const client = createSessionClient({ origin, fetch: async () => { calls++; return json(200); },
    getToken: () => assert.fail('a successful request must not renew the session') });
  assert.equal((await client.request('/api/woocommerce/publish-price', { method: 'POST', body: '{"price":350}' })).status, 200);
  assert.equal(calls, 1);
});

test('one auth rejection renews the session and preserves the exact price write and its headers', async () => {
  const calls = [];
  const options = { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'price-1' }, body: '{"productId":"wp-123","price":350}' };
  let refreshes = 0;
  const client = createSessionClient({ origin,
    fetch: async (url, settings) => { calls.push({ url, settings }); return json(calls.length === 1 ? 401 : 200); },
    getToken: async settings => { assert.deepEqual(settings, { skipCache: true }); refreshes++; return 'fresh-session'; },
    onExpired: () => assert.fail('a recoverable session must not prompt for login'),
  });
  assert.equal((await client.request('/api/woocommerce/publish-price', options)).status, 200);
  assert.equal(refreshes, 1);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.url, '/api/woocommerce/publish-price');
    assert.equal(call.settings.method, options.method);
    assert.equal(call.settings.body, options.body);
    assert.equal(call.settings.credentials, 'same-origin');
  }
  assert.equal(calls[1].settings.headers.get('Content-Type'), 'application/json');
  assert.equal(calls[1].settings.headers.get('X-Request-Id'), 'price-1');
  assert.equal(calls[1].settings.headers.get('Authorization'), 'Bearer fresh-session');
  assert.equal(options.headers.Authorization, undefined);
});

test('parallel catalogue requests share a single token renewal', async () => {
  const token = deferred();
  const renewing = deferred();
  let refreshes = 0;
  const calls = [];
  const client = createSessionClient({ origin,
    fetch: async (url, settings) => { calls.push(url); return json(new Headers(settings.headers).has('Authorization') ? 200 : 401); },
    getToken: () => { refreshes++; renewing.resolve(); return token.promise; },
  });
  const requests = ['/api/products', '/api/cj/status', '/api/wp/status'].map(url => client.request(url));
  await renewing.promise;
  token.resolve('renewed');
  assert.deepEqual((await Promise.all(requests)).map(response => response.status), [200, 200, 200]);
  assert.equal(refreshes, 1);
  assert.equal(calls.length, 6);
});

test('a repeated 401 pauses polling and price writes until a read-only reconnection succeeds', async () => {
  let loggedIn = false;
  let expired = 0;
  let recovered = 0;
  const calls = [];
  const client = createSessionClient({ origin,
    fetch: async (url, settings) => { calls.push({ url, settings }); return json(loggedIn ? 200 : 401); },
    getToken: async () => 'rejected-token', onExpired: () => expired++, onRecovered: () => recovered++,
  });
  const response = await client.request('/api/wp/intake', { method: 'POST' });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { message: SESSION_EXPIRED_MESSAGE, code: 'ADMIN_SESSION_EXPIRED' });
  assert.ok(isSessionError(new Error(SESSION_EXPIRED_MESSAGE)));
  assert.equal(calls.length, 2);
  assert.equal(expired, 1);
  for (const path of ['/api/products', '/api/woocommerce/publish-price']) assert.equal((await client.request(path, { method: 'POST' })).status, 401);
  assert.equal(calls.length, 2, 'no paused operation may reach an API');
  assert.equal(expired, 1);
  loggedIn = true;
  const first = client.reconnect();
  assert.equal(first, client.reconnect(), 'concurrent session checks must be shared');
  assert.equal((await first).status, 200);
  assert.equal(calls.at(-1).url, '/api/auth/session');
  assert.equal(calls.at(-1).settings.method, undefined, 'reconnection is a GET');
  assert.equal(calls.at(-1).settings.cache, 'no-store');
  assert.equal(recovered, 1);
  assert.equal((await client.request('/api/products')).status, 200);
  assert.equal(recovered, 1);
});

test('an older in-flight success cannot resume APIs after another request loses the session', async () => {
  const old = deferred();
  let recovered = 0;
  let calls = 0;
  const client = createSessionClient({ origin,
    fetch: url => { calls++; return url === '/api/products' ? old.promise : Promise.resolve(json(401)); },
    getToken: async () => null, onRecovered: () => recovered++,
  });
  const pending = client.request('/api/products');
  await client.request('/api/wp/intake', { method: 'POST' });
  old.resolve(json(200));
  await pending;
  assert.equal((await client.request('/api/products')).status, 401);
  assert.equal(calls, 2);
  assert.equal(recovered, 0);
});

test('missing, failed or stalled token renewal produces a Spanish login prompt without replaying a write', async () => {
  for (const getToken of [async () => null, async () => { throw new Error('provider unavailable'); }, () => new Promise(() => {})]) {
    let calls = 0;
    let expired = 0;
    const client = createSessionClient({ origin, getToken, refreshTimeoutMs: 5,
      fetch: async () => { calls++; return json(401); }, onExpired: () => expired++,
    });
    assert.equal((await client.request('/api/woocommerce/publish-price', { method: 'POST' })).status, 401);
    assert.equal(calls, 1);
    assert.equal(expired, 1);
  }
});

test('Clerk and external URLs never receive a renewed token or altered fetch options', async () => {
  for (const url of ['https://external.invalid/api/products', '//external.invalid/api/products', '/__clerk/v1/client']) {
    let calls = 0;
    const options = { credentials: 'omit' };
    const client = createSessionClient({ origin,
      fetch: async (actualUrl, settings) => { calls++; assert.equal(actualUrl, url); assert.equal(settings, options); return json(401, { message: 'upstream' }); },
      getToken: () => assert.fail('tokens must stay on this origin and on admin APIs'),
    });
    assert.deepEqual(await (await client.request(url, options)).json(), { message: 'upstream' });
    assert.equal(calls, 1);
  }
});

test('forbidden, validation, upstream and network failures never replay price writes', async () => {
  for (const status of [403, 422, 429, 500, 502]) {
    let calls = 0;
    const client = createSessionClient({ origin,
      fetch: async () => { calls++; return json(status); },
      getToken: () => assert.fail('only a 401 can renew the session'),
    });
    assert.equal((await client.request('/api/woocommerce/publish-price', { method: 'POST' })).status, status);
    assert.equal(calls, 1);
  }
  let calls = 0;
  const client = createSessionClient({ origin,
    fetch: async () => { calls++; throw new TypeError('network lost'); },
    getToken: () => assert.fail('an uncertain write must never be replayed'),
  });
  await assert.rejects(client.request('/api/woocommerce/publish-price', { method: 'POST' }), /network lost/);
  assert.equal(calls, 1);
});
