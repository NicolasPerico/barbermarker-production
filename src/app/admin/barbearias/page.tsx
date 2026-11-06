import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { ACCESS_LABEL, accessOf } from "@/lib/billing/access";
import { Icon } from "@/components/ui/Icon";
import { setBarbershopStatusAction } from "../actions";

export const metadata: Metadata = { title: "Barbearias" };

const STATUS_LABEL = { ACTIVE: "Ativa", SUSPENDED: "Suspensa", INACTIVE: "Inativa" } as const;
const STATE_TONE = { trial: "text-sky-300", active: "text-emerald-300", grace: "text-amber-300", readonly: "text-red-300" } as const;

export default async function AdminShops({ searchParams }: { searchParams: Promise<{ q?: string; situacao?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const now = new Date();
  const d30 = new Date(+now - 30 * 86_400_000);

  const found = await db.barbershop.findMany({
    where: q
      ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { slug: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }] }
      : {},
    orderBy: { createdAt: "desc" },
    take: 300,
    include: {
      _count: {
        select: {
          memberships: { where: { status: "ACTIVE" } },
          appointments: { where: { createdAt: { gte: d30 } } },
          services: { where: { active: true } },
        },
      },
      memberships: { where: { role: "OWNER", status: "ACTIVE" }, select: { user: { select: { email: true } } } },
      invitations: { where: { role: "OWNER", status: "PENDING" }, select: { email: true } },
      subscription: { include: { plan: { select: { name: true } } } },
    },
  });
  const rows = found
    .map((s) => ({ ...s, access: accessOf(s.subscription, now) }))
    .filter((s) => !sp.situacao || s.access.state === sp.situacao);

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-4xl font-bold">Barbearias</h1>
      <form className="mt-5 flex flex-wrap gap-2">
        <div className="relative min-w-[16rem] flex-1">
          <Icon name="search" size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input name="q" defaultValue={q} placeholder="Nome, endereço ou cidade" className="field pl-9" aria-label="Buscar" />
        </div>
        <select name="situacao" defaultValue={sp.situacao ?? ""} className="field w-auto" aria-label="Situação da assinatura">
          <option value="">Todas as situações</option>
          {Object.entries(ACCESS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <button className="btn-ghost">Filtrar</button>
      </form>

      <p className="mt-4 text-sm text-neutral-500">{rows.length} barbearia(s)</p>
      <div className="bm-scroll mt-2 overflow-x-auto rounded-2xl border border-ink-600">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-ink-900 text-left text-xs uppercase tracking-wider text-neutral-500">
            <tr>
              <th className="px-4 py-3">Barbearia</th>
              <th className="px-4 py-3">Proprietário</th>
              <th className="px-4 py-3">Plano</th>
              <th className="px-4 py-3 text-right">Equipe</th>
              <th className="px-4 py-3 text-right">Serviços</th>
              <th className="px-4 py-3 text-right">Agend. 30d</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const owners = [...s.memberships.map((m) => m.user.email), ...s.invitations.map((i) => `${i.email} (convite)`)];
              return (
                <tr key={s.id} className="border-t border-ink-700 align-top hover:bg-ink-800/60">
                  <td className="px-4 py-3">
                    <Link href={`/admin/barbearias/${s.id}`} className="font-semibold hover:text-brass-300">{s.name}</Link>
                    <span className="block text-xs text-neutral-500">
                      /{s.slug}
                      {s.city && ` · ${s.city}`} · desde {s.createdAt.toLocaleDateString("pt-BR")}
                    </span>
                  </td>
                  <td className="max-w-[14rem] truncate px-4 py-3 text-neutral-300">{owners.join(", ") || "—"}</td>
                  <td className="px-4 py-3">
                    {s.subscription?.plan.name ?? "Sem plano"}
                    <span className={`block text-xs ${STATE_TONE[s.access.state]}`}>{ACCESS_LABEL[s.access.state]}</span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{s._count.memberships}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{s._count.services}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{s._count.appointments}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-xs ${s.status === "ACTIVE" ? "bg-brass/15 text-brass-300" : "bg-red-500/15 text-red-300"}`}>{STATUS_LABEL[s.status]}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Link href={`/b/${s.slug}`} className="btn-ghost px-2.5 py-1.5" title="Abrir painel da barbearia" aria-label={`Abrir painel de ${s.name}`}>
                        <Icon name="external" size={15} />
                      </Link>
                      <form action={setBarbershopStatusAction}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="status" value={s.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE"} />
                        <button className="btn-ghost px-2.5 py-1.5 text-xs">{s.status === "ACTIVE" ? "Suspender" : "Reativar"}</button>
                      </form>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
