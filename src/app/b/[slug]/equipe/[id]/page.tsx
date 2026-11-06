import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { PERMISSIONS } from "@/lib/permissions/catalog";
import { ActionForm } from "@/components/forms/ActionForm";
import { memberStatusAction, saveMemberAction } from "../actions";

export const metadata: Metadata = { title: "Gerenciar integrante" };

export default async function MemberPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const t = await requireTenant(slug, "staff.edit");

  // Filtra pela barbearia: um id de outra empresa devolve 404.
  const m = await db.membership.findFirst({
    where: { id, barbershopId: t.barbershopId },
    include: {
      user: { select: { name: true, email: true } },
      groups: { select: { groupId: true } },
      overrides: { include: { permission: { select: { code: true } } } },
    },
  });
  if (!m || m.role === "OWNER" || m.userId === t.user.id) notFound();

  const groups = await db.permissionGroup.findMany({
    where: { barbershopId: t.barbershopId },
    orderBy: { name: "asc" },
    include: { permissions: { include: { permission: { select: { code: true } } } } },
  });

  const memberGroupIds = new Set(m.groups.map((g) => g.groupId));
  const fromGroups = new Set(
    groups.filter((g) => memberGroupIds.has(g.id)).flatMap((g) => g.permissions.map((p) => p.permission.code)),
  );
  const overrides = new Map(m.overrides.map((o) => [o.permission.code, o.allow]));

  const modules = [...new Set(PERMISSIONS.map((p) => p.module))];
  const canRemove = t.can("staff.remove");

  return (
    <>
      <Link href={`/b/${slug}/equipe`} className="text-sm text-neutral-400 hover:text-brass-300">
        Voltar para a equipe
      </Link>
      <h1 className="mt-3 font-display text-4xl font-bold">{m.user.name}</h1>
      <p className="text-neutral-400">{m.user.email}</p>

      <ActionForm action={saveMemberAction} submitLabel="Salvar alterações" className="mt-8 grid gap-8">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="membershipId" value={m.id} />

        <fieldset>
          <legend className="text-xl font-semibold">Grupos</legend>
          <p className="mb-3 mt-1 text-sm text-neutral-400">As permissões de todos os grupos marcados se somam.</p>
          <div className="grid gap-2">
            {groups.map((g) => (
              <label key={g.id} className="flex items-center gap-2.5 text-[15px]">
                <input type="checkbox" name="groupIds" value={g.id} defaultChecked={memberGroupIds.has(g.id)} className="size-4 accent-[#D9A441]" />
                {g.name}
              </label>
            ))}
            {groups.length === 0 && <p className="text-neutral-400">Nenhum grupo criado ainda.</p>}
          </div>
        </fieldset>

        <section>
          <h2 className="text-xl font-semibold">Permissões individuais</h2>
          <p className="mb-4 mt-1 max-w-xl text-sm text-neutral-400">
            “Herdar” usa só o que os grupos dão. “Permitir” libera e “Negar” bloqueia, e as duas vencem os grupos.
          </p>
          <div className="grid gap-6">
            {modules.map((mod) => (
              <fieldset key={mod} className="rounded-lg border border-ink-600 p-4">
                <legend className="px-2 text-sm font-semibold capitalize text-brass-300">{mod}</legend>
                <ul className="grid gap-3">
                  {PERMISSIONS.filter((p) => p.module === mod).map((p) => {
                    const o = overrides.get(p.code);
                    const current = o === undefined ? "inherit" : o ? "allow" : "deny";
                    return (
                      <li key={p.code} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[15px]">
                          {p.description}
                          <span className="ml-2 text-xs text-neutral-500">
                            {fromGroups.has(p.code) ? "os grupos permitem" : "os grupos não dão"}
                          </span>
                        </span>
                        <span className="flex gap-4 text-sm">
                          {(
                            [
                              ["inherit", "Herdar"],
                              ["allow", "Permitir"],
                              ["deny", "Negar"],
                            ] as const
                          ).map(([value, label]) => (
                            <label key={value} className="flex items-center gap-1.5">
                              <input type="radio" name={`perm:${p.code}`} value={value} defaultChecked={current === value} className="accent-[#D9A441]" />
                              {label}
                            </label>
                          ))}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            ))}
          </div>
        </section>
      </ActionForm>

      <section className="mt-12 border-t border-ink-700 pt-8">
        <h2 className="text-xl font-semibold">Acesso à barbearia</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <form action={memberStatusAction}>
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="membershipId" value={m.id} />
            <input type="hidden" name="intent" value={m.status === "SUSPENDED" ? "reactivate" : "suspend"} />
            <button className="btn-ghost">{m.status === "SUSPENDED" ? "Reativar acesso" : "Suspender acesso"}</button>
          </form>
          {canRemove && m.status !== "REMOVED" && (
            <form action={memberStatusAction}>
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="membershipId" value={m.id} />
              <input type="hidden" name="intent" value="remove" />
              <button className="btn-ghost border-red-500/50 text-red-300 hover:border-red-400 hover:text-red-200">
                Remover da barbearia
              </button>
            </form>
          )}
        </div>
        <p className="mt-3 text-sm text-neutral-500">
          Remover apaga os grupos e as permissões individuais. Para voltar, a pessoa precisa de um novo convite.
        </p>
      </section>
    </>
  );
}
