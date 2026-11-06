import type { PaymentMethod, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { addMonths, extendPeriod } from "@/lib/billing/access";
import { dateOnly, firstDueDate, invoiceStateOf } from "@/lib/billing/gateway";
import { formatBRL } from "@/lib/money";
import { changePlan, notifyOwners } from "@/server/billing";
import { kickEmailQueue } from "@/server/email-outbox";
import { notifyUsers } from "@/server/notify";
import { fakePayment, fromAsaasPayment, getGateway, GatewayError, type GatewayPayment } from "./gateway";

type Tx = Prisma.TransactionClient;
type Result = { ok: true; warnings?: string[] } | { ok: false; error: string };

const METHOD: Record<string, PaymentMethod> = { PIX: "PIX", CREDIT_CARD: "CREDIT_CARD", DEBIT_CARD: "DEBIT_CARD" };
const fmtDay = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "UTC" });
const describe = (plan: { name: string }, shop: { name: string }) => `BarberMarker — plano ${plan.name} (${shop.name})`;

function gatewayMessage(e: unknown) {
  if (e instanceof GatewayError) return `O gateway de pagamento recusou: ${e.message}`;
  throw e;
}

async function lockSub(tx: Tx, barbershopId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Subscription" WHERE "barbershopId" = ${barbershopId} FOR UPDATE`;
  return tx.subscription.findUniqueOrThrow({ where: { barbershopId }, include: { plan: true } });
}

// ───────────── Ações do proprietário ─────────────

/** Liga a cobrança automática: cliente + assinatura mensal no gateway. Primeira cobrança no fim do teste/período pago. */
export async function startSubscription(i: {
  barbershopId: string;
  planId: string;
  document: string;
  email: string;
  actorId: string;
  now?: Date;
}): Promise<Result> {
  const gw = getGateway();
  if (!gw) return { ok: false, error: "A cobrança automática não está configurada." };
  const now = i.now ?? new Date();

  const [sub, plan, shop] = await Promise.all([
    db.subscription.findUnique({ where: { barbershopId: i.barbershopId } }),
    db.plan.findFirst({ where: { id: i.planId, active: true } }),
    db.barbershop.findUniqueOrThrow({ where: { id: i.barbershopId }, select: { name: true, phone: true, whatsapp: true } }),
  ]);
  if (!sub) return { ok: false, error: "Assinatura não encontrada." };
  if (!plan) return { ok: false, error: "Plano indisponível." };
  if (sub.gatewaySubscriptionId) return { ok: false, error: "A cobrança automática já está ativa." };

  let created: { id: string; payments: GatewayPayment[] };
  let customerId: string;
  try {
    customerId = await gw.ensureCustomer({
      externalReference: i.barbershopId,
      name: shop.name,
      document: i.document,
      email: i.email,
      phone: shop.whatsapp ?? shop.phone,
    });
    created = await gw.createSubscription({
      customerId,
      amountCents: plan.priceCents,
      nextDueDate: firstDueDate(sub, now),
      description: describe(plan, shop),
      externalReference: i.barbershopId,
    });
  } catch (e) {
    return { ok: false, error: gatewayMessage(e) };
  }

  try {
    await db.$transaction(async (tx) => {
      const locked = await lockSub(tx, i.barbershopId);
      if (locked.gatewaySubscriptionId) throw new AlreadyActive();
      await tx.subscription.update({
        where: { id: locked.id },
        data: {
          planId: plan.id,
          gateway: gw.name,
          gatewayCustomerId: customerId,
          gatewaySubscriptionId: created.id,
          billingDocument: i.document,
          billingEmail: i.email,
          cancelAtPeriodEnd: false,
        },
      });
      await tx.auditLog.create({
        data: {
          barbershopId: i.barbershopId,
          actorId: i.actorId,
          action: "subscription.gateway.start",
          resourceType: "Subscription",
          resourceId: locked.id,
          before: { plan: locked.plan.code },
          after: { plan: plan.code, gateway: gw.name, subscription: created.id },
        },
      });
    });
  } catch (e) {
    // Não deixa assinatura "órfã" cobrando no gateway se o nosso lado falhou.
    await gw.cancelSubscription(created.id).catch(() => undefined);
    if (e instanceof AlreadyActive) return { ok: false, error: "A cobrança automática já está ativa." };
    throw e;
  }

  for (const p of created.payments) await applyGatewayPayment(p, { quiet: true });
  return { ok: true };
}

class AlreadyActive extends Error {}

