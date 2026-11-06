import type { PaymentMethod, Prisma, PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";
import { accessOf, extendPeriod, TRIAL_DAYS, withinLimit } from "@/lib/billing/access";
import { formatBRL } from "@/lib/money";
import { todayIn, zonedToUtc } from "@/lib/scheduling/time";
import { kickEmailQueue } from "./email-outbox";
import { getGateway } from "./payments/gateway";
import { notifyUsers, type Notice } from "./notify";

type Tx = Prisma.TransactionClient;
type Client = Tx | PrismaClient;

export class PlanLimitError extends Error {
  constructor(public readonly limit: "professionals" | "appointments" | "products") {
    super(limit);
  }
}

export const LIMIT_MESSAGES = {
  professionals: "O plano atual chegou ao limite de profissionais. Troque de plano em Plano e assinatura.",
  appointments: "A barbearia chegou ao limite de agendamentos do mês no plano atual.",
  products: "O plano atual chegou ao limite de produtos cadastrados. Troque de plano em Plano e assinatura.",
} as const;

export async function defaultPlan(client: Client = db) {
  const plan =
    (await client.plan.findFirst({ where: { isDefault: true, active: true }, orderBy: { sortOrder: "asc" } })) ??
    (await client.plan.findFirst({ where: { active: true }, orderBy: { sortOrder: "asc" } }));
  if (!plan) throw new Error("Nenhum plano ativo. Rode `npm run db:seed`.");
  return plan;
}

/** Barbearia nova começa em período de teste no plano padrão. */
export async function createTrialSubscription(tx: Tx, barbershopId: string, now = new Date()) {
  const plan = await defaultPlan(tx);
  return tx.subscription.create({
    data: { barbershopId, planId: plan.id, status: "TRIALING", trialEndsAt: new Date(+now + TRIAL_DAYS * 86_400_000) },
  });
}

export async function subscriptionOf(barbershopId: string, client: Client = db) {
  return client.subscription.findUnique({ where: { barbershopId }, include: { plan: true } });
}

/** Início e fim (UTC) do mês corrente no fuso da barbearia. */
export function monthRange(tz: string, now = new Date()) {
  const today = todayIn(tz, now);
  const first = `${today.slice(0, 8)}01`;
  const [y, m] = first.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { from: zonedToUtc(first, "00:00", tz), to: zonedToUtc(next, "00:00", tz) };
}

/** Uso atual, para a tela do plano e para as checagens de limite. */
export async function usageOf(barbershopId: string, tz: string, client: Client = db, now = new Date()) {
  const { from, to } = monthRange(tz, now);
  const [members, pendingInvites, appointments, products] = await Promise.all([
    client.membership.count({ where: { barbershopId, status: "ACTIVE" } }),
    client.invitation.count({ where: { barbershopId, status: "PENDING", expiresAt: { gt: now } } }),
    client.appointment.count({ where: { barbershopId, startsAt: { gte: from, lt: to }, status: { not: "CANCELED" } } }),
    client.product.count({ where: { barbershopId, active: true } }),
  ]);
  // Convite pendente ocupa vaga: senão daria para convidar dez pessoas com uma vaga só.
  return { professionals: members + pendingInvites, members, pendingInvites, appointments, products };
}

async function limitsOf(client: Client, barbershopId: string) {
  const sub = await client.subscription.findUnique({ where: { barbershopId }, include: { plan: true } });
  return sub?.plan ?? null;
}

/** Lança PlanLimitError se não couber mais um profissional (vínculo ativo + convites pendentes). */
export async function assertProfessionalSlot(client: Client, barbershopId: string, now = new Date()) {
  const plan = await limitsOf(client, barbershopId);
  if (!plan || plan.maxProfessionals === null) return;
  const [members, invites] = await Promise.all([
    client.membership.count({ where: { barbershopId, status: "ACTIVE" } }),
    client.invitation.count({ where: { barbershopId, status: "PENDING", expiresAt: { gt: now } } }),
  ]);
  if (!withinLimit(plan.maxProfessionals, members + invites)) throw new PlanLimitError("professionals");
}

/** No aceite o próprio convite já foi contado; só confere os vínculos ativos. */
export async function assertMemberSlotOnAccept(client: Client, barbershopId: string) {
  const plan = await limitsOf(client, barbershopId);
  if (!plan || plan.maxProfessionals === null) return;
  const members = await client.membership.count({ where: { barbershopId, status: "ACTIVE" } });
  if (!withinLimit(plan.maxProfessionals, members)) throw new PlanLimitError("professionals");
}

export async function assertAppointmentSlot(client: Client, barbershopId: string, tz: string, startsAt: Date) {
  const plan = await limitsOf(client, barbershopId);
  if (!plan || plan.maxAppointmentsPerMonth === null) return;
  const { from, to } = monthRange(tz, startsAt);
  const count = await client.appointment.count({
    where: { barbershopId, startsAt: { gte: from, lt: to }, status: { not: "CANCELED" } },
  });
  if (!withinLimit(plan.maxAppointmentsPerMonth, count)) throw new PlanLimitError("appointments");
}

export async function assertProductSlot(client: Client, barbershopId: string) {
  const plan = await limitsOf(client, barbershopId);
  if (!plan || plan.maxProducts === null) return;
  const count = await client.product.count({ where: { barbershopId, active: true } });
  if (!withinLimit(plan.maxProducts, count)) throw new PlanLimitError("products");
}

/** A barbearia aceita escrita (agenda nova, vendas, cadastros)? */
export async function shopWritable(barbershopId: string, client: Client = db, now = new Date()) {
  const sub = await client.subscription.findUnique({ where: { barbershopId } });
  return accessOf(sub, now).writable;
}

// ───────────── Operações do administrador ─────────────

async function lockSubscription(tx: Tx, barbershopId: string) {
  // Trava a linha: dois pagamentos registrados ao mesmo tempo não calculam o período a partir da mesma data.
  await tx.$queryRaw`SELECT 1 FROM "Subscription" WHERE "barbershopId" = ${barbershopId} FOR UPDATE`;
  const sub = await tx.subscription.findUnique({ where: { barbershopId }, include: { plan: true } });
  if (!sub) throw new Error("Assinatura não encontrada");
  return sub;
}

export async function changePlan(barbershopId: string, planId: string, actorId: string) {
  return db.$transaction(async (tx) => {
    const sub = await lockSubscription(tx, barbershopId);
    const plan = await tx.plan.findUnique({ where: { id: planId } });
    if (!plan) return { ok: false as const, error: "Plano não encontrado." };
    if (sub.planId === plan.id) return { ok: true as const, warnings: [] as string[] };

    await tx.subscription.update({ where: { id: sub.id }, data: { planId: plan.id } });
    await tx.auditLog.create({
      data: {
        barbershopId,
        actorId,
        action: "subscription.plan.change",
        resourceType: "Subscription",
        resourceId: sub.id,
        before: { plan: sub.plan.code },
        after: { plan: plan.code },
      },
    });

    // Rebaixar não apaga nada: só impede crescer. O administrador vê o que passou do limite.
    const shop = await tx.barbershop.findUniqueOrThrow({ where: { id: barbershopId }, select: { timezone: true } });
    const u = await usageOf(barbershopId, shop.timezone, tx);
    const warnings: string[] = [];
    if (!withinLimit(plan.maxProfessionals, u.professionals, 0)) warnings.push(`${u.professionals} profissionais (limite ${plan.maxProfessionals})`);
    if (!withinLimit(plan.maxProducts, u.products, 0)) warnings.push(`${u.products} produtos (limite ${plan.maxProducts})`);
    if (!withinLimit(plan.maxAppointmentsPerMonth, u.appointments, 0))
      warnings.push(`${u.appointments} agendamentos no mês (limite ${plan.maxAppointmentsPerMonth})`);
    return { ok: true as const, warnings };
  });
}

export async function registerPayment(i: {
  barbershopId: string;
  months: number;
  amountCents: number;
  method: PaymentMethod;
  reference?: string;
  actorId: string;
  now?: Date;
}) {
  const now = i.now ?? new Date();
  let emails = 0;
  const result = await db.$transaction(async (tx) => {
    const sub = await lockSubscription(tx, i.barbershopId);
    const { start, end } = extendPeriod(sub, i.months, now);
    const invoice = await tx.subscriptionInvoice.create({
      data: {
        barbershopId: i.barbershopId,
        subscriptionId: sub.id,
        planId: sub.planId,
        amountCents: i.amountCents,
        months: i.months,
        periodStart: start,
        periodEnd: end,
        status: "PAID",
        method: i.method,
        reference: i.reference || null,
        paidAt: now,
        createdById: i.actorId,
      },
    });
    await tx.subscription.update({
      where: { id: sub.id },
      data: { status: "ACTIVE", currentPeriodEnd: end, canceledAt: null },
    });
    await tx.auditLog.create({
      data: {
        barbershopId: i.barbershopId,
        actorId: i.actorId,
        action: "subscription.payment",
        resourceType: "SubscriptionInvoice",
        resourceId: invoice.id,
        after: { months: i.months, amountCents: i.amountCents, method: i.method, periodEnd: end.toISOString() },
      },
    });
    emails = await notifyOwners(tx, i.barbershopId, {
      event: "subscription.paid",
      title: "Pagamento da assinatura registrado",
      body: `Recebemos ${formatBRL(i.amountCents)} referente a ${i.months} ${i.months === 1 ? "mês" : "meses"} do plano ${sub.plan.name}. Válido até ${end.toLocaleDateString("pt-BR", { timeZone: "UTC" })}.`,
      dedupeKey: `invoice:${invoice.id}:paid`,
    });
    return { invoiceId: invoice.id, periodEnd: end };
  });
  if (emails) kickEmailQueue();
  return result;
}

export async function extendTrial(barbershopId: string, days: number, actorId: string, now = new Date()) {
  return db.$transaction(async (tx) => {
    const sub = await lockSubscription(tx, barbershopId);
    if (sub.status !== "TRIALING") return { ok: false as const, error: "Só dá para estender o teste de quem ainda não pagou." };
    const base = sub.trialEndsAt && sub.trialEndsAt > now ? sub.trialEndsAt : now;
    const trialEndsAt = new Date(+base + days * 86_400_000);
    await tx.subscription.update({ where: { id: sub.id }, data: { trialEndsAt } });
    await tx.auditLog.create({
      data: {
        barbershopId,
        actorId,
        action: "subscription.trial.extend",
        resourceType: "Subscription",
        resourceId: sub.id,
        before: { trialEndsAt: sub.trialEndsAt?.toISOString() ?? null },
        after: { trialEndsAt: trialEndsAt.toISOString() },
      },
    });
    return { ok: true as const };
  });
}

export async function setCanceled(barbershopId: string, canceled: boolean, actorId: string) {
  return db.$transaction(async (tx) => {
    const sub = await lockSubscription(tx, barbershopId);
    const status = canceled ? "CANCELED" : sub.currentPeriodEnd ? "ACTIVE" : "TRIALING";
    if (status === sub.status) return;
    await tx.subscription.update({ where: { id: sub.id }, data: { status, canceledAt: canceled ? new Date() : null } });
    await tx.auditLog.create({
      data: {
        barbershopId,
        actorId,
        action: canceled ? "subscription.cancel" : "subscription.reactivate",
        resourceType: "Subscription",
        resourceId: sub.id,
        before: { status: sub.status },
        after: { status },
      },
    });
  });
}

/** Proprietário pede troca de plano: vira aviso para os administradores (a cobrança é manual nesta fase). */
export async function requestPlanChange(barbershopId: string, planId: string, actor: { id: string; name: string }) {
  const [shop, plan, admins] = await Promise.all([
    db.barbershop.findUniqueOrThrow({ where: { id: barbershopId }, select: { name: true } }),
    db.plan.findFirst({ where: { id: planId, active: true } }),
    db.user.findMany({ where: { isPlatformAdmin: true, deletedAt: null }, select: { id: true } }),
  ]);
  if (!plan) return false;
  const day = new Date().toISOString().slice(0, 10);
  const emails = await db.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: { barbershopId, actorId: actor.id, action: "subscription.plan.request", resourceType: "Plan", resourceId: plan.id, after: { plan: plan.code } },
    });
    return notifyUsers(
      tx,
      admins.map((a) => ({
        userId: a.id,
        barbershopId,
        event: "subscription.plan.request",
        title: "Pedido de troca de plano",
        body: `${actor.name} pediu para a ${shop.name} passar para o plano ${plan.name} (${formatBRL(plan.priceCents)}/mês).`,
        dedupeKey: `plan-request:${barbershopId}:${plan.id}:${day}`,
        email: { cta: { label: "Abrir administração", path: `/admin/barbearias/${barbershopId}` } },
      })),
    );
  });
  if (emails) kickEmailQueue();
  return true;
}

