import type { Metadata } from "next";
import Link from "next/link";
import type { Plan } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { FEATURES } from "@/lib/billing/features";
import { centsToInput, formatBRL } from "@/lib/money";
import { ActionForm } from "@/components/forms/ActionForm";
import { savePlanAction } from "../billing-actions";

export const metadata: Metadata = { title: "Planos" };

function PlanFields({ plan }: { plan?: Plan & { _count?: { subscriptions: number } } }) {
  const k = plan?.id ?? "new";
  const lim = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  return (
    <>
      {plan && <input type="hidden" name="planId" value={plan.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`name-${k}`} className="mb-1.5 block text-sm text-neutral-300">Nome</label>
          <input id={`name-${k}`} name="name" defaultValue={plan?.name} required className="field" />
        </div>
        <div>
          <label htmlFor={`code-${k}`} className="mb-1.5 block text-sm text-neutral-300">Código</label>
          <input id={`code-${k}`} name="code" defaultValue={plan?.code} required className="field" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`desc-${k}`} className="mb-1.5 block text-sm text-neutral-300">Descrição</label>
          <input id={`desc-${k}`} name="description" defaultValue={plan?.description ?? ""} className="field" />
        </div>
        <div>
          <label htmlFor={`price-${k}`} className="mb-1.5 block text-sm text-neutral-300">Preço mensal (R$)</label>
          <input id={`price-${k}`} name="price" inputMode="decimal" defaultValue={plan ? centsToInput(plan.priceCents) : ""} required className="field" />
        </div>
        <div>
          <label htmlFor={`order-${k}`} className="mb-1.5 block text-sm text-neutral-300">Ordem na lista</label>
          <input id={`order-${k}`} name="sortOrder" type="number" min={0} defaultValue={plan?.sortOrder ?? 0} className="field" />
        </div>
        <div>
          <label htmlFor={`mp-${k}`} className="mb-1.5 block text-sm text-neutral-300">Máx. profissionais (vazio = ilimitado)</label>
          <input id={`mp-${k}`} name="maxProfessionals" type="number" min={1} defaultValue={lim(plan?.maxProfessionals)} className="field" />
        </div>
        <div>
          <label htmlFor={`ma-${k}`} className="mb-1.5 block text-sm text-neutral-300">Máx. agendamentos por mês</label>
          <input id={`ma-${k}`} name="maxAppointmentsPerMonth" type="number" min={1} defaultValue={lim(plan?.maxAppointmentsPerMonth)} className="field" />
        </div>
        <div>
          <label htmlFor={`mpr-${k}`} className="mb-1.5 block text-sm text-neutral-300">Máx. produtos ativos</label>
          <input id={`mpr-${k}`} name="maxProducts" type="number" min={1} defaultValue={lim(plan?.maxProducts)} className="field" />
        </div>
      </div>
      <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
        <legend className="mb-2 text-sm text-neutral-300">Recursos</legend>
        {FEATURES.map((f) => (
          <label key={f.code} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="features" value={f.code} defaultChecked={plan ? plan.features.includes(f.code) : true} className="h-4 w-4 accent-[#D9A441]" />
            {f.label}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="active" defaultChecked={plan?.active ?? true} className="h-4 w-4 accent-[#D9A441]" />
          Ativo (aparece para escolha)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isDefault" defaultChecked={plan?.isDefault ?? false} className="h-4 w-4 accent-[#D9A441]" />
          Padrão do período de teste
        </label>
      </div>
    </>
  );
}

export default async function PlansPage() {
  await requirePlatformAdmin();
  const plans = await db.plan.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { subscriptions: true } } } });

  return (
    <div className="mx-auto max-w-4xl">
      
      <h1 className="font-display text-4xl font-bold">Planos</h1>
      <p className="mt-2 text-neutral-400">
        Mudanças valem na hora para todas as assinaturas do plano. Limite menor não apaga nada: só impede cadastrar além dele.
      </p>

      <ul className="mt-8 grid gap-4">
        {plans.map((p) => (
          <li key={p.id} className="rounded-lg border border-ink-600 bg-ink-800 p-6">
            <details>
              <summary className="cursor-pointer list-none">
                <span className="text-lg font-semibold">{p.name}</span>{" "}
                <span className="text-neutral-400">· {formatBRL(p.priceCents)}/mês · {p._count.subscriptions} assinatura(s)</span>
                {p.isDefault && <span className="ml-2 rounded-full bg-brass/15 px-2 py-0.5 text-xs text-brass-300">padrão</span>}
                {!p.active && <span className="ml-2 rounded-full bg-ink-600 px-2 py-0.5 text-xs">inativo</span>}
                <span className="ml-2 text-sm text-brass-300 underline underline-offset-4">Editar</span>
              </summary>
              <div className="mt-5">
                <ActionForm action={savePlanAction} submitLabel="Salvar plano">
                  <PlanFields plan={p} />
                </ActionForm>
              </div>
            </details>
          </li>
        ))}
      </ul>

      <section className="mt-10 rounded-lg border border-ink-600 p-6">
        <h2 className="text-xl font-semibold">Novo plano</h2>
        <div className="mt-5">
          <ActionForm action={savePlanAction} submitLabel="Criar plano" pendingLabel="Criando…">
            <PlanFields />
          </ActionForm>
        </div>
      </section>
    </div>
  );
}
