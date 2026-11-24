import Link from "next/link";
import { db } from "@/lib/db";
import { Logo } from "@/components/brand/Logo";
import { unreadCount } from "@/lib/notifications";
import { PanelNav } from "./PanelNav";

type HeaderUser = { id: string; isPlatformAdmin: boolean } | null;

/**
 * Cabeçalho único das telas fora da barbearia (painel, agendar, meus agendamentos, notificações, conta).
 * Quem trabalha em alguma barbearia ganha o atalho "Painel do profissional".
 */
export async function AppHeader({ user, wide = false }: { user: HeaderUser; wide?: boolean }) {
  const [unread, shops] = user
    ? await Promise.all([
        unreadCount(user.id),
        db.membership.count({ where: { userId: user.id, status: "ACTIVE", barbershop: { status: "ACTIVE" } } }),
      ])
    : [0, 0];

  return (
    <header className="sticky top-0 z-30 border-b border-ink-700/80 bg-ink/85 backdrop-blur">
      <div className={`mx-auto flex flex-wrap items-center gap-5 px-5 py-4 ${wide ? "max-w-6xl" : "max-w-5xl"}`}>
        <Link href={user ? "/painel" : "/"} aria-label="Início" className="transition-opacity hover:opacity-80">
          <Logo compact />
        </Link>
        <PanelNav loggedIn={!!user} isPlatformAdmin={!!user?.isPlatformAdmin} hasShops={shops > 0} unread={unread} />
      </div>
    </header>
  );
}
