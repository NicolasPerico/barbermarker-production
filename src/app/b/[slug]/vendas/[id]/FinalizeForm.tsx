"use client";

import { useActionState, useState } from "react";
import { centsToInput, formatBRL, parseMoneyToCents } from "@/lib/money";
import { TOTALS_ERRORS, checkPayments, computeTotals, type SaleLine } from "@/lib/sales/totals";
import { PaymentsEditor, type PaymentRow } from "@/components/sales/PaymentsEditor";
import { finalizeSaleAction } from "../actions";

export function FinalizeForm({ slug, saleId, lines }: { slug: string; saleId: string; lines: SaleLine[] }) {
  const [state, action, pending] = useActionState(finalizeSaleAction, undefined);
  const [discount, setDiscount] = useState("");
  const [surcharge, setSurcharge] = useState("");
  const [rows, setRows] = useState<PaymentRow[]>([{ method: "PIX", amount: "" }]);
  const [touched, setTouched] = useState(false);

  const money = (v: string) => (v.trim() ? (parseMoneyToCents(v) ?? -1) : 0);
  const totals = computeTotals(lines, money(discount), money(surcharge));
  const subtotal = lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
  const total = totals.ok ? totals.totalCents : subtotal;
  const shown = !touched && rows.length === 1 ? [{ ...rows[0], amount: centsToInput(total) }] : rows;
  const sent = total > 0 ? shown : [];

  const problem = !totals.ok
    ? TOTALS_ERRORS[totals.code]
    : (() => {
        const e = checkPayments(total, sent.map((p) => ({ method: p.method, amountCents: parseMoneyToCents(p.amount) ?? -1 })));
        return e ? TOTALS_ERRORS[e] : null;
      })();

  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="saleId" value={saleId} />
      <input type="hidden" name="payload" value={JSON.stringify({ discount, surcharge, payments: sent })} />
      {state?.message && (
        <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
          {state.message}
        </p>
      )}
      <div className="flex flex-wrap gap-4">
        <label className="grid gap-1.5 text-sm text-neutral-300">
          Desconto (R$)
          <input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0,00" className="field w-32" />
        </label>
        <label className="grid gap-1.5 text-sm text-neutral-300">
          Acréscimo (R$)
          <input inputMode="decimal" value={surcharge} onChange={(e) => setSurcharge(e.target.value)} placeholder="0,00" className="field w-32" />
        </label>
      </div>
      {total > 0 && (
        <PaymentsEditor totalCents={total} rows={shown} onChange={(r) => { setTouched(true); setRows(r); }} />
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending || !!problem} className="btn-primary">
          {pending ? "Finalizando…" : `Finalizar venda de ${formatBRL(total)}`}
        </button>
        {problem && <p className="text-sm text-brass-300">{problem}</p>}
      </div>
    </form>
  );
}
