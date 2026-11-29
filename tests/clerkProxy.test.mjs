import test from 'node:test';
import assert from 'node:assert/strict';
import { proxyClerkRequest } from '../lib/clerkProxy.mjs';
import { isClerkProxyPath, safeRedirect } from '../lib/authRedirect.mjs';

const settings = { publishableKey: `pk_test_${Buffer.from('dosalga.clerk.accounts.dev$').toString('base64')}`, secretKey: 'server-secret' };

test('Clerk proxy forwards OAuth bodies to the configured host with the application return URL', async () => {
  const req = new Request('https://admin.test/__clerk/v1/client/sign_ins?test=1', {
    method: 'POST', body: 'strategy=oauth_google', headers: {
      'Content-Type': 'application/x-www-form-urlencoded', 'Clerk-Secret-Key': 'spoofed',
      'Clerk-Proxy-Url': 'https://attacker.test', 'X-Forwarded-For': 'spoofed',
      'X-Vercel-Forwarded-For': '192.0.2.7', 'X-Vercel-Trusted-OIDC-IdP-Token': 'private-vercel-token',
      Cookie: '_vercel_jwt=private-vercel-cookie; __client=clerk-cookie',
    },
  });
  const response = await proxyClerkRequest(req, { ...settings, fetcher: async (url, options) => {
    assert.equal(url.href, 'https://dosalga.clerk.accounts.dev/v1/client/sign_ins?test=1');
    assert.equal(options.method, 'POST');
    assert.equal(await new Response(options.body).text(), 'strategy=oauth_google');
    assert.equal(options.headers.get('clerk-proxy-url'), 'https://admin.test/__clerk');
    assert.equal(options.headers.get('clerk-secret-key'), 'server-secret');
    assert.equal(options.headers.get('x-forwarded-for'), '192.0.2.7');
    assert.equal(options.headers.get('x-vercel-trusted-oidc-idp-token'), null);
    assert.equal(options.headers.get('cookie').trim(), '__client=clerk-cookie');
    assert.equal(options.redirect, 'manual', 'credentials must never follow a provider redirect');
    return new Response('{"status":"needs_first_factor"}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'needs_first_factor');
  assert.equal(response.headers.get('clerk-secret-key'), null);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('OAuth callback redirects return to the same application and retain state and cookies', async () => {
  const response = await proxyClerkRequest(new Request('https://admin.test/__clerk/v1/oauth_callback?state=abc'), {
    ...settings, fetcher: async () => new Response(null, { status: 302, headers: {
      Location: 'https://dosalga.clerk.accounts.dev/v1/client/handshake?state=abc',
      'Set-Cookie': '__client=abc; HttpOnly; Secure; Path=/',
    } }),
  });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://admin.test/__clerk/v1/client/handshake?state=abc');
  assert.match(response.headers.get('set-cookie'), /__client=abc/);
  const provider = await proxyClerkRequest(new Request('https://admin.test/__clerk/v1/oauth_callback'), {
    ...settings, fetcher: async () => new Response(null, { status: 302, headers: { Location: 'https://accounts.google.com/signin/oauth' } }),
  });
  assert.equal(provider.headers.get('location'), 'https://accounts.google.com/signin/oauth');
});

test('proxy URLs cannot change the upstream host or expose deployment credentials', async () => {
  for (const path of ['/__clerk//attacker.test/v1/client', '/__clerk/%2f%2fattacker.test']) {
    await proxyClerkRequest(new Request(`https://admin.test${path}`), { ...settings, fetcher: async url => {
      assert.equal(url.hostname, 'dosalga.clerk.accounts.dev');
      return new Response('{}');
    } });
  }
  assert.equal(isClerkProxyPath('/__clerk-other'), false);
  assert.equal(safeRedirect('/__clerk/v1/client'), '/');
});

test('unavailable configuration and upstream failures fail without exposing secrets', async () => {
  const request = new Request('https://admin.test/__clerk/v1/environment');
  const unconfigured = await proxyClerkRequest(request, { publishableKey: '', secretKey: '' });
  assert.equal(unconfigured.status, 503);
  const failed = await proxyClerkRequest(request, { ...settings, fetcher: async () => { throw new Error('server-secret'); } });
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /server-secret/);
});
