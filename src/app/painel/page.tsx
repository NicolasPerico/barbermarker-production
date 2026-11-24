import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { Logo } from "@/components/brand/Logo";
import { AppHeader } from "@/components/layout/AppHeader";
import { ConsentWall } from "@/components/legal/ConsentWall";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { pendingConsents } from "@/server/privacy";
import { ProjectDeck } from "@/components/ui/scroll-stacking-cards";
import { mediaUrl } from "@/lib/shop/media";
import styles from "./painel.module.css";
import { pendingInvitationsFor } from "@/server/invitations";
import { PendingInvites } from "@/components/invites/PendingInvites";

export const metadata: Metadata = { title: "Suas barbearias" };

export default async function PanelPage({ searchParams }: { searchParams: Promise<{ convite?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  const sp = await searchParams;

  const memberships = await db.membership.findMany({
    where: { userId: user.id, status: "ACTIVE", barbershop: { status: "ACTIVE" } },
    include: { barbershop: { select: { name: true, slug: true, city: true, state: true, coverImageId: true, logoImageId: true } } },
    orderBy: { createdAt: "asc" },
  });

  const pending = await pendingConsents(user.id);
  if (pending.length) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-10">
        <Logo />
        <ConsentWall pending={pending} />
        <LegalFooter compact />
      </main>
    );
  }

  // Cliente (sem vínculo) vai para os próprios agendamentos; quem tem um único vínculo vai direto para a barbearia.
  // Com convite pendente (ou erro ao aceitar), fica aqui para a pessoa ver e responder.
  const invites = await pendingInvitationsFor(user.email);
  if (!user.isPlatformAdmin && invites.length === 0 && !sp.convite) {
    if (memberships.length === 0) redirect("/meus-agendamentos");
    if (memberships.length === 1) redirect(`/b/${memberships[0].barbershop.slug}`);
  }

  return (
    <div className={styles.screen}>
      <div className={styles.scene} aria-hidden="true">
        <div className={styles.light} />
      </div>
      <AppHeader user={user} wide />

      <main className={styles.main}>
        <div className={styles.intro}>
          <h1>Olá, {user.name.split(" ")[0]}.</h1>
          <p>{memberships.length ? "Escolha a barbearia que deseja acessar." : "Suas barbearias aparecem aqui."}</p>
        </div>

        <div className="mx-auto max-w-5xl px-5">
          <PendingInvites user={user} back="/painel" error={sp.convite} />
        </div>

        {memberships.length === 0 ? (
          <div className={styles.empty}>
            <p>Você ainda não está em nenhuma barbearia.</p>
            <p>
              Para trabalhar em uma, peça o link de convite ao proprietário. Para cortar o cabelo,{" "}
              <Link href="/barbearias">escolha uma barbearia</Link>.
            </p>
          </div>
        ) : (
          <ProjectDeck projects={memberships.map((m) => ({
            name: m.barbershop.name,
            location: [m.barbershop.city, m.barbershop.state].filter(Boolean).join(" / ") || "Localização não informada",
            role: m.role === "OWNER" ? "Proprietário" : "Profissional",
            url: `/b/${m.barbershop.slug}`,
            image: mediaUrl(m.barbershop.coverImageId ?? m.barbershop.logoImageId),
          }))} />
        )}
      </main>
      <footer className={styles.footer}>NPEX Digital Solutions</footer>
    </div>
  );
}
