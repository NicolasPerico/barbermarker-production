import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = { title: "Usuários" };

const PAGE = 50;
const FILTERS = {
  "": "Todos",
  equipe: "Donos e profissionais",
  clientes: "Só clientes",
  admins: "Administradores",
  naoverificados: "E-mail não verificado",
  bloqueados: "Bloqueados por senha errada",
} as const;
type Filter = keyof typeof FILTERS;

const fmt = (d: Date | null | undefined) =>
  d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string; filtro?: string; pagina?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const filtro: Filter = (sp.filtro ?? "") in FILTERS ? ((sp.filtro ?? "") as Filter) : "";
  const page = Math.max(1, Math.min(1000, Number(sp.pagina) || 1));
  const now = new Date();

  const where: Prisma.UserWhereInput = {
    deletedAt: null,
    ...(q && {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q } },
        { id: q },
      ],
    }),
    ...(filtro === "equipe" && { memberships: { some: { status: "ACTIVE" } } }),
    ...(filtro === "clientes" && { memberships: { none: { status: "ACTIVE" } } }),
    ...(filtro === "admins" && { isPlatformAdmin: true }),
    ...(filtro === "naoverificados" && { emailVerifiedAt: null }),
    ...(filtro === "bloqueados" && { lockedUntil: { gt: now } }),
  };

  const [total, users] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        isPlatformAdmin: true,
        emailVerifiedAt: true,
        lockedUntil: true,
        createdAt: true,
        _count: { select: { appointments: true } },
        memberships: { where: { status: "ACTIVE" }, select: { role: true, barbershop: { select: { name: true } } } },
        sessions: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (filtro) u.set("filtro", filtro);
    if (p > 1) u.set("pagina", String(p));
    return `/admin/usuarios?${u.toString()}`;
  };

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-4xl font-bold">Usuários</h1>
      <p className="mt-1 text-neutral-400">{total} conta(s) encontradas.</p>

      <form className="mt-5 flex flex-wrap gap-2">
        <div className="relative min-w-[16rem] flex-1">
          <Icon name="search" size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input name="q" defaultValue={q} placeholder="Nome, e-mail, telefone ou id" className="field pl-9" aria-label="Buscar usuário" />
        </div>
        <select name="filtro" defaultValue={filtro} className="field w-auto" aria-label="Filtro">
          {Object.entries(FILTERS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <button className="btn-ghost">Filtrar</button>
      </form>

      <div className="bm-scroll mt-4 overflow-x-auto rounded-2xl border border-ink-600">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-ink-900 text-left text-xs uppercase tracking-wider text-neutral-500">
            <tr>
              <th className="px-4 py-3">Usuário</th>
              <th className="px-4 py-3">Vínculos</th>
              <th className="px-4 py-3 text-right">Agend.</th>
              <th className="px-4 py-3">Cadastro</th>
              <th className="px-4 py-3">Último login</th>
              <th className="px-4 py-3">Situação</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-ink-700 align-top hover:bg-ink-800/60">
                <td className="px-4 py-3">
                  <Link href={`/admin/usuarios/${u.id}`} className="font-semibold hover:text-brass-300">{u.name}</Link>
                  <span className="block text-xs text-neutral-500">{u.email}{u.phone && ` · ${u.phone}`}</span>
                </td>
                <td className="max-w-[16rem] px-4 py-3 text-neutral-300">
                  {u.memberships.length ? (
                    u.memberships.map((m) => (
                      <span key={m.barbershop.name} className="block truncate">
                        {m.barbershop.name} <span className="text-xs text-neutral-500">{m.role === "OWNER" ? "dono" : "profissional"}</span>
                      </span>
                    ))
                  ) : (
                    <span className="text-neutral-500">cliente</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{u._count.appointments}</td>
                <td className="px-4 py-3 text-neutral-400">{fmt(u.createdAt)}</td>
                <td className="px-4 py-3 text-neutral-400">{fmt(u.sessions[0]?.createdAt)}</td>
                <td className="px-4 py-3">
                  <span className="flex flex-wrap gap-1">
                    {u.isPlatformAdmin && <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-xs text-violet-300">admin</span>}
                    {u.emailVerifiedAt ? (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300">verificado</span>
                    ) : (
                      <span className="rounded-full bg-ink-600 px-2 py-0.5 text-xs text-neutral-300">não verificado</span>
                    )}
                    {u.lockedUntil && u.lockedUntil > now && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs text-red-300">bloqueado</span>}
                  </span>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-neutral-500">Nenhum usuário encontrado.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <nav aria-label="Páginas" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={href(page - 1)} className="btn-ghost">Anterior</Link> : <span />}
          <span className="text-neutral-500">Página {page} de {pages}</span>
          {page < pages ? <Link href={href(page + 1)} className="btn-ghost">Próxima</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
