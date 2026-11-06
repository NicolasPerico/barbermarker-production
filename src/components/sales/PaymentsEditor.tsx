"use client";

import { centsToInput, formatBRL, parseMoneyToCents } from "@/lib/money";
import { MAX_PAYMENTS, PAYMENT_LABEL, PAYMENT_METHODS, type PaymentMethod } from "@/lib/sales/totals";

export type PaymentRow = { method: PaymentMethod; amount: string };

export function paymentsSum(rows: PaymentRow[]): number {
  return rows.reduce((s, r) => s + (parseMoneyToCents(r.amount) ?? 0), 0);
}

/** Linhas de pagamento (dividir entre Pix, dinheiro, cartão…). O servidor confere a soma de novo. */
export function PaymentsEditor({
  totalCents,
  rows,
  onChange,
}: {
  totalCents: number;
  rows: PaymentRow[];
  onChange: (rows: PaymentRow[]) => void;
}) {
  const remaining = totalCents - paymentsSum(rows);
  const set = (i: number, patch: Partial<PaymentRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <fieldset>
      <legend className="mb-2 text-sm text-neutral-300">Pagamento</legend>
      <div className="grid gap-2">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select
              value={r.method}
              onChange={(e) => set(i, { method: e.target.value as PaymentMethod })}
              aria-label={`Forma de pagamento ${i + 1}`}
              className="field w-auto"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>
              ))}
            </select>
            <input
              inputMode="decimal"
              value={r.amount}
              onChange={(e) => set(i, { amount: e.target.value })}
              aria-label={`Valor do pagamento ${i + 1}`}
              placeholder="0,00"
              className="field w-32"
            />
            {rows.length > 1 && (
              <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="btn-ghost">
                Remover
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        {remaining === 0 ? (
          <span className="text-emerald-300">Pagamento fecha com o total.</span>
        ) : (
          <span className={remaining > 0 ? "text-brass-300" : "text-red-300"} aria-live="polite">
            {remaining > 0 ? `Faltam ${formatBRL(remaining)}` : `Passou ${formatBRL(-remaining)} do total`}
          </span>
        )}
        {remaining > 0 && rows.length < MAX_PAYMENTS && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => onChange([...rows, { method: "CASH", amount: centsToInput(remaining) }])}
          >
            Dividir: adicionar forma
          </button>
        )}
      </div>
    </fieldset>
  );
}
