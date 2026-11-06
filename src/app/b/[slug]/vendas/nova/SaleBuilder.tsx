"use client";

import { useActionState, useState } from "react";
import { centsToInput, formatBRL, parseMoneyToCents } from "@/lib/money";
import { MAX_QTY, TOTALS_ERRORS, checkPayments, computeTotals } from "@/lib/sales/totals";
import { PaymentsEditor, type PaymentRow } from "@/components/sales/PaymentsEditor";
import { createSaleAction } from "../actions";

type Option = { id: string; name: string; priceCents: number };
type ProductOption = Option & { stock: number; unit: string };
type Line = { kind: "service" | "product"; id: string; quantity: number };

export function SaleBuilder(props: {
  slug: string;
  services: Option[];
  products: ProductOption[];
  professionals: { id: string; name: string }[];
  professionalId: string;
  canChooseProfessional: boolean;
  canFinalize: boolean;
  appointmentId: string | null;
  appointmentPriceCents: number | null;
  initial: Line[];
}) {
  const [state, action, pending] = useActionState(createSaleAction, undefined);
  const [lines, setLines] = useState<Line[]>(props.initial);
  const [professionalId, setProfessionalId] = useState(props.professionalId);
  const [finalizeNow, setFinalizeNow] = useState(props.canFinalize);
  const [discount, setDiscount] = useState("");
  const [surcharge, setSurcharge] = useState("");
  const [payments, setPayments] = useState<PaymentRow[]>([{ method: "PIX", amount: "" }]);
  const [paymentsTouched, setPaymentsTouched] = useState(false);
  const [pickService, setPickService] = useState("");
  const [pickProduct, setPickProduct] = useState("");

  const priceOf = (l: Line) => {
    if (l.kind === "service") {
      // O serviço do atendimento usa o preço guardado no agendamento (o servidor faz o mesmo).
      if (props.appointmentId && props.initial[0]?.id === l.id && props.appointmentPriceCents !== null) return props.appointmentPriceCents;
      return props.services.find((s) => s.id === l.id)?.priceCents ?? 0;
    }
    return props.products.find((p) => p.id === l.id)?.priceCents ?? 0;
  };
  const nameOf = (l: Line) =>
    (l.kind === "service" ? props.services.find((s) => s.id === l.id)?.name : props.products.find((p) => p.id === l.id)?.name) ?? "";

  const discountCents = discount.trim() ? (parseMoneyToCents(discount) ?? -1) : 0;
  const surchargeCents = surcharge.trim() ? (parseMoneyToCents(surcharge) ?? -1) : 0;
  const totals = computeTotals(
    lines.map((l) => ({ unitPriceCents: priceOf(l), quantity: l.quantity })),
    finalizeNow ? discountCents : 0,
    finalizeNow ? surchargeCents : 0,
  );
  const subtotal = lines.reduce((s, l) => s + priceOf(l) * l.quantity, 0);
  const total = totals.ok ? totals.totalCents : subtotal;

  // Com uma forma de pagamento só e sem edição manual, o valor acompanha o total.
  const shownPayments = !paymentsTouched && payments.length === 1 ? [{ ...payments[0], amount: centsToInput(total) }] : payments;
  // Venda de valor zero (ex.: cortesia com desconto total) não leva pagamento.
  const sentPayments = total > 0 ? shownPayments : [];

  const add = (kind: Line["kind"], id: string) => {
    if (!id) return;
    setLines((ls) => {
      const found = ls.find((l) => l.kind === kind && l.id === id);
      if (found) return ls.map((l) => (l === found ? { ...l, quantity: Math.min(MAX_QTY, l.quantity + 1) } : l));
      return [...ls, { kind, id, quantity: 1 }];
    });
  };

  const problem = !totals.ok
    ? TOTALS_ERRORS[totals.code]
    : finalizeNow
      ? (() => {
          const e = checkPayments(
            total,
            sentPayments.map((p) => ({ method: p.method, amountCents: parseMoneyToCents(p.amount) ?? -1 })),
          );
          return e ? TOTALS_ERRORS[e] : null;
        })()
      : null;

  const payload = JSON.stringify({
    professionalId,
    appointmentId: props.appointmentId,
    items: lines,
    finalize: finalizeNow ? { discount, surcharge, payments: sentPayments } : null,
  });

  return (
    <form action={action} className="grid gap-8">
      <input type="hidden" name="slug" value={props.slug} />
      <input type="hidden" name="payload" value={payload} />

      {state?.message && (
        <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
          {state.message}
        </p>
      )}

      <section className="grid gap-3">
        <h2 className="text-xl font-semibold">Profissional</h2>
        {props.canChooseProfessional && !props.appointmentId ? (
          <select value={professionalId} onChange={(e) => setProfessionalId(e.target.value)} aria-label="Profissional" className="field max-w-xs">
            {props.professionals.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        ) : (
          <p className="text-[15px]">{props.professionals.find((p) => p.id === professionalId)?.name ?? "Você"}</p>
        )}
      </section>

      <section className="grid gap-4">
        <h2 className="text-xl font-semibold">Itens</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex gap-2">
            <select value={pickService} onChange={(e) => setPickService(e.target.value)} aria-label="Serviço para adicionar" className="field">
              <option value="">Serviço…</option>
              {props.services.map((s) => (
                <option key={s.id} value={s.id}>{s.name} · {formatBRL(s.priceCents)}</option>
              ))}
            </select>
            <button type="button" className="btn-ghost" onClick={() => { add("service", pickService); setPickService(""); }}>
              Adicionar
            </button>
          </div>
          <div className="flex gap-2">
            <select value={pickProduct} onChange={(e) => setPickProduct(e.target.value)} aria-label="Produto para adicionar" className="field">
              <option value="">Produto…</option>
              {props.products.map((p) => (
                <option key={p.id} value={p.id} disabled={p.stock <= 0}>
                  {p.name} · {formatBRL(p.priceCents)} · {p.stock <= 0 ? "sem estoque" : `${p.stock} ${p.unit}`}
                </option>
              ))}
            </select>
            <button type="button" className="btn-ghost" onClick={() => { add("product", pickProduct); setPickProduct(""); }}>
              Adicionar
            </button>
          </div>
        </div>

        {lines.length === 0 ? (
          <p className="rounded-lg border border-dashed border-ink-600 p-5 text-neutral-400">
            Adicione o serviço feito e os produtos que o cliente levou.
          </p>
        ) : (
          <ul className="grid gap-2">
            {lines.map((l, i) => (
              <li key={`${l.kind}:${l.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ink-600 bg-ink-800 px-4 py-3">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{nameOf(l)}</span>
                  <span className="text-sm text-neutral-400">
                    {l.kind === "service" ? "Serviço" : "Produto"} · {formatBRL(priceOf(l))} cada
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={MAX_QTY}
                    value={l.quantity}
                    onChange={(e) => {
                      const q = Math.max(1, Math.min(MAX_QTY, Math.floor(Number(e.target.value) || 1)));
                      setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: q } : x)));
                    }}
                    aria-label={`Quantidade de ${nameOf(l)}`}
                    className="field w-20"
                  />
                  <span className="w-24 text-right font-semibold tabular-nums">{formatBRL(priceOf(l) * l.quantity)}</span>
                  {!(props.appointmentId && i === 0) && (
                    <button type="button" className="btn-ghost" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                      Tirar
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {props.canFinalize && (
        <section className="grid gap-4 rounded-lg border border-ink-600 bg-ink-800 p-5">
          <label className="flex items-center gap-2.5 text-[15px]">
            <input type="checkbox" checked={finalizeNow} onChange={(e) => setFinalizeNow(e.target.checked)} className="size-4 accent-[#D9A441]" />
            Receber agora e finalizar a venda
          </label>
          {finalizeNow && (
            <>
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
                <PaymentsEditor
                  totalCents={total}
                  rows={shownPayments}
                  onChange={(rows) => { setPaymentsTouched(true); setPayments(rows); }}
                />
              )}
            </>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-ink-700 pt-6">
        <p>
          <span className="block text-sm text-neutral-400">Total</span>
          <span className="font-display text-4xl font-bold tabular-nums">{formatBRL(total)}</span>
        </p>
        <div className="grid justify-items-end gap-2">
          {problem && lines.length > 0 && <p className="text-sm text-brass-300">{problem}</p>}
          <button type="submit" disabled={pending || !!problem} className="btn-primary">
            {pending ? "Salvando…" : finalizeNow ? "Finalizar venda" : "Registrar para conferência"}
          </button>
          {!finalizeNow && (
            <p className="max-w-xs text-right text-xs text-neutral-500">
              A venda fica pendente. Estoque e caixa só mudam quando alguém com permissão finalizar.
            </p>
          )}
        </div>
      </div>
    </form>
  );
}
