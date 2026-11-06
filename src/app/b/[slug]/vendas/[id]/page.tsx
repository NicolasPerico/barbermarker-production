import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { formatBRL } from "@/lib/money";
import { PAYMENT_LABEL } from "@/lib/sales/totals";
import { SALE_STATUS_LABEL, fmtDayShort, fmtTime } from "@/lib/format";
import { ActionForm } from "@/components/forms/ActionForm";
import { cancelSaleAction, refundSaleAction } from "../actions";
import { FinalizeForm } from "./FinalizeForm";

export const metadata: Metadata = { title: "Venda" };

export default async function SalePage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const t = await requireTenant(slug);
  const viewAll = t.can("sales.view") || t.can("sales.finalize");
  if (!viewAll && !t.can("sales.create")) notFound();

  // Sem visão ampla, só abre vendas que criou ou que são dos próprios atendimentos.
  const sale = await db.sale.findFirst({
    where: {
      id,
      barbershopId: t.barbershopId,
      ...(!viewAll && { OR: [{ createdById: t.user.id }, { professionalId: t.membership?.id ?? "-" }] }),
    },
    include: {
      items: true,
      payments: true,
      professional: { select: { displayName: true, user: { select: { name: true } } } },
      appointment: { select: { startsAt: true, client: { select: { name: true } } } },
    },
  });
  if (!sale) notFound();

  const people = await db.user.findMany({
    where: { id: { in: [sale.createdById, ...(sale.finalizedById ? [sale.finalizedById] : [])] } },
    select: { id: true, name: true },
  });
  const nameOf = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? "";
  const tz = t.shop.timezone;
  const canFinalize = t.can("sales.finalize");
  const canCancel = sale.status === "PENDING" && (canFinalize || sale.createdById === t.user.id);

  return (
    <>
      <Link href={`/b/${slug}/vendas`} className="text-sm text-neutral-400 hover:text-brass-300">Voltar para vendas</Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-4xl font-bold">Venda #{sale.id.slice(-6).toUpperCase()}</h1>
        <span
          className={`rounded-full px-2.5 py-1 text-xs ${
            sale.status === "COMPLETED" ? "bg-emerald-500/15 text-emerald-300" : sale.status === "PENDING" ? "bg-brass/15 text-brass-300" : "bg-red-500/15 text-red-300"
          }`}
        >
          {SALE_STATUS_LABEL[sale.status]}
        </span>
      </div>
      <p className="mt-1 text-neutral-400">
        {sale.professional.displayName ?? sale.professional.user.name} · registrada por {nameOf(sale.createdById)} em{" "}
        {fmtDayShort(sale.createdAt, tz)} às {fmtTime(sale.createdAt, tz)}
        {sale.appointment && ` · atendimento de ${sale.appointment.client.name}`}
      </p>

      <section className="mt-8">
        <ul className="grid gap-2">
          {sale.items.map((i) => (
            <li key={i.id} className="flex items-baseline justify-between gap-3 rounded-md border border-ink-600 bg-ink-800 px-4 py-3">
              <span className="min-w-0">
                <span className="block truncate">{i.description}</span>
                <span className="text-sm text-neutral-400">
                  {i.serviceId ? "Serviço" : "Produto"} · {i.quantity} × {formatBRL(i.unitPriceCents)}
                </span>
              </span>
              <span className="font-semibold tabular-nums">{formatBRL(i.totalCents)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 grid max-w-xs gap-1 text-[15px] sm:ml-auto">
          <div className="flex justify-between"><dt className="text-neutral-400">Subtotal</dt><dd className="tabular-nums">{formatBRL(sale.subtotalCents)}</dd></div>
          {sale.discountCents > 0 && (
            <div className="flex justify-between"><dt className="text-neutral-400">Desconto</dt><dd className="tabular-nums">−{formatBRL(sale.discountCents)}</dd></div>
          )}
          {sale.surchargeCents > 0 && (
            <div className="flex justify-between"><dt className="text-neutral-400">Acréscimo</dt><dd className="tabular-nums">+{formatBRL(sale.surchargeCents)}</dd></div>
          )}
          <div className="flex justify-between border-t border-ink-700 pt-2 text-lg font-semibold">
            <dt>Total</dt><dd className="tabular-nums">{formatBRL(sale.totalCents)}</dd>
          </div>
        </dl>
      </section>

      {sale.finalizedAt && (
        <section className="mt-8">
          <h2 className="text-xl font-semibold">Pagamento</h2>
          <p className="mt-1 text-sm text-neutral-400">
            {sale.status === "CANCELED" ? "Estornada. Tinha sido finalizada por " : "Finalizada por "}
            {nameOf(sale.finalizedById)}
            {sale.finalizedAt && ` em ${fmtDayShort(sale.finalizedAt, tz)} às ${fmtTime(sale.finalizedAt, tz)}`}.
          </p>
          <ul className="mt-3 grid gap-1">
            {sale.payments.map((p) => (
              <li key={p.id} className="flex max-w-xs justify-between text-[15px]">
                <span>{PAYMENT_LABEL[p.method]}</span>
                <span className="tabular-nums">{formatBRL(p.amountCents)}</span>
              </li>
            ))}
            {sale.payments.length === 0 && <li className="text-neutral-400">Sem pagamento (valor zero).</li>}
          </ul>
        </section>
      )}

      {sale.status === "PENDING" && canFinalize && (
        <section className="mt-8 rounded-lg border border-brass/40 bg-brass/5 p-6">
          <h2 className="text-xl font-semibold">Conferir e finalizar</h2>
          <p className="mb-5 mt-1 text-sm text-neutral-400">Ao finalizar, os produtos saem do estoque e o valor entra no caixa.</p>
          <FinalizeForm slug={slug} saleId={sale.id} lines={sale.items.map((i) => ({ unitPriceCents: i.unitPriceCents, quantity: i.quantity }))} />
        </section>
      )}
      {sale.status === "PENDING" && !canFinalize && (
        <p className="mt-8 rounded-lg border border-dashed border-ink-600 p-5 text-neutral-400">
          Aguardando o proprietário conferir e finalizar.
        </p>
      )}

      <div className="mt-10 grid gap-6 border-t border-ink-700 pt-8">
        {canCancel && (
          <ActionForm action={cancelSaleAction} submitLabel="Cancelar venda pendente" pendingLabel="Cancelando…" className="grid gap-3">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="saleId" value={sale.id} />
            <p className="text-sm text-neutral-400">Nada foi baixado do estoque nem lançado no caixa ainda.</p>
          </ActionForm>
        )}
        {sale.status === "COMPLETED" && canFinalize && (
          <details className="rounded-lg border border-red-500/30 p-5">
            <summary className="cursor-pointer font-semibold text-red-300">Estornar venda</summary>
            <ActionForm action={refundSaleAction} submitLabel="Confirmar estorno" pendingLabel="Estornando…" className="mt-4 grid gap-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="saleId" value={sale.id} />
              <p className="text-sm text-neutral-400">
                Os produtos voltam ao estoque e o lançamento no financeiro é cancelado. A devolução do dinheiro ao cliente é feita
                fora do sistema.
              </p>
              <label className="grid gap-1.5 text-sm text-neutral-300">
                Motivo
                <input name="reason" required maxLength={200} className="field" />
              </label>
            </ActionForm>
          </details>
        )}
      </div>
    </>
  );
}
