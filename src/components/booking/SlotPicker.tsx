"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Icon } from "@/components/ui/Icon";

type Slot = { time: string; membershipId: string; proName: string };

export type BookingSummary = {
  shopName: string;
  address: string | null;
  serviceName: string;
  price: string;
  duration: number;
  dateLabel: string;
};

const PERIODS = [
  { label: "Manhã", from: "00:00", to: "12:00" },
  { label: "Tarde", from: "12:00", to: "18:00" },
  { label: "Noite", from: "18:00", to: "24:00" },
];

function ConfirmButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3.5 text-base font-bold text-ink transition-all hover:brightness-110 active:scale-[.98] disabled:opacity-60">
      <Icon name="check" size={20} strokeWidth={2.4} />
      {pending ? "Confirmando…" : "Confirmar agendamento"}
    </button>
  );
}

/**
 * Horários do dia agrupados por período. Tocar num horário só o seleciona: o agendamento acontece
 * depois de revisar o resumo e tocar em "Confirmar agendamento".
 */
export function SlotPicker({
  slots,
  summary,
  hidden,
  action,
  loggedIn,
  nextPath,
}: {
  slots: Slot[];
  summary: BookingSummary;
  hidden: Record<string, string>;
  action: (fd: FormData) => Promise<void>;
  loggedIn: boolean;
  /** Para onde voltar depois de entrar ou criar a conta (esta mesma tela, com as escolhas). */
  nextPath: string;
}) {
  const [picked, setPicked] = useState<Slot | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (picked && !d.open) d.showModal();
    if (!picked && d.open) d.close();
  }, [picked]);

  return (
    <>
      <div className="grid gap-5">
        {PERIODS.map((p) => {
          const list = slots.filter((s) => s.time >= p.from && s.time < p.to);
          if (!list.length) return null;
          return (
            <div key={p.label}>
              <p className="mb-2 text-sm text-neutral-400">
                {p.label} <span className="text-neutral-600">· {list.length} horário{list.length > 1 ? "s" : ""}</span>
              </p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                {list.map((s, i) => (
                  <button
                    key={s.time}
                    type="button"
                    onClick={() => setPicked(s)}
                    style={{ animationDelay: `${Math.min(i, 12) * 20}ms` }}
                    className={`bm-fade-up rounded-lg border py-2.5 text-[15px] font-semibold tabular-nums transition-all hover:-translate-y-0.5 hover:border-[var(--accent)] hover:text-[var(--accent)] ${
                      picked?.time === s.time ? "border-[var(--accent)] bg-[var(--accent)] text-ink hover:text-ink" : "border-ink-600 bg-ink-800"
                    }`}
                  >
                    {s.time}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <dialog
        ref={dialog}
        onClose={() => setPicked(null)}
        onClick={(e) => e.target === dialog.current && setPicked(null)}
        className="m-0 mt-auto w-full max-w-none bg-transparent p-0 text-bone backdrop:bg-ink/70 backdrop:backdrop-blur-[2px] sm:m-auto sm:max-w-md"
        aria-labelledby="confirm-title"
      >
        {picked && (
          <div className="bm-fade-up rounded-t-3xl border border-ink-600 bg-ink-900 p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm uppercase tracking-[0.14em] text-[var(--accent)]">Revise e confirme</p>
                <h3 id="confirm-title" className="mt-1 font-display text-3xl font-bold">{summary.serviceName}</h3>
              </div>
              <button type="button" onClick={() => setPicked(null)} className="rounded-full p-2 text-neutral-400 hover:bg-ink-700" aria-label="Fechar">
                <Icon name="x" />
              </button>
            </div>

            <dl className="mt-5 grid gap-3 rounded-2xl border border-ink-700 bg-ink-800/70 p-4 text-[15px]">
              <Row icon="calendar" label="Quando">
                <span className="inline-block first-letter:uppercase">{summary.dateLabel}</span>, às <strong className="tabular-nums">{picked.time}</strong>
              </Row>
              <Row icon="user" label="Com">{picked.proName}</Row>
              <Row icon="clock" label="Duração">{summary.duration} min</Row>
              <Row icon="mapPin" label="Onde">
                {summary.shopName}
                {summary.address && <span className="block text-sm text-neutral-400">{summary.address}</span>}
              </Row>
              <div className="flex items-center justify-between border-t border-ink-700 pt-3">
                <dt className="text-neutral-400">Valor</dt>
                <dd className="font-display text-2xl font-bold">{summary.price}</dd>
              </div>
            </dl>

            {loggedIn ? (
              <form action={action} className="mt-5 grid gap-4">
                {Object.entries(hidden).map(([k, v]) => (
                  <input key={k} type="hidden" name={k} value={v} />
                ))}
                <input type="hidden" name="slot" value={`${picked.time}|${picked.membershipId}`} />
                <div>
                  <label htmlFor="notes" className="mb-1.5 block text-sm text-neutral-300">Observação para o profissional (opcional)</label>
                  <textarea id="notes" name="notes" rows={2} maxLength={300} className="field" placeholder="Ex.: quero manter o comprimento em cima." />
                </div>
                <ConfirmButton />
                <p className="text-center text-xs text-neutral-500">O pagamento é feito na barbearia. Você recebe a confirmação por e-mail.</p>
              </form>
            ) : (
              <div className="mt-5 grid gap-3">
                <Link href={`/entrar?next=${encodeURIComponent(nextPath)}`} className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--accent)] px-5 py-3.5 font-bold text-ink">
                  Entrar para confirmar
                </Link>
                <Link href={`/cadastro?next=${encodeURIComponent(nextPath)}`} className="btn-ghost w-full">
                  Criar conta grátis
                </Link>
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}

function Row({ icon, label, children }: { icon: "calendar" | "user" | "clock" | "mapPin"; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <Icon name={icon} size={18} className="mt-0.5 shrink-0 text-[var(--accent)]" />
      <div className="min-w-0">
        <dt className="sr-only">{label}</dt>
        <dd>{children}</dd>
      </div>
    </div>
  );
}
