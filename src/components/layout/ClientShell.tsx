import { getCurrentUser } from "@/lib/auth/session";
import { VerifyEmailBanner } from "./VerifyEmailBanner";
import { AppHeader } from "./AppHeader";
import { ConsentWall } from "@/components/legal/ConsentWall";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { pendingConsents } from "@/server/privacy";

/** Moldura das telas do cliente. `wide` para páginas com mais conteúdo (página da barbearia). Funciona sem login. */
export async function ClientShell({ children, wide = false, skipConsent = false }: { children: React.ReactNode; wide?: boolean; skipConsent?: boolean }) {
  const user = await getCurrentUser();
  const pending = user ? await pendingConsents(user.id) : [];
  const wall = user && !skipConsent && pending.length > 0;

  return (
    <>
      <AppHeader user={user} wide={wide} />
      <main className={`mx-auto px-5 py-8 ${wide ? "max-w-6xl" : "max-w-3xl"}`}>
        {wall ? (
          <ConsentWall pending={pending} />
        ) : (
          <>
            {user && !user.emailVerifiedAt && <VerifyEmailBanner email={user.email} />}
            {children}
          </>
        )}
      </main>
      <LegalFooter compact />
    </>
  );
}
