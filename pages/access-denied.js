import { useClerk } from '@clerk/nextjs';
import { useState } from 'react';
import AuthLayout from '@/components/AuthLayout';

export default function AccessDenied({ user }) {
  const { signOut } = useClerk();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function switchAccount() {
    setBusy(true);
    setError('');
    try {
      await signOut({ redirectUrl: '/sign-in' });
    } catch {
      setError('No se pudo cerrar la sesión. Inténtalo de nuevo.');
      setBusy(false);
    }
  }
  return (
    <AuthLayout title="Acceso restringido">
      <span className="auth-eyebrow">ADMINISTRACIÓN</span>
      <h1>Acceso restringido</h1>
      <p>La cuenta {user.email || 'actual'} no tiene acceso a la administración de Dosalga. Usa tu correo de administrador verificado.</p>
      <button className="auth-submit" type="button" onClick={switchAccount} disabled={busy}>{busy ? 'Cerrando sesión…' : 'Usar otra cuenta'}</button>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </AuthLayout>
  );
}

export async function getServerSideProps(context) {
  const { authenticatedPage } = await import('@/lib/adminAuth');
  const result = await authenticatedPage(context, { adminOnly: false });
  if (result.props?.user.authorized) return { redirect: { destination: '/', permanent: false } };
  return result;
}
