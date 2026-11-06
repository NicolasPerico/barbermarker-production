import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";
import { getCurrentUser } from "@/lib/auth/session";
import { unreadCount } from "@/lib/notifications";
import { VerifyEmailBanner } from "./VerifyEmailBanner";
import { NotificationBell } from "./NotificationBell";
import { ClientNav } from "./ClientNav";
import { ConsentWall } from "@/components/legal/ConsentWall";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { pendingConsents } from "@/server/privacy";

/** Moldura das telas do cliente. `wide` para páginas com mais conteúdo (página da barbearia). Funciona sem login. */
export async function ClientShell({ children, wide = false, skipConsent = false }: { children: React.ReactNode; wide?: boolean; skipConsent?: boolean }) {
  const user = await getCurrentUser();
  const [unread, pending] = user ? await Promise.all([unreadCount(user.id), pendingConsents(user.id)]) : [0, []];
  const wall = user && !skipConsent && pending.length > 0;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-ink-700/80 bg-ink/85 backdrop-blur">
        <div className={`mx-auto flex items-center justify-between gap-3 px-5 py-3 ${wide ? "max-w-6xl" : "max-w-3xl"}`}>
          <Link href={user ? "/painel" : "/"} aria-label="Início" className="transition-opacity hover:opacity-80">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <ClientNav
              items={[
                { href: "/barbearias", label: "Agendar", icon: "scissors" },
                ...(user ? [{ href: "/meus-agendamentos", label: "Meus agendamentos", icon: "ticket" as const }] : []),
              ]}
            />
            {user ? (
              <>
                <NotificationBell initialUnread={unread} />
                <Link
                  href="/conta"
                  aria-label="Minha conta"
                  title="Minha conta"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-ink-600 text-neutral-300 transition-colors hover:border-brass hover:text-brass-300"
                >
                  <Icon name="user" size={18} />
                </Link>
                <form action={logout}>
                  <button
                    aria-label="Sair"
                    title="Sair"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-ink-600 text-neutral-400 transition-colors hover:border-red-400/60 hover:text-red-300"
                  >
                    <Icon name="logout" size={18} />
                  </button>
                </form>
              </>
            ) : (
              <>
                <Link href="/entrar" className="btn-ghost">Entrar</Link>
                <Link href="/cadastro" className="btn-primary hidden sm:inline-flex">Criar conta</Link>
              </>
            )}
          </div>
        </div>
      </header>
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
