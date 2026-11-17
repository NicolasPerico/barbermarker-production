import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { Logo } from "@/components/brand/Logo";
import { PanelNav } from "@/components/layout/PanelNav";
import { ConsentWall } from "@/components/legal/ConsentWall";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { pendingConsents } from "@/server/privacy";
import { pendingInvitationsFor } from "@/server/invitations";
import { PendingInvites } from "@/components/invites/PendingInvites";

export const metadata: Metadata = { title: "Suas barbearias" };

export default async function PanelPage({ searchParams }: { searchParams: Promise<{ convite?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  const sp = await searchParams;

  const memberships = await db.membership.findMany({
    where: { userId: user.id, status: "ACTIVE", barbershop: { status: "ACTIVE" } },
    include: { barbershop: { select: { name: true, slug: true, city: true } } },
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
    <>
      <header className="flex flex-wrap items-center gap-5 border-b border-ink-700 px-5 py-6">
        <Link href="/painel" aria-label="Início">
          <Logo compact />
        </Link>
        <PanelNav isPlatformAdmin={user.isPlatformAdmin} />
      </header>

      <main className="mx-auto max-w-3xl px-5 py-10">
      <h1 className="font-display text-4xl font-bold">Olá, {user.name.split(" ")[0]}</h1>
      <PendingInvites user={user} back="/painel" error={sp.convite} />

      {memberships.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-ink-600 p-8">
          <p className="text-lg text-bone">Você ainda não está em nenhuma barbearia.</p>
          <p className="mt-2 text-neutral-400">
            Para trabalhar em uma, peça o link de convite ao proprietário. Para cortar o cabelo,{" "}
            <Link href="/barbearias" className="text-brass-300 underline underline-offset-4">escolha uma barbearia</Link>.
          </p>
        </div>
      ) : (
        <ul className="mt-8 grid gap-3">
          {memberships.map((m) => (
            <li key={m.id}>
              <Link
                href={`/b/${m.barbershop.slug}`}
                className="flex items-center justify-between rounded-lg border border-ink-600 bg-ink-800 px-5 py-4 transition-colors hover:border-brass"
              >
                <span>
                  <span className="block text-lg font-semibold">{m.barbershop.name}</span>
                  <span className="text-sm text-neutral-400">
                    {m.role === "OWNER" ? "Proprietário" : "Profissional"}
                    {m.barbershop.city ? `, ${m.barbershop.city}` : ""}
                  </span>
                </span>
                <span aria-hidden className="text-brass-300">Abrir</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      </main>
    </>
  );
}