/** Troca de plano pelo dono. Com cobrança automática, o novo valor vale a partir da próxima fatura. */
export async function changeOwnPlan(barbershopId: string, planId: string, actorId: string): Promise<Result> {
  const [sub, plan, shop] = await Promise.all([
    db.subscription.findUnique({ where: { barbershopId } }),
    db.plan.findFirst({ where: { id: planId, active: true } }),
    db.barbershop.findUniqueOrThrow({ where: { id: barbershopId }, select: { name: true } }),
  ]);
  if (!sub || !plan) return { ok: false, error: "Plano indisponível." };
  if (!sub.gatewaySubscriptionId && sub.status !== "TRIALING") {
    return { ok: false, error: "Ative a cobrança automática para trocar de plano." };
  }
  if (sub.gatewaySubscriptionId) {
    const gw = getGateway();
    if (!gw) return { ok: false, error: "A cobrança automática não está configurada." };
    try {
      await gw.updateSubscription(sub.gatewaySubscriptionId, { amountCents: plan.priceCents, description: describe(plan, shop) });
    } catch (e) {
      return { ok: false, error: gatewayMessage(e) };
    }
    // Faturas ainda abertas passam a ter o novo valor (o gateway também as atualiza).
    await db.subscriptionInvoice.updateMany({
      where: { barbershopId, status: "OPEN", gatewayPaymentId: { not: null } },
      data: { amountCents: plan.priceCents, planId: plan.id },
    });
  }
  const r = await changePlan(barbershopId, plan.id, actorId);
  return r.ok ? { ok: true, warnings: r.warnings } : { ok: false, error: r.error };
}

/** Cancela a cobrança automática. O acesso continua até o fim do que já foi pago (ou do teste), sem carência. */
export async function cancelOwnSubscription(barbershopId: string, actorId: string, by: "owner" | "admin" = "owner"): Promise<Result> {
  const sub = await db.subscription.findUnique({ where: { barbershopId } });
  if (!sub?.gatewaySubscriptionId) return { ok: false, error: "Não há cobrança automática ativa." };
  const gw = getGateway();
  if (gw && gw.name === sub.gateway) {
    try {
      await gw.cancelSubscription(sub.gatewaySubscriptionId);
    } catch (e) {
      return { ok: false, error: gatewayMessage(e) };
    }
  }
  await db.$transaction(async (tx) => {
    const locked = await lockSub(tx, barbershopId);
    await tx.subscription.update({ where: { id: locked.id }, data: { gatewaySubscriptionId: null, cancelAtPeriodEnd: true } });
    // Faturas que ainda não foram pagas deixam de valer (o gateway remove as pendentes junto com a assinatura).
    await tx.subscriptionInvoice.updateMany({
      where: { subscriptionId: locked.id, status: "OPEN", gatewayPaymentId: { not: null } },
      data: { status: "VOID", gatewayStatus: "DELETED" },
    });
    await tx.auditLog.create({
      data: {
        barbershopId,
        actorId,
        action: by === "admin" ? "subscription.gateway.cancel_by_admin" : "subscription.gateway.cancel",
        resourceType: "Subscription",
        resourceId: locked.id,
        before: { gatewaySubscriptionId: sub.gatewaySubscriptionId },
      },
    });
  });
  return { ok: true };
}

// ───────────── Pagamentos (webhook, conciliação e modo de teste) ─────────────

/**
 * Aplica a situação de um pagamento do gateway à nossa fatura. Idempotente e seguro em paralelo:
 * trava a assinatura, e só estende o período na primeira vez que a fatura passa a PAGA.
 */
