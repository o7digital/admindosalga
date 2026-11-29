import { parsePublishableKey } from '@clerk/shared/keys';
import { clerkProxyPath, isClerkProxyPath } from './authRedirect.mjs';

// Keep Clerk's browser requests and OAuth return on the application's origin.
// The destination comes only from server configuration, never from a request URL.
export async function proxyClerkRequest(request, {
  publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  secretKey = process.env.CLERK_SECRET_KEY,
  fetcher = fetch,
} = {}) {
  const incoming = new URL(request.url);
  const key = parsePublishableKey(publishableKey);
  if (!isClerkProxyPath(incoming.pathname) || !key?.frontendApi || !secretKey) {
    return new Response('Connexion temporairement indisponible.', { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
  }
  const target = new URL(`https://${key.frontendApi}`);
  target.pathname = incoming.pathname.slice(clerkProxyPath.length) || '/';
  target.search = incoming.search;
  const headers = new Headers(request.headers);
  const clientIp = request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || request.ip || '127.0.0.1';
  for (const name of [...headers.keys()]) {
    if (name.startsWith('x-vercel-') || name.startsWith('x-middleware-') || name.startsWith('x-nextjs-')) headers.delete(name);
  }
  for (const name of ['host', 'connection', 'content-length', 'forwarded', 'x-forwarded-host', 'x-forwarded-proto', 'accept-encoding']) headers.delete(name);
  const cookies = headers.get('cookie');
  if (cookies) headers.set('cookie', cookies.split(';').filter(cookie => !cookie.trim().startsWith('_vercel_')).join(';'));
  headers.set('Clerk-Proxy-Url', `${incoming.origin}${clerkProxyPath}`);
  headers.set('Clerk-Secret-Key', secretKey);
  // Vercel supplies this header. Do not trust a caller's X-Forwarded-For chain.
  headers.set('X-Forwarded-For', clientIp);

  try {
    const upstream = await fetcher(target, {
      method: request.method,
      headers,
      ...(!['GET', 'HEAD'].includes(request.method) ? { body: request.body, duplex: 'half' } : {}),
      redirect: 'manual',
      signal: AbortSignal.timeout(25000),
    });
    const responseHeaders = new Headers(upstream.headers);
    for (const name of ['connection', 'content-encoding', 'content-length', 'transfer-encoding', 'clerk-secret-key']) responseHeaders.delete(name);
    responseHeaders.set('Cache-Control', 'private, no-store');
    const location = responseHeaders.get('location');
    if (location) {
      const redirect = new URL(location, target);
      if (redirect.origin === target.origin) {
        redirect.protocol = incoming.protocol;
        redirect.host = incoming.host;
        redirect.pathname = `${clerkProxyPath}${redirect.pathname}`;
        responseHeaders.set('location', redirect.href);
      }
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return new Response('La connexion a été interrompue. Revenez sur Dosalga pour réessayer.', {
      status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' },
    });
  }
}
