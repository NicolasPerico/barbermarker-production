import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { localTs, utcParam } from "./sql";

/**
 * Indicadores da barbearia. Conceitos separados de propósito:
 * - faturamento: vendas finalizadas no período (pela data da finalização);
 * - recebido / pago: dinheiro que entrou ou saiu do caixa (pela data do pagamento);
 * - despesas por competência: despesas não canceladas com vencimento no período;
 * - lucro estimado: faturamento − custo dos produtos vendidos − despesas por competência.
 */
export type Scope = { barbershopId: string; tz: string; from: Date; to: Date; professionalId?: string };

const proSql = (s: Scope, column = "professionalId") =>
  s.professionalId ? Prisma.sql`AND ${Prisma.raw(`"${column}"`)} = ${s.professionalId}` : Prisma.empty;

export async function financialSummary(s: Scope) {
  const saleWhere = {
    barbershopId: s.barbershopId,
    status: "COMPLETED" as const,
    finalizedAt: { gte: s.from, lt: s.to },
    ...(s.professionalId && { professionalId: s.professionalId }),
  };
  const [sales, cost] = await Promise.all([
    db.sale.aggregate({ where: saleWhere, _sum: { totalCents: true, discountCents: true }, _count: true }),
    db.$queryRaw<{ cost: number | null }[]>`
      SELECT SUM(si."unitCostCents" * si."quantity")::int AS cost
      FROM "SaleItem" si JOIN "Sale" s ON s."id" = si."saleId"
      WHERE s."barbershopId" = ${s.barbershopId} AND s."status" = 'COMPLETED'
        AND s."finalizedAt" >= ${utcParam(s.from)} AND s."finalizedAt" < ${utcParam(s.to)}
        ${s.professionalId ? Prisma.sql`AND s."professionalId" = ${s.professionalId}` : Prisma.empty}`,
  ]);
  const revenueCents = sales._sum.totalCents ?? 0;
  const costCents = cost[0]?.cost ?? 0;
  const salesCount = sales._count;

  // Caixa e despesas são da barbearia inteira: não fazem sentido filtrados por profissional.
  if (s.professionalId) {
    return { revenueCents, salesCount, avgTicketCents: salesCount ? Math.round(revenueCents / salesCount) : 0, discountsCents: sales._sum.discountCents ?? 0, costCents, receivedCents: null, expensesPaidCents: null, expensesAccruedCents: null, estimatedProfitCents: null };
  }

  const sum = (where: Prisma.FinancialEntryWhereInput) =>
    db.financialEntry.aggregate({ where: { barbershopId: s.barbershopId, ...where }, _sum: { amountCents: true } }).then((r) => r._sum.amountCents ?? 0);
  const [receivedCents, expensesPaidCents, expensesAccruedCents] = await Promise.all([
    sum({ type: "INCOME", status: "PAID", paidAt: { gte: s.from, lt: s.to } }),
    sum({ type: "EXPENSE", status: "PAID", paidAt: { gte: s.from, lt: s.to } }),
    sum({ type: "EXPENSE", status: { not: "CANCELED" }, dueDate: { gte: s.from, lt: s.to } }),
  ]);
  return {
    revenueCents,
    salesCount,
    avgTicketCents: salesCount ? Math.round(revenueCents / salesCount) : 0,
    discountsCents: sales._sum.discountCents ?? 0,
    costCents,
    receivedCents,
    expensesPaidCents,
    expensesAccruedCents,
    estimatedProfitCents: revenueCents - costCents - expensesAccruedCents,
  };
}

export async function appointmentsSummary(s: Scope) {
  const rows = await db.appointment.groupBy({
    by: ["status"],
    where: { barbershopId: s.barbershopId, startsAt: { gte: s.from, lt: s.to }, ...(s.professionalId && { professionalId: s.professionalId }) },
    _count: { _all: true },
  });
  const by = Object.fromEntries(rows.map((r) => [r.status, r._count._all])) as Partial<Record<string, number>>;
  const total = rows.reduce((n, r) => n + r._count._all, 0);
  const canceled = by.CANCELED ?? 0;
  const noShow = by.NO_SHOW ?? 0;
  return {
    total,
    completed: by.COMPLETED ?? 0,
    canceled,
    noShow,
    upcoming: (by.PENDING ?? 0) + (by.CONFIRMED ?? 0) + (by.IN_PROGRESS ?? 0),
    cancelRate: total ? Math.round((canceled / total) * 100) : 0,
    noShowRate: total ? Math.round((noShow / total) * 100) : 0,
  };
}

