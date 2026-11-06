import type { Metadata } from "next";
import { db } from "@/lib/db";
import { formatBRL } from "@/lib/money";
import { requireTenant } from "@/lib/tenant/guard";
import { ACCESS_LABEL } from "@/lib/billing/access";
import { FEATURES } from "@/lib/billing/features";
import { GATEWAY_STATUS_LABEL, firstDueDate, formatDocument } from "@/lib/billing/gateway";
import { LIMIT_MESSAGES, usageOf } from "@/server/billing";
import { getGateway } from "@/server/payments/gateway";
import { ActionForm } from "@/components/forms/ActionForm";
import { AutoRefresh, PixButton } from "@/components/billing/PixButton";
import { Icon } from "@/components/ui/Icon";
import {
  cancelSubscriptionAction,
  changeOwnPlanAction,
  pixCodeAction,
  requestPlanAction,
  simulatePaymentAction,
  startSubscriptionAction,
} from "./actions";

export const metadata: Metadata = { title: "Plano e assinatura" };

const fmt = (d: Date | null | undefined) => (d ? d.toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");
const METHOD = { CASH: "Dinheiro", PIX: "Pix", DEBIT_CARD: "Débito", CREDIT_CARD: "Cartão", OTHER: "Boleto/outro" } as const;

function Meter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const full = limit !== null && used >= limit;
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className={`tabular-nums ${full ? "text-red-300" : "text-neutral-300"}`}>
          {used} {limit === null ? "(ilimitado)" : `de ${limit}`}
        </span>
      </div>
      {limit !== null && (
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit}>
          <div className={`h-full ${full ? "bg-red-400" : "bg-brass"}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

function Notice({ tone, children }: { tone: "ok" | "error"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "ok" ? "status" : "alert"}
      className={`mt-6 rounded-md border px-3.5 py-2.5 text-sm ${tone === "ok" ? "border-brass/40 bg-brass/10 text-brass-300" : "border-red-500/40 bg-red-500/10 text-red-300"}`}
    >
      {children}
    </p>
  );
}

export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ bloqueado?: string; limite?: string; pedido?: string; plano?: string; assinatura?: string; cancelada?: string; pago?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const t = await requireTenant(slug, "billing.view");
  const plan = t.plan;
  const gw = getGateway();
  const isOwner = t.membership?.role === "OWNER" || t.user.isPlatformAdmin;

  const [usage, plans, invoices, sub] = await Promise.all([
    usageOf(t.barbershopId, t.shop.timezone),
    db.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    db.subscriptionInvoice.findMany({
      where: { barbershopId: t.barbershopId },
      orderBy: [{ createdAt: "desc" }],
      take: 36,
      include: { plan: { select: { name: true } } },
    }),
    db.subscription.findUnique({ where: { barbershopId: t.barbershopId } }),
  ]);
  const open = invoices.filter((i) => i.status === "OPEN").sort((a, b) => +(a.dueDate ?? 0) - +(b.dueDate ?? 0));
  const history = invoices.filter((i) => i.status !== "OPEN");
  const automatic = !!sub?.gatewaySubscriptionId;
  const canSubscribe = !!gw && !automatic && isOwner;
  const chosen = plans.find((p) => p.id === sp.plano) ?? plans.find((p) => p.id === plan?.id) ?? plans[0];
  const limitMsg = sp.limite && Object.hasOwn(LIMIT_MESSAGES, sp.limite) ? LIMIT_MESSAGES[sp.limite as keyof typeof LIMIT_MESSAGES] : null;
  const refreshKey = `${open.length}:${sub?.currentPeriodEnd?.toISOString() ?? ""}`;

  return (
    <>
      {open.length > 0 && <AutoRefresh slug={slug} initial={refreshKey} />}
      <h1 className="font-display text-4xl font-bold">Plano e assinatura</h1>

      {sp.bloqueado && <Notice tone="error">Essa ação não está disponível: a barbearia está em modo somente consulta até a assinatura ser regularizada.</Notice>}
      {limitMsg && <Notice tone="error">{limitMsg}</Notice>}
      {sp.pedido === "ok" && <Notice tone="ok">Pedido enviado. A equipe do BarberMarker vai entrar em contato para combinar a cobrança.</Notice>}
      {sp.pedido === "limite" && <Notice tone="error">Você já fez vários pedidos há pouco. Aguarde o contato da equipe.</Notice>}
      {sp.assinatura === "ok" && <Notice tone="ok">Cobrança automática ativada. A fatura aparece abaixo: pague por Pix, boleto ou cartão.</Notice>}
      {sp.cancelada && <Notice tone="ok">Assinatura cancelada. Nada mais será cobrado e o acesso continua até o fim do período já pago.</Notice>}
      {sp.pago && <Notice tone="ok">Pagamento simulado (modo de teste). Assinatura atualizada.</Notice>}

      <section className="mt-8 grid gap-6 rounded-2xl border border-ink-600 bg-ink-800 p-6 md:grid-cols-2">
        <div>
          <p className="text-sm text-neutral-400">Plano atual</p>
          <p className="mt-1 font-display text-3xl font-bold">{plan?.name ?? "Sem plano"}</p>
          {plan && <p className="text-neutral-300">{formatBRL(plan.priceCents)} por mês</p>}
          <p className="mt-4 text-sm text-neutral-400">Situação</p>
          <p className={`font-semibold ${t.access.writable ? "text-brass-300" : "text-red-300"}`}>{ACCESS_LABEL[t.access.state]}</p>
          {t.access.until && (
            <p className="text-sm text-neutral-400">
              {t.access.state === "trial" ? "Teste até" : t.access.state === "grace" ? "Carência até" : "Pago até"} {fmt(t.access.until)}
            </p>
          )}
          {gw && (
            <p className="mt-4 flex items-center gap-2 text-sm">
              <span className={`h-2 w-2 rounded-full ${automatic ? "bg-emerald-400" : "bg-neutral-500"}`} />
              {automatic
                ? `Cobrança automática ativa (${gw.label})`
                : sub?.cancelAtPeriodEnd
                  ? "Cancelada: sem novas cobranças"
                  : "Cobrança automática desligada"}
            </p>
          )}
          {automatic && sub?.billingDocument && (
            <p className="text-xs text-neutral-500">
              Em nome de {formatDocument(sub.billingDocument)} · faturas para {sub.billingEmail}
            </p>
          )}
        </div>
        <div className="grid content-start gap-4">
          <Meter label="Profissionais (inclui convites pendentes)" used={usage.professionals} limit={plan?.maxProfessionals ?? null} />
          <Meter label="Agendamentos neste mês" used={usage.appointments} limit={plan?.maxAppointmentsPerMonth ?? null} />
          <Meter label="Produtos ativos" used={usage.products} limit={plan?.maxProducts ?? null} />
        </div>
      </section>

      {open.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xl font-semibold">Faturas em aberto</h2>
          <ul className="mt-3 grid gap-3">
            {open.map((i) => {
              const overdue = i.gatewayStatus === "OVERDUE";
              return (
                <li key={i.id} className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 ${overdue ? "border-red-500/50 bg-red-500/5" : "border-brass/40 bg-brass/5"}`}>
                  <div>
                    <p className="font-display text-3xl font-bold">{formatBRL(i.amountCents)}</p>
                    <p className="text-sm text-neutral-300">
                      Plano {i.plan.name} · vence em {fmt(i.dueDate)}
                      <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${overdue ? "bg-red-500/20 text-red-300" : "bg-ink-700 text-neutral-300"}`}>
                        {GATEWAY_STATUS_LABEL[i.gatewayStatus ?? ""] ?? "Em aberto"}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-neutral-500">Pode pagar antes do vencimento: os dias pagos não se perdem.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <PixButton load={pixCodeAction.bind(null, slug, i.id)} amount={formatBRL(i.amountCents)} />
                    {i.invoiceUrl && (
                      <a href={i.invoiceUrl} target="_blank" rel="noopener noreferrer" className="btn-primary gap-2">
                        Pagar (Pix, boleto ou cartão) <Icon name="external" size={15} />
                      </a>
                    )}
                    {gw?.name === "fake" && isOwner && (
                      <form action={simulatePaymentAction}>
                        <input type="hidden" name="slug" value={slug} />
                        <input type="hidden" name="invoiceId" value={i.id} />
                        <button className="btn-primary">Simular pagamento (teste)</button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {canSubscribe && chosen && (
        <section id="assinar" className="mt-8 scroll-mt-24 rounded-2xl border border-brass/40 bg-gradient-to-br from-brass/10 to-transparent p-6">
          <h2 className="text-xl font-semibold">{sub?.cancelAtPeriodEnd ? "Reativar a assinatura" : "Ativar cobrança automática"}</h2>
          <p className="mt-1 max-w-2xl text-sm text-neutral-300">
            Todo mês sai uma fatura que você paga por <strong>Pix, boleto ou cartão de crédito</strong> na página segura do {gw!.name === "asaas" ? "Asaas" : "gateway (aqui, modo de teste)"}.
            No cartão, as próximas são cobradas sozinhas. Nada é cobrado antes do fim do seu teste ou do período já pago.
          </p>
          <ActionForm action={startSubscriptionAction} submitLabel="Ativar e gerar a fatura" pendingLabel="Ativando…" className="mt-5 grid max-w-2xl gap-4">
            <input type="hidden" name="slug" value={slug} />
            <fieldset>
              <legend className="mb-2 text-sm text-neutral-300">Plano</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {plans.map((p) => (
                  <label key={p.id} className="cursor-pointer">
                    <input type="radio" name="planId" value={p.id} defaultChecked={p.id === chosen.id} className="peer sr-only" />
                    <span className="block rounded-xl border border-ink-600 p-3 transition-colors peer-checked:border-brass peer-checked:bg-brass/10 peer-focus-visible:ring-2 peer-focus-visible:ring-brass">
                      <span className="block font-semibold">{p.name}</span>
                      <span className="text-sm text-neutral-400">{formatBRL(p.priceCents)}/mês</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="document" className="mb-1.5 block text-sm text-neutral-300">CPF ou CNPJ de quem paga</label>
                <input id="document" name="document" inputMode="numeric" required defaultValue={sub?.billingDocument ?? t.shop.document ?? ""} className="field" placeholder="000.000.000-00" />
              </div>
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm text-neutral-300">E-mail para receber as faturas</label>
                <input id="email" name="email" type="email" required defaultValue={sub?.billingEmail ?? t.user.email} className="field" />
              </div>
            </div>
            <p className="text-sm text-neutral-400">
              Primeira fatura com vencimento em <strong className="text-bone">{fmt(new Date(`${sub ? firstDueDate(sub) : new Date().toISOString().slice(0, 10)}T00:00:00Z`))}</strong>, depois todo mês.
            </p>
            <label className="flex items-start gap-3 text-sm text-neutral-300">
              <input type="checkbox" name="terms" className="mt-0.5 h-4 w-4 accent-[#D9A441]" />
              Entendi: a assinatura renova todo mês até eu cancelar aqui mesmo, e cancelar mantém o acesso até o fim do período pago.
            </label>
          </ActionForm>
        </section>
      )}

      <section className="mt-10">
        <h2 className="text-xl font-semibold">Planos</h2>
        <p className="mt-1 text-sm text-neutral-400">
          {automatic
            ? "A troca vale na hora; o novo valor entra na próxima fatura. Rebaixar não apaga nada: só impede cadastrar além do novo limite."
            : gw
              ? "Escolha um plano e ative a cobrança automática logo acima."
              : "A troca é feita pela equipe do BarberMarker depois de combinar a cobrança. Rebaixar não apaga nada: só impede cadastrar além do novo limite."}
        </p>
        <ul className="mt-4 grid gap-3 md:grid-cols-3">
          {plans.map((p) => {
            const current = p.id === plan?.id;
            return (
              <li key={p.id} className={`flex flex-col rounded-2xl border p-5 ${current ? "border-brass bg-brass/5" : "border-ink-600"}`}>
                <p className="text-lg font-semibold">{p.name}</p>
                <p className="font-display text-2xl font-bold">
                  {formatBRL(p.priceCents)}
                  <span className="text-sm font-normal text-neutral-400">/mês</span>
                </p>
                {p.description && <p className="mt-1 text-sm text-neutral-400">{p.description}</p>}
                <ul className="mt-3 grid gap-1 text-sm text-neutral-300">
                  <li>{p.maxProfessionals === null ? "Profissionais ilimitados" : `Até ${p.maxProfessionals} profissionais`}</li>
                  <li>{p.maxAppointmentsPerMonth === null ? "Agendamentos ilimitados" : `Até ${p.maxAppointmentsPerMonth} agendamentos/mês`}</li>
                  <li>{p.maxProducts === null ? "Produtos ilimitados" : `Até ${p.maxProducts} produtos`}</li>
                  {FEATURES.map((f) => (
                    <li key={f.code} className={p.features.includes(f.code) ? "" : "text-neutral-600 line-through"}>{f.label}</li>
                  ))}
                </ul>
                <div className="mt-auto pt-4">
                  {current ? (
                    <p className="text-sm text-brass-300">Plano atual</p>
                  ) : !isOwner ? null : automatic ? (
                    <ActionForm action={changeOwnPlanAction} submitLabel={`Mudar para ${p.name}`} pendingLabel="Trocando…" className="grid gap-2 [&>button]:w-full">
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="planId" value={p.id} />
                    </ActionForm>
                  ) : canSubscribe ? (
                    <a href={`/b/${slug}/plano?plano=${p.id}#assinar`} className="btn-ghost w-full">Escolher este plano</a>
                  ) : (
                    <form action={requestPlanAction}>
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="planId" value={p.id} />
                      <button className="btn-ghost w-full">Pedir este plano</button>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">Histórico de pagamentos</h2>
        {history.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-ink-600 p-5 text-neutral-400">Nenhum pagamento ainda.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-neutral-400">
                <tr>
                  <th className="py-2 pr-4 font-normal">Pago em</th>
                  <th className="py-2 pr-4 font-normal">Plano</th>
                  <th className="py-2 pr-4 font-normal">Período</th>
                  <th className="py-2 pr-4 font-normal">Forma</th>
                  <th className="py-2 text-right font-normal">Valor</th>
                </tr>
              </thead>
              <tbody>
                {history.map((i) => (
                  <tr key={i.id} className={`border-t border-ink-700 ${i.status === "VOID" ? "text-neutral-500" : ""}`}>
                    <td className="py-2 pr-4">{i.status === "VOID" ? GATEWAY_STATUS_LABEL[i.gatewayStatus ?? ""] ?? "Cancelada" : fmt(i.paidAt)}</td>
                    <td className="py-2 pr-4">{i.plan.name}</td>
                    <td className="py-2 pr-4">{i.periodStart ? `${fmt(i.periodStart)} a ${fmt(i.periodEnd)}` : "—"}</td>
                    <td className="py-2 pr-4">{i.method ? METHOD[i.method] : "—"}</td>
                    <td className={`py-2 text-right tabular-nums ${i.status === "VOID" ? "line-through" : ""}`}>{formatBRL(i.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {automatic && isOwner && (
        <section className="mt-12 rounded-2xl border border-red-500/30 p-6">
          <h2 className="text-lg font-semibold">Cancelar assinatura</h2>
          <p className="mt-1 max-w-2xl text-sm text-neutral-400">
            Para de cobrar a partir de agora. Faturas em aberto deixam de valer. O acesso continua até{" "}
            {fmt(t.access.until)}; depois a barbearia fica só para consulta (os dados não são apagados). Dá para reativar quando quiser.
          </p>
          <ActionForm action={cancelSubscriptionAction} submitLabel="Cancelar assinatura" pendingLabel="Cancelando…" className="mt-4 grid gap-3 [&>button]:bg-red-500 [&>button]:text-white hover:[&>button]:bg-red-400">
            <input type="hidden" name="slug" value={slug} />
            <label className="flex items-center gap-3 text-sm text-neutral-300">
              <input type="checkbox" name="confirm" className="h-4 w-4 accent-red-500" /> Quero cancelar a cobrança automática
            </label>
          </ActionForm>
        </section>
      )}
    </>
  );
}
