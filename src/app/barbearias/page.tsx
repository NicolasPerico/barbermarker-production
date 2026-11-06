import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { ClientShell } from "@/components/layout/ClientShell";
import { Icon } from "@/components/ui/Icon";
import { accessOf } from "@/lib/billing/access";
import { formatBRL } from "@/lib/money";
import { openState } from "@/lib/shop/hours";
import { mediaUrl } from "@/lib/shop/media";
import { accentHex } from "@/lib/shop/theme";
import { localTimeOf, todayIn, weekdayOf } from "@/lib/scheduling/time";

export const metadata: Metadata = { title: "Barbearias", description: "Encontre uma barbearia e agende seu horário em segundos." };

export default async function ShopsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);

  const found = await db.barbershop.findMany({
    where: {
      status: "ACTIVE",
      // Só aparece quem já tem algo para oferecer.
      services: { some: { active: true, professionals: { some: { membership: { status: "ACTIVE" } } } } },
      ...(q && {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { city: { contains: q, mode: "insensitive" } },
          { tagline: { contains: q, mode: "insensitive" } },
        ],
      }),
    },
    orderBy: { name: "asc" },
    take: 60,
    select: {
      slug: true,
      name: true,
      city: true,
      state: true,
      tagline: true,
      description: true,
      timezone: true,
      accentColor: true,
      logoImageId: true,
      coverImageId: true,
      subscription: true,
      hours: { select: { weekday: true, opensAt: true, closesAt: true } },
      services: { where: { active: true }, select: { priceCents: true }, orderBy: { priceCents: "asc" }, take: 1 },
    },
  });
  // Barbearia com assinatura vencida (somente consulta) não recebe agendamentos novos: fica fora da lista.
  const now = new Date();
  const shops = found
    .filter((s) => accessOf(s.subscription, now).writable)
    .map((s) => {
      const today = todayIn(s.timezone, now);
      return { ...s, open: openState(s.hours, weekdayOf(today), localTimeOf(now, s.timezone)) };
    });

  return (
    <ClientShell wide>
      <section className="relative overflow-hidden rounded-3xl border border-ink-600 bg-gradient-to-br from-ink-800 to-ink-900 px-6 py-10 sm:px-10">
        <div aria-hidden className="absolute -right-10 -top-10 h-56 w-56 rounded-full bg-brass/10 blur-3xl" />
        <p className="text-sm uppercase tracking-[0.2em] text-brass-300">Agende em segundos</p>
        <h1 className="mt-2 max-w-xl font-display text-5xl font-bold leading-none">Onde você quer cortar hoje?</h1>
        <form role="search" className="mt-6 flex max-w-xl gap-2">
          <div className="relative flex-1">
            <Icon name="search" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
            <input name="q" defaultValue={q} placeholder="Nome da barbearia ou cidade" aria-label="Buscar barbearia" className="field pl-10" />
          </div>
          <button className="btn-primary">Buscar</button>
        </form>
      </section>

      {shops.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-ink-600 p-8 text-center text-neutral-400">
          {q ? "Nenhuma barbearia encontrada com essa busca." : "Nenhuma barbearia aceitando agendamentos ainda."}
        </p>
      ) : (
        <>
          <p className="mt-8 text-sm text-neutral-500">
            {shops.length} barbearia{shops.length > 1 ? "s" : ""}
            {q && ` para “${q}”`}
          </p>
          <ul className="mt-3 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {shops.map((s, i) => {
              const accent = accentHex(s.accentColor);
              const cover = mediaUrl(s.coverImageId);
              const logo = mediaUrl(s.logoImageId);
              return (
                <li key={s.slug} className="bm-fade-up" style={{ animationDelay: `${Math.min(i, 9) * 40}ms` }}>
                  <Link
                    href={`/barbearias/${s.slug}`}
                    className="group block overflow-hidden rounded-2xl border border-ink-600 bg-ink-800 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_20px_50px_-20px_var(--accent)]"
                    style={{ "--accent": accent, borderColor: undefined } as React.CSSProperties}
                  >
                    <div className="relative h-36 overflow-hidden">
                      {cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                      ) : (
                        <div className="h-full w-full" style={{ background: `radial-gradient(circle at 30% 30%, color-mix(in srgb, ${accent} 40%, transparent), transparent 60%), repeating-linear-gradient(135deg, #131316 0 14px, #17171b 14px 28px)` }} />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-ink-800 to-transparent" />
                      {s.open && (
                        <span className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-xs font-semibold backdrop-blur ${s.open.open ? "bg-emerald-500/25 text-emerald-200" : "bg-ink/70 text-neutral-300"}`}>
                          {s.open.open ? "Aberto agora" : "Fechado"}
                        </span>
                      )}
                    </div>
                    <div className="relative -mt-8 px-4 pb-4">
                      {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logo} alt="" className="h-14 w-14 rounded-xl border-[3px] border-ink-800 object-cover" />
                      ) : (
                        <span className="flex h-14 w-14 items-center justify-center rounded-xl border-[3px] border-ink-800 font-display text-2xl font-bold text-ink" style={{ background: accent }}>
                          {s.name.slice(0, 1)}
                        </span>
                      )}
                      <p className="mt-2 text-lg font-semibold transition-colors group-hover:text-[var(--accent)]">{s.name}</p>
                      <p className="line-clamp-1 text-sm text-neutral-400">{s.tagline ?? s.description ?? " "}</p>
                      <p className="mt-2 flex items-center justify-between text-sm text-neutral-500">
                        <span className="inline-flex items-center gap-1">
                          {(s.city || s.state) && <Icon name="mapPin" size={14} />}
                          {[s.city, s.state].filter(Boolean).join(" - ")}
                        </span>
                        {s.services[0] && <span>a partir de {formatBRL(s.services[0].priceCents)}</span>}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </ClientShell>
  );
}