/** Serviços: quantidade atendida (agenda) e valor bruto vendido (itens de vendas finalizadas, antes do desconto da venda). */
export async function servicesReport(s: Scope) {
  const [done, sold] = await Promise.all([
    db.appointment.groupBy({
      by: ["serviceId"],
      where: { barbershopId: s.barbershopId, status: "COMPLETED", startsAt: { gte: s.from, lt: s.to }, ...(s.professionalId && { professionalId: s.professionalId }) },
      _count: { _all: true },
    }),
    db.saleItem.groupBy({
      by: ["serviceId"],
      where: {
        serviceId: { not: null },
        sale: { barbershopId: s.barbershopId, status: "COMPLETED", finalizedAt: { gte: s.from, lt: s.to }, ...(s.professionalId && { professionalId: s.professionalId }) },
      },
      _sum: { totalCents: true, quantity: true },
    }),
  ]);
  const ids = [...new Set([...done.map((d) => d.serviceId), ...sold.flatMap((x) => (x.serviceId ? [x.serviceId] : []))])];
  const names = await db.service.findMany({ where: { id: { in: ids }, barbershopId: s.barbershopId }, select: { id: true, name: true } });
  return ids
    .map((id) => ({
      id,
      name: names.find((n) => n.id === id)?.name ?? "Serviço removido",
      count: done.find((d) => d.serviceId === id)?._count._all ?? 0,
      revenueCents: sold.find((x) => x.serviceId === id)?._sum.totalCents ?? 0,
    }))
    .sort((a, b) => b.count - a.count || b.revenueCents - a.revenueCents);
}

export async function professionalsReport(s: Scope) {
  const [done, sold] = await Promise.all([
    db.appointment.groupBy({
      by: ["professionalId"],
      where: { barbershopId: s.barbershopId, status: "COMPLETED", startsAt: { gte: s.from, lt: s.to } },
      _count: { _all: true },
    }),
    db.sale.groupBy({
      by: ["professionalId"],
      where: { barbershopId: s.barbershopId, status: "COMPLETED", finalizedAt: { gte: s.from, lt: s.to } },
      _sum: { totalCents: true },
      _count: { _all: true },
    }),
  ]);
  const ids = [...new Set([...done.map((d) => d.professionalId), ...sold.map((x) => x.professionalId)])];
  const members = await db.membership.findMany({
    where: { id: { in: ids }, barbershopId: s.barbershopId },
    select: { id: true, displayName: true, user: { select: { name: true } } },
  });
  return ids
    .map((id) => {
      const m = members.find((x) => x.id === id);
      return {
        id,
        name: m ? (m.displayName ?? m.user.name) : "—",
        appointments: done.find((d) => d.professionalId === id)?._count._all ?? 0,
        sales: sold.find((x) => x.professionalId === id)?._count._all ?? 0,
        revenueCents: sold.find((x) => x.professionalId === id)?._sum.totalCents ?? 0,
      };
    })
    .sort((a, b) => b.revenueCents - a.revenueCents || b.appointments - a.appointments);
}

export async function productsReport(s: Scope, take = 15) {
  const rows = await db.saleItem.groupBy({
    by: ["productId"],
    where: {
      productId: { not: null },
      sale: { barbershopId: s.barbershopId, status: "COMPLETED", finalizedAt: { gte: s.from, lt: s.to }, ...(s.professionalId && { professionalId: s.professionalId }) },
    },
    _sum: { quantity: true, totalCents: true },
    orderBy: { _sum: { quantity: "desc" } },
    take,
  });
  const ids = rows.flatMap((r) => (r.productId ? [r.productId] : []));
  const products = await db.product.findMany({
    where: { id: { in: ids }, barbershopId: s.barbershopId },
    select: { id: true, name: true, stockQuantity: true, unit: true },
  });
  return rows.map((r) => {
    const p = products.find((x) => x.id === r.productId);
    return { id: r.productId!, name: p?.name ?? "Produto removido", unit: p?.unit ?? "un", stock: p?.stockQuantity ?? 0, quantity: r._sum.quantity ?? 0, revenueCents: r._sum.totalCents ?? 0 };
  });
}

/** Produtos ativos sem venda finalizada no período ("parados"). */
export async function idleProducts(s: Scope, take = 10) {
  const sold = await db.saleItem.findMany({
    where: { productId: { not: null }, sale: { barbershopId: s.barbershopId, status: "COMPLETED", finalizedAt: { gte: s.from, lt: s.to } } },
    distinct: ["productId"],
    select: { productId: true },
  });
  return db.product.findMany({
    where: { barbershopId: s.barbershopId, active: true, stockQuantity: { gt: 0 }, id: { notIn: sold.flatMap((x) => (x.productId ? [x.productId] : [])) } },
    orderBy: { stockQuantity: "desc" },
    take,
    select: { id: true, name: true, stockQuantity: true, unit: true },
  });
}

