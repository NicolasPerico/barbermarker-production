import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { accessOf } from "@/lib/billing/access";
import { utcParam } from "./sql";

const DAY = 86_400_000;

/** Série diária (UTC) dos últimos `days` dias: contagem de linhas por dia de criação. */
async function dailySeries(table: "User" | "Appointment" | "Barbershop", days: number, now: Date) {
  const since = new Date(+now - days * DAY);
  // `table` vem de uma lista fixa do código (nunca do usuário).
  const rows = await db.$queryRaw<{ day: string; n: bigint }[]>`
    SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, count(*) AS n
      FROM ${Prisma.raw(`"${table}"`)} WHERE "createdAt" >= ${utcParam(since)} GROUP BY 1`;
  const map = new Map(rows.map((r) => [r.day, Number(r.n)]));
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(+since + (i + 1) * DAY).toISOString().slice(0, 10);
    return { day: d, value: map.get(d) ?? 0 };
  });
}

export async function platformOverview(now = new Date()) {
  const d7 = new Date(+now - 7 * DAY);
  const d30 = new Date(+now - 30 * DAY);
  const startToday = new Date(now.toISOString().slice(0, 10) + "T00:00:00Z");

  const [shops, users, users7, users30, verified, staffUsers, appt30, apptToday, apptCompleted, gmv, invoices30, emails, signups, apptSeries] =
    await Promise.all([
      db.barbershop.findMany({
        select: { id: true, name: true, slug: true, status: true, createdAt: true, subscription: { include: { plan: { select: { name: true, priceCents: true } } } } },
      }),
      db.user.count({ where: { deletedAt: null } }),
      db.user.count({ where: { deletedAt: null, createdAt: { gte: d7 } } }),
      db.user.count({ where: { deletedAt: null, createdAt: { gte: d30 } } }),
      db.user.count({ where: { deletedAt: null, emailVerifiedAt: { not: null } } }),
      db.user.count({ where: { deletedAt: null, memberships: { some: { status: "ACTIVE" } } } }),
      db.appointment.count({ where: { createdAt: { gte: d30 } } }),
      db.appointment.count({ where: { startsAt: { gte: startToday, lt: new Date(+startToday + DAY) }, status: { notIn: ["CANCELED", "NO_SHOW"] } } }),
      db.appointment.count({ where: { status: "COMPLETED" } }),
      db.sale.aggregate({ where: { status: "COMPLETED", finalizedAt: { gte: d30 } }, _sum: { totalCents: true }, _count: true }),
      db.subscriptionInvoice.aggregate({ where: { status: "PAID", paidAt: { gte: d30 } }, _sum: { amountCents: true }, _count: true }),
      db.emailOutbox.groupBy({ by: ["status"], _count: true }),
      dailySeries("User", 30, now),
      dailySeries("Appointment", 30, now),
    ]);

  const byState = { trial: 0, active: 0, grace: 0, readonly: 0 };
  let mrrCents = 0;
  const trialsEnding: { id: string; name: string; slug: string; until: Date | null }[] = [];
  const blocked: { id: string; name: string; slug: string }[] = [];
  for (const s of shops) {
    const a = accessOf(s.subscription, now);
    byState[a.state]++;
    if ((a.state === "active" || a.state === "grace") && s.subscription) mrrCents += s.subscription.plan.priceCents;
    if (a.state === "trial" && a.daysLeft !== null && a.daysLeft <= 7) trialsEnding.push({ id: s.id, name: s.name, slug: s.slug, until: a.until });
    if (a.state === "readonly" && s.status === "ACTIVE") blocked.push({ id: s.id, name: s.name, slug: s.slug });
  }
  const potentialCents = shops.reduce((sum, s) => sum + (s.subscription && accessOf(s.subscription, now).state === "trial" ? s.subscription.plan.priceCents : 0), 0);

  return {
    shops: { total: shops.length, active: shops.filter((s) => s.status === "ACTIVE").length, new30: shops.filter((s) => s.createdAt >= d30).length, byState },
    users: { total: users, new7: users7, new30: users30, verifiedPct: users ? Math.round((verified / users) * 100) : 0, staff: staffUsers },
    appointments: { last30: appt30, today: apptToday, completed: apptCompleted },
    gmv30Cents: gmv._sum.totalCents ?? 0,
    sales30: gmv._count,
    mrrCents,
    potentialCents,
    billed30Cents: invoices30._sum.amountCents ?? 0,
    emails: Object.fromEntries(emails.map((e) => [e.status, e._count])) as Partial<Record<"PENDING" | "SENDING" | "SENT" | "FAILED", number>>,
    signups,
    apptSeries,
    trialsEnding: trialsEnding.sort((a, b) => +(a.until ?? 0) - +(b.until ?? 0)),
    blocked,
  };
}