export async function notifyOwners(tx: Tx, barbershopId: string, n: Omit<Notice, "userId" | "barbershopId" | "email">) {
  const [owners, shop] = await Promise.all([
    tx.membership.findMany({ where: { barbershopId, role: "OWNER", status: "ACTIVE" }, select: { userId: true } }),
    tx.barbershop.findUniqueOrThrow({ where: { id: barbershopId }, select: { slug: true } }),
  ]);
  return notifyUsers(
    tx,
    owners.map((o) => ({ ...n, userId: o.userId, barbershopId, email: { cta: { label: "Ver plano", path: `/b/${shop.slug}/plano` } } })),
  );
}

/**
 * Avisos de vencimento (rodam na tarefa agendada): 3 dias antes do fim do teste ou do período,
 * e quando a barbearia passa a "somente consulta". Um aviso de cada por vencimento (dedupeKey com a data).
 */
export async function queueBillingReminders(now = new Date()) {
  const soon = new Date(+now + 3 * 86_400_000);
  const subs = await db.subscription.findMany({
    where: {
      status: { in: ["TRIALING", "ACTIVE"] },
      barbershop: { status: "ACTIVE" },
      OR: [
        { status: "TRIALING", trialEndsAt: { lte: soon } },
        { status: "ACTIVE", currentPeriodEnd: { lte: soon } },
      ],
    },
    take: 500,
    include: { plan: { select: { name: true } } },
  });

  const automatic = !!getGateway();
  let queued = 0;
  for (const s of subs) {
    const access = accessOf(s, now);
    const end = s.status === "TRIALING" ? s.trialEndsAt : s.currentPeriodEnd;
    if (!end) continue;
    const endKey = end.toISOString().slice(0, 10);
    const endLabel = end.toLocaleDateString("pt-BR", { timeZone: "UTC" });

    let n: Omit<Notice, "userId" | "barbershopId" | "email"> | null = null;
    if (access.state === "readonly") {
      n = {
        event: "subscription.readonly",
        title: "Barbearia em modo somente consulta",
        body: "O prazo da assinatura terminou. Os dados continuam salvos, mas novos agendamentos, vendas e cadastros estão bloqueados até o pagamento.",
        dedupeKey: `sub:${s.id}:readonly:${endKey}`,
      };
    } else if (access.state === "grace") {
      n = {
        event: "subscription.grace",
        title: "Pagamento da assinatura em atraso",
        body: `A assinatura venceu em ${endLabel}. Tudo continua funcionando por mais ${access.daysLeft} dia(s); depois a barbearia fica só para consulta.`,
        dedupeKey: `sub:${s.id}:grace:${endKey}`,
      };
    } else if (end > now) {
      // Com cobrança automática ligada, a renovação é cobrada sozinha: o aviso de fatura vem do pagamento.
      if (s.status === "ACTIVE" && s.gatewaySubscriptionId) continue;
      n = {
        event: s.status === "TRIALING" ? "subscription.trial_ending" : "subscription.renewal",
        title: s.status === "TRIALING" ? "Seu período de teste está acabando" : "Sua assinatura vence em breve",
        body:
          s.cancelAtPeriodEnd
            ? `A assinatura foi cancelada e vale até ${endLabel}. Reative em Plano e assinatura para não perder o acesso.`
            : s.status === "TRIALING" && s.gatewaySubscriptionId
              ? `O teste vale até ${endLabel}, quando vence a primeira fatura do plano ${s.plan.name}.`
              : automatic
                ? `${s.status === "TRIALING" ? "O teste" : `O plano ${s.plan.name}`} vale até ${endLabel}. Assine em Plano e assinatura (Pix, boleto ou cartão) para não perder o acesso.`
                : `${s.status === "TRIALING" ? "O teste" : `O plano ${s.plan.name}`} vale até ${endLabel}. Fale com o suporte para ${s.status === "TRIALING" ? "contratar" : "renovar"} e não perder o acesso.`,
        dedupeKey: `sub:${s.id}:ending:${endKey}`,
      };
    }
    if (!n) continue;
    const notice = n;
    queued += await db.$transaction((tx) => notifyOwners(tx, s.barbershopId, notice));
  }
  if (queued) kickEmailQueue();
  return queued;
}

