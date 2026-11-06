import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { formatBRL } from "@/lib/money";
import { fmtDayShort } from "@/lib/format";
import { periodRange, resolvePeriod } from "@/lib/period";
import { PAYMENT_LABEL, PAYMENT_METHODS } from "@/lib/sales/totals";
import { todayIn, zonedToUtc } from "@/lib/scheduling/time";
import { ensureDefaultCategories } from "@/server/finance";
import { localTs, utcParam } from "@/server/sql";
import { ActionForm } from "@/components/forms/ActionForm";
import { PeriodFilter } from "@/components/reports/PeriodFilter";
import { Stat } from "@/components/reports/Stat";
import { cancelEntryAction, createCategoryAction, createEntryAction, payEntryAction } from "./actions";

export const metadata: Metadata = { title: "Financeiro" };

const TABS = { resumo: "Fluxo de caixa", pagar: "Contas a pagar", receber: "Contas a receber", lancamentos: "Lançamentos" } as const;
type Tab = keyof typeof TABS;
const PAGE_SIZE = 40;

type SP = { aba?: string; periodo?: string; de?: string; ate?: string; tipo?: string; categoria?: string; page?: string };

export default async function FinancePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const t = await requireTenant(slug, "finance.view");
  const tz = t.shop.timezone;
  const canManage = t.can("finance.manage");
  const tab: Tab = Object.hasOwn(TABS, sp.aba ?? "") ? (sp.aba as Tab) : "resumo";
  const period = resolvePeriod(sp, tz);
  const range = periodRange(period.from, period.to, tz);
  const prev = periodRange(period.prevFrom, period.prevTo, tz);
  const today = todayIn(tz);
  const startOfToday = zonedToUtc(today, "00:00", tz);

  await ensureDefaultCategories(t.barbershopId);
  const categories = await db.financialCategory.findMany({ where: { barbershopId: t.barbershopId }, orderBy: [{ type: "asc" }, { name: "asc" }] });
  const catName = new Map(categories.map((c) => [c.id, c.name]));

  const paidSum = async (type: "INCOME" | "EXPENSE", r: { from: Date; to: Date }) =>
    (
      await db.financialEntry.aggregate({
        where: { barbershopId: t.barbershopId, type, status: "PAID", paidAt: { gte: r.from, lt: r.to } },
        _sum: { amountCents: true },
      })
    )._sum.amountCents ?? 0;
  const plannedSum = async (type: "INCOME" | "EXPENSE", overdue: boolean) =>
    (
      await db.financialEntry.aggregate({
        where: { barbershopId: t.barbershopId, type, status: "PLANNED", ...(overdue && { dueDate: { lt: startOfToday } }) },
        _sum: { amountCents: true },
      })
    )._sum.amountCents ?? 0;

  const [inNow, outNow, inPrev, outPrev, toReceive, toPay, overdueReceive, overduePay] = await Promise.all([
    paidSum("INCOME", range),
    paidSum("EXPENSE", range),
    paidSum("INCOME", prev),
    paidSum("EXPENSE", prev),
    plannedSum("INCOME", false),
    plannedSum("EXPENSE", false),
    plannedSum("INCOME", true),
    plannedSum("EXPENSE", true),
  ]);

  const link = (p: Partial<SP>) => {
    const u = new URLSearchParams();
    const m: SP = { aba: tab, periodo: sp.periodo, de: sp.de, ate: sp.ate, ...p };
    for (const [k, v] of Object.entries(m)) if (v) u.set(k, v);
    return `/b/${slug}/financeiro?${u.toString()}`;
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl font-bold">Financeiro</h1>
        <a href={`/b/${slug}/relatorios/exportar?tipo=lancamentos&periodo=${period.preset}&de=${period.from}&ate=${period.to}`} className="btn-ghost no-print">
          Baixar planilha do período
        </a>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Recebido no período" value={formatBRL(inNow)} current={inNow} previous={inPrev} />
        <Stat label="Pago no período" value={formatBRL(outNow)} current={outNow} previous={outPrev} inverse />
        <Stat label="Saldo do caixa no período" value={formatBRL(inNow - outNow)} current={inNow - outNow} previous={inPrev - outPrev} />
        <Stat
          label="Em aberto"
          value={`${formatBRL(toReceive)} / ${formatBRL(toPay)}`}
          hint={`a receber / a pagar${overdueReceive + overduePay > 0 ? ` · vencidos: ${formatBRL(overdueReceive)} / ${formatBRL(overduePay)}` : ""}`}
        />
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        Caixa = dinheiro que efetivamente entrou ou saiu, pela data do pagamento. Faturamento (vendas finalizadas) e lucro
        estimado ficam em Relatórios.
      </p>

      <nav aria-label="Seções do financeiro" className="no-print mt-8 flex flex-wrap gap-2">
        {(Object.keys(TABS) as Tab[]).map((k) => (
          <Link key={k} href={link({ aba: k, page: undefined })} aria-current={tab === k ? "page" : undefined} className={tab === k ? "btn-primary" : "btn-ghost"}>
            {TABS[k]}
          </Link>
        ))}
      </nav>

      {(tab === "resumo" || tab === "lancamentos") && (
        <div className="mt-6">
          <PeriodFilter period={period} keep={{ aba: tab, tipo: sp.tipo, categoria: sp.categoria }} />
        </div>
      )}

      {tab === "resumo" && <CashFlow barbershopId={t.barbershopId} tz={tz} range={range} />}
      {(tab === "pagar" || tab === "receber") && (
        <OpenEntries
          slug={slug}
          barbershopId={t.barbershopId}
          tz={tz}
          type={tab === "pagar" ? "EXPENSE" : "INCOME"}
          today={today}
          startOfToday={startOfToday}
          canManage={canManage}
          catName={catName}
        />
      )}
      {tab === "lancamentos" && (
        <Entries slug={slug} barbershopId={t.barbershopId} tz={tz} range={range} sp={sp} canManage={canManage} categories={categories} link={link} />
      )}

      {canManage && (
        <section className="no-print mt-12 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-lg border border-ink-600 bg-ink-800 p-6">
            <h2 className="text-xl font-semibold">Novo lançamento</h2>
            <p className="mt-1 text-sm text-neutral-400">Vendas finalizadas entram sozinhas. Use isto para aluguel, compras, comissões e outras receitas.</p>
            <ActionForm action={createEntryAction} submitLabel="Registrar lançamento" className="mt-5 grid gap-4">
              <input type="hidden" name="slug" value={slug} />
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm text-neutral-300">
                  Tipo
                  <select name="type" defaultValue={tab === "receber" ? "INCOME" : "EXPENSE"} className="field">
                    <option value="EXPENSE">Despesa (saída)</option>
                    <option value="INCOME">Receita (entrada)</option>
                  </select>
                </label>
                <label className="grid gap-1.5 text-sm text-neutral-300">
                  Valor (R$)
                  <input name="amount" inputMode="decimal" required placeholder="1.200,00" className="field" />
                </label>
              </div>
              <label className="grid gap-1.5 text-sm text-neutral-300">
                Descrição
                <input name="description" required maxLength={140} placeholder="Aluguel de novembro" className="field" />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm text-neutral-300">
                  Categoria
                  <select name="categoryId" defaultValue="" className="field">
                    <option value="">Sem categoria</option>
                    <optgroup label="Despesas">
                      {categories.filter((c) => c.type === "EXPENSE").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </optgroup>
                    <optgroup label="Receitas">
                      {categories.filter((c) => c.type === "INCOME").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </optgroup>
                  </select>
                </label>
                <label className="grid gap-1.5 text-sm text-neutral-300">
                  Vencimento
                  <input type="date" name="dueDate" defaultValue={today} required className="field" />
                </label>
              </div>
              <fieldset className="grid gap-3 rounded-md border border-ink-600 p-4">
                <label className="flex items-center gap-2.5 text-[15px]">
                  <input type="checkbox" name="paid" value="1" defaultChecked className="size-4 accent-[#D9A441]" />
                  Já foi pago ou recebido
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-sm text-neutral-300">
                    Data do pagamento
                    <input type="date" name="paidDate" defaultValue={today} max={today} className="field" />
                  </label>
                  <label className="grid gap-1.5 text-sm text-neutral-300">
                    Forma
                    <select name="method" defaultValue="" className="field">
                      <option value="">Não informar</option>
                      {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}
                    </select>
                  </label>
                </div>
                <p className="text-xs text-neutral-500">Desmarque para registrar uma conta futura: ela vai para contas a pagar ou a receber.</p>
              </fieldset>
            </ActionForm>
          </div>
          <div className="rounded-lg border border-ink-600 bg-ink-800 p-6">
            <h2 className="text-xl font-semibold">Nova categoria</h2>
            <ActionForm action={createCategoryAction} submitLabel="Criar categoria" className="mt-5 grid gap-4">
              <input type="hidden" name="slug" value={slug} />
              <label className="grid gap-1.5 text-sm text-neutral-300">
                Nome
                <input name="name" required maxLength={40} className="field" />
              </label>
              <label className="grid gap-1.5 text-sm text-neutral-300">
                Tipo
                <select name="type" defaultValue="EXPENSE" className="field">
                  <option value="EXPENSE">Despesa</option>
                  <option value="INCOME">Receita</option>
                </select>
              </label>
            </ActionForm>
          </div>
        </section>
      )}
    </>
  );
}

async function CashFlow({ barbershopId, tz, range }: { barbershopId: string; tz: string; range: { from: Date; to: Date } }) {
  // Agrupa por dia no fuso da barbearia direto no banco (não traz cada lançamento para a memória).
  const rows = await db.$queryRaw<{ day: string; type: "INCOME" | "EXPENSE"; total: number }[]>`
    SELECT to_char(${localTs("paidAt", tz)}, 'YYYY-MM-DD') AS day, "type"::text AS type, SUM("amountCents")::int AS total
    FROM "FinancialEntry"
    WHERE "barbershopId" = ${barbershopId} AND "status" = 'PAID'
      AND "paidAt" >= ${utcParam(range.from)} AND "paidAt" < ${utcParam(range.to)}
    GROUP BY 1, 2
    ORDER BY 1`;
  const days = new Map<string, { inc: number; exp: number }>();
  for (const r of rows) {
    const d = days.get(r.day) ?? { inc: 0, exp: 0 };
    if (r.type === "INCOME") d.inc += r.total;
    else d.exp += r.total;
    days.set(r.day, d);
  }
  let running = 0;
  const list = [...days].map(([day, v]) => {
    running += v.inc - v.exp;
    return { day, ...v, running };
  });

  if (!list.length)
    return <p className="mt-6 rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">Nenhuma entrada ou saída paga neste período.</p>;

  return (
    <div className="mt-6 overflow-x-auto rounded-lg border border-ink-600">
      <table className="w-full min-w-[480px] text-[15px]">
        <caption className="sr-only">Fluxo de caixa por dia</caption>
        <thead className="bg-ink-800 text-left text-sm text-neutral-400">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-normal">Dia</th>
            <th scope="col" className="px-4 py-2.5 text-right font-normal">Entradas</th>
            <th scope="col" className="px-4 py-2.5 text-right font-normal">Saídas</th>
            <th scope="col" className="px-4 py-2.5 text-right font-normal">Saldo acumulado</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.day} className="border-t border-ink-700">
              <td className="px-4 py-2.5">{fmtDayShort(zonedToUtc(r.day, "12:00", tz), tz)}</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-emerald-300">{r.inc ? formatBRL(r.inc) : "–"}</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-red-300">{r.exp ? formatBRL(r.exp) : "–"}</td>
              <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${r.running < 0 ? "text-red-300" : ""}`}>{formatBRL(r.running)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function OpenEntries(p: {
  slug: string;
  barbershopId: string;
  tz: string;
  type: "INCOME" | "EXPENSE";
  today: string;
  startOfToday: Date;
  canManage: boolean;
  catName: Map<string, string>;
}) {
  const entries = await db.financialEntry.findMany({
    where: { barbershopId: p.barbershopId, type: p.type, status: "PLANNED" },
    orderBy: { dueDate: "asc" },
    take: 200,
  });
  if (!entries.length)
    return (
      <p className="mt-6 rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">
        {p.type === "EXPENSE" ? "Nenhuma conta a pagar em aberto." : "Nenhuma conta a receber em aberto."}
      </p>
    );
  return (
    <ul className="mt-6 grid gap-2">
      {entries.map((e) => {
        const overdue = +e.dueDate < +p.startOfToday;
        return (
          <li key={e.id} className={`grid gap-3 rounded-lg border bg-ink-800 px-5 py-4 lg:grid-cols-[1fr_auto] lg:items-center ${overdue ? "border-red-500/50" : "border-ink-600"}`}>
            <div className="min-w-0">
              <p className="truncate font-semibold">{e.description}</p>
              <p className="text-sm text-neutral-400">
                {formatBRL(e.amountCents)} · vence {fmtDayShort(e.dueDate, p.tz)}
                {e.categoryId && ` · ${p.catName.get(e.categoryId) ?? ""}`}
                {overdue && <span className="ml-2 text-red-300">vencida</span>}
              </p>
            </div>
            {p.canManage && (
              <div className="no-print flex flex-wrap items-start gap-2">
                <ActionForm action={payEntryAction} submitLabel={p.type === "EXPENSE" ? "Registrar pagamento" : "Registrar recebimento"} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="slug" value={p.slug} />
                  <input type="hidden" name="entryId" value={e.id} />
                  <input type="date" name="paidDate" defaultValue={p.today} max={p.today} aria-label="Data do pagamento" className="field w-auto" />
                  <select name="method" defaultValue="PIX" aria-label="Forma de pagamento" className="field w-auto">
                    {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}
                  </select>
                </ActionForm>
                <ActionForm action={cancelEntryAction} submitLabel="Cancelar" className="flex">
                  <input type="hidden" name="slug" value={p.slug} />
                  <input type="hidden" name="entryId" value={e.id} />
                </ActionForm>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

async function Entries(p: {
  slug: string;
  barbershopId: string;
  tz: string;
  range: { from: Date; to: Date };
  sp: SP;
  canManage: boolean;
  categories: { id: string; name: string; type: string }[];
  link: (x: Partial<SP>) => string;
}) {
  const tipo = p.sp.tipo === "INCOME" || p.sp.tipo === "EXPENSE" ? p.sp.tipo : undefined;
  const categoria = p.categories.find((c) => c.id === p.sp.categoria)?.id;
  const page = Math.max(1, Number(p.sp.page) || 1);
  // Pagos contam pela data do pagamento; em aberto e cancelados, pelo vencimento.
  const where: Prisma.FinancialEntryWhereInput = {
    barbershopId: p.barbershopId,
    ...(tipo && { type: tipo }),
    ...(categoria && { categoryId: categoria }),
    OR: [
      { status: "PAID", paidAt: { gte: p.range.from, lt: p.range.to } },
      { status: { in: ["PLANNED", "CANCELED"] }, dueDate: { gte: p.range.from, lt: p.range.to } },
    ],
  };
  const [entries, total] = await Promise.all([
    db.financialEntry.findMany({ where, orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include: { category: { select: { name: true } } } }),
    db.financialEntry.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const STATUS = { PLANNED: "Em aberto", PAID: "Pago", CANCELED: "Cancelado" } as const;

  return (
    <>
      <form className="no-print mt-4 flex flex-wrap gap-3" aria-label="Filtros dos lançamentos">
        <input type="hidden" name="aba" value="lancamentos" />
        {p.sp.periodo && <input type="hidden" name="periodo" value={p.sp.periodo} />}
        {p.sp.de && <input type="hidden" name="de" value={p.sp.de} />}
        {p.sp.ate && <input type="hidden" name="ate" value={p.sp.ate} />}
        <select name="tipo" defaultValue={tipo ?? ""} aria-label="Tipo" className="field w-auto">
          <option value="">Receitas e despesas</option>
          <option value="INCOME">Só receitas</option>
          <option value="EXPENSE">Só despesas</option>
        </select>
        <select name="categoria" defaultValue={categoria ?? ""} aria-label="Categoria" className="field w-auto">
          <option value="">Todas as categorias</option>
          {p.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="btn-ghost">Filtrar</button>
      </form>

      {entries.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">Nenhum lançamento com esses filtros.</p>
      ) : (
        <ul className="mt-6 grid gap-2">
          {entries.map((e) => (
            <li key={e.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-md border border-ink-600 px-4 py-3 ${e.status === "CANCELED" ? "opacity-50" : ""}`}>
              <div className="min-w-0">
                <p className="truncate text-[15px]">
                  {e.description}
                  {e.saleId && (
                    <Link href={`/b/${p.slug}/vendas/${e.saleId}`} className="ml-2 text-sm text-brass-300 underline underline-offset-4">venda</Link>
                  )}
                </p>
                <p className="text-sm text-neutral-400">
                  {fmtDayShort(e.paidAt ?? e.dueDate, p.tz)} · {STATUS[e.status]}
                  {e.category && ` · ${e.category.name}`}
                  {e.method && ` · ${PAYMENT_LABEL[e.method]}`}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`font-semibold tabular-nums ${e.type === "INCOME" ? "text-emerald-300" : "text-red-300"}`}>
                  {e.type === "INCOME" ? "+" : "−"}
                  {formatBRL(e.amountCents)}
                </span>
                {p.canManage && e.status !== "CANCELED" && !e.saleId && (
                  <ActionForm action={cancelEntryAction} submitLabel="Cancelar" className="no-print flex">
                    <input type="hidden" name="slug" value={p.slug} />
                    <input type="hidden" name="entryId" value={e.id} />
                  </ActionForm>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="Paginação" className="no-print mt-6 flex items-center gap-3 text-sm text-neutral-400">
          {page > 1 && <Link href={p.link({ aba: "lancamentos", tipo, categoria, page: String(page - 1) })} className="btn-ghost">Anterior</Link>}
          <span>Página {page} de {pages}</span>
          {page < pages && <Link href={p.link({ aba: "lancamentos", tipo, categoria, page: String(page + 1) })} className="btn-ghost">Próxima</Link>}
        </nav>
      )}
    </>
  );
}
