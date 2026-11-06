import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/auth/admin";

export const metadata: Metadata = { title: "Auditoria da plataforma" };

const PAGE = 100;
const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

export default async function AdminAudit({ searchParams }: { searchParams: Promise<{ acao?: string; ator?: string; barbearia?: string; pagina?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const acao = (sp.acao ?? "").trim().slice(0, 60);
  const ator = (sp.ator ?? "").trim().toLowerCase().slice(0, 120);
  const barbearia = (sp.barbearia ?? "").trim().slice(0, 80);
  const page = Math.max(1, Math.min(500, Number(sp.pagina) || 1));

  const where: Prisma.AuditLogWhereInput = {
    ...(acao && { action: { contains: acao } }),
    ...(ator && { actor: { email: { contains: ator } } }),
    ...(barbearia && { barbershop: { OR: [{ name: { contains: barbearia, mode: "insensitive" } }, { slug: barbearia }] } }),
  };
  const [rows, top] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE + 1,
      include: { actor: { select: { id: true, name: true, email: true } }, barbershop: { select: { id: true, name: true } } },
    }),
    db.auditLog.groupBy({ by: ["action"], _count: true, orderBy: { _count: { action: "desc" } }, take: 12, where: { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
  ]);
  const hasMore = rows.length > PAGE;
  const list = rows.slice(0, PAGE);
  const href = (p: number) => {
    const u = new URLSearchParams();
    if (acao) u.set("acao", acao);
    if (ator) u.set("ator", ator);
    if (barbearia) u.set("barbearia", barbearia);
    u.set("pagina", String(p));
    return `/admin/auditoria?${u.toString()}`;
  };

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-4xl font-bold">Auditoria da plataforma</h1>
      <p className="mt-1 text-neutral-400">Tudo o que foi alterado, por quem e quando, em todas as barbearias.</p>

      <form className="mt-5 grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <input name="acao" defaultValue={acao} placeholder="Ação (ex.: appointment, plan.)" className="field" aria-label="Ação" />
        <input name="ator" defaultValue={ator} placeholder="E-mail de quem fez" className="field" aria-label="Quem fez" />
        <input name="barbearia" defaultValue={barbearia} placeholder="Barbearia" className="field" aria-label="Barbearia" />
        <button className="btn-ghost">Filtrar</button>
      </form>

      {top.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="py-1 text-neutral-500">Mais frequentes em 7 dias:</span>
          {top.map((t) => (
            <Link key={t.action} href={`/admin/auditoria?acao=${encodeURIComponent(t.action)}`} className="rounded-full border border-ink-600 px-2.5 py-1 font-mono text-neutral-300 hover:border-brass">
              {t.action} <span className="text-neutral-500">{t._count}</span>
            </Link>
          ))}
        </div>
      )}

      <ul className="mt-5 grid gap-2">
        {list.map((a) => (
          <li key={a.id} className="rounded-xl border border-ink-700 bg-ink-800/40 px-4 py-3 text-sm">
            <details>
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-brass-300">{a.action}</span>
                  <span className="text-neutral-300">
                    {a.actor ? <Link href={`/admin/usuarios/${a.actor.id}`} className="hover:underline">{a.actor.name}</Link> : "sistema"}
                  </span>
                  {a.barbershop && (
                    <Link href={`/admin/barbearias/${a.barbershop.id}`} className="text-neutral-500 hover:underline">· {a.barbershop.name}</Link>
                  )}
                </span>
                <span className="text-xs text-neutral-500">{fmt(a.createdAt)}{a.ip && ` · ${a.ip}`}</span>
              </summary>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div>
                  <p className="text-xs text-neutral-500">Antes</p>
                  <pre className="bm-scroll mt-1 max-h-64 overflow-auto rounded-lg bg-ink-900 p-3 text-xs text-neutral-300">{a.before ? JSON.stringify(a.before, null, 2) : "—"}</pre>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Depois</p>
                  <pre className="bm-scroll mt-1 max-h-64 overflow-auto rounded-lg bg-ink-900 p-3 text-xs text-neutral-300">{a.after ? JSON.stringify(a.after, null, 2) : "—"}</pre>
                </div>
                <p className="font-mono text-xs text-neutral-600 md:col-span-2">
                  {a.resourceType} {a.resourceId}
                </p>
              </div>
            </details>
          </li>
        ))}
        {list.length === 0 && <li className="rounded-xl border border-dashed border-ink-600 p-8 text-center text-neutral-500">Nenhum registro.</li>}
      </ul>

      <nav aria-label="Páginas" className="mt-4 flex justify-between text-sm">
        {page > 1 ? <Link href={href(page - 1)} className="btn-ghost">Mais recentes</Link> : <span />}
        {hasMore && <Link href={href(page + 1)} className="btn-ghost">Mais antigos</Link>}
      </nav>
    </div>
  );
}
