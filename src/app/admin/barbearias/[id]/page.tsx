import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { ACCESS_LABEL, accessOf } from "@/lib/billing/access";
import { centsToInput, formatBRL } from "@/lib/money";
import { ActionForm } from "@/components/forms/ActionForm";
import { usageOf } from "@/server/billing";
import { changePlanAction, extendTrialAction, registerPaymentAction, setCanceledAction, syncGatewayAction } from "../../billing-actions";
import { GATEWAY_STATUS_LABEL, formatDocument } from "@/lib/billing/gateway";
import { getGateway } from "@/server/payments/gateway";

export const metadata: Metadata = { title: "Assinatura" };

const fmt = (d: Date | null | undefined) => (d ? d.toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");
const METHODS = [
  ["PIX", "Pix"],
  ["CREDIT_CARD", "Crédito"],
  ["DEBIT_CARD", "Débito"],
  ["CASH", "Dinheiro"],
  ["OTHER", "Outro"],
] as const;

export default async function AdminShopPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;

  const shop = await db.barbershop.findUnique({
    where: { id },
    include: { subscription: { include: { plan: true } } },
  });
  if (!shop) notFound();
  const sub = shop.subscription;

  const [plans, invoices, usage] = await Promise.all([
    db.plan.findMany({ orderBy: { sortOrder: "asc" } }),
    db.subscriptionInvoice.findMany({ where: { barbershopId: id }, orderBy: { createdAt: "desc" }, take: 50, include: { plan: { select: { name: true } } } }),
    usageOf(id, shop.timezone),
  ]);
  const access = accessOf(sub);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/admin/barbearias" className="text-sm text-brass-300 underline underline-offset-4">Voltar às barbearias</Link>
      <h1 className="mt-4 font-display text-4xl font-bold">{shop.name}</h1>
      <p className="mt-1 text-neutral-400">
        /{shop.slug} · <Link href={`/b/${shop.slug}`} className="underline underline-offset-4">abrir barbearia</Link>
      </p>

      <section className="mt-8 grid gap-4 rounded-lg border border-ink-600 bg-ink-800 p-6 sm:grid-cols-3">
        <div>
          <p className="text-sm text-neutral-400">Plano</p>
          <p className="text-lg font-semibold">{sub?.plan.name ?? "Sem assinatura"}</p>
          {sub && <p className="text-sm text-neutral-400">{formatBRL(sub.plan.priceCents)}/mês</p>}
        </div>
        <div>
          <p className="text-sm text-neutral-400">Situação</p>
          <p className={`text-lg font-semibold ${access.writable ? "text-brass-300" : "text-red-300"}`}>{ACCESS_LABEL[access.state]}</p>
          <p className="text-sm text-neutral-400">
            {sub?.status === "CANCELED" ? `Cancelada em ${fmt(sub.canceledAt)}` : `Teste até ${fmt(sub?.trialEndsAt)} · Pago até ${fmt(sub?.currentPeriodEnd)}`}
          </p>
        </div>
        <div className="text-sm text-neutral-300">
          <p className="text-neutral-400">Uso</p>
          <p>{usage.members} na equipe + {usage.pendingInvites} convite(s)</p>
          <p>{usage.appointments} agendamentos no mês</p>
          <p>{usage.products} produtos ativos</p>
        </div>
      </section>

      {sub && (
        <section className="mt-6 rounded-lg border border-ink-600 p-5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Cobrança automática</h2>
            {sub.gatewaySubscriptionId && getGateway()?.name === "asaas" && (
              <ActionForm action={syncGatewayAction} submitLabel="Sincronizar com o Asaas" pendingLabel="Sincronizando…" className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="barbershopId" value={id} />
              </ActionForm>
            )}
          </div>
          {sub.gatewaySubscriptionId ? (
            <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
              <div><dt className="inline text-neutral-500">Gateway: </dt><dd className="inline">{sub.gateway}</dd></div>
              <div><dt className="inline text-neutral-500">Documento: </dt><dd className="inline">{sub.billingDocument ? formatDocument(sub.billingDocument) : "—"}</dd></div>
              <div><dt className="inline text-neutral-500">Cliente: </dt><dd className="inline font-mono text-xs">{sub.gatewayCustomerId}</dd></div>
              <div><dt className="inline text-neutral-500">Assinatura: </dt><dd className="inline font-mono text-xs">{sub.gatewaySubscriptionId}</dd></div>
              <div><dt className="inline text-neutral-500">E-mail das faturas: </dt><dd className="inline">{sub.billingEmail}</dd></div>
            </dl>
          ) : (
            <p className="mt-2 text-neutral-400">
              {sub.cancelAtPeriodEnd ? "Cancelada pelo proprietário: vale até o fim do período pago, sem carência." : "Desligada: cobrança manual (registre os pagamentos abaixo)."}
            </p>
          )}
          {sub.gatewaySubscriptionId && (
            <p className="mt-3 text-xs text-amber-300/80">
              Com cobrança automática ativa, registrar pagamento manual também estende o período, mas o gateway continua cobrando. Use só para acertos.
            </p>
          )}
        </section>
      )}

      {sub && (
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <section className="rounded-lg border border-ink-600 p-6">
            <h2 className="text-lg font-semibold">Registrar pagamento</h2>
            <p className="mt-1 text-sm text-neutral-400">Estende o período a partir do maior entre hoje, o fim do teste e o fim já pago.</p>
            <div className="mt-4">
              <ActionForm action={registerPaymentAction} submitLabel="Registrar pagamento">
                <input type="hidden" name="barbershopId" value={id} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="months" className="mb-1.5 block text-sm text-neutral-300">Meses</label>
                    <input id="months" name="months" type="number" min={1} max={24} defaultValue={1} className="field" />
                  </div>
                  <div>
                    <label htmlFor="amount" className="mb-1.5 block text-sm text-neutral-300">Valor recebido (R$)</label>
                    <input id="amount" name="amount" inputMode="decimal" defaultValue={centsToInput(sub.plan.priceCents)} className="field" />
                  </div>
                  <div>
                    <label htmlFor="method" className="mb-1.5 block text-sm text-neutral-300">Forma</label>
                    <select id="method" name="method" className="field" defaultValue="PIX">
                      {METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="reference" className="mb-1.5 block text-sm text-neutral-300">Referência (opcional)</label>
                    <input id="reference" name="reference" placeholder="ID do Pix, nota…" className="field" />
                  </div>
                </div>
              </ActionForm>
            </div>
          </section>

          <div className="grid content-start gap-6">
            <section className="rounded-lg border border-ink-600 p-6">
              <h2 className="text-lg font-semibold">Trocar plano</h2>
              <div className="mt-4">
                <ActionForm action={changePlanAction} submitLabel="Trocar plano">
                  <input type="hidden" name="barbershopId" value={id} />
                  <select name="planId" aria-label="Plano" defaultValue={sub.planId} className="field">
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {formatBRL(p.priceCents)}{p.active ? "" : " (inativo)"}
                      </option>
                    ))}
                  </select>
                </ActionForm>
              </div>
            </section>

            {sub.status === "TRIALING" && (
              <section className="rounded-lg border border-ink-600 p-6">
                <h2 className="text-lg font-semibold">Estender teste</h2>
                <div className="mt-4">
                  <ActionForm action={extendTrialAction} submitLabel="Estender">
                    <input type="hidden" name="barbershopId" value={id} />
                    <label htmlFor="days" className="block text-sm text-neutral-300">Dias a mais</label>
                    <input id="days" name="days" type="number" min={1} max={90} defaultValue={7} className="field" />
                  </ActionForm>
                </div>
              </section>
            )}

            <section className="rounded-lg border border-ink-600 p-6">
              <h2 className="text-lg font-semibold">{sub.status === "CANCELED" ? "Reativar" : "Cancelar assinatura"}</h2>
              <p className="mt-1 text-sm text-neutral-400">
                {sub.status === "CANCELED"
                  ? "Volta a valer o teste ou o período já pago."
                  : "A barbearia fica só para consulta na hora. Os dados não são apagados."}
              </p>
              <form action={setCanceledAction} className="mt-4">
                <input type="hidden" name="barbershopId" value={id} />
                <input type="hidden" name="cancel" value={sub.status === "CANCELED" ? "0" : "1"} />
                <button className={sub.status === "CANCELED" ? "btn-primary" : "btn-ghost border-red-500/50 text-red-300"}>
                  {sub.status === "CANCELED" ? "Reativar assinatura" : "Cancelar assinatura"}
                </button>
              </form>
            </section>
          </div>
        </div>
      )}

      <section className="mt-10">
        <h2 className="text-xl font-semibold">Pagamentos</h2>
        {invoices.length === 0 ? (
          <p className="mt-3 text-neutral-400">Nenhum pagamento registrado.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap justify-between gap-2 rounded-md border border-ink-700 px-4 py-3 text-sm">
                <span>
                  {i.status === "PAID" ? `${fmt(i.paidAt)} · ` : ""}
                  {i.plan.name}
                  {i.periodStart ? ` · ${fmt(i.periodStart)} a ${fmt(i.periodEnd)}` : i.dueDate ? ` · vence ${fmt(i.dueDate)}` : ""}
                  {i.gatewayPaymentId ? ` · ${i.gatewayPaymentId}` : i.reference ? ` · ${i.reference}` : ""}
                  <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${i.status === "PAID" ? "bg-emerald-500/15 text-emerald-300" : i.status === "VOID" ? "bg-ink-600 text-neutral-400" : "bg-amber-500/15 text-amber-300"}`}>
                    {i.status === "PAID" ? "paga" : GATEWAY_STATUS_LABEL[i.gatewayStatus ?? ""] ?? (i.status === "VOID" ? "cancelada" : "em aberto")}
                  </span>
                </span>
                <span className="tabular-nums">{formatBRL(i.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
