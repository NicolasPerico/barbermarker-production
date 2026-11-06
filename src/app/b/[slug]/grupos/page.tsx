import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { PERMISSIONS } from "@/lib/permissions/catalog";
import { ActionForm } from "@/components/forms/ActionForm";
import { Field } from "@/components/forms/Field";
import { createGroupAction, deleteGroupAction, saveGroupAction } from "./actions";

export const metadata: Metadata = { title: "Grupos" };

export default async function GroupsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await requireTenant(slug, "groups.manage");

  const groups = await db.permissionGroup.findMany({
    where: { barbershopId: t.barbershopId },
    orderBy: { name: "asc" },
    include: {
      permissions: { include: { permission: { select: { code: true } } } },
      _count: { select: { members: true } },
    },
  });
  const modules = [...new Set(PERMISSIONS.map((p) => p.module))];

  // Checkboxes de permissões. Quem não tem uma permissão não consegue marcá-la como nova (o servidor também confere).
  const PermissionBoxes = ({ checked }: { checked: Set<string> }) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {modules.map((mod) => (
        <fieldset key={mod}>
          <legend className="mb-1.5 text-sm font-semibold capitalize text-brass-300">{mod}</legend>
          <div className="grid gap-1.5">
            {PERMISSIONS.filter((p) => p.module === mod).map((p) => {
              const isChecked = checked.has(p.code);
              return (
                <label key={p.code} className="flex items-center gap-2.5 text-[15px]">
                  <input
                    type="checkbox"
                    name="codes"
                    value={p.code}
                    defaultChecked={isChecked}
                    disabled={!isChecked && !t.can(p.code)}
                    className="size-4 accent-[#D9A441]"
                  />
                  {p.description}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );

  return (
    <>
      <h1 className="font-display text-4xl font-bold">Grupos de permissões</h1>
      <p className="mt-2 max-w-xl text-neutral-400">
        Um grupo reúne permissões para dar de uma vez. Cada pessoa pode estar em vários grupos.
      </p>

      <ul className="mt-8 grid gap-3">
        {groups.map((g) => (
          <li key={g.id}>
            <details className="rounded-lg border border-ink-600 bg-ink-800">
              <summary className="flex cursor-pointer items-center justify-between gap-3 px-5 py-4">
                <span className="font-semibold">{g.name}</span>
                <span className="text-sm text-neutral-400">
                  {g.permissions.length} permissões · {g._count.members} pessoas
                </span>
              </summary>
              <div className="border-t border-ink-700 p-5">
                <ActionForm action={saveGroupAction} submitLabel="Salvar grupo" className="grid gap-5">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="groupId" value={g.id} />
                  <Field label="Nome" name={`name-${g.id}`}>
                    <input id={`name-${g.id}`} name="name" defaultValue={g.name} required className="field max-w-sm" />
                  </Field>
                  <Field label="Descrição" name={`description-${g.id}`}>
                    <input id={`description-${g.id}`} name="description" defaultValue={g.description ?? ""} className="field max-w-lg" />
                  </Field>
                  <PermissionBoxes checked={new Set(g.permissions.map((p) => p.permission.code))} />
                </ActionForm>
                <form action={deleteGroupAction} className="mt-5">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="groupId" value={g.id} />
                  <button className="btn-ghost border-red-500/50 text-red-300 hover:border-red-400 hover:text-red-200">
                    Apagar grupo
                  </button>
                </form>
              </div>
            </details>
          </li>
        ))}
        {groups.length === 0 && (
          <li className="rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">
            Nenhum grupo ainda. Crie o primeiro abaixo.
          </li>
        )}
      </ul>

      <section className="mt-10 rounded-lg border border-ink-600 bg-ink-800 p-6">
        <h2 className="text-xl font-semibold">Novo grupo</h2>
        <ActionForm action={createGroupAction} submitLabel="Criar grupo" pendingLabel="Criando…" className="mt-5 grid gap-5">
          <input type="hidden" name="slug" value={slug} />
          <Field label="Nome" name="name">
            <input id="name" name="name" required className="field max-w-sm" />
          </Field>
          <Field label="Descrição (opcional)" name="description">
            <input id="description" name="description" className="field max-w-lg" />
          </Field>
          <PermissionBoxes checked={new Set()} />
        </ActionForm>
      </section>
    </>
  );
}
