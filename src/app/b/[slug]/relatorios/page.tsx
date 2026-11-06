import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { formatBRL } from "@/lib/money";
import { WEEKDAYS, fmtDayShort } from "@/lib/format";
import { periodRange, resolvePeriod } from "@/lib/period";
import { addDays, zonedToUtc } from "@/lib/scheduling/time";
import {
  INACTIVE_DAYS,
  appointmentsSummary,
  busiestTimes,
  clientsReport,
  dailyRevenue,
  expensesByCategory,
  financialSummary,
  idleProducts,
  lowStockProducts,
  productsReport,
  professionalsReport,
  servicesReport,
  type Scope,
} from "@/server/reports";
import { BarChart } from "@/components/reports/BarChart";
import { LineChart } from "@/components/reports/LineChart";
import { PeriodFilter } from "@/components/reports/PeriodFilter";
import { PrintButton } from "@/components/reports/PrintButton";
import { Stat } from "@/components/reports/Stat";

export const metadata: Metadata = { title: "Relatórios" };

type SP = { periodo?: string; de?: string; ate?: string; prof?: string };

function Section({ title, exportHref, children }: { title: string; exportHref?: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold">{title}</h2>
        {exportHref && (
          <a href={exportHref} className="no-print text-sm text-brass-300 underline underline-offset-4">Baixar planilha</a>
        )}
      </div>
      {children}
    </section>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: (string | number)[][]; empty: string }) {
  if (!rows.length) return <p className="mt-3 text-neutral-400">{empty}</p>;
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-ink-600">
      <table className="w-full min-w-[420px] text-[15px]">
        <thead className="bg-ink-800 text-left text-sm text-neutral-400">
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={`px-4 py-2.5 font-normal ${i > 0 ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, j) => (
            <tr key={j} className="border-t border-ink-700">
              {r.map((c, i) => (
                <td key={i} className={`px-4 py-2.5 ${i > 0 ? "text-right tabular-nums" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const t = await requireTenant(slug);
  const fin = t.can("finance.view");
  const ops = t.can("reports.view");
  if (!fin && !ops) notFound();

  const tz = t.shop.timezone;
  const period = resolvePeriod(sp, tz);
  const range = periodRange(period.from, period.to, tz);
  const prevRange = periodRange(period.prevFrom, period.prevTo, tz);

  const members = await db.membership.findMany({
    where: { barbershopId: t.barbershopId, status: { not: "REMOVED" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, displayName: true, user: { select: { name: true } } },
  });
  const prof = members.find((m) => m.id === sp.prof)?.id;
  const scope: Scope = { barbershopId: t.barbershopId, tz, ...range, professionalId: prof };
  const prevScope: Scope = { ...scope, ...prevRange };

  const qs = new URLSearchParams({ periodo: period.preset, de: period.from, ate: period.to, ...(prof && { prof }) }).toString();
  const exp = (tipo: string) => `/b/${slug}/relatorios/exportar?tipo=${tipo}&${qs}`;

  const [money, moneyPrev, daily, byPro, byService, products, expenses, appts, apptsPrev, times, clients, idle, low] = await Promise.all([
    fin ? financialSummary(scope) : null,
    fin ? financialSummary(prevScope) : null,
    fin ? dailyRevenue(scope) : null,
    fin && !prof ? professionalsReport(scope) : null,
    servicesReport(scope),
    productsReport(scope),
    fin && !prof ? expensesByCategory(scope) : null,
    ops ? appointmentsSummary(scope) : null,
    ops ? appointmentsSummary(prevScope) : null,
    ops ? busiestTimes(scope) : null,
    ops ? clientsReport(scope) : null,
    ops && !prof ? idleProducts(scope) : null,
    ops && !prof ? lowStockProducts(t.barbershopId) : null,
  ]);

  // Série diária completa (dias sem venda aparecem com zero), até 62 colunas; períodos maiores agrupam por mês.
  let revenueBars: { label: string; value: number; display: string; tick?: boolean }[] = [];
  if (daily) {
    const byDay = new Map(daily.map((d) => [d.day, d.total]));
    if (period.days <= 62) {
      for (let i = 0; i < period.days; i++) {
        const day = addDays(period.from, i);
        const v = byDay.get(day) ?? 0;
        revenueBars.push({ label: fmtDayShort(zonedToUtc(day, "12:00", tz), tz), value: v, display: formatBRL(v), tick: period.days <= 14 || i % 5 === 0 });
      }
    } else {
      const byMonth = new Map<string, number>();
      for (const d of daily) byMonth.set(d.day.slice(0, 7), (byMonth.get(d.day.slice(0, 7)) ?? 0) + d.total);
      revenueBars = [...byMonth].map(([m, v]) => ({ label: `${m.slice(5)}/${m.slice(2, 4)}`, value: v, display: formatBRL(v) }));
    }
  }

  const hours = times ? [...times.byHour.keys()].sort((a, b) => a - b) : [];
  const hourBars =
    times && hours.length
      ? Array.from({ length: hours[hours.length - 1] - hours[0] + 1 }, (_, k) => {
          const h = hours[0] + k;
          const n = times.byHour.get(h) ?? 0;
          return { label: `${String(h).padStart(2, "0")}h`, value: n, display: `${n} atendimentos` };
        })
      : [];
  const dayBars = times
    ? [1, 2, 3, 4, 5, 6, 0].map((d) => {
        const n = times.byDay.get(d) ?? 0;
        return { label: WEEKDAYS[d].slice(0, 3), value: n, display: `${n} atendimentos` };
      })
    : [];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Relatórios</h1>
          <p className="mt-1 text-neutral-400">
            {fmtDayShort(range.from, tz)} a {fmtDayShort(zonedToUtc(period.to, "12:00", tz), tz)}, comparado com{" "}
            {fmtDayShort(prevRange.from, tz)} a {fmtDayShort(zonedToUtc(period.prevTo, "12:00", tz), tz)}
            {prof && ` · ${members.find((m) => m.id === prof)?.user.name}`}
          </p>
        </div>
        <PrintButton />
      </div>

      <div className="mt-6">
        <PeriodFilter period={period} keep={{}}>
          <label className="grid gap-1.5 text-sm text-neutral-300">
            Profissional
            <select name="prof" defaultValue={prof ?? ""} className="field w-auto">
              <option value="">Todos</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.displayName ?? m.user.name}</option>)}
            </select>
          </label>
        </PeriodFilter>
      </div>

      {money && moneyPrev && (
        <Section title="Resultado" exportHref={exp("vendas")}>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Faturamento" value={formatBRL(money.revenueCents)} current={money.revenueCents} previous={moneyPrev.revenueCents} hint={`${money.salesCount} vendas finalizadas`} />
            <Stat label="Ticket médio" value={formatBRL(money.avgTicketCents)} current={money.avgTicketCents} previous={moneyPrev.avgTicketCents} />
            {money.estimatedProfitCents !== null && moneyPrev.estimatedProfitCents !== null ? (
              <>
                <Stat label="Lucro estimado" value={formatBRL(money.estimatedProfitCents)} current={money.estimatedProfitCents} previous={moneyPrev.estimatedProfitCents} hint="faturamento − custo dos produtos − despesas do período" />
                <Stat label="Despesas do período" value={formatBRL(money.expensesAccruedCents ?? 0)} current={money.expensesAccruedCents ?? 0} previous={moneyPrev.expensesAccruedCents ?? 0} inverse hint={`pagas no período: ${formatBRL(money.expensesPaidCents ?? 0)}`} />
              </>
            ) : (
              <>
                <Stat label="Custo dos produtos vendidos" value={formatBRL(money.costCents)} />
                <Stat label="Descontos concedidos" value={formatBRL(money.discountsCents)} />
              </>
            )}
          </div>
          <p className="mt-2 max-w-3xl text-xs text-neutral-500">
            Faturamento conta vendas finalizadas pela data da finalização. Recebido no caixa
            {money.receivedCents !== null ? ` (${formatBRL(money.receivedCents)})` : ""} conta pagamentos pela data em que o dinheiro
            entrou, e pode incluir outras receitas. Lucro estimado usa o custo informado de cada produto no momento da venda e não
            considera impostos sobre a venda.
          </p>
          <h3 className="mt-6 text-[15px] font-semibold text-neutral-300">Faturamento por {period.days <= 62 ? "dia" : "mês"}</h3>
          <BarChart data={revenueBars} caption="Faturamento no período" />
        </Section>
      )}

      {byPro && (
        <Section title="Por profissional" exportHref={exp("profissionais")}>
          <Table
            head={["Profissional", "Atendimentos", "Vendas", "Faturamento"]}
            rows={byPro.map((p) => [p.name, p.appointments, p.sales, formatBRL(p.revenueCents)])}
            empty="Nenhum atendimento ou venda no período."
          />
        </Section>
      )}

      <Section title="Serviços" exportHref={fin ? exp("servicos") : undefined}>
        <Table
          head={fin ? ["Serviço", "Atendimentos", "Valor vendido"] : ["Serviço", "Atendimentos"]}
          rows={byService.map((s) => (fin ? [s.name, s.count, formatBRL(s.revenueCents)] : [s.name, s.count]))}
          empty="Nenhum serviço realizado no período."
        />
        {fin && <p className="mt-2 text-xs text-neutral-500">Valor vendido é a soma dos itens antes do desconto da venda.</p>}
      </Section>

      <Section title="Produtos mais vendidos" exportHref={fin ? exp("produtos") : undefined}>
        <Table
          head={fin ? ["Produto", "Quantidade", "Valor vendido", "Em estoque"] : ["Produto", "Quantidade", "Em estoque"]}
          rows={products.map((p) =>
            fin ? [p.name, `${p.quantity} ${p.unit}`, formatBRL(p.revenueCents), p.stock] : [p.name, `${p.quantity} ${p.unit}`, p.stock],
          )}
          empty="Nenhum produto vendido no período."
        />
      </Section>

      {expenses && (
        <Section title="Despesas por categoria" exportHref={exp("lancamentos")}>
          <Table head={["Categoria", "Valor"]} rows={expenses.map((e) => [e.name, formatBRL(e.amountCents)])} empty="Nenhuma despesa no período." />
        </Section>
      )}

      {appts && apptsPrev && (
        <Section title="Agenda" exportHref={exp("agendamentos")}>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Agendamentos" value={String(appts.total)} current={appts.total} previous={apptsPrev.total} />
            <Stat label="Concluídos" value={String(appts.completed)} current={appts.completed} previous={apptsPrev.completed} />
            <Stat label="Taxa de cancelamento" value={`${appts.cancelRate}%`} current={appts.cancelRate} previous={apptsPrev.cancelRate} inverse hint={`${appts.canceled} cancelados`} />
            <Stat label="Faltas" value={`${appts.noShowRate}%`} current={appts.noShowRate} previous={apptsPrev.noShowRate} inverse hint={`${appts.noShow} não compareceram`} />
          </div>
          {hourBars.length > 0 && (
            <div className="mt-6 grid gap-8 lg:grid-cols-2">
              <div>
                <h3 className="text-[15px] font-semibold text-neutral-300">Horários mais procurados</h3>
                <LineChart data={hourBars} caption="Atendimentos por hora do dia" />
              </div>
              <div>
                <h3 className="text-[15px] font-semibold text-neutral-300">Dias mais movimentados</h3>
                <BarChart data={dayBars} caption="Atendimentos por dia da semana" />
              </div>
            </div>
          )}
        </Section>
      )}

      {clients && (
        <Section title="Clientes" exportHref={exp("clientes-inativos")}>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Atendidos no período" value={String(clients.active)} />
            <Stat label="Novos" value={String(clients.newClients)} hint="primeiro atendimento no período" />
            <Stat label="Recorrentes" value={String(clients.returning)} hint="já tinham vindo antes" />
            <Stat label="Inativos" value={String(clients.inactive)} hint={`sem atendimento há mais de ${INACTIVE_DAYS} dias`} />
          </div>
          {clients.inactiveList.length > 0 && (
            <>
              <h3 className="mt-6 text-[15px] font-semibold text-neutral-300">Quem não volta há mais de {INACTIVE_DAYS} dias</h3>
              <Table
                head={["Cliente", "Telefone", "Atendimentos", "Último"]}
                rows={clients.inactiveList.map((c) => [c.name, c.phone ?? "—", c.total, fmtDayShort(c.last_at, tz)])}
                empty=""
              />
            </>
          )}
        </Section>
      )}

      {low && idle && (
        <Section title="Estoque" exportHref={exp("estoque")}>
          <div className="grid gap-8 lg:grid-cols-2">
            <div>
              <h3 className="mt-3 text-[15px] font-semibold text-neutral-300">Repor (no mínimo ou zerado)</h3>
              <Table head={["Produto", "Estoque", "Mínimo"]} rows={low.map((p) => [p.name, `${p.stockQuantity} ${p.unit}`, p.minStock])} empty="Nenhum produto abaixo do mínimo." />
            </div>
            <div>
              <h3 className="mt-3 text-[15px] font-semibold text-neutral-300">Parados (sem venda no período)</h3>
              <Table head={["Produto", "Estoque"]} rows={idle.map((p) => [p.name, `${p.stockQuantity} ${p.unit}`])} empty="Todos os produtos com estoque tiveram venda." />
            </div>
          </div>
        </Section>
      )}
    </>
  );
}
