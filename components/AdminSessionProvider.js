import { useAuth } from '@clerk/nextjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminSessionContext } from '@/lib/adminSessionContext';
import { createSessionClient } from '@/lib/sessionFetch.mjs';

export default function AdminSessionProvider({ children }) {
  const { getToken } = useAuth();
  const tokenGetter = useRef(getToken);
  tokenGetter.current = getToken;
  const [expired, setExpired] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const client = useRef(null);
  if (!client.current) client.current = createSessionClient({
    fetch: (...args) => window.fetch(...args),
    getToken: options => tokenGetter.current(options),
    origin: () => window.location.origin,
    onExpired: () => setExpired(true),
    onRecovered: () => {
      setExpired(false);
      window.dispatchEvent(new Event('dosalga-session-restored'));
    },
  });
  const reconnect = useCallback(async () => {
    setReconnecting(true);
    try { await client.current.reconnect(); }
    catch { /* Keep the reconnection prompt and the user's edits on screen. */ }
    finally { setReconnecting(false); }
  }, []);
  useEffect(() => {
    if (!expired) return;
    const resume = () => { if (document.visibilityState === 'visible') reconnect(); };
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [expired, reconnect]);
  const value = useMemo(() => ({ request: client.current.request, expired }), [expired]);

  return <AdminSessionContext.Provider value={value}>
    {children}
    {expired && <aside className="session-recovery" role="alert" aria-labelledby="session-recovery-title">
      <strong id="session-recovery-title">Vuelve a iniciar sesión para continuar</strong>
      <p>No se pudo renovar tu sesión. Tus cambios sin guardar siguen en esta pestaña. Inicia sesión en otra pestaña y vuelve aquí para continuar.</p>
      <div><a href="/sign-in?next=%2F" target="_blank" rel="noopener noreferrer">Iniciar sesión en otra pestaña</a>
        <button type="button" onClick={reconnect} disabled={reconnecting}>{reconnecting ? 'Verificando sesión…' : 'Ya inicié sesión · reintentar'}</button></div>
    </aside>}
  </AdminSessionContext.Provider>;
}
