import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { centsToInput, formatBRL } from "@/lib/money";
import { ActionForm } from "@/components/forms/ActionForm";
import { Field } from "@/components/forms/Field";
import { createServiceAction, saveServiceAction, toggleServiceAction } from "./actions";

export const metadata: Metadata = { title: "Serviços" };

type Pro = { id: string; name: string };

function ServiceFields({
  idPrefix,
  pros,
  values,
}: {
  idPrefix: string;
  pros: Pro[];
  values?: { name: string; description: string | null; category: string | null; priceCents: number; durationMinutes: number; proIds: Set<string> };
}) {
  const id = (n: string) => `${idPrefix}-${n}`;
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Nome" name={id("name")}>
          <input id={id("name")} name="name" defaultValue={values?.name} required className="field" />
        </Field>
        <Field label="Categoria (opcional)" name={id("category")}>
          <input id={id("category")} name="category" defaultValue={values?.category ?? ""} placeholder="Cabelo, barba…" className="field" />
        </Field>
        <Field label="Preço (R$)" name={id("price")}>
          <input id={id("price")} name="price" inputMode="decimal" defaultValue={values ? centsToInput(values.priceCents) : ""} placeholder="45,00" required className="field" />
        </Field>
        <Field label="Duração (minutos)" name={id("duration")}>
          <input id={id("duration")} name="duration" type="number" min={5} max={480} step={5} defaultValue={values?.durationMinutes ?? 30} required className="field" />
        </Field>
      </div>
      <Field label="Descrição (opcional)" name={id("description")}>
        <textarea id={id("description")} name="description" rows={2} defaultValue={values?.description ?? ""} className="field" />
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm text-neutral-300">Quem faz este serviço</legend>
        {pros.length === 0 ? (
          <p className="text-sm text-neutral-500">Ninguém ativo na equipe ainda.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {pros.map((p) => (
              <label key={p.id} className="flex items-center gap-2.5 text-[15px]">
                <input type="checkbox" name="professionalIds" value={p.id} defaultChecked={values?.proIds.has(p.id)} className="size-4 accent-[#D9A441]" />
                {p.name}
              </label>
            ))}
          </div>
        )}
      </fieldset>
    </>
  );
}

export default async function ServicesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await requireTenant(slug, "services.manage");

  const [services, members] = await Promise.all([
    db.service.findMany({
      where: { barbershopId: t.barbershopId },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: { professionals: { select: { membershipId: true } } },
    }),
    db.membership.findMany({
      where: { barbershopId: t.barbershopId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      select: { id: true, displayName: true, user: { select: { name: true } } },
    }),
  ]);
  const pros: Pro[] = members.map((m) => ({ id: m.id, name: m.displayName ?? m.user.name }));

  return (
    <>
      <h1 className="font-display text-4xl font-bold">Serviços</h1>
      <p className="mt-2 max-w-xl text-neutral-400">
        O cliente só vê serviços ativos que tenham pelo menos um profissional marcado. Mudar preço ou duração não altera
        agendamentos já feitos.
      </p>

      <ul className="mt-8 grid gap-3">
        {services.map((s) => (
          <li key={s.id}>
            <details className="rounded-lg border border-ink-600 bg-ink-800">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-4">
                <span className={s.active ? "font-semibold" : "font-semibold text-neutral-500 line-through"}>{s.name}</span>
                <span className="text-sm text-neutral-400">
                  {formatBRL(s.priceCents)} · {s.durationMinutes} min · {s.professionals.length} profissionais
                </span>
              </summary>
              <div className="border-t border-ink-700 p-5">
                <ActionForm action={saveServiceAction} submitLabel="Salvar serviço" className="grid gap-5">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="serviceId" value={s.id} />
                  <ServiceFields
                    idPrefix={s.id}
                    pros={pros}
                    values={{ ...s, proIds: new Set(s.professionals.map((p) => p.membershipId)) }}
                  />
                </ActionForm>
                <form action={toggleServiceAction} className="mt-5">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="serviceId" value={s.id} />
                  <button className="btn-ghost">{s.active ? "Desativar serviço" : "Reativar serviço"}</button>
                </form>
              </div>
            </details>
          </li>
        ))}
        {services.length === 0 && (
          <li className="rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">
            Nenhum serviço ainda. Cadastre o primeiro abaixo, como “Corte masculino”.
          </li>
        )}
      </ul>

      <section className="mt-10 rounded-lg border border-ink-600 bg-ink-800 p-6">
        <h2 className="text-xl font-semibold">Novo serviço</h2>
        <ActionForm action={createServiceAction} submitLabel="Criar serviço" pendingLabel="Criando…" className="mt-5 grid gap-5">
          <input type="hidden" name="slug" value={slug} />
          <ServiceFields idPrefix="new" pros={pros} />
        </ActionForm>
      </section>
    </>
  );
}
