import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma, SaleStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { formatBRL } from "@/lib/money";
import { SALE_STATUS_LABEL, fmtDayShort, fmtTime } from "@/lib/format";

export const metadata: Metadata = { title: "Vendas" };

const PAGE_SIZE = 30;
const STATUSES: SaleStatus[] = ["PENDING", "COMPLETED", "CANCELED"];

export default async function SalesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const t = await requireTenant(slug);
  const viewAll = t.can("sales.view") || t.can("sales.finalize");
  const canCreate = t.can("sales.create");
  if (!viewAll && !canCreate) notFound();

  const status = STATUSES.find((s) => s === sp.status);
  const page = Math.max(1, Number(sp.page) || 1);
  const scope: Prisma.SaleWhereInput = viewAll
    ? {}
    : { OR: [{ createdById: t.user.id }, { professionalId: t.membership?.id ?? "-" }] };
  const where: Prisma.SaleWhereInput = { barbershopId: t.barbershopId, ...scope, ...(status && { status }) };

  const [sales, total, pendingCount] = await Promise.all([
    db.sale.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        professional: { select: { displayName: true, user: { select: { name: true } } } },
        items: { select: { description: true }, take: 3 },
        _count: { select: { items: true } },
      },
    }),
    db.sale.count({ where }),
    db.sale.count({ where: { barbershopId: t.barbershopId, ...scope, status: "PENDING" } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const tz = t.shop.timezone;
  const link = (p: { status?: string; page?: number }) => {
    const u = new URLSearchParams();
    if (p.status) u.set("status", p.status);
    if (p.page && p.page > 1) u.set("page", String(p.page));
    const qs = u.toString();
    return `/b/${slug}/vendas${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Vendas</h1>
          {!viewAll && <p className="mt-1 text-neutral-400">Suas vendas e as dos seus atendimentos.</p>}
        </div>
        {canCreate && <Link href={`/b/${slug}/vendas/nova`} className="btn-primary">Nova venda</Link>}
      </div>

      <nav aria-label="Situação" className="mt-6 flex flex-wrap gap-2">
        <Link href={link({})} aria-current={!status ? "page" : undefined} className={!status ? "btn-primary" : "btn-ghost"}>Todas</Link>
        {STATUSES.map((s) => (
          <Link key={s} href={link({ status: s })} aria-current={status === s ? "page" : undefined} className={status === s ? "btn-primary" : "btn-ghost"}>
            {SALE_STATUS_LABEL[s]}
            {s === "PENDING" && pendingCount > 0 && ` (${pendingCount})`}
          </Link>
        ))}
      </nav>

      {sales.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">
          {status ? "Nenhuma venda nesta situação." : "Nenhuma venda registrada. Conclua um atendimento na agenda ou use Nova venda."}
        </p>
      ) : (
        <ul className="mt-6 grid gap-2">
          {sales.map((s) => {
            const more = s._count.items - s.items.length;
            return (
              <li key={s.id}>
                <Link
                  href={`/b/${slug}/vendas/${s.id}`}
                  className="grid gap-2 rounded-lg border border-ink-600 bg-ink-800 px-5 py-3.5 transition-colors hover:border-brass sm:grid-cols-[1fr_auto] sm:items-center"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {s.items.map((i) => i.description).join(", ")}
                      {more > 0 && ` e mais ${more}`}
                    </span>
                    <span className="text-sm text-neutral-400">
                      {fmtDayShort(s.createdAt, tz)} {fmtTime(s.createdAt, tz)} · {s.professional.displayName ?? s.professional.user.name}
                    </span>
                  </span>
                  <span className="flex items-center gap-3 sm:justify-end">
                    <span className={`rounded-full px-2.5 py-1 text-xs ${s.status === "COMPLETED" ? "bg-emerald-500/15 text-emerald-300" : s.status === "PENDING" ? "bg-brass/15 text-brass-300" : "bg-red-500/15 text-red-300"}`}>
                      {SALE_STATUS_LABEL[s.status]}
                    </span>
                    <span className="w-24 text-right font-semibold tabular-nums">{formatBRL(s.totalCents)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Paginação" className="mt-6 flex items-center gap-3 text-sm text-neutral-400">
          {page > 1 && <Link href={link({ status, page: page - 1 })} className="btn-ghost">Anterior</Link>}
          <span>Página {page} de {pages}</span>
          {page < pages && <Link href={link({ status, page: page + 1 })} className="btn-ghost">Próxima</Link>}
        </nav>
      )}
    </>
  );
}