/** Movimento por hora do dia e dia da semana, no fuso da barbearia (agendamentos não cancelados). */
export async function busiestTimes(s: Scope) {
  const rows = await db.$queryRaw<{ dow: number; hour: number; n: number }[]>`
    SELECT EXTRACT(DOW FROM ${localTs("startsAt", s.tz)})::int AS dow,
           EXTRACT(HOUR FROM ${localTs("startsAt", s.tz)})::int AS hour,
           COUNT(*)::int AS n
    FROM "Appointment"
    WHERE "barbershopId" = ${s.barbershopId} AND "status" NOT IN ('CANCELED', 'NO_SHOW')
      AND "startsAt" >= ${utcParam(s.from)} AND "startsAt" < ${utcParam(s.to)}
      ${proSql(s)}
    GROUP BY 1, 2`;
  const byHour = new Map<number, number>();
  const byDay = new Map<number, number>();
  for (const r of rows) {
    byHour.set(r.hour, (byHour.get(r.hour) ?? 0) + r.n);
    byDay.set(r.dow, (byDay.get(r.dow) ?? 0) + r.n);
  }
  return { byHour, byDay };
}

export const INACTIVE_DAYS = 60;

/** Clientes: ativos no período, novos, que voltaram, e inativos (último atendimento há mais de 60 dias). */
export async function clientsReport(s: Scope, now = new Date(), listTake = 30) {
  const cut = new Date(+now - INACTIVE_DAYS * 86_400_000);
  const base = Prisma.sql`
    SELECT "clientId", MIN("startsAt") AS first_at, MAX("startsAt") AS last_at,
           COUNT(*) FILTER (WHERE "startsAt" >= ${utcParam(s.from)} AND "startsAt" < ${utcParam(s.to)})::int AS in_period,
           COUNT(*)::int AS total
    FROM "Appointment"
    WHERE "barbershopId" = ${s.barbershopId} AND "status" = 'COMPLETED' ${proSql(s)}
    GROUP BY "clientId"`;
  const [summary, inactive] = await Promise.all([
    db.$queryRaw<{ active: number; new_clients: number; returning: number; inactive: number }[]>`
      WITH c AS (${base})
      SELECT COUNT(*) FILTER (WHERE in_period > 0)::int AS active,
             COUNT(*) FILTER (WHERE in_period > 0 AND first_at >= ${utcParam(s.from)})::int AS new_clients,
             COUNT(*) FILTER (WHERE in_period > 0 AND first_at < ${utcParam(s.from)})::int AS returning,
             COUNT(*) FILTER (WHERE last_at < ${utcParam(cut)})::int AS inactive
      FROM c`,
    db.$queryRaw<{ clientId: string; name: string; phone: string | null; last_at: Date; total: number }[]>`
      WITH c AS (${base})
      SELECT c."clientId", u."name", u."phone", c.last_at, c.total
      FROM c JOIN "User" u ON u."id" = c."clientId"
      WHERE c.last_at < ${utcParam(cut)}
      ORDER BY c.total DESC, c.last_at DESC
      LIMIT ${listTake}`,
  ]);
  const r = summary[0] ?? { active: 0, new_clients: 0, returning: 0, inactive: 0 };
  // last_at volta como timestamp sem fuso; o driver o lê como se fosse UTC, que é como está gravado.
  return { active: r.active, newClients: r.new_clients, returning: r.returning, inactive: r.inactive, inactiveList: inactive };
}

export async function expensesByCategory(s: Scope) {
  const rows = await db.financialEntry.groupBy({
    by: ["categoryId"],
    where: { barbershopId: s.barbershopId, type: "EXPENSE", status: { not: "CANCELED" }, dueDate: { gte: s.from, lt: s.to } },
    _sum: { amountCents: true },
  });
  const cats = await db.financialCategory.findMany({
    where: { barbershopId: s.barbershopId, id: { in: rows.flatMap((r) => (r.categoryId ? [r.categoryId] : [])) } },
    select: { id: true, name: true },
  });
  return rows
    .map((r) => ({ name: cats.find((c) => c.id === r.categoryId)?.name ?? "Sem categoria", amountCents: r._sum.amountCents ?? 0 }))
    .sort((a, b) => b.amountCents - a.amountCents);
}

/** Faturamento por dia (vendas finalizadas), para o gráfico. */
export async function dailyRevenue(s: Scope) {
  return db.$queryRaw<{ day: string; total: number; n: number }[]>`
    SELECT to_char(${localTs("finalizedAt", s.tz)}, 'YYYY-MM-DD') AS day, SUM("totalCents")::int AS total, COUNT(*)::int AS n
    FROM "Sale"
    WHERE "barbershopId" = ${s.barbershopId} AND "status" = 'COMPLETED'
      AND "finalizedAt" >= ${utcParam(s.from)} AND "finalizedAt" < ${utcParam(s.to)}
      ${proSql(s)}
    GROUP BY 1
    ORDER BY 1`;
}

export async function lowStockProducts(barbershopId: string) {
  return db.$queryRaw<{ id: string; name: string; stockQuantity: number; minStock: number; unit: string }[]>`
    SELECT "id", "name", "stockQuantity", "minStock", "unit" FROM "Product"
    WHERE "barbershopId" = ${barbershopId} AND "active" = true AND "stockQuantity" <= "minStock"
    ORDER BY "stockQuantity" ASC, "name" ASC
    LIMIT 50`;
}