export async function applyGatewayPayment(p: GatewayPayment, opts: { quiet?: boolean; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const sub =
    (p.subscriptionId && (await db.subscription.findUnique({ where: { gatewaySubscriptionId: p.subscriptionId } }))) ||
    (await db.subscriptionInvoice.findUnique({ where: { gatewayPaymentId: p.id }, select: { subscription: true } }))?.subscription ||
    (p.externalReference && (await db.subscription.findUnique({ where: { barbershopId: p.externalReference } }))) ||
    null;
  if (!sub) return { applied: false as const, reason: "assinatura desconhecida" };

  const state = invoiceStateOf(p.status, p.deleted);
  let emails = 0;
  const outcome = await db.$transaction(async (tx) => {
    const locked = await lockSub(tx, sub.barbershopId);
    const existing = await tx.subscriptionInvoice.findUnique({ where: { gatewayPaymentId: p.id } });
    const prev = existing?.status ?? null;
    const base = {
      gatewayStatus: p.deleted ? "DELETED" : p.status,
      dueDate: dateOnly(p.dueDate),
      invoiceUrl: p.invoiceUrl,
    };

    let invoice = existing;
    if (!invoice) {
      invoice = await tx.subscriptionInvoice.create({
        data: {
          barbershopId: locked.barbershopId,
          subscriptionId: locked.id,
          planId: locked.planId,
          amountCents: p.amountCents,
          months: 1,
          status: "OPEN",
          gatewayPaymentId: p.id,
          ...base,
        },
      });
    }

    if (state === "PAID" && prev !== "PAID") {
      const { start, end } = extendPeriod(locked, 1, now);
      await tx.subscriptionInvoice.update({
        where: { id: invoice.id },
        data: {
          ...base,
          status: "PAID",
          amountCents: p.amountCents,
          paidAt: now,
          periodStart: start,
          periodEnd: end,
          method: METHOD[p.billingType ?? ""] ?? "OTHER",
          reference: p.id,
        },
      });
      await tx.subscription.update({ where: { id: locked.id }, data: { status: "ACTIVE", currentPeriodEnd: end, canceledAt: null } });
      await tx.auditLog.create({
        data: {
          barbershopId: locked.barbershopId,
          action: "subscription.gateway.paid",
          resourceType: "SubscriptionInvoice",
          resourceId: invoice.id,
          after: { payment: p.id, amountCents: p.amountCents, periodEnd: end.toISOString() },
        },
      });
      emails += await notifyOwners(tx, locked.barbershopId, {
        event: "subscription.paid",
        title: "Pagamento da assinatura confirmado",
        body: `Recebemos ${formatBRL(p.amountCents)} do plano ${locked.plan.name}. Assinatura válida até ${fmtDay(end)}.`,
        dedupeKey: `invoice:${invoice.id}:paid`,
      });
      return "paid" as const;
    }

    if (state === "VOID" && prev !== "VOID") {
      await tx.subscriptionInvoice.update({ where: { id: invoice.id }, data: { ...base, status: "VOID" } });
      if (prev === "PAID") {
        // Estorno ou contestação depois de pago: o período não é reduzido sozinho; a equipe decide.
        await tx.auditLog.create({
          data: {
            barbershopId: locked.barbershopId,
            action: "subscription.gateway.reversed",
            resourceType: "SubscriptionInvoice",
            resourceId: invoice.id,
            after: { payment: p.id, status: p.status },
          },
        });
        const admins = await tx.user.findMany({ where: { isPlatformAdmin: true, deletedAt: null }, select: { id: true } });
        emails += await notifyUsers(
          tx,
          admins.map((a) => ({
            userId: a.id,
            barbershopId: locked.barbershopId,
            event: "subscription.reversed",
            title: "Pagamento de assinatura estornado ou contestado",
            body: `Fatura de ${formatBRL(invoice!.amountCents)}: situação ${p.status} no gateway. Revise a assinatura.`,
            dedupeKey: `invoice:${invoice!.id}:reversed:${p.status}`,
            email: { cta: { label: "Abrir assinatura", path: `/admin/barbearias/${locked.barbershopId}` } },
          })),
        );
      }
      return "void" as const;
    }

    if (state === "OPEN" && prev !== "PAID" && prev !== "VOID") {
      await tx.subscriptionInvoice.update({ where: { id: invoice.id }, data: { ...base, amountCents: p.amountCents } });
      if (!existing && !opts.quiet) {
        emails += await notifyOwners(tx, locked.barbershopId, {
          event: "subscription.invoice",
          title: "Nova fatura da assinatura",
          body: `Fatura de ${formatBRL(p.amountCents)} com vencimento em ${fmtDay(dateOnly(p.dueDate))}. Pague por Pix, boleto ou cartão em Plano e assinatura.`,
          dedupeKey: `invoice:${invoice.id}:created`,
        });
      }
      if (p.status === "OVERDUE" && existing?.gatewayStatus !== "OVERDUE") {
        emails += await notifyOwners(tx, locked.barbershopId, {
          event: "subscription.overdue",
          title: "Fatura da assinatura vencida",
          body: `A fatura de ${formatBRL(p.amountCents)} venceu em ${fmtDay(dateOnly(p.dueDate))}. Pague para não perder o acesso.`,
          dedupeKey: `invoice:${invoice.id}:overdue`,
        });
      }
      return "open" as const;
    }
    return "unchanged" as const;
  });
  if (emails) kickEmailQueue();
  return { applied: true as const, outcome };
}

/** Webhook: grava o evento (uma vez só por id) e aplica. Erro → o gateway tenta de novo mais tarde. */
export async function handleAsaasWebhook(body: { id?: string; event?: string; payment?: Parameters<typeof fromAsaasPayment>[0] }) {
  const type = body.event ?? "UNKNOWN";
  const eventId = body.id ?? `${type}:${body.payment?.id ?? "?"}:${body.payment?.status ?? "?"}`;

  await db.paymentEvent.createMany({
    data: [{ id: eventId, gateway: "asaas", type, paymentId: body.payment?.id ?? null, payload: body as Prisma.InputJsonValue }],
    skipDuplicates: true,
  });
  const ev = await db.paymentEvent.findUniqueOrThrow({ where: { id: eventId } });
  if (ev.processedAt) return { duplicate: true };

  try {
    let outcome: unknown = "ignored";
    if (body.payment?.id && type.startsWith("PAYMENT_")) {
      let p: GatewayPayment | null = fromAsaasPayment(body.payment);
      // Confere na fonte antes de liberar acesso: um webhook forjado não basta para "pagar".
      const gw = getGateway();
      if (gw?.name === "asaas") {
        const fresh = await gw.getPayment(p.id);
        // Sumiu no gateway: só vale como remoção, nunca como pagamento.
        p = fresh ?? (type === "PAYMENT_DELETED" ? { ...p, deleted: true } : null);
      }
      outcome = p ? ((await applyGatewayPayment(p)).applied ? "applied" : "unknown_subscription") : "not_found";
    }
    await db.paymentEvent.update({ where: { id: eventId }, data: { processedAt: new Date(), error: null } });
    return { duplicate: false, outcome };
  } catch (e) {
    await db.paymentEvent.update({ where: { id: eventId }, data: { error: String((e as Error).message ?? e).slice(0, 500) } });
    throw e;
  }
}

/**
 * Conciliação (tarefa agendada): busca no gateway as faturas das assinaturas com algo pendente,
 * para o caso de um webhook ter se perdido. Teto por execução.
 */
export async function syncGatewayPayments(now = new Date(), limit = 50) {
  const gw = getGateway();
  if (!gw || gw.name !== "asaas") return 0;
  const soon = new Date(+now + 5 * 86_400_000);
  const subs = await db.subscription.findMany({
    where: {
      gateway: "asaas",
      gatewaySubscriptionId: { not: null },
      OR: [{ invoices: { some: { status: "OPEN" } } }, { currentPeriodEnd: null }, { currentPeriodEnd: { lt: soon } }],
    },
    orderBy: { updatedAt: "asc" },
    take: limit,
    select: { id: true, gatewaySubscriptionId: true },
  });
  let changed = 0;
  for (const s of subs) {
    try {
      const payments = await gw.listSubscriptionPayments(s.gatewaySubscriptionId!);
      for (const p of payments) {
        const r = await applyGatewayPayment(p, { now });
        if (r.applied && r.outcome !== "unchanged") changed++;
      }
      await db.subscription.update({ where: { id: s.id }, data: { updatedAt: now } });
    } catch (e) {
      console.error("[pagamentos] conciliação falhou para", s.id, e);
    }
  }
  return changed;
}

/** Sincroniza uma barbearia agora (botão do administrador). */
export async function syncOne(barbershopId: string) {
  const gw = getGateway();
  const sub = await db.subscription.findUnique({ where: { barbershopId } });
  if (!gw || gw.name !== "asaas" || !sub?.gatewaySubscriptionId) return { ok: false as const, error: "Nada para sincronizar." };
  try {
    const payments = await gw.listSubscriptionPayments(sub.gatewaySubscriptionId);
    for (const p of payments) await applyGatewayPayment(p);
    return { ok: true as const, count: payments.length };
  } catch (e) {
    return { ok: false as const, error: gatewayMessage(e) };
  }
}

/** Modo de teste: marca a fatura como paga e cria a do mês seguinte, como o gateway faria. */
export async function simulateFakePayment(barbershopId: string, invoiceId: string) {
  if (getGateway()?.name !== "fake") return { ok: false as const, error: "Só no modo de teste." };
  const inv = await db.subscriptionInvoice.findFirst({
    where: { id: invoiceId, barbershopId, status: "OPEN", gatewayPaymentId: { startsWith: "fake_pay_" } },
    include: { subscription: true },
  });
  if (!inv?.gatewayPaymentId || !inv.dueDate) return { ok: false as const, error: "Fatura não encontrada." };
  const subId = inv.subscription.gatewaySubscriptionId;
  const due = inv.dueDate.toISOString().slice(0, 10);
  await applyGatewayPayment({
    id: inv.gatewayPaymentId,
    subscriptionId: subId,
    externalReference: barbershopId,
    status: "RECEIVED",
    deleted: false,
    amountCents: inv.amountCents,
    dueDate: due,
    paymentDate: new Date().toISOString().slice(0, 10),
    invoiceUrl: null,
    billingType: "PIX",
  });
  if (subId) {
    const next = addMonths(inv.dueDate, 1).toISOString().slice(0, 10);
    await applyGatewayPayment(fakePayment(subId, barbershopId, inv.amountCents, next));
  }
  return { ok: true as const };
}
