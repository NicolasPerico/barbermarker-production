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
import { ProjectDeck } from "@/components/ui/scroll-stacking-cards";
import { mediaUrl } from "@/lib/shop/media";

export const metadata: Metadata = { title: "Suas barbearias" };

export default async function PanelPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");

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
  if (!user.isPlatformAdmin) {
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

      <main className="w-full">
      <div className="mx-auto max-w-6xl px-5 pt-10">
      <h1 className="font-display text-4xl font-bold">Olá, {user.name.split(" ")[0]}</h1>
      <p className="mt-2 text-neutral-400">{memberships.length ? "Escolha a barbearia que deseja acessar." : "Suas barbearias aparecem aqui."}</p>
      </div>

      {memberships.length === 0 ? (
        <div className="mx-auto mt-8 max-w-3xl rounded-lg border border-dashed border-ink-600 p-8">
          <p className="text-lg text-bone">Você ainda não está em nenhuma barbearia.</p>
          <p className="mt-2 text-neutral-400">
            Para trabalhar em uma, peça o link de convite ao proprietário. Para cortar o cabelo,{" "}
            <Link href="/barbearias" className="text-brass-300 underline underline-offset-4">escolha uma barbearia</Link>.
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
    </>
  );
}
