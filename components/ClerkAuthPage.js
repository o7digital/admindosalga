import { ClerkFailed, ClerkLoading, SignIn, SignUp } from '@clerk/nextjs';
import Link from 'next/link';
import { useRouter } from 'next/router';
import AuthLayout from '@/components/AuthLayout';
import { safeRedirect } from '@/lib/authRedirect.mjs';

export default function ClerkAuthPage({ configured, unavailable = false, signUp = false }) {
  const router = useRouter();
  const destination = safeRedirect(router.query.next);
  const title = signUp ? 'Crear una cuenta' : 'Iniciar sesión';
  return (
    <AuthLayout title={title}>
      <span className="auth-eyebrow">ADMINISTRACIÓN</span>
      <h1>{signUp ? 'Crea tu cuenta Dosalga' : 'Bienvenido a Dosalga'}</h1>
      <p>{signUp ? 'Usa tu correo de administrador y verifica tu dirección para crear la cuenta.' : 'Inicia sesión para administrar las tiendas Dosalga.'}</p>
      {!signUp && <p className="auth-hint">Si no tienes contraseña, usa el código recibido por correo. Si Clerk indica que no existe una cuenta, <Link href={`/sign-up?next=${encodeURIComponent(destination)}`}>crea tu cuenta</Link> con tu correo de administrador y verifica tu dirección.</p>}
      {!configured || unavailable ? (
        <p className="auth-error" role="alert">El inicio de sesión no está disponible temporalmente. Inténtalo de nuevo en unos momentos.</p>
      ) : (
        <div className="clerk-auth">
          <ClerkLoading><p role="status">Cargando el formulario seguro…</p></ClerkLoading>
          <ClerkFailed><p className="auth-error" role="alert">No se pudo cargar el formulario. Actualiza la página para volver a intentarlo.</p></ClerkFailed>
          {signUp
            ? <SignUp routing="path" path="/sign-up" signInUrl={`/sign-in?next=${encodeURIComponent(destination)}`} forceRedirectUrl={destination} />
            : <SignIn routing="path" path="/sign-in" signUpUrl={`/sign-up?next=${encodeURIComponent(destination)}`} forceRedirectUrl={destination} />}
        </div>
      )}
      <p className="auth-hint">Solo las cuentas autorizadas pueden acceder a la administración.</p>
      <Link className="auth-back" href={`${signUp ? '/sign-in' : '/sign-up'}?next=${encodeURIComponent(destination)}`}>
        {signUp ? '¿Ya tienes una cuenta? Inicia sesión' : '¿Primera visita? Crea una cuenta'}
      </Link>
    </AuthLayout>
  );
}
