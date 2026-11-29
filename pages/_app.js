import { ClerkProvider } from '@clerk/nextjs';
import { esMX } from '@clerk/localizations';
import AdminSessionProvider from '@/components/AdminSessionProvider';
import '@/styles/globals.css';

export default function App({ Component, pageProps }) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !pageProps.clerkProxyUrl) return <Component {...pageProps} />;
  return (
    <ClerkProvider
      {...pageProps}
      proxyUrl={pageProps.clerkProxyUrl}
      localization={{
        ...esMX,
        signIn: { ...esMX.signIn, start: { ...esMX.signIn.start, subtitle: 'para acceder a la administración de Dosalga' } },
        signUp: { ...esMX.signUp, start: { ...esMX.signUp.start, subtitle: 'para acceder a la administración de Dosalga' } },
      }}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
      afterSignOutUrl="/sign-in"
      appearance={{ variables: { colorPrimary: '#ef0010', borderRadius: '0.5rem', fontFamily: 'Arial, Helvetica, sans-serif' } }}
    >
      <AdminSessionProvider><Component {...pageProps} /></AdminSessionProvider>
    </ClerkProvider>
  );
}
