import Link from "next/link";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { fmtDateLong, fmtTime } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { periodRange, resolvePeriod } from "@/lib/period";
import { addDays, todayIn, zonedToUtc } from "@/lib/scheduling/time";
import { appointmentsSummary, financialSummary, lowStockProducts } from "@/server/reports";
import { Stat } from "@/components/reports/Stat";

/** Faturamento (vendas finalizadas) num intervalo; opcionalmente de um profissional só. */
async function revenue(barbershopId: string, r: { from: Date; to: Date }, professionalId?: string) {
  const a = await db.sale.aggregate({
    where: { barbershopId, status: "COMPLETED", finalizedAt: { gte: r.from, lt: r.to }, ...(professionalId && { professionalId }) },
    _sum: { totalCents: true },
  });
  return a._sum.totalCents ?? 0;
}

export default async function ShopHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await requireTenant(slug);
  const tz = t.shop.timezone;
  const today = todayIn(tz);
  const from = zonedToUtc(today, "00:00", tz);
  const to = zonedToUtc(addDays(today, 1), "00:00", tz);

  const viewAll = t.can("appointments.manage");
  const seesAgenda = t.can("agenda.view");
  const scope = viewAll ? {} : { professionalId: t.membership?.id ?? "-" };

  const canFinalize = t.can("sales.finalize");
  const fin = t.can("finance.view");
  const ops = t.can("reports.view");
  const seesStock = t.can("stock.manage") || t.can("products.manage");
  const own = t.membership && seesAgenda && !fin ? t.membership.id : undefined;

  const month = resolvePeriod({ periodo: "mes" }, tz);
  const week = resolvePeriod({ periodo: "7d" }, tz);
  const monthR = periodRange(month.from, month.to, tz);
  const monthPrevR = periodRange(month.prevFrom, month.prevTo, tz);
  const weekR = periodRange(week.from, week.to, tz);
  const weekPrevR = periodRange(week.prevFrom, week.prevTo, tz);
  const yesterdayR = { from: zonedToUtc(addDays(today, -1), "00:00", tz), to: from };
  const scopeOf = (r: { from: Date; to: Date }, professionalId?: string) => ({ barbershopId: t.barbershopId, tz, ...r, professionalId });

  const [kpi, apptMonth, apptMonthPrev, ownKpi, low] = await Promise.all([
    fin
      ? Promise.all([
          revenue(t.barbershopId, { from, to }),
          revenue(t.barbershopId, yesterdayR),
          revenue(t.barbershopId, weekR),
          revenue(t.barbershopId, weekPrevR),
          financialSummary(scopeOf(monthR)),
          financialSummary(scopeOf(monthPrevR)),
        ])
      : null,
    ops || fin ? appointmentsSummary(scopeOf(monthR)) : null,
    ops || fin ? appointmentsSummary(scopeOf(monthPrevR)) : null,
    own
      ? Promise.all([
          appointmentsSummary(scopeOf(monthR, own)),
          t.can("sales.create") ? revenue(t.barbershopId, monthR, own) : Promise.resolve(null),
        ])
      : null,
    seesStock ? lowStockProducts(t.barbershopId) : null,
  ]);

  const [todayList, servicesReady, schedulesReady, pendingSales] = await Promise.all([
    seesAgenda
      ? db.appointment.findMany({
          where: { barbershopId: t.barbershopId, startsAt: { gte: from, lt: to }, status: { notIn: ["CANCELED", "NO_SHOW"] }, ...scope },
          orderBy: { startsAt: "asc" },
          include: { client: { select: { name: true } }, service: { select: { name: true } } },
        })
      : Promise.resolve([]),
    db.service.count({ where: { barbershopId: t.barbershopId, active: true, professionals: { some: {} } } }),
    db.workSchedule.count({ where: { membership: { barbershopId: t.barbershopId, status: "ACTIVE" } } }),
    canFinalize ? db.sale.count({ where: { barbershopId: t.barbershopId, status: "PENDING" } }) : Promise.resolve(0),
  ]);

  const now = new Date();
  const upcoming = todayList.filter((a) => +a.endsAt > +now);
  const done = todayList.filter((a) => a.status === "COMPLETED").length;

  const setup = [
    { ok: servicesReady > 0, text: "Cadastre um serviço e marque quem o faz", href: `/b/${slug}/servicos`, show: t.can("services.manage") },
    { ok: schedulesReady > 0, text: "Defina o expediente de pelo menos um profissional", href: `/b/${slug}/expediente`, show: t.can("schedule.manage") || seesAgenda },
  ].filter((s) => s.show);
  const pending = setup.filter((s) => !s.ok);

  return (
    <>
      <h1 className="font-display text-4xl font-bold">{t.shop.name}</h1>
      <p className="mt-2 capitalize text-neutral-400">{fmtDateLong(today)}</p>

      {pending.length > 0 && (
        <section className="mt-8 rounded-lg border border-brass/40 bg-brass/5 p-6">
          <h2 className="text-xl font-semibold">Para começar a receber agendamentos</h2>
          <ol className="mt-4 grid gap-2">
            {setup.map((s) => (
              <li key={s.href} className="flex items-center gap-3">
                <span aria-hidden className={s.ok ? "text-brass-300" : "text-neutral-500"}>{s.ok ? "✓" : "○"}</span>
                {s.ok ? (
                  <span className="text-neutral-400 line-through">{s.text}</span>
                ) : (
                  <Link href={s.href} className="text-bone underline underline-offset-4 hover:text-brass-300">{s.text}</Link>
                )}
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-neutral-400">
            Depois disso, os clientes encontram a barbearia em “Agendar” e marcam sozinhos.
          </p>
        </section>
      )}

      {pendingSales > 0 && (
        <Link
          href={`/b/${slug}/vendas?status=PENDING`}
          className="mt-8 flex items-center justify-between gap-3 rounded-lg border border-brass/40 bg-brass/5 px-5 py-4 transition-colors hover:border-brass"
        >
          <span>
            {pendingSales === 1 ? "1 venda aguardando" : `${pendingSales} vendas aguardando`} sua conferência
          </span>
          <span className="text-brass-300">Conferir</span>
        </Link>
      )}

      {kpi && (
        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-xl font-semibold">Faturamento</h2>
            {(fin || ops) && <Link href={`/b/${slug}/relatorios`} className="btn-ghost">Ver relatórios</Link>}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Hoje" value={formatBRL(kpi[0])} current={kpi[0]} previous={kpi[1]} hint="vs. ontem" />
            <Stat label="Últimos 7 dias" value={formatBRL(kpi[2])} current={kpi[2]} previous={kpi[3]} />
            <Stat label="Este mês" value={formatBRL(kpi[4].revenueCents)} current={kpi[4].revenueCents} previous={kpi[5].revenueCents} hint={`${kpi[4].salesCount} vendas · ticket médio ${formatBRL(kpi[4].avgTicketCents)}`} />
            <Stat
              label="Lucro estimado do mês"
              value={formatBRL(kpi[4].estimatedProfitCents ?? 0)}
              current={kpi[4].estimatedProfitCents ?? 0}
              previous={kpi[5].estimatedProfitCents ?? 0}
              hint={`despesas do mês: ${formatBRL(kpi[4].expensesAccruedCents ?? 0)}`}
            />
          </div>
        </section>
      )}

      {apptMonth && apptMonthPrev && (
        <section className="mt-8">
          <h2 className="text-xl font-semibold">Agenda do mês</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Agendamentos" value={String(apptMonth.total)} current={apptMonth.total} previous={apptMonthPrev.total} />
            <Stat label="Concluídos" value={String(apptMonth.completed)} current={apptMonth.completed} previous={apptMonthPrev.completed} />
            <Stat label="Cancelamentos" value={`${apptMonth.cancelRate}%`} current={apptMonth.cancelRate} previous={apptMonthPrev.cancelRate} inverse hint={`${apptMonth.canceled} cancelados`} />
            <Stat label="Por vir" value={String(apptMonth.upcoming)} hint="ainda neste mês" />
          </div>
        </section>
      )}

      {ownKpi && (
        <section className="mt-8">
          <h2 className="text-xl font-semibold">Seu mês</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Stat label="Atendimentos concluídos" value={String(ownKpi[0].completed)} />
            <Stat label="Próximos neste mês" value={String(ownKpi[0].upcoming)} />
            {ownKpi[1] !== null && <Stat label="Suas vendas finalizadas" value={formatBRL(ownKpi[1])} />}
          </div>
        </section>
      )}

      {low && low.length > 0 && (
        <Link
          href={`/b/${slug}/produtos?filtro=baixo`}
          className="mt-8 flex items-center justify-between gap-3 rounded-lg border border-ink-600 bg-ink-800 px-5 py-4 transition-colors hover:border-brass"
        >
          <span>
            {low.length === 1 ? `${low[0].name} está` : `${low.length} produtos estão`} no estoque mínimo ou zerado
          </span>
          <span className="text-brass-300">Ver estoque</span>
        </Link>
      )}

      {seesAgenda && (
        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-xl font-semibold">
              Hoje: {todayList.length} {todayList.length === 1 ? "atendimento" : "atendimentos"}
              {done > 0 && <span className="font-normal text-neutral-400">, {done} concluídos</span>}
            </h2>
            <Link href={`/b/${slug}/agenda`} className="btn-ghost">Abrir agenda</Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">
              {todayList.length ? "Os atendimentos de hoje já passaram." : "Nenhum atendimento marcado para hoje."}
            </p>
          ) : (
            <ol className="mt-4 grid gap-2">
              {upcoming.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-baseline gap-4 rounded-md border border-ink-600 bg-ink-800 px-4 py-3">
                  <span className="font-display text-xl font-bold tabular-nums">{fmtTime(a.startsAt, tz)}</span>
                  <span className="min-w-0 truncate">
                    {a.client.name} <span className="text-neutral-400">· {a.service.name}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

    </>
  );
}
