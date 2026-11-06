import type { Metadata } from "next";
import Link from "next/link";
import type { MembershipStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { ActionForm } from "@/components/forms/ActionForm";
import { Field } from "@/components/forms/Field";
import { cancelInvitationAction, inviteAction } from "./actions";

export const metadata: Metadata = { title: "Equipe" };

const PAGE_SIZE = 20;
const STATUS_LABEL: Record<MembershipStatus, string> = { ACTIVE: "Ativo", SUSPENDED: "Suspenso", REMOVED: "Removido" };

export default async function StaffPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const t = await requireTenant(slug, "staff.list");

  const q = (sp.q ?? "").trim().slice(0, 80);
  const status = (["ACTIVE", "SUSPENDED", "REMOVED"] as const).find((s) => s === sp.status);
  const page = Math.max(1, Number(sp.page) || 1);

  const where: Prisma.MembershipWhereInput = {
    barbershopId: t.barbershopId,
    status: status ?? { not: "REMOVED" },
    ...(q && {
      user: { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] },
    }),
  };

  const canInvite = t.can("staff.invite");
  const canEdit = t.can("staff.edit");

  const [members, total, groups, pending] = await Promise.all([
    db.membership.findMany({
      where,
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        user: { select: { name: true, email: true } },
        groups: { include: { group: { select: { name: true } } } },
      },
    }),
    db.membership.count({ where }),
    canInvite
      ? db.permissionGroup.findMany({ where: { barbershopId: t.barbershopId }, orderBy: { name: "asc" }, select: { id: true, name: true } })
      : Promise.resolve([]),
    canInvite
      ? db.invitation.findMany({
          where: { barbershopId: t.barbershopId, status: "PENDING", expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
          select: { id: true, email: true, role: true, expiresAt: true },
        })
      : Promise.resolve([]),
  ]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (status) u.set("status", status);
    u.set("page", String(p));
    return `/b/${slug}/equipe?${u.toString()}`;
  };

  return (
    <>
      <h1 className="font-display text-4xl font-bold">Equipe</h1>

      <form className="mt-6 flex flex-wrap gap-3" role="search">
        <input name="q" defaultValue={q} placeholder="Buscar por nome ou e-mail" aria-label="Buscar" className="field max-w-xs" />
        <select name="status" defaultValue={status ?? ""} aria-label="Situação" className="field w-auto">
          <option value="">Ativos e suspensos</option>
          <option value="ACTIVE">Só ativos</option>
          <option value="SUSPENDED">Só suspensos</option>
          <option value="REMOVED">Removidos</option>
        </select>
        <button className="btn-ghost">Filtrar</button>
      </form>

      {members.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">
          Ninguém encontrado com esses filtros.
        </p>
      ) : (
        <ul className="mt-6 grid gap-3">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ink-600 bg-ink-800 px-5 py-4">
              <div className="min-w-0">
                <p className="truncate font-semibold">{m.user.name}</p>
                <p className="truncate text-sm text-neutral-400">{m.user.email}</p>
                <p className="mt-1 text-sm text-neutral-400">
                  {m.role === "OWNER" ? "Proprietário" : m.groups.map((g) => g.group.name).join(", ") || "Sem grupo"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`rounded-full px-2.5 py-1 text-xs ${m.status === "ACTIVE" ? "bg-brass/15 text-brass-300" : "bg-ink-600 text-neutral-300"}`}>
                  {STATUS_LABEL[m.status]}
                </span>
                {canEdit && m.role !== "OWNER" && m.userId !== t.user.id && (
                  <Link href={`/b/${slug}/equipe/${m.id}`} className="btn-ghost">Gerenciar</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Paginação" className="mt-6 flex items-center gap-3 text-sm text-neutral-400">
          {page > 1 && <Link href={qs(page - 1)} className="btn-ghost">Anterior</Link>}
          <span>Página {page} de {pages}</span>
          {page < pages && <Link href={qs(page + 1)} className="btn-ghost">Próxima</Link>}
        </nav>
      )}

      {canInvite && (
        <section className="mt-12 grid gap-8 lg:grid-cols-2">
          <div className="rounded-lg border border-ink-600 bg-ink-800 p-6">
            <h2 className="text-xl font-semibold">Convidar para a equipe</h2>
            <p className="mt-1 text-sm text-neutral-400">
              O envio por e-mail chega na Fase 6. Por enquanto, copie o link e mande pela conversa que preferir.
            </p>
            <ActionForm action={inviteAction} submitLabel="Criar convite" pendingLabel="Criando…" className="mt-5 grid gap-5">
              <input type="hidden" name="slug" value={slug} />
              <Field label="E-mail da pessoa" name="email">
                <input id="email" name="email" type="email" required className="field" />
              </Field>
              {groups.length > 0 && (
                <fieldset>
                  <legend className="mb-2 text-sm text-neutral-300">Grupos iniciais</legend>
                  <div className="grid gap-2">
                    {groups.map((g) => (
                      <label key={g.id} className="flex items-center gap-2.5 text-[15px]">
                        <input type="checkbox" name="groupIds" value={g.id} className="size-4 accent-[#D9A441]" />
                        {g.name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </ActionForm>
          </div>

          <div>
            <h2 className="text-xl font-semibold">Convites pendentes</h2>
            {pending.length === 0 ? (
              <p className="mt-3 text-neutral-400">Nenhum convite aguardando resposta.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {pending.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 rounded-md border border-ink-600 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px]">{i.email}</p>
                      <p className="text-xs text-neutral-500">Vale até {i.expiresAt.toLocaleDateString("pt-BR")}</p>
                    </div>
                    <form action={cancelInvitationAction}>
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="invitationId" value={i.id} />
                      <button className="btn-ghost">Cancelar</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </>
  );
}