/** Saúde e configuração, para quem mantém o sistema. Nunca devolve segredos: só se estão definidos. */
export async function systemInfo() {
  const t0 = performance.now();
  await db.$queryRaw`SELECT 1`;
  const latencyMs = Math.round((performance.now() - t0) * 10) / 10;

  const [version, size, tables, migrations, sessions, buckets, media, conns, events] = await Promise.all([
    db.$queryRaw<{ v: string }[]>`SELECT version() AS v`,
    db.$queryRaw<{ s: string }[]>`SELECT pg_size_pretty(pg_database_size(current_database())) AS s`,
    db.$queryRaw<{ name: string; rows: bigint; size: string; bytes: bigint }[]>`
      SELECT relname AS name, n_live_tup AS rows, pg_size_pretty(pg_total_relation_size(relid)) AS size, pg_total_relation_size(relid) AS bytes
        FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 15`,
    db.$queryRaw<{ name: string; finished: Date | null; rolledBack: Date | null }[]>`
      SELECT migration_name AS name, finished_at AS finished, rolled_back_at AS "rolledBack"
        FROM "_prisma_migrations" ORDER BY started_at DESC LIMIT 20`.catch(() => []),
    db.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
    db.rateLimitBucket.count(),
    db.mediaAsset.aggregate({ _sum: { size: true }, _count: true }),
    db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database()`,
    db.paymentEvent.findMany({ orderBy: { receivedAt: "desc" }, take: 15, select: { id: true, type: true, paymentId: true, receivedAt: true, processedAt: true, error: true } }),
  ]);

  const env = (k: string) => !!process.env[k]?.trim();
  const dbUrl = process.env.DATABASE_URL ?? "";
  const mem = process.memoryUsage();
  const emailKind = process.env.EMAIL_TRANSPORT ?? (process.env.NODE_ENV === "production" ? "" : "console");

  return {
    latencyMs,
    paymentEvents: events,
    postgres: version[0]?.v.split(",")[0] ?? "?",
    dbSize: size[0]?.s ?? "?",
    connections: Number(conns[0]?.n ?? 0),
    tables: tables.map((t) => ({ name: t.name, rows: Number(t.rows), size: t.size })),
    migrations,
    sessions,
    rateLimitBuckets: buckets,
    media: { count: media._count, bytes: media._sum.size ?? 0 },
    runtime: {
      node: process.version,
      env: process.env.NODE_ENV ?? "?",
      uptimeMin: Math.round(process.uptime() / 60),
      rssMb: Math.round(mem.rss / 1048576),
      heapMb: Math.round(mem.heapUsed / 1048576),
      platform: `${process.platform} ${process.arch}`,
    },
    config: [
  {
    key: "APP_URL",
    ok: env("APP_URL"),
    value: process.env.APP_URL ?? null,
    need: "obrigatório em produção (links dos e-mails)",
  },
  {
    key: "EMAIL_TRANSPORT",
    ok:
      (emailKind === "smtp" &&
        env("SMTP_USER") &&
        env("SMTP_PASS") &&
        env("EMAIL_FROM")) ||
      (emailKind === "resend" &&
        env("RESEND_API_KEY") &&
        env("EMAIL_FROM")) ||
      (emailKind === "console" && process.env.NODE_ENV !== "production"),
    value: emailKind || null,
    need: "smtp ou resend em produção",
  },
  {
    key: "SMTP_USER",
    ok: emailKind !== "smtp" || env("SMTP_USER"),
    value: process.env.SMTP_USER ?? null,
    need: "conta Gmail do transporte SMTP",
  },
  {
    key: "SMTP_PASS",
    ok: emailKind !== "smtp" || env("SMTP_PASS"),
    value: null,
    need: "senha de aplicativo do Gmail",
  },
  {
    key: "RESEND_API_KEY",
    ok: emailKind !== "resend" || env("RESEND_API_KEY"),
    value: null,
    need: "chave do Resend quando esse transporte estiver ativo",
  },
  {
    key: "EMAIL_FROM",
    ok: env("EMAIL_FROM"),
    value: process.env.EMAIL_FROM ?? null,
    need: "remetente configurado",
  },
  {
    key: "CRON_SECRET",
    ok: env("CRON_SECRET"),
    value: null,
    need: "protege /api/cron",
  },
  {
    key: "RATE_LIMIT_STORE",
    ok: true,
    value: process.env.RATE_LIMIT_STORE ?? "db",
    need: "db com mais de uma instância",
  },
  {
    key: "LEGAL_CNPJ",
    ok: env("LEGAL_CNPJ"),
    value: process.env.LEGAL_CNPJ ?? null,
    need: "aparece nos Termos e na Política (LGPD)",
  },
  {
    key: "LEGAL_ADDRESS",
    ok: env("LEGAL_ADDRESS"),
    value: null,
    need: "endereço do controlador nos documentos",
  },
  {
    key: "DPO_NAME / DPO_EMAIL",
    ok: env("DPO_NAME") && env("DPO_EMAIL"),
    value: process.env.DPO_EMAIL ?? null,
    need: "encarregado de dados, obrigatório (LGPD art. 41)",
  },
  {
    key: "PAYMENT_GATEWAY",
    ok: env("PAYMENT_GATEWAY"),
    value: process.env.PAYMENT_GATEWAY ?? null,
    need: "asaas para cobrar a assinatura automaticamente",
  },
  {
    key: "ASAAS_API_KEY",
    ok: env("ASAAS_API_KEY") || process.env.PAYMENT_GATEWAY !== "asaas",
    value: null,
    need: "chave da conta Asaas",
  },
  {
    key: "ASAAS_ENV",
    ok: true,
    value: process.env.ASAAS_ENV ?? "sandbox",
    need: "production quando for cobrar de verdade",
  },
  {
    key: "ASAAS_WEBHOOK_TOKEN",
    ok:
      env("ASAAS_WEBHOOK_TOKEN") ||
      process.env.PAYMENT_GATEWAY !== "asaas",
    value: null,
    need: "o mesmo token cadastrado no webhook do Asaas",
  },
  {
    key: "connection_limit",
    ok: /connection_limit=\d+/.test(dbUrl),
    value: dbUrl.match(/connection_limit=(\d+)/)?.[1] ?? null,
    need: "recomendado no DATABASE_URL em produção",
  },
],
  };
}

